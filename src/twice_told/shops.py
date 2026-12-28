"""Where a reader can get the whole book: free at Project Gutenberg, or a printed copy in a shop.

The editions are in editions.json, picked by hand. "translation" is only there for translated books: "same" when
the edition has the translation that our scenes come from, "other" when it has a different one or we don't know.
The page warns about both, because a search shows other editions too.
A book without an ISBN there, or not in the list at all, gets a search in the shop instead.

These are plain links: nobody pays us for them.
"""

import json
from pathlib import Path
from urllib.parse import urlencode

EDITIONS = {row["book"]: row for row in json.loads(Path(__file__).with_name("editions.json").read_text(encoding="utf-8"))}


def isbn10(isbn: str) -> str:
    """The older, shorter number of the same edition. Amazon uses it as the address of a printed book."""
    digits = isbn[3:12]
    check = -sum(int(d) * weight for d, weight in zip(digits, range(10, 1, -1), strict=True)) % 11
    return digits + ("X" if check == 10 else str(check))


def links(book_id: int, title: str, author: str) -> dict:
    """`title` is the name of the whole book, also when the scene is from one story in it."""
    edition = EDITIONS.get(book_id, {})
    isbn, words = edition.get("isbn"), f"{title} {author}"
    search = urlencode({"keywords": words})
    return {
        "free": f"https://www.gutenberg.org/ebooks/{book_id}",
        "shops": [
            {"name": "Bookshop.org US", "url": f"https://bookshop.org/book/{isbn}" if isbn else f"https://bookshop.org/search?{search}"},
            # Always a search: many of our editions are American, and the British shop doesn't have them.
            {"name": "Bookshop.org UK", "url": f"https://uk.bookshop.org/search?{search}"},
            {"name": "Amazon", "url": f"https://www.amazon.com/dp/{isbn10(isbn)}" if isbn else f"https://www.amazon.com/s?{urlencode({'k': words})}"},
        ],
        "translated": "translation" in edition,
    }
