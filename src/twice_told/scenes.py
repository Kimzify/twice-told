"""Split chapters into scenes. A model says where scenes start; our code does the cutting.

The model only ever returns paragraph numbers, so it cannot change the author's words.
"""

import os
import sqlite3
import sys
from collections.abc import Callable
from dataclasses import dataclass
from math import ceil

from twice_told.clean import SCENE_BREAK
from twice_told.gemini import answer_file, ask_all, ask_flex, keep_answer, read_answer
from twice_told.library import ROOT, in_order, load_books, open_db
from twice_told.prices import dollars as dollars_of

ANSWERS = ROOT / "data" / "scene_answers"  # every answer is kept, so we never pay twice
MIN_WORDS, MAX_WORDS = 150, 1000
MAX_ASK = 16_000  # words in one question; a longer chapter is asked about in parts

MODEL = "gemini-3.8-flash"  # chosen by comparing three models on The Great Gatsby
MAX_DOLLARS = 7  # stop asking if the run costs more than this
AT_ONCE = 24
MAX_FAILURES = 5

SCHEMA_SQL = """
DROP TABLE IF EXISTS passages;
CREATE TABLE passages (
    id INTEGER PRIMARY KEY,
    book_id INTEGER NOT NULL REFERENCES books(id),
    chapter INTEGER NOT NULL,   -- chapters.position
    position INTEGER NOT NULL,  -- 1, 2, 3... within the chapter
    words INTEGER NOT NULL,
    text TEXT NOT NULL,
    UNIQUE (book_id, chapter, position)
);
"""

PROMPT = """\
You split a chapter of a novel into scenes. Every paragraph is numbered, like [12].

A new scene starts where the place changes, time jumps, or the people or the main event change \
so much that a reader would feel "now something else is happening". A change of topic inside one \
conversation is not a new scene. A long passage of reflection or background is a scene of its own.

Most scenes are between 200 and 1000 words. Follow the story, not the length.

For each scene give the number of its first paragraph and, in at most 12 words, what changed. \
The first scene starts at paragraph 1. Cover the whole chapter to its end."""

SCHEMA = {
    "type": "object",
    "properties": {
        "scenes": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"start": {"type": "integer"}, "change": {"type": "string"}},
                "required": ["start", "change"],
            },
        }
    },
    "required": ["scenes"],
}


@dataclass
class Answer:
    starts: dict[int, str]  # first paragraph of each scene -> what changed there
    tokens_in: int
    tokens_out: int
    dollars: float = 0.0  # paid now; nothing for a saved answer


def number(paragraphs: list[str]) -> str:
    """The chapter as the model sees it."""
    return "\n\n".join(f"[{n}] {p}" for n, p in enumerate(paragraphs, 1))


def ask_gemini(text: str, model: str) -> dict:
    answer, facts = ask_flex(text, model, PROMPT, SCHEMA)
    return {"scenes": answer["scenes"]} | facts


def find_starts(
    paragraphs: list[str], model: str, ask: Callable[[str, str], dict] = ask_gemini
) -> Answer:
    """Where scenes start in a chapter of any length.

    The last scene of a part may go on after it, so the next part begins with that scene.
    """
    found, begin = Answer({}, 0, 0), 0
    while True:
        end, size = begin, 0
        while end < len(paragraphs) and (end == begin or size + words([paragraphs[end]]) <= MAX_ASK):
            size += words([paragraphs[end]])
            end += 1
        part = find_in_part(paragraphs[begin:end], model, ask)
        starts = {begin + n: change for n, change in part.starts.items()}
        found.tokens_in += part.tokens_in
        found.tokens_out += part.tokens_out
        found.dollars += part.dollars
        last = max(starts)
        if end < len(paragraphs) and last > begin + 1:
            del starts[last]
            end = last - 1
        found.starts |= starts
        if end == len(paragraphs):
            return found
        begin = end


def find_in_part(paragraphs: list[str], model: str, ask: Callable[[str, str], dict]) -> Answer:
    """Where scenes start, from the saved answer if this exact question was asked before."""
    text = number(paragraphs)
    saved = answer_file(ANSWERS, model, PROMPT, SCHEMA, text)
    new = not saved.exists()
    if new:
        reply = ask(text, model)
        check(reply, len(paragraphs))  # a wrong answer must not be saved
        keep_answer(saved, reply)
    else:
        reply = read_answer(saved)
    starts = {s["start"]: s["change"] for s in reply["scenes"]}
    paid = dollars_of(reply, model) if new else 0.0
    return Answer(dict(sorted(starts.items())), reply["tokens_in"], reply["tokens_out"], paid)


