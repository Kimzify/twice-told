"""Compare rerankers on stories whose right scene we know.

    python -m twice_told.evaluate_rerank [file with stories] [model:scenes to read[:text]] ...

":text" searches by the text of the scenes only, as before there were cards.
Without arguments: the first test stories, both models, 30 scenes, text only.
"""

import hashlib
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict
from pathlib import Path

import numpy as np

from twice_told.download import ROOT
from twice_told.evaluate import load_queries, mrr, recall, shorten
from twice_told.make_eval import STORIES
from twice_told.rerank import GOOD, PROMPT, SCHEMA, SHOWN, Reply, ask_gemini, pick, rerank
from twice_told.scenes import with_retries
from twice_told.search import find
from twice_told.store import DIMENSIONS

ANSWERS = ROOT / "data" / "rerank_answers"  # test stories only, so we never pay twice
MODELS = {"gemini-3.8-flash": (0.75, 3.75), "gemini-3.5-flash-lite": (0.30, 2.50)}  # $ per 1M
LANGUAGES = ("en", "fa")
DEFAULT = ("gemini-3.8-flash:30:text", "gemini-3.5-flash-lite:30:text")
AT_ONCE = 16
MISSING = 10**6  # the place of a scene that is not in the list


def ask_saved(text: str, model: str) -> Reply:
    key = hashlib.sha256(json.dumps([model, PROMPT, SCHEMA, text]).encode()).hexdigest()[:20]
    saved = ANSWERS / model / f"{key}.json"
    if not saved.exists():
        reply = ask_gemini(text, model)
        saved.parent.mkdir(parents=True, exist_ok=True)
        saved.write_text(json.dumps(asdict(reply), ensure_ascii=False), encoding="utf-8")
    return Reply(**json.loads(saved.read_text(encoding="utf-8")))


def dollars(reply: Reply, model: str) -> float:
    per_in, per_out = MODELS[model]
    return (reply.tokens_in * per_in + reply.tokens_out * per_out) / 1e6


def place(scenes: list[dict], right: int) -> int:
    return next((n for n, s in enumerate(scenes, 1) if s["id"] == right), MISSING)


def one_per_book(scenes: list[dict]) -> list[dict]:
    """The search alone has no grades, so it can only follow the rule about books."""
    first: dict[int, dict] = {}
    for scene in scenes:
        first.setdefault(scene["book_id"], scene)
    return list(first.values())


def difference(a: np.ndarray, b: np.ndarray) -> str:
    """How much higher the MRR of a is. A story's two languages are drawn together."""
    each = (1 / a - 1 / b).reshape(len(LANGUAGES), -1).mean(axis=0)
    draws = np.random.default_rng(0).choice(each, (10_000, len(each))).mean(axis=1)
    low, high = np.percentile(draws, [2.5, 97.5])
    return f"{each.mean():+.3f}, 95% range {low:+.3f} to {high:+.3f}"


def main() -> None:
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else STORIES
    setups = {s: s.removesuffix(":text").split(":") for s in sys.argv[2:] or DEFAULT}
    stories = json.loads(path.read_text(encoding="utf-8"))
    name = "queries" if path.name == STORIES.name else f"queries-{path.stem}"
    found = {}  # (language, story, scenes) for every story, by the way of searching
    for by in ("text", "both"):
        found[by] = [
            (language, story, find(vector, 30, cards=by == "both"))
            for language in LANGUAGES
            for story, vector in zip(
                stories, shorten(load_queries(stories, language, name=name), DIMENSIONS)
            )
        ]
    cases = found["both"]
    language_of = np.array([language for language, _, _ in cases])
    right = [story["passage_id"] for _, story, _ in cases]

    def show(name: str, ranks: np.ndarray, shown: np.ndarray) -> None:
        for language in LANGUAGES:
            mine = language_of == language
            r = ranks[mine]
            print(
                f"{name:<27}{language}  first {recall(r, 1):.2f}  top 3 {recall(r, 3):.2f}  "
                f"top 10 {recall(r, 10):.2f}  MRR {mrr(r):.3f}  shown {shown[mine].mean():.2f}"
            )

    print('"shown": the right scene is among the 3 that a person would see')
    ranks = {}
    for by, cases_by in found.items():
        ranks[by] = np.array([place(c[2], r) for c, r in zip(cases_by, right)])
        seen = [place(one_per_book(c[2])[:SHOWN], r) < MISSING for c, r in zip(cases_by, right)]
        show(f"search only, {by}", ranks[by], np.array(seen))

    with ThreadPoolExecutor(AT_ONCE) as pool:
        jobs = {
            setup: [
                pool.submit(
                    with_retries,
                    lambda c=c, m=model, n=int(n): rerank(
                        c[1][f"story_{c[0]}"], c[2][:n], m, ask_saved
                    ),
                )
                for c in found["text" if setup.endswith(":text") else "both"]
            ]
            for setup, (model, n) in setups.items()
        }
    for name, asked in jobs.items():
        model = setups[name][0]
        by = "text" if name.endswith(":text") else "both"
        results = [job.result() for job in asked]
        ranks[name] = np.array([place(scenes, r) for (scenes, _), r in zip(results, right)])
        shown = [place(pick(scenes), r) < MISSING for (scenes, _), r in zip(results, right)]
        show(name, ranks[name], np.array(shown))
        grades = [
            next((s.get("grade") for s in scenes if s["id"] == r), None)
            for (scenes, _), r in zip(results, right)
        ]
        replies = [reply for _, reply in results]
        seconds = np.array([reply.seconds for reply in replies])
        cost = sum(dollars(reply, model) for reply in replies)
        print(f"  grades of the right scene: { {g: grades.count(g) for g in (3, 2, 1, 0, None)} }")
        print(f"  nothing shown: {sum(not pick(s) for s, _ in results)} of {len(cases)}")
        print(
            f"  seconds: median {np.median(seconds):.1f}, slowest {seconds.max():.1f}; "
            f"${cost / len(cases):.4f} per search, ${cost:.2f} for this test"
        )
        print(f"  MRR against search only: {difference(ranks[name], ranks[by])}")
    if len(setups) == 2:
        a, b = setups
        print(f"MRR of {a} minus {b}: {difference(ranks[a], ranks[b])}")


if __name__ == "__main__":
    main()
