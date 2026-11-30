"""CPU-only transport fixtures, not Chatterbox benchmarks."""
import hashlib,io,json,sys,wave
from pathlib import Path
from fastapi.testclient import TestClient
import pytest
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


def test_kokoro_thread_budget(monkeypatch):
    import os
    import kokoro_runtime
    monkeypatch.setenv("CEDAR_VOICE_VCPUS", "4")
    monkeypatch.setenv("CEDAR_TORCH_INTRA_OP", "4")
    monkeypatch.setenv("CEDAR_TORCH_INTER_OP", "1")
    for key in ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS", "OMP_DYNAMIC", "MKL_DYNAMIC"):
        monkeypatch.setenv(key, "test")
    assert kokoro_runtime.configure_threads() == (4, 1)
    assert os.environ["OMP_NUM_THREADS"] == os.environ["MKL_NUM_THREADS"] == "4"
    monkeypatch.setenv("CEDAR_TORCH_INTER_OP", "2")
    with pytest.raises(ValueError, match="oversubscription|vCPU"):
        kokoro_runtime.configure_threads()


def test_kokoro_preloads_before_authorized_health(monkeypatch):
    calls = []
    assert TestClient(service.app).get("/ready").status_code == 503
    def load():
        calls.append(True)
        monkeypatch.setattr(service, "model", object())
    monkeypatch.setattr(service, "BACKEND", "kokoro")
    monkeypatch.setattr(service, "load_model", load)
    service.app.dependency_overrides[service.authorized] = lambda: None
    try:
        with TestClient(service.app) as client:
            assert calls == [True]
            assert client.get("/ready").status_code == 204
            assert client.get("/health").json()["ready"] is True
    finally:
        service.app.dependency_overrides.clear()
