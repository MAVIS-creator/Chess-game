"""Pinned CPU inference using a publisher-distributed voice."""
import hashlib
import json
from pathlib import Path

ARTIFACT = json.loads(Path(__file__).with_name("kokoro-artifact.json").read_text())


def load(root):
    for filename, expected in ARTIFACT["sha256"].items():
        with (root / filename).open("rb") as source:
            if hashlib.file_digest(source, "sha256").hexdigest() != expected:
                raise ValueError(f"Kokoro artifact hash mismatch: {filename}")

    import en_core_web_sm  # noqa: F401 - fail before the phonemizer can attempt a download
    import torch
    from kokoro import KModel, KPipeline

    torch.set_num_threads(2)
    voice = str(root / "voices" / "af_heart.pt")
    model = KModel(repo_id=ARTIFACT["model"], config=str(root / "config.json"),
                   model=str(root / "kokoro-v1_0.pth")).eval()
    pipeline = KPipeline(lang_code="a", repo_id=ARTIFACT["model"], model=model, device="cpu")
    pipeline.load_voice(voice)
    return pipeline, voice


def samples(runtime, text):
    import numpy as np
    import torch

    pipeline, voice = runtime
    with torch.inference_mode():
        segments = [part.audio.detach().cpu().numpy().reshape(-1)
                    for part in pipeline(text, voice=voice) if part.audio is not None]
    if not segments:
        raise ValueError("No Kokoro audio was generated")
    return np.concatenate(segments), 24000
