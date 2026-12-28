"""The files of the page (design/app), and what is written into them on the way out.

The files are never changed on disk. The server (web.py) does this for every visit, and pages.py once, for
GitHub Pages. Without it, the page stays the preview.
"""

import re
from html import escape

from twice_told import settings
from twice_told.library import ROOT, open_db
from twice_told.search import HIDDEN

APP = ROOT / "design" / "app"
PAGE, PRIVACY = APP / "index.html", APP / "privacy.html"
MAKER = "https://github.com/Kimzify"


def library_size() -> tuple[int, int]:
    """How many scenes and books a story is compared with."""
    hidden = f"WHERE book_id NOT IN ({','.join('?' * len(HIDDEN))})"
    with open_db() as db:
        query = f"SELECT COUNT(*), COUNT(DISTINCT book_id) FROM passages {hidden}"
        return tuple(db.execute(query, list(HIDDEN)).fetchone())


def statistics() -> str:
    """Counts visits without cookies. The page never gives it a word of the story."""
    if not re.fullmatch(r"[0-9a-f-]{36}", settings.UMAMI):
        return ""
    # async: where Umami is slow or blocked, the page must not wait for it.
    return f'<script async src="https://cloud.umami.is/script.js" data-website-id="{settings.UMAMI}"></script>'


def connect(html: str, scenes: int, books: int) -> str:
    """The page marked as live, with the real size of the library for its captions."""
    live = f'<body data-live="true" data-scenes="{scenes}" data-books="{books}" data-unit="books"'
    html = re.sub(r"<body\b", live, html, count=1)
    if script := statistics():
        html = html.replace("</head>", f"  {script}\n</head>", 1)
    return html


def with_contact(html: str) -> str:
    """The privacy page with the way to reach us. Without an email address, that is the profile on GitHub."""
    contact = escape(settings.CONTACT)
    way = (
        f'<a href="mailto:{contact}">{contact}</a>'
        if contact
        else f'send me a private message on LinkedIn or X. Both are on <a href="{MAKER}">my GitHub profile</a>. '
        "Please don’t use a GitHub issue, because everybody can read those"
    )
    return html.replace("{contact}", way)
