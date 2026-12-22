"""Fixed answers for trying the website without Gemini: python -m twice_told.web --test

Every story gets the same twenty scenes and the same three results, so it costs nothing and shows
nothing about how good the search is. The scenes are real and come from our own database.
"""

import sqlite3

from twice_told.clean import DB_PATH

# What Gemini once answered to "It was pouring outside and we were dry, with a fire and food".
BEST = {
    42: {
        "grade": 3,
        "reason": "Sheltered inside a dry cavern with a fire and hot food while a furious rainstorm rages "
        "outside, Huck wants to be nowhere else.",
        "quote": "“Jim, this is nice,” I says. “I wouldn’t want to be nowhere else but here.",
    },
    7025: {
        "grade": 2,
        "reason": "The characters enjoy a warm, satisfying meal together inside while watching the cold, "
        "steady rain pour down on the street outside.",
        "quote": "It glistened darkly in the wet, the dim lamps flickered with each gust, the rain splashed "
        "steadily into the puddles and trickled down the water-spouts into the running gutters.",
    },
    845: {
        "grade": 2,
        "reason": "Sheltered from the wet, gloomy weather outside with warm food and tea, they feel "
        "completely peaceful and unwilling to leave.",
        "quote": "",  # a real answer can miss it too: then the page chooses a sentence itself
    },
}
# Any scenes will do here: they only fill the shelves and the magnifying glass.
OTHERS = [59, 6960, 439, 1919, 2845, 5666, 4110, 2637, 591, 6412, 9078, 60, 6961, 440, 1920, 2846, 4111]


def search(story: str) -> list[dict]:
    """The same twenty scenes for every story, in the shape of the real search."""
    ids = [*OTHERS[:5], *BEST, *OTHERS[5:]]
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    rows = db.execute(
        "SELECT p.id, p.book_id, b.title, b.author, b.language, p.chapter, p.position, p.words, p.text, "
        "c.story, c.part, c.heading FROM passages p JOIN books b ON b.id = p.book_id "
        "JOIN chapters c ON c.book_id = p.book_id AND c.position = p.chapter "
        f"WHERE p.id IN ({','.join('?' * len(ids))})",
        ids,
    ).fetchall()
    db.close()
    scenes = {row["id"]: dict(row) for row in rows}
    return [scenes[i] | {"score": 0.0} for i in ids]


def rerank(story: str, scenes: list[dict], model: str) -> tuple[list[dict], None]:
    """The best three first, then the others."""
    best = [s | BEST[s["id"]] for s in scenes if s["id"] in BEST]
    return best + [s for s in scenes if s["id"] not in BEST], None
