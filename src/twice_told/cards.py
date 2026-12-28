"""Write a card for a scene: what each important person in it goes through, in plain words.

A card is only used to find the scene. People always see the author's own text.

Make and embed the cards of all scenes: python -m twice_told.cards
"""

import hashlib
from collections.abc import Callable
from pathlib import Path

import numpy as np

from twice_told.embed import VECTORS, embed_saved, version
from twice_told.gemini import answer_file, ask_all, ask_flex, keep_answer, read_answer
from twice_told.library import ROOT, open_db
from twice_told.prices import dollars

ANSWERS = ROOT / "data" / "card_answers"  # every card is kept, so we never pay twice
MODEL = "gemini-3.8-flash"
MAX_DOLLARS = 7  # stop asking if the new cards of one run cost more than this
MAX_FAILURES = 10
AT_ONCE = 32

PROMPT = """\
You read a scene from a novel and write down what its people live through, so that someone today \
with a similar experience can find the scene.

Write one experience for each person in the scene who goes through something that matters to them: \
usually 1 or 2, at most 3. The person telling the scene counts too. If two people live through the \
same event differently, write both. If nothing happens to anyone, as in pure description or \
background, return an empty list.

Each experience is 20 to 45 words in plain English and says what happens to this person, between \
them and whom, what they feel, and how it ends in this scene. Say who people are to each other \
(her husband, an old friend) instead of their names. Leave out places, objects, jobs and the time \
period, unless the experience makes no sense without them. Be specific: "she hides from her \
husband that she is unhappy", not "she has marriage problems".

The title only helps you to know who the people are. Write nothing that is not in the scene."""

SCHEMA = {
    "type": "object",
    "properties": {"experiences": {"type": "array", "maxItems": 3, "items": {"type": "string"}}},
    "required": ["experiences"],
}


def ask_gemini(text: str, model: str) -> dict:
    answer, facts = ask_flex(text, model, PROMPT, SCHEMA)
    return {"experiences": answer["experiences"]} | facts


def make_card(
    title: str, scene: str, model: str = MODEL, ask: Callable[[str, str], dict] = ask_gemini
) -> dict:
    """The card, from the saved answer if this exact question was asked before."""
    text = f"Title: {title}\n\nScene:\n{scene}"
    saved = answer_file(ANSWERS, model, PROMPT, SCHEMA, text)
    if saved.exists():
        return read_answer(saved) | {"new": False}
    card = ask(text, model)
    card["experiences"] = [e.strip() for e in card["experiences"] if e.strip()]
    keep_answer(saved, card)
    return card | {"new": True}


def no_card(scene_id: int) -> dict:
    """For a scene that the model refuses to read. It can still be found by its text."""
    print(f"scene {scene_id} is blocked by the safety filter, so it has no card", flush=True)
    return {"experiences": [], "tokens_in": 0, "tokens_out": 0, "new": False}


def make_all(
    scenes: dict[int, tuple[str, str]], make: Callable[[str, str], dict] = make_card
) -> tuple[dict[int, dict], dict[int, str]]:
    """Cards and failures for every scene, given as id -> (title, text)."""
    cards, failures, spent = ask_all(
        {i: lambda s=scene: make(*s) for i, scene in scenes.items()},
        cost=lambda card: dollars(card, MODEL) if card["new"] else 0,
        if_blocked=no_card,
        at_once=AT_ONCE,
        max_dollars=MAX_DOLLARS,
        max_failures=MAX_FAILURES,
        report=(250, "cards"),
    )
    print(f"{len(cards)} of {len(scenes)} cards, ${spent:.2f} new")
    return cards, failures


def vectors_path() -> Path:
    code = hashlib.sha256((MODEL + PROMPT).encode()).hexdigest()[:6]
    return VECTORS / f"{version()}-cards-{code}.npz"


def load_card_vectors() -> tuple[np.ndarray, np.ndarray]:
    """One row per experience, with the id of its scene. A scene can have 0 to 3 rows."""
    saved = np.load(vectors_path())
    return saved["ids"], saved["vectors"]


def main() -> None:
    with open_db() as db:
        rows = db.execute(
            "SELECT p.id, b.title, p.text FROM passages p JOIN books b ON b.id = p.book_id ORDER BY p.id"
        ).fetchall()
    cards, failures = make_all({i: (title, text) for i, title, text in rows})
    for i, reason in failures.items():
        print(f"  failed {i}: {reason}")
    if len(cards) < len(rows):
        raise SystemExit("Not finished. Run again: the cards so far are saved.")

    experiences = [(i, e) for i, _, _ in rows for e in cards[i]["experiences"]]
    print(f"{len(experiences)} experiences, {sum(not c['experiences'] for c in cards.values())} empty cards")
    embed_saved([i for i, _ in experiences], [e for _, e in experiences], vectors_path())


if __name__ == "__main__":
    main()
