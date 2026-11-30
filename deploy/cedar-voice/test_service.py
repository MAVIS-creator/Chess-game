"""CPU-only transport fixtures, not Chatterbox benchmarks."""
import hashlib,io,json,sys,wave
from pathlib import Path
from fastapi.testclient import TestClient
sys.path.insert(0,str(Path(__file__).parent))
import service

def test_private_auth_and_streaming(monkeypatch):
    client=TestClient(service.app)
    assert client.get('/health').status_code==401
    service.app.dependency_overrides[service.authorized]=lambda:None
    try:
        def fake(_text):
            b=io.BytesIO()
            with wave.open(b,'wb') as w:w.setnchannels(1);w.setsampwidth(2);w.setframerate(24000);w.writeframes(b'\0'*4800)
            return b.getvalue(),.1
        monkeypatch.setattr(service,'synthesize',fake)
        text='Well spotted! [chuckle] What is threatened?'
        payload={'text':text,'text_sha256':hashlib.sha256(text.encode()).hexdigest(),'request_id':'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'}
        r=client.post('/synthesize',json=payload);assert r.status_code==200
        rows=[json.loads(x) for x in r.text.splitlines()]
        assert rows[-1]['type']=='done'
        assert rows[-1]['audio_seconds']==sum(x['seconds'] for x in rows if x['type']=='audio')
        assert all(x['wav'].startswith('UklGR') for x in rows if x['type']=='audio')
        assert client.post('/synthesize',json={**payload,'text_sha256':'0'*64}).status_code==422
        assert not service.lock.locked()
    finally:service.app.dependency_overrides.clear()

def test_generation_failure_releases_slot(monkeypatch):
    service.app.dependency_overrides[service.authorized]=lambda:None
    try:
        monkeypatch.setattr(service,'synthesize',lambda _:(_ for _ in ()).throw(ValueError('No rights reference')))
        text='Example';r=TestClient(service.app).post('/synthesize',json={'text':text,'text_sha256':hashlib.sha256(text.encode()).hexdigest(),'request_id':'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'})
        assert json.loads(r.text)['type']=='error';assert not service.lock.locked()
    finally:service.app.dependency_overrides.clear()


def test_kokoro_rejects_unpinned_file_before_model_import(tmp_path):
    import kokoro_runtime
    (tmp_path / 'config.json').write_text('{}')
    try:
        kokoro_runtime.load(tmp_path)
    except ValueError as error:
        assert str(error) == 'Kokoro artifact hash mismatch: config.json'
    else:
        raise AssertionError('Altered model artifacts must be rejected')
