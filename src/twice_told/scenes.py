"""Split chapters into scenes. A model says where scenes start; our code does the cutting.

The model only ever returns paragraph numbers, so it cannot change the author's words.
"""

import hashlib
import json
import os
import sqlite3
import sys
import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass
from functools import cache
from math import ceil
from threading import Lock

from twice_told.clean import DB_PATH, SCENE_BREAK
from twice_told.download import ROOT, in_order, load_books
from twice_told.prices import FLEX, dollars as dollars_of

ANSWERS = ROOT / "data" / "scene_answers"  # every answer is kept, so we never pay twice
MIN_WORDS, MAX_WORDS = 150, 1000
MAX_ASK = 16_000  # words in one question; a longer chapter is asked about in parts

MODEL = "gemini-3.8-flash"  # chosen by comparing three models on The Great Gatsby
MAX_DOLLARS = 7  # stop asking if the run costs more than this
AT_ONCE = 24
MAX_FAILURES = 5
RETRY_WAITS = (5, 20, 60)  # seconds
# Half-price requests can take 15 minutes, and are turned away when Google is busy.
FLEX_TIMEOUT = 900
FLEX_HEADERS = {
    "X-Vertex-AI-LLM-Request-Type": "shared",
    "X-Vertex-AI-LLM-Shared-Request-Type": "flex",
}
FLEX_WAITS = (10, 30, 120, 300, 600)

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


CLIENT_LOCK = Lock()


def gemini():
    # Without the lock, threads starting together each make a client, and the spare
    # ones close the connection that the others are using.
    with CLIENT_LOCK:
        return make_client()


@cache
def make_client():
    from google import genai

    # Reads GEMINI_API_KEY, or the GOOGLE_CLOUD_* settings to pay through Google Cloud.
    return genai.Client()


def ask_gemini(text: str, model: str) -> dict:
    answer, facts = ask_flex(text, model, PROMPT, SCHEMA)
    return {"scenes": answer["scenes"]} | facts


class Blocked(Exception):
    """The filter of the model's maker refused to read the text or to answer."""


def ask_flex(text: str, model: str, prompt: str, schema: dict) -> tuple[dict, dict]:
    """Ask for half the price, and wait longer. Gives the answer, and its tokens and price level.

    This uses `generate_content`, because `interactions` ignored Flex on Google Cloud and took the
    full price (tried on 22 December 2026).
    """
    from google.genai import types

    reply = gemini().models.generate_content(
        model=model,
        contents=text,
        config=types.GenerateContentConfig(
            system_instruction=prompt,
            response_mime_type="application/json",
            response_json_schema=schema,
            thinking_config=types.ThinkingConfig(thinking_level="low"),
            http_options=types.HttpOptions(headers=FLEX_HEADERS, timeout=FLEX_TIMEOUT * 1000),
        ),
    )
    refused = reply.prompt_feedback and reply.prompt_feedback.block_reason
    finish = reply.candidates[0].finish_reason if reply.candidates else None
    if refused or finish in ("SAFETY", "PROHIBITED_CONTENT"):
        raise Blocked(f"{model} refused the text ({refused or finish})")
    if finish != "STOP" or not reply.text:
        raise ValueError(f"{model} gave no answer (finish: {finish})")
    usage = reply.usage_metadata
    return json.loads(reply.text), {
        "tokens_in": usage.prompt_token_count or 0,
        # Thinking is billed as output.
        "tokens_out": (usage.candidates_token_count or 0) + (usage.thoughts_token_count or 0),
        # What Google really used, which decides the price.
        "tier": FLEX if usage.traffic_type == "ON_DEMAND_FLEX" else "standard",
    }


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
    question = json.dumps([model, PROMPT, SCHEMA, text])
    saved = ANSWERS / model / f"{hashlib.sha256(question.encode()).hexdigest()[:20]}.json"
    new = not saved.exists()
    if not new:
        reply = json.loads(saved.read_text(encoding="utf-8"))
    else:
        reply = ask(text, model)
        check(reply, len(paragraphs))  # a wrong answer must not be saved
        saved.parent.mkdir(parents=True, exist_ok=True)
        saved.write_text(json.dumps(reply, ensure_ascii=False), encoding="utf-8")
    starts = {s["start"]: s["change"] for s in reply["scenes"]}
    paid = dollars_of(reply, model) if new else 0.0
    return Answer(dict(sorted(starts.items())), reply["tokens_in"], reply["tokens_out"], paid)


def check(reply: dict, paragraphs: int) -> None:
    starts = [s["start"] for s in reply["scenes"]]
    if not starts:
        raise ValueError("no scenes in the answer")
    if wrong := [n for n in starts if not 1 <= n <= paragraphs]:
        raise ValueError(f"the answer names paragraphs that don't exist: {wrong}")


def with_retries[T](ask: Callable[[], T], waits: tuple[int, ...] | None = None) -> T:
    """Try again after a busy server or a wrong answer, but not after a refusal."""
    for wait in (*(RETRY_WAITS if waits is None else waits), None):
        try:
            return ask()
        except Exception as e:
            # `interactions` calls it status_code, and `generate_content` calls it code.
            status = getattr(e, "status_code", None) or getattr(e, "code", None)
            refused = isinstance(e, Blocked) or (
                isinstance(status, int) and status < 500 and status not in (408, 429)
            )
            if refused or wait is None:
                raise
            time.sleep(wait)


def blocked(e: BaseException) -> bool:
    """True if the filter of the model's maker refuses to read the text."""
    # The search on the website uses `interactions`, which reports it as an error 400.
    codes = ("'code': 'safety'", "'code': 'prohibited_content'")
    return isinstance(e, Blocked) or (
        getattr(e, "status_code", None) == 400 and any(code in str(e) for code in codes)
    )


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
    db = sqlite3.connect(DB_PATH)
    query = "SELECT heading, text FROM chapters WHERE book_id = ? ORDER BY position"
    chapters = [(heading, text.split("\n\n")) for heading, text in db.execute(query, (book_id,))]
    db.close()
    return chapters


def find_all(
    chapters: dict, ask: Callable[[str, str], dict] = ask_gemini
) -> tuple[dict, dict, float]:
    """Answers and failures for every chapter, and what the new answers cost."""
    answers, failures, dollars = {}, {}, 0.0
    with ThreadPoolExecutor(AT_ONCE) as pool:
        jobs = {
            pool.submit(with_retries, lambda p=paragraphs: find_starts(p, MODEL, ask), FLEX_WAITS): key
            for key, paragraphs in chapters.items()
        }
        for job in as_completed(jobs):
            key = jobs[job]
            e = job.exception()
            if e and blocked(e):
                # Cut this chapter only at the author's own breaks and by length.
                print(f"chapter {key} is blocked by the safety filter, so no model cut it", flush=True)
                answers[key] = Answer({1: "start of the chapter"}, 0, 0)
            elif e:
                failures[key] = f"{type(e).__name__}: {str(e)[:200]}"
            else:
                answers[key] = job.result()
                dollars += answers[key].dollars
                if len(answers) % 100 == 0:
                    print(f"{len(answers)}/{len(chapters)} chapters, ${dollars:.2f}", flush=True)
            if dollars > MAX_DOLLARS or len(failures) >= MAX_FAILURES:
                pool.shutdown(wait=False, cancel_futures=True)
                break  # cancelled jobs never complete, so waiting for them would hang
    return answers, failures, dollars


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
    db = sqlite3.connect(DB_PATH)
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
    print(f"{save(db, chapters, answers):,} scenes saved")
    db.close()


if __name__ == "__main__":
    main()
