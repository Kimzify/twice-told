"""Compare search by text, by card and by both on all test stories. Free.

Run it from the project folder: uv run python trial/compare_cards.py
"""

import json
from collections.abc import Callable
from pathlib import Path

import numpy as np

from twice_told.cards import load_card_vectors
from twice_told.embed import load_vectors, shorten
from twice_told.evaluate import load_queries, mrr, recall
from twice_told.store import DIMENSIONS, RRF_K

# The stories, and the name of their saved vectors.
SETS = {
    "Gemini": ("eval/model_choice.json", "queries"),
    "Claude long": ("eval/independent.json", "queries-independent"),
    "Claude short": ("eval/independent_short.json", "queries-independent_short"),
}
LANGUAGES = ("en", "fa")
KS = (1, 3, 10, 20, 30)


def places(scores: np.ndarray) -> np.ndarray:
    """The place of every scene for every story, where 1 is the best."""
    return (-scores).argsort(axis=1, kind="stable").argsort(axis=1) + 1


def card_scores(queries: np.ndarray, cards: np.ndarray, owners: np.ndarray, scenes: int) -> np.ndarray:
    """A card counts as close as its closest experience. Scenes without a card get the lowest score."""
    first_rows = np.flatnonzero(np.r_[True, owners[1:] != owners[:-1]])
    scores = np.full((len(queries), scenes), -1, dtype=np.float32)
    scores[:, owners[first_rows]] = np.maximum.reduceat(queries @ cards.T, first_rows, axis=1)
    return scores


def ranks_of(scores: np.ndarray, right: np.ndarray) -> np.ndarray:
    """The place of the right scene for every story."""
    right_scores = scores[np.arange(len(right)), right]
    return (scores > right_scores[:, None]).sum(axis=1) + 1


def difference(a: list[np.ndarray], b: list[np.ndarray], measure: Callable[[np.ndarray], np.ndarray]) -> str:
    """How much better a is than b. A story's two languages are drawn together."""
    each = np.mean([measure(x) - measure(y) for x, y in zip(a, b, strict=True)], axis=0)
    draws = np.random.default_rng(0).choice(each, (10_000, len(each))).mean(axis=1)
    low, high = np.percentile(draws, [2.5, 97.5])
    return f"{each.mean():+.3f} ({low:+.3f} to {high:+.3f})"


def main() -> None:
    ids, texts = load_vectors()
    card_ids, cards = load_card_vectors()
    texts, cards = shorten(texts, DIMENSIONS), shorten(cards, DIMENSIONS)
    owners = np.searchsorted(ids, card_ids)  # the row of the scene that each experience belongs to
    if not np.array_equal(ids[owners], card_ids):
        raise SystemExit("The cards and the scenes don't belong together")

    ranks = {}
    for name, (path, queries_name) in SETS.items():
        stories = json.loads(Path(path).read_text(encoding="utf-8"))
        right = np.searchsorted(ids, [s["passage_id"] for s in stories])
        for language in LANGUAGES:
            queries = shorten(load_queries(stories, language, name=queries_name), DIMENSIONS)
            by_text = queries @ texts.T
            by_card = card_scores(queries, cards, owners, len(ids))
            by_both = 1 / (RRF_K + places(by_text)) + 1 / (RRF_K + places(by_card))
            for way, scores in (("text", by_text), ("card", by_card), ("both", by_both)):
                r = ranks[name, language, way] = ranks_of(scores, right)
                found = "".join(f" @{k} {recall(r, k):.2f}" for k in KS)
                print(f"{name:13}{language} {way:5}{found}  MRR {mrr(r):.3f}  worst {sorted(map(int, r))[-5:]}")

    for name in SETS:
        for way in ("card", "both"):
            a, b = ([ranks[name, language, w] for language in LANGUAGES] for w in (way, "text"))
            by_mrr = difference(a, b, lambda r: 1 / r)
            by_recall = difference(a, b, lambda r: (r <= 20).astype(float))
            print(f"{name} {way} minus text: MRR {by_mrr} | recall@20 {by_recall}")


if __name__ == "__main__":
    main()
