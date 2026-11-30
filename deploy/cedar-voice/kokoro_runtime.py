"""Pinned CPU inference using a publisher-distributed voice."""
import hashlib
import json
import os
from pathlib import Path
from time import perf_counter

ARTIFACT = json.loads(Path(__file__).with_name("kokoro-artifact.json").read_text())


def configure_threads():
    allocation = int(os.environ.get("CEDAR_VOICE_VCPUS", "2"))
    intra = int(os.environ.get("CEDAR_TORCH_INTRA_OP", str(allocation)))
    inter = int(os.environ.get("CEDAR_TORCH_INTER_OP", "1"))
    if not (1 <= allocation <= 8 and 1 <= intra <= allocation and
            1 <= inter <= allocation and intra * inter <= allocation):
        raise ValueError("Kokoro thread allocation exceeds configured vCPU budget")
    # Set these before importing NumPy, PyTorch and the phonemizer stack.
    for name in ("OMP_NUM_THREADS", "MKL_NUM_THREADS", "OPENBLAS_NUM_THREADS"):
        os.environ[name] = str(intra)
    os.environ["OMP_DYNAMIC"] = "FALSE"
    os.environ["MKL_DYNAMIC"] = "FALSE"
    return intra, inter


def load(root, timings=None):
    timings = {} if timings is None else timings
    start = perf_counter()
    for filename, expected in ARTIFACT["sha256"].items():
        with (root / filename).open("rb") as source:
            if hashlib.file_digest(source, "sha256").hexdigest() != expected:
                raise ValueError(f"Kokoro artifact hash mismatch: {filename}")

    timings["integrity_seconds"] = perf_counter() - start
    intra, inter = configure_threads()
    start = perf_counter()
    import en_core_web_sm  # noqa: F401 - fail before the phonemizer can attempt a download
    import torch
    from kokoro import KModel, KPipeline

    torch.set_num_threads(intra)
    torch.set_num_interop_threads(inter)
    timings["imports_seconds"] = perf_counter() - start
    voice = str(root / "voices" / "af_heart.pt")
    start = perf_counter()
    model = KModel(repo_id=ARTIFACT["model"], config=str(root / "config.json"),
                   model=str(root / "kokoro-v1_0.pth")).eval()
    timings["model_load_seconds"] = perf_counter() - start
    start = perf_counter()
    pipeline = KPipeline(lang_code="a", repo_id=ARTIFACT["model"], model=False, device="cpu")
    pack = pipeline.load_voice(voice)
    timings["phonemizer_init_seconds"] = perf_counter() - start
    return pipeline, model, pack


def samples(runtime, text, timings=None):
    import numpy as np
    import torch

    timings = {} if timings is None else timings
    pipeline, model, pack = runtime
    with torch.inference_mode():
        start = perf_counter()
        parts = list(pipeline(text))
        timings["phonemization_seconds"] = perf_counter() - start
        start = perf_counter()
        segments = [pipeline.infer(model, part.phonemes, pack).audio.detach().cpu().numpy().reshape(-1)
                    for part in parts]
        timings["synthesis_seconds"] = perf_counter() - start
    if not segments:
        raise ValueError("No Kokoro audio was generated")
    return np.concatenate(segments), 24000