def check(reply: dict, paragraphs: int) -> None:
    starts = [s["start"] for s in reply["scenes"]]
    if not starts:
        raise ValueError("no scenes in the answer")
    if wrong := [n for n in starts if not 1 <= n <= paragraphs]:
        raise ValueError(f"the answer names paragraphs that don't exist: {wrong}")


def cut(paragraphs: list[str], starts: set[int]) -> list[list[str]]:
    """Cut at the given paragraphs and at the author's own breaks, then even out the sizes."""
    scenes: list[list[str]] = [[]]
    for n, p in enumerate(paragraphs, 1):
        if scenes[-1] and (n in starts or p == SCENE_BREAK):
            scenes.append([])
        if p != SCENE_BREAK:
            scenes[-1].append(p)
    scenes = [s for s in scenes if s]

    # A tiny scene joins its shorter neighbour.
    while len(scenes) > 1 and min(map(words, scenes)) < MIN_WORDS:
        i = min(range(len(scenes)), key=lambda i: words(scenes[i]))
        neighbours = [j for j in (i - 1, i + 1) if 0 <= j < len(scenes)]
        first = min(i, min(neighbours, key=lambda j: words(scenes[j])))
        scenes[first : first + 2] = [scenes[first] + scenes[first + 1]]
    return [piece for s in scenes for piece in split_evenly(s)]


def split_evenly(scene: list[str]) -> list[list[str]]:
    """Split a scene that is too long into pieces of similar size, between paragraphs."""
    pieces = ceil(words(scene) / MAX_WORDS)
    # Not next to a giant paragraph, such as a long letter, if that leaves a tiny piece.
    places = [
        i for i in range(1, len(scene)) if min(words(scene[:i]), words(scene[i:])) >= MIN_WORDS
    ]
    if pieces < 2 or not places:
        return [scene]
    half = words(scene) * (pieces // 2) / pieces
    at = min(places, key=lambda i: abs(words(scene[:i]) - half))
    return split_evenly(scene[:at]) + split_evenly(scene[at:])


def words(paragraphs: list[str]) -> int:
    return sum(len(p.split()) for p in paragraphs)


def load_chapters(book_id: int) -> list[tuple[str, list[str]]]:
    query = "SELECT heading, text FROM chapters WHERE book_id = ? ORDER BY position"
    with open_db() as db:
        return [(heading, text.split("\n\n")) for heading, text in db.execute(query, (book_id,))]


def without_model(key: tuple[int, int]) -> Answer:
    """For a chapter that the model refuses to read: cut it only at the author's own breaks and by length."""
    print(f"chapter {key} is blocked by the safety filter, so no model cut it", flush=True)
    return Answer({1: "start of the chapter"}, 0, 0)


def find_all(chapters: dict, ask: Callable[[str, str], dict] = ask_gemini) -> tuple[dict, dict, float]:
    """Answers and failures for every chapter, and what the new answers cost."""
    return ask_all(
        {key: lambda p=paragraphs: find_starts(p, MODEL, ask) for key, paragraphs in chapters.items()},
        cost=lambda answer: answer.dollars,
        if_blocked=without_model,
        at_once=AT_ONCE,
        max_dollars=MAX_DOLLARS,
        max_failures=MAX_FAILURES,
        report=(100, "chapters"),
    )


def save(db: sqlite3.Connection, chapters: dict, answers: dict) -> int:
    rows = [
        (book_id, chapter, n, words(scene), "\n\n".join(scene))
        for (book_id, chapter), paragraphs in chapters.items()
        for n, scene in enumerate(cut(paragraphs, set(answers[book_id, chapter].starts)), 1)
    ]
    with db:
        db.executescript(SCHEMA_SQL)
        db.executemany(
            "INSERT INTO passages (book_id, chapter, position, words, text) VALUES (?, ?, ?, ?, ?)",
            rows,
        )
    return len(rows)


def main() -> None:
    if not (os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_CLOUD_PROJECT")):
        sys.exit("No Gemini settings. Run with: uv run --env-file cloud.env ...")
    with open_db() as db:
        cleaned = {i for (i,) in db.execute("SELECT id FROM books")}
    book_ids = [i for i in in_order(load_books()) if i in cleaned]
    chapters = {
        (book_id, n): paragraphs
        for book_id in book_ids
        for n, (_, paragraphs) in enumerate(load_chapters(book_id), 1)
    }
    answers, failures, dollars = find_all(chapters)
    print(f"{len(answers)} of {len(chapters)} chapters answered, ${dollars:.2f} for new answers")
    for key, reason in failures.items():
        print(f"  failed {key}: {reason}")
    if len(answers) < len(chapters):
        sys.exit("Not finished, so the database is unchanged. Run again: answers so far are saved.")
    with open_db() as db:
        print(f"{save(db, chapters, answers):,} scenes saved")


if __name__ == "__main__":
    main()
