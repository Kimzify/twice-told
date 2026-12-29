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
COFFEE = "https://ko-fi.com/"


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


def coffee() -> str:
    """The address of our page at Ko-fi, or nothing. The setting may be the name of the page or the whole address."""
    # Ko-fi does not say which characters a name can have. No dots: then the address of another website is no name.
    found = re.fullmatch(r"(?:(?:https?://)?(?:www\.)?ko-fi\.com/)?([\w-]+)/?", settings.COFFEE, re.ASCII)
    return COFFEE + found[1] if found else ""


def check_coffee() -> None:
    """A typing mistake must stop the start or the publishing. Otherwise the cup is just not there, and nobody knows why."""
    if settings.COFFEE and not coffee():
        raise SystemExit(f"TWICE_TOLD_COFFEE is the name of the page, the last part of {COFFEE}<name>")


def with_coffee(html: str) -> str:
    """The cup on the first page, and the line about it on the privacy page. Both stay hidden without an address."""
    if address := coffee():
        html = html.replace('<a id="coffee" hidden', f'<a id="coffee" href="{escape(address)}"', 1)
        html = html.replace('<li id="coffee" hidden>', '<li id="coffee">', 1)
    return html


def connect(html: str, scenes: int, books: int) -> str:
    """The page marked as live, with the real size of the library for its captions."""
    live = f'<body data-live="true" data-scenes="{scenes}" data-books="{books}" data-unit="books"'
    html = re.sub(r"<body\b", live, html, count=1)
    if script := statistics():
        html = html.replace("</head>", f"  {script}\n</head>", 1)
    return with_coffee(html)


def with_contact(html: str) -> str:
    """The privacy page with the way to reach us, and the line about the cup. Without an email address, that is the profile on GitHub."""
    contact = escape(settings.CONTACT)
    way = (
        f'<a href="mailto:{contact}">{contact}</a>'
        if contact
        else f'send me a private message on LinkedIn or X. Both are on <a href="{MAKER}">my GitHub profile</a>. '
        "Please don’t use a GitHub issue, because everybody can read those"
    )
    return with_coffee(html.replace("{contact}", way))
