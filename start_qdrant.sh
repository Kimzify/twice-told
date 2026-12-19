#!/bin/sh
# Start the vector database. Stop it with Ctrl+C; the data stays in .qdrant/storage.
cd "$(dirname "$0")/.qdrant" || exit 1
# Qdrant has no password by default, so only this computer may reach it.
export QDRANT__SERVICE__HOST=127.0.0.1
export QDRANT__STORAGE__STORAGE_PATH=./storage
export QDRANT__STORAGE__SNAPSHOTS_PATH=./snapshots
export QDRANT__TELEMETRY_DISABLED=true
exec ./bin/qdrant
