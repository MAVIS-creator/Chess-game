"""Measure the pinned Kokoro model using local weights and its bundled voice."""
import argparse
import importlib.metadata
import json
import resource
import time
import wave
from pathlib import Path

SAMPLES = {
    "short": "After knight f three, develop your bishop before you castle kingside.",
    "medium": "In the Queen's Gambit, white plays d four and c four.\n"
              "If black takes on c four, develop quickly, regain the pawn, and watch the open file.",
    "long": "In the Sicilian Defence, the half-open c file often matters more than a pawn.\n"
            "Look at knight takes e five, then check whether the queen can recapture on d eight.\n"
            "Before castling queenside, count the attackers and check your pawn structure.\n"
            "In the rook endgame, put your rook behind the passed pawn and activate the king.",
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)

    started = time.perf_counter()
    import numpy as np
    import torch
    from kokoro import KModel, KPipeline

    torch.set_num_threads(2)
    torch.set_num_interop_threads(1)
    checkpoint = args.model / "kokoro-v1_0.pth"
    voice = str(args.model / "voices" / "af_heart.pt")
    model_started = time.perf_counter()
    model = KModel(repo_id="hexgrad/Kokoro-82M", config=str(args.model / "config.json"),
                   model=str(checkpoint)).eval()
    model_loaded = time.perf_counter()
    pipeline = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M", model=model, device="cpu")
    pipeline.load_voice(voice)
    ready = time.perf_counter()
    results = []

    for name in ("short", "short", "medium", "long", "medium", "long"):
        start = time.perf_counter()
        cpu = time.process_time()
        chunks = []
        first = None
        for result in pipeline(SAMPLES[name], voice=voice):
            if result.audio is None:
                raise RuntimeError("An audio chunk was not synthesized")
            if first is None:
                first = time.perf_counter() - start
            chunks.append(result.audio.detach().cpu().numpy())
        elapsed = time.perf_counter() - start
        track = np.concatenate(chunks)
        if not np.isfinite(track).all() or not np.any(track):
            raise RuntimeError("Invalid audio samples")
        filename = f"kokoro-{len(results) + 1}-{name}.wav"
        with wave.open(str(args.output / filename), "wb") as output:
            output.setparams((1, 2, 24000, 0, "NONE", "not compressed"))
            output.writeframes((np.clip(track, -1, 1) * 32767).astype("<i2").tobytes())
        seconds = len(track) / 24000
        results.append(dict(sample=name, file=filename, chunks=len(chunks),
                            first_audio_seconds=first, request_seconds=elapsed,
                            cpu_seconds=time.process_time() - cpu,
                            audio_seconds=seconds, real_time_factor=elapsed / seconds))

    versions = {name: importlib.metadata.version(name) for name in
                ("torch", "kokoro", "misaki", "numpy", "en-core-web-sm")}
    evidence = dict(model="hexgrad/Kokoro-82M", revision="f3ff3571791e39611d31c381e3a41a3af07b4987",
                    voice="af_heart", threads=2, versions=versions,
                    model_load_seconds=model_loaded - model_started,
                    local_process_ready_seconds=ready - started,
                    peak_rss_kib=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss,
                    samples=SAMPLES, requests=results)
    (args.output / "kokoro-benchmark.json").write_text(json.dumps(evidence, indent=2) + "\n")


if __name__ == "__main__":
    main()
