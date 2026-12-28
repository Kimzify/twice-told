"""The library on this computer: the list of the books (books.json), and the database with their text.

The database has three tables. clean.py makes `books` and `chapters`, and scenes.py makes `passages`, the scenes.
"""

import json
import sqlite3
from contextlib import closing
from pathlib import Path

ROOT = Path(__file__).parents[2]
BOOKS = ROOT / "books.json"
DB_PATH = ROOT / "data" / "twice_told.db"


def load_books() -> list[dict]:
    return json.loads(BOOKS.read_text(encoding="utf-8"))


def in_order(books: list[dict]) -> list[int]:
    """Book ids, older batches first, so new books never change the numbers of older scenes."""
    return [b["id"] for b in sorted(books, key=lambda b: (b.get("batch", 1), b["id"]))]


def open_db() -> closing[sqlite3.Connection]:
    """The database, for a `with` block, which also closes it. Rows can be read by number and by name."""
    db = sqlite3.connect(DB_PATH)
    db.row_factory = sqlite3.Row
    return closing(db)


def load_scenes(ids: list[int]) -> dict[int, dict]:
    """These scenes by their number, with their text and their place in the book."""
    with open_db() as db:
        rows = db.execute(
            "SELECT p.id, p.book_id, b.title, b.author, b.language, p.chapter, p.position, p.words, p.text, "
            "c.story, c.part, c.heading FROM passages p JOIN books b ON b.id = p.book_id "
            "JOIN chapters c ON c.book_id = p.book_id AND c.position = p.chapter "
            f"WHERE p.id IN ({','.join('?' * len(ids))})",
            ids,
        ).fetchall()
    return {row["id"]: dict(row) for row in rows}
