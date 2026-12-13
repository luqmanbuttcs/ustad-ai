# UstadAI on Hugging Face Spaces (Docker SDK).
# This file is the ONLY code in the Space: it clones the public GitHub repo and builds from it.
# To deploy a new version: push to GitHub, then in the Space click Settings -> "Factory rebuild".

ARG REPO=https://github.com/luqmanbuttcs/ustad-ai.git
ARG BRANCH=main

# ---- 1) source: re-cloned whenever the latest GitHub commit changes ----
FROM alpine/git AS source
ARG REPO
ARG BRANCH
ADD https://api.github.com/repos/luqmanbuttcs/ustad-ai/commits/main /tmp/latest-commit.json
RUN git clone --depth 1 --branch "$BRANCH" "$REPO" /src

# ---- 2) frontend build ----
FROM node:22-slim AS web
WORKDIR /src/frontend
COPY --from=source /src/frontend/ ./
RUN (npm ci || npm install) && npm run build

# ---- 3) runtime ----
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 && rm -rf /var/lib/apt/lists/* \
    && useradd -m -u 1000 user
ENV HOME=/home/user PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1 APP_ENV=prod
WORKDIR /home/user/app
COPY --from=source --chown=user /src/ ./
RUN pip install -r backend/requirements.txt
COPY --from=web --chown=user /src/frontend/dist/ ./backend/static/
USER user
WORKDIR /home/user/app/backend
# Download the embedding model and index the manuals at build time, so start-up is fast.
RUN python -m scripts.prepare_deploy
EXPOSE 7860
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "7860", "--proxy-headers", "--forwarded-allow-ips", "*"]
