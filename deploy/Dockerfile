# Built by Google Cloud from the folder that `python -m twice_told.pack` makes.

FROM python:3.12-slim AS vectors
WORKDIR /build
COPY restore.py collection.txt library.snapshot ./
RUN python restore.py /qdrant

FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /usr/local/bin/uv
RUN useradd --uid 1000 site
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project --no-cache --compile-bytecode
ENV PATH=/app/.venv/bin:$PATH PYTHONPATH=/app/src PYTHONUNBUFFERED=1
COPY --from=vectors --chown=1000 /qdrant /qdrant
COPY data data
COPY design design
COPY src src
COPY start.sh ./
USER site
CMD ["./start.sh"]
