#!/bin/bash
# The vector database and the website, together in one container. If one stops, both stop, and Cloud
# Run starts a new container.
set -u
export QDRANT__SERVICE__HOST=127.0.0.1  # nobody outside the container can reach it
export QDRANT__TELEMETRY_DISABLED=true
here=$(cd "$(dirname "$0")" && pwd)

(cd "${QDRANT_FOLDER:-/qdrant}" && exec ./qdrant) &
trap 'kill $(jobs -p) 2>/dev/null' TERM INT EXIT

cd "$here" || exit 1
python - <<'PY' || exit 1
import os, sys, time, urllib.request
url = os.environ.get("QDRANT_URL", "http://127.0.0.1:6333") + "/readyz"
for _ in range(600):
    try:
        urllib.request.urlopen(url, timeout=2)
        sys.exit(0)
    except OSError:
        time.sleep(0.1)
sys.exit("Qdrant did not start")
PY
python -m twice_told.web &
wait -n
