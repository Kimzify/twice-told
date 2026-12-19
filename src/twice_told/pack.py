"""Collect what the website needs, and nothing else, in .deploy/ for Google Cloud.

    uv run python -m twice_told.pack

Qdrant must be running. The folder is made from a list of what goes in, so private files (stories,
settings, notes) can't slip in by accident. See deploy/DEPLOY.md for what comes next.
"""

import shutil
import sqlite3
import urllib.request
from contextlib import closing
from pathlib import Path

from twice_told.clean import DB_PATH
from twice_told.download import ROOT
from twice_told.store import COLLECTION, URL, qdrant

OUT = ROOT / ".deploy"
SKIP = shutil.ignore_patterns(".DS_Store", "__pycache__")


def copy_books(source: Path, target: Path) -> None:
    """The library without the full chapters: the site shows scenes, and the chapters double the size."""
    with closing(sqlite3.connect(source)) as db:
        db.execute("VACUUM INTO ?", (str(target),))
    with closing(sqlite3.connect(target, isolation_level=None)) as db:
        db.execute("UPDATE chapters SET text = ''")
        db.execute("VACUUM")


def copy_vectors(target: Path) -> None:
    """A snapshot is Qdrant's own way to move a collection to another computer."""
    client = qdrant()
    made = client.create_snapshot(COLLECTION, wait=True)
    try:
        address = f"{URL}/collections/{COLLECTION}/snapshots/{made.name}"
        with urllib.request.urlopen(address) as reply, target.open("wb") as file:
            shutil.copyfileobj(reply, file)
    finally:
        client.delete_snapshot(COLLECTION, made.name)


def main() -> None:
    if OUT.exists():
        shutil.rmtree(OUT)  # only ever made by this program
    for folder in ("src", "design/app"):
        shutil.copytree(ROOT / folder, OUT / folder, ignore=SKIP)
    for file in ("pyproject.toml", "uv.lock"):
        shutil.copy(ROOT / file, OUT)
    for file in ("Dockerfile", "start.sh", "restore.py"):
        shutil.copy(ROOT / "deploy" / file, OUT)
    (OUT / "collection.txt").write_text(COLLECTION)
    # Everything here is meant to go up. Without this file, gcloud follows the rules of git.
    (OUT / ".gcloudignore").write_text("# nothing to leave out\n")
    (OUT / "data").mkdir()
    copy_books(DB_PATH, OUT / "data" / DB_PATH.name)
    copy_vectors(OUT / "library.snapshot")
    files = [f for f in OUT.rglob("*") if f.is_file()]
    print(f"{OUT}: {len(files)} files, {sum(f.stat().st_size for f in files) / 1e6:.0f} MB")


if __name__ == "__main__":
    main()
