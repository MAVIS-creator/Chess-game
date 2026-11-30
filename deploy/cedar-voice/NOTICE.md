# Private Chatterbox-Turbo staging, NOT deployed

Selected model ResembleAI/chatterbox-turbo at Hugging Face revision
749d1c1a46eb10492095d68fbcf55691ccf137cd, publisher-declared MIT.
Upstream code ab55923c27757c90cfcc407baa57dc25a7d25217 (MIT), Perth
ff1c8ac55a976971245cdd53c18d6131ca00d993. Preserve their actual LICENSE files
in any redistributed image. Chatterbox's official README declares research retired
August2026. The Python3.11 dependency graph resolves into requirements.lock. Container installation and GPU runtime compatibility are NOT yet validated.

No weights, licensed female reference, CUDA image layers, or GPU benchmark was downloaded
or executed in this task. A declared authorized female reference and consent/hash
manifest are required; do not borrow an arbitrary person's voice. Model rights
are separate from voice rights. Watermarking is retained.

Before any paid staging: verify dependency resolution/security, verify the pinned CUDA
base image runtime, stage weights on GCP with stage-model.py, supply reference via private
mount and CEDAR_VOICE_RIGHTS JSON (consent_verified, declared_voice=female,
permission_reference, sha256). Configure CEDAR_VOICE_AUDIENCE and allowlisted
CEDAR_VOICE_CALLER; only private IAM invoker. Min0/max1, concurrency1, CPU4,
memory16Gi, L4, timeout120. Do not execute a deployment as part of CI.

The endpoint emits sentence WAV chunks, not token-level/full-duplex neural audio.
Cancellation stops between chunks; a running CUDA call cannot safely be undone.
A120s process watchdog bounds stuck work; unknown-cost calls remain reserved.
GPU wall time, cold start and idle tail need measured budget margins, and cannot
be equated with output speech seconds. No all-in infrastructure cost guarantee.

Official PyTorch/CUDA base manifest digest was checked without pulling layers:
77f17f843507062875ce8be2a6f76aa6aa3df7f9ef1e31d9d7432f4b0f563dee.
