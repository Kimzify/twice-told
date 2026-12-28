"""Turn texts into vectors with a Gemini embedding model. Every vector has length 1.

Run with another model's name to embed all scenes with that one:
    python -m twice_told.embed gemini-embedding-001
That older model needs a named region, such as GOOGLE_CLOUD_LOCATION=europe-west4, and reads
only the first 2,048 tokens of a scene.
"""

import hashlib
import sys
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from pathlib import Path

import numpy as np

from twice_told.gemini import gemini, short_code, with_retries
from twice_told.library import ROOT, open_db

VECTORS = ROOT / "data" / "vectors"
MODEL = "gemini-embedding-2"
PART = 256
AT_ONCE = 16

# How each model is told what is a story (query) and what is a scene (document).
# Leaving this out gives no error, only worse results. These words were chosen by comparing
# several versions, see trial/embedding-instructions.md.
IGNORE = "names, places, objects, time period and writing style do not matter"
PREFIX = {
    "query": "task: find the scene from a novel where someone goes through the same human "
    f"experience; {IGNORE} | query: ",
    "document": "title: the human experience: what happens between the people, what they feel "
    f"and how it ends; {IGNORE} | text: ",
}
TASK_TYPE = {"query": "RETRIEVAL_QUERY", "document": "RETRIEVAL_DOCUMENT"}  # only for 001


def version(model: str = MODEL) -> str:
    """The model and a short code for its instructions, used to name everything we save.

    Vectors made with other instructions can't be compared, so they must not share a name.
    """
    if model == "gemini-embedding-001":
        return model
    code = hashlib.sha256((PREFIX["query"] + PREFIX["document"]).encode()).hexdigest()[:6]
    return f"{model}-{code}"


def request(text: str, kind: str, model: str) -> dict:
    if model == "gemini-embedding-001":
        return {"model": model, "contents": text, "config": {"task_type": TASK_TYPE[kind]}}
    return {"model": model, "contents": PREFIX[kind] + text}


def embed(texts: list[str], kind: str, model: str = MODEL) -> np.ndarray:
    """One row per text. `kind` is "query" for a story and "document" for a scene."""

    # One text per request: several texts in one request can be merged into a single vector.
    def one(text: str) -> list[float]:
        reply = gemini().models.embed_content(**request(text, kind, model))
        return reply.embeddings[0].values

    with ThreadPoolExecutor(AT_ONCE) as pool:
        vectors = pool.map(lambda text: with_retries(lambda: one(text)), texts)
        return normalize(np.array(list(vectors)))


def normalize(vectors: np.ndarray) -> np.ndarray:
    """Scale every row to length 1, so a dot product is the cosine similarity."""
    return (vectors / np.linalg.norm(vectors, axis=1, keepdims=True)).astype(np.float32)


def shorten(vectors: np.ndarray, dimensions: int) -> np.ndarray:
    """Keep the first numbers only. The model puts the most important ones there."""
    return normalize(vectors[:, :dimensions])


def load_passages() -> tuple[list[int], list[str]]:
    with open_db() as db:
        rows = db.execute("SELECT id, text FROM passages ORDER BY id").fetchall()
    return [i for i, _ in rows], [text for _, text in rows]


def load_vectors(model: str = MODEL) -> tuple[np.ndarray, np.ndarray]:
    saved = np.load(VECTORS / f"{version(model)}.npz")
    return saved["ids"], saved["vectors"]


def embed_saved(
    ids: list[int], texts: list[str], path: Path, embed: Callable = embed
) -> None:
    """Embed scenes or cards and save them with their ids. Only new texts are sent.

    Every vector is saved under a code of its text, never under its place in the list, which
    changes when books are added.
    """
    keys = [short_code(text) for text in texts]
    known = {}
    if path.exists():
        saved = np.load(path)
        if "keys" in saved.files:
            known = dict(zip(saved["keys"].tolist(), saved["vectors"], strict=True))
    new = {k: t for k, t in zip(keys, texts, strict=True) if k not in known}
    print(f"{len(texts)} texts, {len(new)} new", flush=True)
    # Save in parts, so a stopped run goes on where it was. Similar lengths go together.
    parts = VECTORS / "parts" / path.stem
    parts.mkdir(parents=True, exist_ok=True)
    order = sorted(new, key=lambda k: (len(new[k]), k))
    for start in range(0, len(order), PART):
        chunk = order[start : start + PART]
        part = parts / f"{short_code(''.join(chunk))}.npy"
        if not part.exists():
            np.save(part, embed([new[k] for k in chunk], "document"))
            print(f"{start + len(chunk)}/{len(order)} embedded", flush=True)
        known |= zip(chunk, np.load(part), strict=True)
    unfinished = path.with_suffix(".new.npz")  # a stopped save must not damage the old file
    np.savez(
        unfinished, ids=np.array(ids), keys=np.array(keys), vectors=np.array([known[k] for k in keys])
    )
    unfinished.replace(path)


def main() -> None:
    model = sys.argv[1] if len(sys.argv) > 1 else MODEL
    ids, texts = load_passages()
    embed_saved(ids, texts, VECTORS / f"{version(model)}.npz", partial(embed, model=model))


if __name__ == "__main__":
    main()
