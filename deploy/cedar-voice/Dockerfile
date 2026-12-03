# Staging only. Official registry manifest checked; no image layers pulled.
FROM pytorch/pytorch:2.6.0-cuda12.4-cudnn9-runtime@sha256:77f17f843507062875ce8be2a6f76aa6aa3df7f9ef1e31d9d7432f4b0f563dee
USER root
RUN apt-get update && apt-get install -y --no-install-recommends git libsndfile1 && rm -rf /var/lib/apt/lists/*
WORKDIR /service
COPY requirements.lock .
RUN pip install --no-cache-dir -r requirements.lock && pip install --no-cache-dir --no-deps \
 'git+https://github.com/resemble-ai/Perth.git@ff1c8ac55a976971245cdd53c18d6131ca00d993' \
 'git+https://github.com/resemble-ai/chatterbox.git@ab55923c27757c90cfcc407baa57dc25a7d25217'
# Model artifact & authorized female reference clip are staged only on GCP. Not Git.
# Must include artifact.json with exact revision and every source file SHA256.
COPY models/chatterbox-turbo/ /models/chatterbox-turbo/
COPY models/chatterbox-reference/ /models/chatterbox-reference/
COPY service.py .
COPY NOTICE.md /licenses/CEDAR-NOTICE.md
COPY licenses/ /licenses/
RUN useradd --uid 10001 --create-home cedar && chmod -R a+rX /models /service /licenses
USER cedar
ENV CEDAR_VOICE_ASYNC_PRELOAD=1 HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 CEDAR_VOICE_BACKEND=chatterbox CEDAR_MODEL_DIR=/models/chatterbox-turbo CEDAR_FEMALE_REFERENCE=/models/chatterbox-reference/af_heart_ref.wav CEDAR_VOICE_RIGHTS=/models/chatterbox-reference/voice-rights.json PYTHONDONTWRITEBYTECODE=1
CMD ["uvicorn","service:app","--host","0.0.0.0","--port","8080","--workers","1"]
