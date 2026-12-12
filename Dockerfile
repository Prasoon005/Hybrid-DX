# Hybrid Disease Detector: one container serving the API and the website.
# Built and run by Hugging Face Spaces (sdk: docker), or locally with:
#   docker build -t hybrid-dx .
#   docker run -p 7860:7860 hybrid-dx
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    HF_HOME=/opt/hf-cache \
    HF_HUB_DISABLE_SYMLINKS_WARNING=1

WORKDIR /app

# CPU-only PyTorch first: about 1.5 GB smaller than the default CUDA build.
RUN pip install --index-url https://download.pytorch.org/whl/cpu torch==2.14.1 torchvision==0.29.1
COPY backend/requirements.txt backend/requirements.txt
RUN pip install -r backend/requirements.txt

# Bake the CLIP image-type checker into the image so start-up needs no download.
RUN python -c "from transformers import CLIPModel, CLIPProcessor; \
m='openai/clip-vit-base-patch32'; CLIPModel.from_pretrained(m); CLIPProcessor.from_pretrained(m)" \
 && chmod -R a+rwX /opt/hf-cache

# Spaces runs containers as user 1000.
RUN useradd -m -u 1000 user
COPY --chown=user . /app
# Accounts and saved scans live in /app/data (SQLite + uploads). On Spaces this
# folder resets when the Space restarts; mount a volume there to keep it.
RUN mkdir -p /app/data/uploads && chown -R user /app/data
ENV HDX_DATA_DIR=/app/data
USER user

EXPOSE 7860
# Behind the Spaces proxy: read the visitor IP from X-Forwarded-For so login limits are per visitor.
CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "7860", "--proxy-headers", "--forwarded-allow-ips", "*"]
