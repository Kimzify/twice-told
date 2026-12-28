"""Write test stories: modern personal stories that live through the same thing as a scene.

Each story has one known right answer, the scene it came from, so search models can be compared.
"""

import json
import random
from concurrent.futures import ThreadPoolExecutor

from twice_told.gemini import (
    ask_now,
    keep_answer,
    read_answer,
    short_code,
    with_retries,
)
from twice_told.library import ROOT, open_db
from twice_told.prices import PRICES
from twice_told.scenes import AT_ONCE, MODEL

ANSWERS = ROOT / "data" / "story_answers"  # kept, so a crash doesn't cost money twice
STORIES = ROOT / "eval" / "model_choice.json"
SEED = 20
WANTED = 30
PER_BOOK = 2
PER_SAMPLE = 4  # scenes to try from each book, because not every scene is usable

PROMPT = """\
You will read a scene from a classic novel. First decide if something happens in it that a person \
today could also live through: an event between people, or a strong inner experience. Pure \
description, background or summary is not usable.

If it is usable, write that same human experience as a true story someone today might tell about \
their own life. Keep what happened between the people, what was at stake, how it felt and how it \
ended. Change everything on the surface: names, country, jobs, objects, places, weather, and who \
the people are to each other if the experience survives it. Someone who knows the novel must not \
recognise it from any detail, and no distinctive word from the scene may appear.

Write in the first person, 60 to 120 words, plainly, the way an ordinary person types it: no \
literary style, no moral at the end. Write it once in English and once in Persian. The Persian \
must read like everyday Iranian writing, not like a translation."""

SCHEMA = {
    "type": "object",
    "properties": {
        "usable": {"type": "boolean"},
        "experience": {"type": "string", "description": "The shared experience, in one sentence"},
        "story_en": {"type": "string"},
        "story_fa": {"type": "string"},
    },
    "required": ["usable", "experience", "story_en", "story_fa"],
}


def pick_candidates() -> list[tuple]:
    """Up to four random scenes from every book, in an order that visits all books before repeating."""
    with open_db() as db:
        rows = db.execute(
            "SELECT p.id, p.book_id, p.chapter, p.position, b.title, p.text "
            "FROM passages p JOIN books b ON b.id = p.book_id WHERE p.words >= 250 ORDER BY p.id"
        ).fetchall()
    rng = random.Random(SEED)
    by_book: dict[int, list] = {}
    for row in rows:
        by_book.setdefault(row[1], []).append(row)
    samples = [rng.sample(scenes, min(PER_SAMPLE, len(scenes))) for scenes in by_book.values()]
    rng.shuffle(samples)
    return [sample[i] for i in range(PER_SAMPLE) for sample in samples if i < len(sample)]


def write_story(row: tuple) -> dict:
    passage_id, book_id, chapter, position, title, text = row
    saved = ANSWERS / f"{short_code(MODEL + PROMPT + text)}.json"
    if saved.exists():
        return read_answer(saved)
    answer, tokens = ask_now(text, MODEL, PROMPT, SCHEMA, thinking="medium", timeout=180)
    story = answer | tokens | {
        "passage_id": passage_id,
        # Passage ids change if the scenes are rebuilt, so keep the place in the book too.
        "book_id": book_id,
        "chapter": chapter,
        "position": position,
        "title": title,
    }
    keep_answer(saved, story)
    return story


def main() -> None:
    if STORIES.exists():
        raise SystemExit(f"{STORIES} already exists. Delete it to write new stories.")
    with ThreadPoolExecutor(AT_ONCE) as pool:
        written = list(pool.map(lambda row: with_retries(lambda: write_story(row)), pick_candidates()))
    kept: list[dict] = []
    for story in written:
        from_this_book = sum(k["book_id"] == story["book_id"] for k in kept)
        if story["usable"] and from_this_book < PER_BOOK and len(kept) < WANTED:
            kept.append(story)
    per_in, per_out = PRICES[MODEL]
    dollars = sum(s["tokens_in"] * per_in + s["tokens_out"] * per_out for s in written) / 1e6
    usable = sum(s["usable"] for s in written)
    print(f"{usable} of {len(written)} scenes usable, {len(kept)} kept, ${dollars:.2f}")
    STORIES.parent.mkdir(exist_ok=True)
    # Project files hold no Persian letters, so Persian stories are saved as Unicode codes.
    STORIES.write_text(json.dumps(kept, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
