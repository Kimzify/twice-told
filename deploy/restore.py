"""Part of the image build: get Qdrant, and put the library's vectors in it.

Only uses what Python brings along. `restore.py <folder>` uses a Qdrant that is already in the folder.
"""

import hashlib
import io
import json
import os
import subprocess
import sys
import tarfile
import time
import urllib.request
from pathlib import Path

VERSION = "v1.20.4"
FILE = "qdrant-x86_64-unknown-linux-musl.tar.gz"
SHA256 = "fedecfafd69993441912f779323b8a016145c05ec00feafc13ca71984c09fe38"
PORT = os.environ.get("QDRANT_PORT", "6333")  # another one when you try this next to a running Qdrant
HERE = Path(__file__).parent.resolve()


def get_qdrant(folder: Path) -> None:
    url = f"https://github.com/qdrant/qdrant/releases/download/{VERSION}/{FILE}"
    with urllib.request.urlopen(url, timeout=120) as reply:
        data = reply.read()
    if hashlib.sha256(data).hexdigest() != SHA256:
        raise SystemExit("This is not the Qdrant we expected, so it is not used.")
    with tarfile.open(fileobj=io.BytesIO(data)) as tar:
        tar.extract("qdrant", folder, filter="data")


def state(name: str) -> dict:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/collections/{name}", timeout=5) as reply:
            return json.load(reply)["result"]
    except OSError:
        return {}


def main() -> None:
    folder = Path(sys.argv[1]).resolve()
    folder.mkdir(parents=True, exist_ok=True)
    if not (folder / "qdrant").exists():
        get_qdrant(folder)
    name = (HERE / "collection.txt").read_text().strip()
    run = subprocess.Popen(
        [folder / "qdrant", "--snapshot", f"{HERE / 'library.snapshot'}:{name}"],
        cwd=folder,
        env={
            "QDRANT__SERVICE__HOST": "127.0.0.1",
            "QDRANT__SERVICE__HTTP_PORT": PORT,
            "QDRANT__SERVICE__GRPC_PORT": str(int(PORT) + 1),
            "QDRANT__TELEMETRY_DISABLED": "true",
        },
    )
    try:
        until = time.monotonic() + 300
        while (found := state(name)).get("status") != "green":
            if run.poll() is not None or time.monotonic() > until:
                raise SystemExit("Qdrant did not take the snapshot.")
            time.sleep(1)
        if found["points_count"] < 1000 or not found["indexed_vectors_count"]:
            raise SystemExit(f"The vectors are not complete: {found['points_count']} scenes")
        print(f"{found['points_count']} scenes are ready")
    finally:
        run.terminate()
        run.wait(60)


if __name__ == "__main__":
    main()
