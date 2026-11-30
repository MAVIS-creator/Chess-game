"""Private, bounded Chatterbox sentence streaming; no runtime downloads.
Cloud Run IAM AND Google-signed, allowlisted caller identity are required.
"""
import asyncio, base64, hashlib, io, json, os, re, threading, time, wave
from pathlib import Path
from uuid import UUID
from fastapi import FastAPI, HTTPException, Request, Depends
from fastapi.responses import StreamingResponse
from starlette.background import BackgroundTask
from pydantic import BaseModel, Field, ConfigDict

MODEL = 'ResembleAI/chatterbox-turbo'
REVISION = '749d1c1a46eb10492095d68fbcf55691ccf137cd'
app=FastAPI(docs_url=None,redoc_url=None,openapi_url=None)
lock=asyncio.Lock()
model=None

async def authorized(request:Request):
    audience=os.getenv('CEDAR_VOICE_AUDIENCE'); caller=os.getenv('CEDAR_VOICE_CALLER')
    token=request.headers.get('authorization','')
    if not audience or not caller or not token.startswith('Bearer '):raise HTTPException(401,'Private service identity required')
    try:
        from google.oauth2 import id_token
        from google.auth.transport.requests import Request as GoogleRequest
        claims=await asyncio.to_thread(id_token.verify_oauth2_token,token[7:],GoogleRequest(),audience)
        if claims.get('email')!=caller or claims.get('email_verified') is not True:raise ValueError()
    except Exception:raise HTTPException(403,'Untrusted service identity')

class Turn(BaseModel):
    model_config=ConfigDict(extra='forbid')
    text:str=Field(min_length=1,max_length=600)
    request_id:UUID
    text_sha256:str=Field(pattern='^[0-9a-f]{64}$')

@app.get('/health',dependencies=[Depends(authorized)])
def health():return {'model':MODEL,'revision':REVISION,'ready':model is not None,'download_at_runtime':False}

def load_model():
    global model
    if model is not None:return model
    root=Path(os.environ['CEDAR_MODEL_DIR']);manifest=json.loads((root/'artifact.json').read_text())
    if manifest['revision']!=REVISION or manifest['model']!=MODEL:raise ValueError('Model identity mismatch')
    for name,digest in manifest['sha256'].items():
        path=(root/name).resolve()
        if not path.is_relative_to(root.resolve()) or hashlib.sha256(path.read_bytes()).hexdigest()!=digest:raise ValueError('Model hash mismatch')
    ref=Path(os.environ['CEDAR_FEMALE_REFERENCE']);rights=json.loads(Path(os.environ['CEDAR_VOICE_RIGHTS']).read_text())
    if rights.get('consent_verified') is not True or rights.get('declared_voice')!='female' or not rights.get('permission_reference') or hashlib.sha256(ref.read_bytes()).hexdigest()!=rights.get('sha256'):raise ValueError('Authorized female reference required')
    from chatterbox.tts_turbo import ChatterboxTurboTTS
    model=ChatterboxTurboTTS.from_local(root,device='cuda')
    return model

def synthesize(text):
    m=load_model();wav=m.generate(text,audio_prompt_path=os.environ['CEDAR_FEMALE_REFERENCE'])
    import numpy as np
    samples=wav.detach().cpu().numpy().reshape(-1)
    if not np.isfinite(samples).all() or not 0<len(samples)<=m.sr*45:raise ValueError('Audio duration invalid')
    pcm=(np.clip(samples,-1,1)*32767).astype('<i2').tobytes();buf=io.BytesIO()
    with wave.open(buf,'wb') as out:out.setnchannels(1);out.setsampwidth(2);out.setframerate(m.sr);out.writeframes(pcm)
    return buf.getvalue(),len(samples)/m.sr

@app.post('/synthesize',dependencies=[Depends(authorized)])
async def speak(turn:Turn,request:Request):
    if hashlib.sha256(turn.text.encode()).hexdigest()!=turn.text_sha256:raise HTTPException(422,'Text identity mismatch')
    if lock.locked():raise HTTPException(429,'Voice worker busy')
    await lock.acquire()
    owned=True
    def release():
        nonlocal owned
        if owned:owned=False;lock.release()
    async def stream():
        start=time.monotonic();total=0
        # A stuck CUDA kernel cannot be cancelled safely in a Python thread.
        # Terminate the worker at the bound; caller keeps unknown-cost reservation.
        watchdog=threading.Timer(120,lambda:os._exit(124));watchdog.daemon=True;watchdog.start()
        try:
            chunks=[c.strip() for c in re.split(r'(?<=[.!?])\s+',turn.text) if c.strip()]
            # Short sentence chunks, max three; do not silently omit long replies.
            chunks=chunks[:2]+[' '.join(chunks[2:])] if len(chunks)>3 else chunks
            for text in chunks:
                if await request.is_disconnected():break
                data,seconds=await asyncio.to_thread(synthesize,text)
                if await request.is_disconnected():break
                total+=seconds
                if total>120 or time.monotonic()-start>=120:raise ValueError('Turn limit')
                yield json.dumps({'type':'audio','request_id':str(turn.request_id),'model':MODEL,'revision':REVISION,'seconds':seconds,'wav':base64.b64encode(data).decode()})+'\n'
            if not await request.is_disconnected():
                yield json.dumps({'type':'done','request_id':str(turn.request_id),'audio_seconds':total,'runtime_seconds':time.monotonic()-start})+'\n'
        except asyncio.CancelledError:
            # Do not free concurrency while a non-cancellable CUDA call may run.
            # Container termination bounds the orphan; gateway retains its hold.
            raise
        except Exception:
            yield json.dumps({'type':'error','request_id':str(turn.request_id),'message':'Synthesis unavailable'})+'\n'
        finally:
            # to_thread work can outlive cancellation: process isolation is required.
            if asyncio.current_task().cancelling():os._exit(125)
            watchdog.cancel();release()
    return StreamingResponse(stream(),media_type='application/x-ndjson',headers={'Cache-Control':'no-store'},background=BackgroundTask(release))
