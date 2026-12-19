"""Measure the search with stories whose right scene we know, using exact search."""

import json
import sys

import numpy as np

from twice_told.embed import MODEL, VECTORS, embed, load_vectors, normalize, version
from twice_told.make_eval import STORIES

KS = (1, 10, 30)
DIMENSIONS = (3072, 1536, 768, 256)


def find_ranks(queries: np.ndarray, scenes: np.ndarray, right: np.ndarray) -> np.ndarray:
    """The place of the right scene for every query, where 1 is the best.

    All vectors have length 1, so the dot product is the cosine similarity.
    """
    scores = queries @ scenes.T
    right_scores = scores[np.arange(len(queries)), right]
    return (scores > right_scores[:, None]).sum(axis=1) + 1


def recall(ranks: np.ndarray, k: int) -> float:
    """How often the right scene is among the first k."""
    return float((ranks <= k).mean())


def mrr(ranks: np.ndarray) -> float:
    """1 if the right scene is always first, 0.5 if it is always second, and so on."""
    return float((1 / ranks).mean())


def shorten(vectors: np.ndarray, dimensions: int) -> np.ndarray:
    """Keep the first numbers only. The model puts the most important ones there."""
    return normalize(vectors[:, :dimensions])


def load_queries(
    stories: list[dict], language: str, model: str = MODEL, name: str = "queries"
) -> np.ndarray:
    """Vectors of the stories, saved because asking again would give the same answer.

    Every set of stories needs its own `name`.
    """
    path = VECTORS / f"{version(model)}-{name}-{language}.npy"
    texts = [s[f"story_{language}"] for s in stories]
    if not path.exists():
        np.save(path, embed(texts, "query", model))
    return np.load(path)


def report(stories, ids, scenes, queries: dict[str, np.ndarray], dimensions) -> None:
    """Print one line per language and vector length. `queries` has the stories' vectors."""
    right = np.searchsorted(ids, [s["passage_id"] for s in stories])
    if not np.array_equal(ids[right], [s["passage_id"] for s in stories]):
        raise ValueError("The scenes were rebuilt after the stories were written")
    print(f"{len(stories)} stories, {len(ids):,} scenes")
    print("language  dims   " + "".join(f"recall@{k:<5}" for k in KS) + "MRR    median place")
    for language, vectors in queries.items():
        for d in dimensions:
            ranks = find_ranks(shorten(vectors, d), shorten(scenes, d), right)
            found = "".join(f"{recall(ranks, k):<12.2f}" for k in KS)
            print(f"{language:<9} {d:<6} {found}{mrr(ranks):.3f}  {np.median(ranks):.0f}")


def main() -> None:
    stories = json.loads(STORIES.read_text(encoding="utf-8"))
    model = sys.argv[1] if len(sys.argv) > 1 else MODEL
    ids, scenes = load_vectors(model)
    queries = {language: load_queries(stories, language, model) for language in ("en", "fa")}
    report(stories, ids, scenes, queries, DIMENSIONS)


if __name__ == "__main__":
    main()
