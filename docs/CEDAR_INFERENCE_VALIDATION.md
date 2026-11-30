# Cedar inference and release validation

The production release remains gated independently of premium voice. This work continues PR 17 from `42df5b4e7e351f5edb43e44492d8e25af300190e`. The private working Cloud Run revision remains `cedar-kokoro-staging-opt2c4g` in `us-central1`.

## Candidate runtime

- Set `CEDAR_VOICE_VCPUS` to the provisioned CPU allocation. `CEDAR_TORCH_INTRA_OP` defaults to that allocation and `CEDAR_TORCH_INTER_OP` defaults to one. The runtime rejects combinations that exceed the configured CPU budget. OpenMP, MKL and OpenBLAS are set before numerical imports.
- Kokoro verifies and preloads its baked artifacts before startup completes. The existing authenticated health endpoint still checks model readiness. Startup logs separate artifact verification, imports, weight loading and phonemizer initialization. Per-chunk logs separate phonemization, synthesis and WAV encoding, without logging text. The gateway measures elapsed time to the first upstream audio frame. The browser records first received audio, estimated client-to-gateway overhead and first actual playback using local User Timing entries.
- `COACH_VOICE_PREPARE_ENABLED=1` is a separate opt-in server setting for a verified Kokoro deployment with a priced hosted ledger. A user enabling enhanced voice and starting Live Talk can initiate one authenticated health request. It reserves at most 45 seconds through the existing voice budget and limits. Sending a question or stopping the session aborts outstanding preparation. Browser speech remains available while waiting. An interrupted turn or a partially played neural reply cannot start a duplicate browser reading.
- Preparation and chat currently share a per-user paid slot. The first chat can briefly encounter the budget gate while an aborted preparation settles. The feature should remain off until this path passes signed-in testing. Conversation APIs return complete answers before speech starts. The voice service streams sentence-level WAVs. LLM-to-TTS overlap would require a safe, cancellable partial-answer contract. No personalized coaching audio is cached. Public fixed phrases would need explicitly licensed and versioned audio assets.

## Local results

All runs used the exact same chess texts, 24 kHz mono PCM, normal speaking speed and the publisher's `af_heart` voice. The local cgroup allowed two vCPUs. The warm results aggregate three samples. First audio is the time until the first sentence WAV can be created, before network and playback. GPU usage and billing were zero for these local tests.

| Candidate | Warm median first audio | Weighted warm real-time factor | Peak RSS |
|---|---:|---:|---:|
| Pinned Kokoro PyTorch | 2.210 s | 0.437 | 1.52 GiB |
| Kokoro ONNX release 169 MiB FP16 export | 2.072 s | 0.442 | 0.95 GiB |
| Kokoro ONNX release 88 MiB INT8 export | 5.423 s | 1.156 | 0.84 GiB |
| Hugging Face community FP16 | 2.036 s | 0.429 | 1.11 GiB |
| Hugging Face community INT8 | 5.399 s | 1.146 | 0.84 GiB |

All ONNX tests used ONNX Runtime 1.24.4 and its CPU execution provider. The exact release assets are separately pinned below. GitHub published asset IDs and sizes, and omitted a publisher digest for these older assets. Cedar recorded SHA-256 after download and verified it again before execution. The MIT wrapper project publishes these exports of the Apache-2.0 Kokoro model. The separately tested community model card declares Apache-2.0 and its pinned LFS hashes matched. ONNX models were inspected for external initializer data and executed with outbound networking disabled. WAV structure and basic waveform levels passed. Listener preference and pronunciation remain unscored. [Kokoro ONNX release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) · [Kokoro model](https://huggingface.co/hexgrad/Kokoro-82M) · [Pinned community model](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/1939ad2a8e416c0acfeecc08a694d14ef25f2231)

| Release file | Bytes | SHA-256 |
|---|---:|---|
| `kokoro-v1.0.fp16.onnx` | 177464787 | `c1610a859f3bdea01107e73e50100685af38fff88f5cd8e5c56df109ec880204` |
| `kokoro-v1.0.int8.onnx` | 92361271 | `6e742170d309016e5891a994e1ce1559c702a2ccd0075e67ef7157974f6406cb` |

A real local Uvicorn startup took 0.33 s for integrity verification, 3.58 s for runtime imports, 2.09 s to initialize model weights and 0.55 s to initialize the phonemizer. Uvicorn opened the socket after initialization and unsigned health returned 401. This process test cannot measure Cloud Run image startup or the signed-in browser journey.

The serving Cloud Run revision is pinned to the existing baked image digest and has zero volumes and zero volume mounts. Its Dockerfile copies models into the image. Cloud Storage transfer occurs before image creation and is absent from the serving request path. A runtime bucket download would introduce a new dependency, so this pass retained the baked path. Historical 8-vCPU system logs show a successful TCP startup and no recorded error severity entry in the run window. The historical error captured by the NDJSON client is genuine. Root cause remains undetermined, and the failure shape was left alone.

## Matched GCP CPU experiment

The same E2_HIGHCPU_8 Cloud Build worker ran the baked PyTorch image offline, with Docker CPU limits of 2 and 4 and matching PyTorch intra-op, OMP and MKL settings. Inter-op was held at one and RAM at 4 GiB. The cgroup quotas independently reported 200000 and 400000 microseconds. The checked voice tensors in the PyTorch and ONNX formats were byte-equivalent after decoding.

| CPU and intra-op threads | Warm median first audio | Weighted warm RTF | Ready after process start | Peak RSS | Estimated Cloud Run USD/audio minute |
|---|---:|---:|---:|---:|---:|
| 2 | 2.507 s | 0.552 | 7.486 s | 1.74 GiB | $0.00192 |
| 4 | 1.741 s | 0.361 | 7.837 s | 1.82 GiB | $0.00230 |

Four threads reduced median first audio by 31% in the controlled run. All three warm first-sentence measurements were below two seconds on the build host. Cloud Run startup, network, signing, browser decoding and playback are outside this table. The per-minute estimates use Tier 1 active CPU and memory rates and measured synthesis time. They exclude startup, storage and transport. The 209.54-second benchmark build is estimated at $0.0545 in compute. Pricing settlement is unavailable. Every build, inference and sample upload step succeeded. Cloud Build reported an overall logging failure because its log bucket did not accept the final log. Both JSON reports and all eight WAVs were recovered. [Cloud Build run](https://console.cloud.google.com/cloud-build/builds;region=us-central1/0cccb3a4-e9d9-484e-a47f-36713d583fa5?project=567370443508) · [Cloud Build pricing](https://cloud.google.com/build/pricing)

The pinned working Cloud Run revision still receives all existing staging traffic. The matched result justifies a 4-vCPU canary when signed-in validation can measure actual first playback. No ONNX model was promoted. Private GCS still retains the pinned Chatterbox weights. Three replaceable local weight caches were removed after checking their local hashes and confirming the remote copies were present.

## Hosted release status

The official production sitemap still returns 404. GitHub exposes one unresolved GitGuardian result without a detector, path or commit location. The hosted Supabase project confirms one audited, confirmed owner account. The voice ledger is absent and the Cedar cost/voice migration version is absent from hosted history. Applying it still requires a recoverable backup and isolated restore validation. Signed-in Mavis dashboard, production theory retrieval and browser playback timing require a verified session. Branded Auth email templates are prepared on the branch and require authorized hosted Auth settings access and a public production logo.

Premium voice and commercial checkout stay gated. The L4 quota endpoint lists `us-central1` as an applicable location and does not return a positive effective allocation for the project. Capacity was not confirmed. No GPU was launched and no Chatterbox CPU run was repeated.
