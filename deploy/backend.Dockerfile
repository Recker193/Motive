# Hosted FastAPI backend (Fly.io). Build from the repo root: docker build -f deploy/backend.Dockerfile .
FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app
COPY ["Hackstage backend Freebuff/backend/requirements.txt", "requirements.txt"]
RUN pip install -r requirements.txt
COPY ["Hackstage backend Freebuff/backend/", "."]
RUN useradd --system --uid 10001 hackstage && mkdir -p /data && chown hackstage /data
USER hackstage
# SQLite and uploads live on the Fly volume mounted at /data (one machine only).
ENV DATABASE_URL=sqlite:////data/hackstage.db STORAGE_DIR=/data/storage
EXPOSE 8080
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8080"]
