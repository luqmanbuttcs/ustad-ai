# UstadAI: one container = FastAPI API + built React app. Works on Render (free), Railway, Fly, any Docker host.
# Build:  docker build -t ustadai .     Run:  docker run -p 10000:10000 --env-file .env ustadai

# ---- 1) frontend ----
FROM node:22-slim AS web
WORKDIR /app/frontend
COPY frontend/package*.json ./
# A lockfile made on Windows can miss Linux-only optional packages; fall back to a fresh resolve.
RUN npm ci --no-audit --no-fund || (rm -f package-lock.json && npm install --no-audit --no-fund)
COPY frontend/ ./
RUN npm run build

# ---- 2) backend + static files ----
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/*
ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 APP_ENV=prod MALLOC_ARENA_MAX=2
WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
RUN pip install -r backend/requirements.txt
COPY backend/ backend/
COPY --from=web /app/frontend/dist/ backend/static/
WORKDIR /app/backend
# Index the manuals and seed the demo database at build time: fast cold starts on small servers.
RUN python -m scripts.prepare_deploy
EXPOSE 10000
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-10000} --proxy-headers --forwarded-allow-ips '*'"]
