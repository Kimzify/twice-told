"""Find the scenes most like a story: python -m twice_told.search "my story"

The search finds the candidates quickly, then a model reads them and picks the best ones.
"""

import sqlite3
import string
import sys

import numpy as np

from twice_told.clean import DB_PATH
from twice_told.embed import embed
from twice_told.evaluate import shorten
from twice_told.rerank import MODEL, pick, rerank
from twice_told.store import DIMENSIONS, nearest, qdrant

# Reading the candidates is 90% of the price. 30 was not clearly better, see COMPARISONS.md.
CANDIDATES = 20
# Books that no story gets, by number. They stay in the library, so this can be undone by removing the line.
HIDDEN = {
    16: "Peter Pan: in the UK, Great Ormond Street Hospital still has a right to be paid for some uses",
}


def answer(story: str) -> list[dict]:
    """At most 3 scenes, each with a reason. Empty if nothing is really similar."""
    ranked, _ = rerank(story, search(story), MODEL)
    return pick(ranked)


def search(story: str, limit: int = CANDIDATES) -> list[dict]:
    """The candidates in the order of the search, with their text."""
    return find(shorten(embed([story], "query"), DIMENSIONS)[0], limit, without=tuple(HIDDEN))


def find(vector: np.ndarray, limit: int = CANDIDATES, cards: bool = True, without: tuple[int, ...] = ()) -> list[dict]:
    """The scenes closest to a story that is already a vector, `without` some books."""
    points = nearest(qdrant(), vector, limit, cards, without=without)
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    rows = db.execute(
        "SELECT p.id, p.text, c.story, c.part, c.heading FROM passages p "
        "JOIN chapters c ON c.book_id = p.book_id AND c.position = p.chapter "
        f"WHERE p.id IN ({','.join('?' * len(points))})",
        [p.id for p in points],
    ).fetchall()
    db.close()
    details = {row["id"]: dict(row) for row in rows}
    return [p.payload | details[p.id] | {"score": p.score} for p in points]


def name(scene: dict) -> tuple[str, str, str]:
    """Title, the collection it is in, and the place in the book. The last two can be empty."""
    title, collection = scene["title"], ""
    if scene["story"] and scene["story"].casefold() != title.casefold():
        title, collection = string.capwords(scene["story"]), title
    places = [p for p in (scene["part"], scene["heading"]) if p and p != scene["story"]]
    return title, collection, ", ".join(places)


def source(scene: dict) -> str:
    """Where a scene comes from, in one line."""
    title, collection, place = name(scene)
    title += f" (in {collection})" if collection else ""
    return ", ".join(p for p in (title, scene["author"], place) if p)


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit('Write the story in quotes: python -m twice_told.search "my story"')
    scenes = answer(sys.argv[1])
    if not scenes:
        print("No scene is really similar to this story.")
    for place, scene in enumerate(scenes, 1):
        beginning = " ".join(scene["text"].split()[:60])
        print(f"{place}. {source(scene)}\n   {scene['reason']}\n   {beginning}...\n")


if __name__ == "__main__":
    main()
