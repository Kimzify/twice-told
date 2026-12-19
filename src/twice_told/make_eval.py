"""Write test stories: modern personal stories that live through the same thing as a scene.

Each story has one known right answer, the scene it came from, so search models can be compared.
"""

import hashlib
import json
import random
import sqlite3
from concurrent.futures import ThreadPoolExecutor

from twice_told.clean import DB_PATH
from twice_told.download import ROOT
from twice_told.scenes import AT_ONCE, MODEL, gemini, with_retries

ANSWERS = ROOT / "data" / "story_answers"  # kept, so a crash doesn't cost money twice
STORIES = ROOT / "eval" / "model_choice.json"
SEED = 20
WANTED = 30
PER_BOOK = 2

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
    """Four random scenes from every book, in an order that visits all books before repeating."""
    db = sqlite3.connect(DB_PATH)
    rows = db.execute(
        "SELECT p.id, p.book_id, p.chapter, p.position, b.title, p.text "
        "FROM passages p JOIN books b ON b.id = p.book_id WHERE p.words >= 250 ORDER BY p.id"
    ).fetchall()
    db.close()
    rng = random.Random(SEED)
    by_book: dict[int, list] = {}
    for row in rows:
        by_book.setdefault(row[1], []).append(row)
    samples = [rng.sample(scenes, 4) for scenes in by_book.values()]
    rng.shuffle(samples)
    return [sample[i] for i in range(4) for sample in samples]


def write_story(row: tuple) -> dict:
    passage_id, book_id, chapter, position, title, text = row
    saved = ANSWERS / f"{hashlib.sha256((MODEL + PROMPT + text).encode()).hexdigest()[:20]}.json"
    if saved.exists():
        return json.loads(saved.read_text(encoding="utf-8"))
    reply = gemini().interactions.create(
        model=MODEL,
        system_instruction=PROMPT,
        input=text,
        response_format={"type": "text", "mime_type": "application/json", "schema": SCHEMA},
        generation_config={"thinking_level": "medium"},
        store=False,
        timeout=180,
    )
    usage = reply.usage
    story = json.loads(reply.output_text) | {
        "passage_id": passage_id,
        # Passage ids change if the scenes are rebuilt, so keep the place in the book too.
        "book_id": book_id,
        "chapter": chapter,
        "position": position,
        "title": title,
        "tokens_in": usage.total_input_tokens or 0,
        "tokens_out": (usage.total_output_tokens or 0) + (usage.total_thought_tokens or 0),
    }
    saved.parent.mkdir(parents=True, exist_ok=True)
    saved.write_text(json.dumps(story, ensure_ascii=False), encoding="utf-8")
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
    dollars = sum(s["tokens_in"] * 0.75 + s["tokens_out"] * 3.75 for s in written) / 1e6
    usable = sum(s["usable"] for s in written)
    print(f"{usable} of {len(written)} scenes usable, {len(kept)} kept, ${dollars:.2f}")
    STORIES.parent.mkdir(exist_ok=True)
    # Project files hold no Persian letters, so Persian stories are saved as Unicode codes.
    STORIES.write_text(json.dumps(kept, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
