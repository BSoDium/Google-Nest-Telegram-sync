### Web app
# Its output is the same for every platform, so it is built once, natively.
FROM --platform=$BUILDPLATFORM node:24-slim AS web-build

WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

### Base stage: shared between production and development
FROM python:3.13-slim AS base

RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

### Development stage (used by devcontainer)
FROM base AS dev

RUN apt-get update && apt-get install -y --no-install-recommends \
        git \
        curl \
    && rm -rf /var/lib/apt/lists/*


RUN useradd --create-home --shell /bin/bash devuser
USER devuser

# Source is bind-mounted by the devcontainer, no COPY needed
CMD ["sleep", "infinity"]

### Production stage
FROM base AS production

COPY . .
COPY --from=web-build /web/dist ./web/dist

ENV PYTHONUNBUFFERED=1

RUN useradd --create-home --shell /bin/bash appuser
# Owned by appuser so the named volume mounted here is writable (dedup state).
RUN mkdir /data && chown appuser:appuser /data
USER appuser

CMD ["python3", "main.py"]
