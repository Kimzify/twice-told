"""Write a card for a scene: what each important person in it goes through, in plain words.

A card is only used to find the scene. People always see the author's own text.

Make and embed the cards of all scenes: python -m twice_told.cards
"""

import hashlib
import json
import sqlite3
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor, as_completed

import numpy as np

from twice_told.clean import DB_PATH
from twice_told.download import ROOT
from twice_told.embed import VECTORS, embed_saved, version
from twice_told.scenes import gemini, with_retries

ANSWERS = ROOT / "data" / "card_answers"  # every card is kept, so we never pay twice
MODEL = "gemini-3.8-flash"
DOLLARS_IN, DOLLARS_OUT = 0.75, 3.75  # per million tokens, until 31 December 2026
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
    reply = gemini().interactions.create(
        model=model,
        system_instruction=PROMPT,
        input=text,
        response_format={"type": "text", "mime_type": "application/json", "schema": SCHEMA},
        generation_config={"thinking_level": "low"},
        store=False,
        timeout=120,
    )
    if reply.status != "completed" or not reply.output_text:
        raise ValueError(f"{model} gave no answer (status: {reply.status})")
    usage = reply.usage
    return {
        "experiences": json.loads(reply.output_text)["experiences"],
        "tokens_in": usage.total_input_tokens or 0,
        # Thinking is billed as output.
        "tokens_out": (usage.total_output_tokens or 0) + (usage.total_thought_tokens or 0),
    }


def make_card(
    title: str, scene: str, model: str = MODEL, ask: Callable[[str, str], dict] = ask_gemini
) -> dict:
    """The card, from the saved answer if this exact question was asked before."""
    text = f"Title: {title}\n\nScene:\n{scene}"
    question = json.dumps([model, PROMPT, SCHEMA, text])
    saved = ANSWERS / model / f"{hashlib.sha256(question.encode()).hexdigest()[:20]}.json"
    if saved.exists():
        return json.loads(saved.read_text(encoding="utf-8")) | {"new": False}
    card = ask(text, model)
    card["experiences"] = [e.strip() for e in card["experiences"] if e.strip()]
    saved.parent.mkdir(parents=True, exist_ok=True)
    saved.write_text(json.dumps(card, ensure_ascii=False), encoding="utf-8")
    return card | {"new": True}


def dollars(card: dict) -> float:
    return (card["tokens_in"] * DOLLARS_IN + card["tokens_out"] * DOLLARS_OUT) / 1e6


def blocked(e: BaseException) -> bool:
    return getattr(e, "status_code", None) == 400 and "'code': 'safety'" in str(e)


def make_all(
    scenes: dict[int, tuple[str, str]], make: Callable[[str, str], dict] = make_card
) -> tuple[dict[int, dict], dict[int, str]]:
    """Cards and failures for every scene, given as id -> (title, text)."""
    cards, failures, spent = {}, {}, 0.0
    with ThreadPoolExecutor(AT_ONCE) as pool:
        jobs = {
            pool.submit(with_retries, lambda s=scene: make(*s)): i for i, scene in scenes.items()
        }
        for job in as_completed(jobs):
            i = jobs[job]
            e = job.exception()
            if e and blocked(e):
                # The filter of the model's maker refuses to read this scene. It gets no card,
                # and can still be found by its text.
                print(f"scene {i} is blocked by the safety filter, so it has no card", flush=True)
                cards[i] = {"experiences": [], "tokens_in": 0, "tokens_out": 0, "new": False}
            elif e:
                failures[i] = f"{type(e).__name__}: {str(e)[:200]}"
            else:
                cards[i] = job.result()
                spent += dollars(cards[i]) if cards[i]["new"] else 0
                if len(cards) % 250 == 0:
                    print(f"{len(cards)}/{len(scenes)} cards, ${spent:.2f} new", flush=True)
            if spent > MAX_DOLLARS or len(failures) >= MAX_FAILURES:
                pool.shutdown(wait=False, cancel_futures=True)
                break  # cancelled jobs never complete, so waiting for them would hang
    print(f"{len(cards)} of {len(scenes)} cards, ${spent:.2f} new")
    return cards, failures


def vectors_path():
    code = hashlib.sha256((MODEL + PROMPT).encode()).hexdigest()[:6]
    return VECTORS / f"{version()}-cards-{code}.npz"


def load_card_vectors() -> tuple[np.ndarray, np.ndarray]:
    """One row per experience, with the id of its scene. A scene can have 0 to 3 rows."""
    saved = np.load(vectors_path())
    return saved["ids"], saved["vectors"]


def main() -> None:
    db = sqlite3.connect(DB_PATH)
    rows = db.execute(
        "SELECT p.id, b.title, p.text FROM passages p JOIN books b ON b.id = p.book_id ORDER BY p.id"
    ).fetchall()
    db.close()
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
