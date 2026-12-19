"""Measure local embedding models on the same stories as Gemini. For a strong computer.

Copy the project with data/twice_told.db and eval/model_choice.json, then run:
    uv run --group local python -m twice_told.local_models BAAI/bge-m3
    uv run --group local python -m twice_told.local_models Qwen/Qwen3-Embedding-0.6B
"""

import json
import sys

import numpy as np

from twice_told.embed import PART, VECTORS, load_passages, normalize
from twice_told.evaluate import report
from twice_told.make_eval import STORIES

BATCH = 32  # lower it if the computer runs out of memory

# What each model wants in front of a story. Neither wants anything in front of a scene.
QUERY_PREFIX = {
    "BAAI/bge-m3": "",
    "Qwen/Qwen3-Embedding-0.6B": "Instruct: Given a personal story, retrieve scenes from novels "
    "that show the same human experience\nQuery:",
}
# bge-m3 was not trained to be shortened.
DIMENSIONS = {"BAAI/bge-m3": (1024,), "Qwen/Qwen3-Embedding-0.6B": (1024, 512, 256)}


def load(name: str):
    from sentence_transformers import SentenceTransformer

    model = SentenceTransformer(name)  # picks the graphics card by itself
    return model if model.device.type == "cpu" else model.half()


def encode(model, texts: list[str]) -> np.ndarray:
    vectors = model.encode(texts, batch_size=BATCH, show_progress_bar=False)
    return normalize(vectors.astype(np.float32))


def embed_scenes(model, name: str, texts: list[str]) -> np.ndarray:
    """Saved in parts, so a stopped run goes on where it was."""
    parts = VECTORS / "parts" / name.split("/")[-1]
    parts.mkdir(parents=True, exist_ok=True)
    order = sorted(range(len(texts)), key=lambda i: len(texts[i]))  # similar lengths together
    done = []
    for start in range(0, len(order), PART):
        part = parts / f"{start}.npy"
        if not part.exists():
            np.save(part, encode(model, [texts[i] for i in order[start : start + PART]]))
            print(f"{min(start + PART, len(texts))}/{len(texts)}", flush=True)
        done.append(np.load(part))
    vectors = np.empty((len(texts), done[0].shape[1]), dtype=np.float32)
    vectors[order] = np.concatenate(done)
    return vectors


def main() -> None:
    if len(sys.argv) != 2 or sys.argv[1] not in QUERY_PREFIX:
        raise SystemExit(f"Name one model: {', '.join(QUERY_PREFIX)}")
    name = sys.argv[1]
    model = load(name)
    stories = json.loads(STORIES.read_text(encoding="utf-8"))
    ids, texts = load_passages()
    scenes = embed_scenes(model, name, texts)
    queries = {
        language: encode(model, [QUERY_PREFIX[name] + s[f"story_{language}"] for s in stories])
        for language in ("en", "fa")
    }
    report(stories, np.array(ids), scenes, queries, DIMENSIONS[name])


if __name__ == "__main__":
    main()
