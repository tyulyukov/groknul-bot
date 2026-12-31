FROM oven/bun:1.4.5-debian AS builder

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    build-essential \
    ca-certificates \
    git \
    libffi-dev \
    libssl-dev \
    libxslt1-dev \
    python3-dev \
    python3-venv \
    zlib1g-dev \
  && rm -rf /var/lib/apt/lists/*

RUN git clone --depth 1 https://github.com/searxng/searxng.git /opt/searxng \
  && python3 -m venv /opt/searxng-venv \
  && /opt/searxng-venv/bin/pip install --no-cache-dir -U pip setuptools wheel \
  && /opt/searxng-venv/bin/pip install --no-cache-dir -U pyyaml msgspec typing-extensions pybind11 \
  && cd /opt/searxng \
  && /opt/searxng-venv/bin/pip install --no-cache-dir --use-pep517 --no-build-isolation -e . \
  && /opt/searxng-venv/bin/python -m searx.version freeze

ENV HF_HOME=/opt/whisper-cache
RUN python3 -m venv /opt/whisper-venv \
  && /opt/whisper-venv/bin/pip install --no-cache-dir -U pip setuptools wheel \
  && /opt/whisper-venv/bin/pip install --no-cache-dir faster-whisper==1.2.1 'av<19' \
  && /opt/whisper-venv/bin/python -c "from faster_whisper import WhisperModel; WhisperModel('base', device='cpu', compute_type='int8')"

WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM oven/bun:1.4.5-debian

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    ca-certificates \
    ffmpeg \
    libgomp1 \
    libxslt1.1 \
    python3 \
  && rm -rf /var/lib/apt/lists/*

COPY --from=builder /opt /opt
WORKDIR /app
COPY --from=builder /app/node_modules ./node_modules
COPY package.json tsconfig.json ./
COPY src ./src
COPY scripts ./scripts
COPY deploy/searxng/settings.yml /etc/searxng/settings.yml

ENV NODE_ENV=production \
  HF_HOME=/opt/whisper-cache \
  WHISPER_MODEL=base \
  WHISPER_DEVICE=cpu \
  WHISPER_COMPUTE_TYPE=int8 \
  WHISPER_PYTHON_PATH=/opt/whisper-venv/bin/python \
  SEARXNG_PYTHON_PATH=/opt/searxng-venv/bin/python \
  SEARXNG_BASE_URL=http://127.0.0.1:8080 \
  SEARXNG_SETTINGS_PATH=/etc/searxng/settings.yml

EXPOSE 3000

CMD ["bun", "src/app.ts"]
