"""Compare rerankers on stories whose right scene we know.

    python -m twice_told.evaluate_rerank [file with stories] [model:scenes to read[:text]] ...

":text" searches by the text of the scenes only, as before there were cards.
Without arguments: the first test stories, both models, 30 scenes, text only.
"""

import json
import sys
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np

from twice_told.embed import shorten
from twice_told.evaluate import load_queries, mrr, recall
from twice_told.gemini import answer_file, keep_answer, read_answer, with_retries
from twice_told.library import ROOT
from twice_told.make_eval import STORIES
from twice_told.prices import PRICES
from twice_told.rerank import PROMPT, SCHEMA, SHOWN, Reply, ask_gemini, pick, rerank
from twice_told.search import find
from twice_told.store import DIMENSIONS

ANSWERS = ROOT / "data" / "rerank_answers"  # test stories only, so we never pay twice
LANGUAGES = ("en", "fa")
DEFAULT = ("gemini-3.8-flash:30:text", "gemini-3.5-flash-lite:30:text")
AT_ONCE = 16
MISSING = 10**6  # the place of a scene that is not in the list


@dataclass
class Case:
    """One story in one language, with the scenes that a way of searching found for it."""

    language: str
    story: str
    right: int  # the scene it was written from
    found: list[dict]


@dataclass
class Setup:
    """What to compare, from its name on the command line, such as "gemini-3.8-flash:20:text"."""

    name: str

    @property
    def model(self) -> str:
        return self.name.split(":")[0]

    @property
    def scenes(self) -> int:
        return int(self.name.split(":")[1])

    @property
    def by(self) -> str:
        return "text" if self.name.endswith(":text") else "both"


def ask_saved(text: str, model: str) -> Reply:
    saved = answer_file(ANSWERS, model, PROMPT, SCHEMA, text)
    if not saved.exists():
        keep_answer(saved, asdict(ask_gemini(text, model)))
    return Reply(**read_answer(saved))


def dollars(reply: Reply, model: str) -> float:
    per_in, per_out = PRICES[model]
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


def search_all(stories: list[dict], queries: str, by: str) -> list[Case]:
    """`by` is "text" for the text of the scenes only, or "both" for the cards too."""
    return [
        Case(language, story[f"story_{language}"], story["passage_id"], find(vector, 30, cards=by == "both"))
        for language in LANGUAGES
        for story, vector in zip(
            stories, shorten(load_queries(stories, language, name=queries), DIMENSIONS), strict=True
        )
    ]


def rerank_all(setups: list[Setup], cases: dict[str, list[Case]]) -> dict[str, list[tuple[list[dict], Reply]]]:
    """The answer of every setup to every story."""

    def one(setup: Setup, case: Case) -> tuple[list[dict], Reply]:
        return with_retries(lambda: rerank(case.story, case.found[: setup.scenes], setup.model, ask_saved))

    with ThreadPoolExecutor(AT_ONCE) as pool:
        jobs = {s.name: [pool.submit(one, s, case) for case in cases[s.by]] for s in setups}
    return {name: [job.result() for job in asked] for name, asked in jobs.items()}


def show(name: str, cases: list[Case], ranks: np.ndarray, shown: list[bool]) -> None:
    """One line for each language."""
    for language in LANGUAGES:
        mine = np.array([case.language == language for case in cases])
        r = ranks[mine]
        print(
            f"{name:<27}{language}  first {recall(r, 1):.2f}  top 3 {recall(r, 3):.2f}  "
            f"top 10 {recall(r, 10):.2f}  MRR {mrr(r):.3f}  shown {np.array(shown)[mine].mean():.2f}"
        )


def show_details(model: str, cases: list[Case], results: list[tuple[list[dict], Reply]]) -> None:
    """The grades, the time and the price of one setup."""
    grades = [
        next((s.get("grade") for s in scenes if s["id"] == case.right), None)
        for (scenes, _), case in zip(results, cases, strict=True)
    ]
    seconds = np.array([reply.seconds for _, reply in results])
    cost = sum(dollars(reply, model) for _, reply in results)
    print(f"  grades of the right scene: { {g: grades.count(g) for g in (3, 2, 1, 0, None)} }")
    print(f"  nothing shown: {sum(not pick(scenes) for scenes, _ in results)} of {len(cases)}")
    print(
        f"  seconds: median {np.median(seconds):.1f}, slowest {seconds.max():.1f}; "
        f"${cost / len(cases):.4f} per search, ${cost:.2f} for this test"
    )


def main() -> None:
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else STORIES
    setups = [Setup(name) for name in sys.argv[2:] or DEFAULT]
    stories = json.loads(path.read_text(encoding="utf-8"))
    queries = "queries" if path.name == STORIES.name else f"queries-{path.stem}"
    cases = {by: search_all(stories, queries, by) for by in ("text", "both")}

    print('"shown": the right scene is among the 3 that a person would see')
    ranks = {}
    for by, found in cases.items():
        ranks[by] = np.array([place(case.found, case.right) for case in found])
        shown = [place(one_per_book(case.found)[:SHOWN], case.right) < MISSING for case in found]
        show(f"search only, {by}", found, ranks[by], shown)

    results = rerank_all(setups, cases)
    for setup in setups:
        found, answers = cases[setup.by], results[setup.name]
        pairs = list(zip(answers, found, strict=True))
        ranks[setup.name] = np.array([place(scenes, case.right) for (scenes, _), case in pairs])
        shown = [place(pick(scenes), case.right) < MISSING for (scenes, _), case in pairs]
        show(setup.name, found, ranks[setup.name], shown)
        show_details(setup.model, found, answers)
        print(f"  MRR against search only: {difference(ranks[setup.name], ranks[setup.by])}")
    if len(setups) == 2:
        a, b = (setup.name for setup in setups)
        print(f"MRR of {a} minus {b}: {difference(ranks[a], ranks[b])}")


if __name__ == "__main__":
    main()
