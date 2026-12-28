"""The website: the library page, connected to the real search.

    uv run --env-file cloud.env python -m twice_told.web

Then open http://127.0.0.1:8000. Every search costs about 1.3 cents. How to put it online is in
deploy/DEPLOY.md.

To try the page for free, without Gemini, Qdrant or cloud.env:

    uv run python -m twice_told.web --test

Then open http://127.0.0.1:8001. Every story gets the same answer (constants.py).

The page is design/app (index.html, css/, js/, assets/, data/). index.html is read again for every
visit and never changed on disk: on the way out it is marked as live and gets the real size of the
library. Served by any other server, or opened without this one, it stays the preview.

A search is only saved (saved.py) when the person ticked that. The page gets the
answer with a receipt, and sends the receipt back to save it.

Settings, all optional on your own computer:
    TWICE_TOLD_INVITE   a secret. Only people who opened /join/<secret> get in. Needed online.
    TWICE_TOLD_OPEN     1: everybody may search. Guests (people without an invite) get fewer searches
    TWICE_TOLD_CONTACT  the email address on the privacy page
    TWICE_TOLD_HOSTS    the names the site answers to, with commas between them. Needed online.
    TWICE_TOLD_PAGE     the address of the page when it is somewhere else (pages.py). This is then only the server
    TWICE_TOLD_LIMIT    paid searches a day, for everyone together
    UMAMI_WEBSITE_ID    turns on the visitor statistics
    PORT                where it listens. If empty: 8000, or 8001 with --test
    K_SERVICE           set by Cloud Run. Without it, only this computer can open the site
"""

import hashlib
import hmac
import json
import os
import re
import sqlite3
import sys
import time
import uuid
from collections import Counter
from collections.abc import Iterator
from html import escape
from ipaddress import ip_address, ip_network
from typing import Literal
from urllib.parse import urlsplit

import uvicorn
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import HTMLResponse, RedirectResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from starlette.middleware.cors import CORSMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from twice_told import constants, saved
from twice_told.clean import DB_PATH
from twice_told.download import ROOT
from twice_told.rerank import MODEL, pick, rerank
from twice_told.saved import KEEP_DAYS, now, store
from twice_told.scenes import blocked
from twice_told.search import HIDDEN, name, search
from twice_told.shops import links

APP = ROOT / "design" / "app"
PAGE, PRIVACY = APP / "index.html", APP / "privacy.html"
HOST, PORT, TEST_PORT = "127.0.0.1", 8000, 8001
SHORTEST, LONGEST = 50, 1000  # characters, the same as in the page
PEEK = 420  # characters of each scene that the magnifying glass can show

INVITE = os.environ.get("TWICE_TOLD_INVITE", "")
OPEN = os.environ.get("TWICE_TOLD_OPEN", "") == "1"
CONTACT = os.environ.get("TWICE_TOLD_CONTACT", "")
MAKER = "https://github.com/Kimzify"
HOSTS = [h.strip() for h in os.environ.get("TWICE_TOLD_HOSTS", "").split(",") if h.strip()]
PAGE_URL = os.environ.get("TWICE_TOLD_PAGE", "")
LIMIT = int(os.environ.get("TWICE_TOLD_LIMIT", "100"))  # a day, for everyone together
LIMIT_EACH = 20  # a day, for one invited browser. Only in memory: LIMIT is the one that guards the money
GUEST_EACH = 5  # a day, for one internet address. In memory too
GUEST_SHARE = 0.7  # of LIMIT. The rest of the day is kept for invited people
UMAMI = os.environ.get("UMAMI_WEBSITE_ID", "")
COOKIE = "twice_told"

# The only other website whose scripts may read our answers.
origins = [f"{urlsplit(PAGE_URL).scheme}://{urlsplit(PAGE_URL).netloc}"] if PAGE_URL else []
told: Counter[tuple[str, str]] = Counter()  # day and browser (or address of a guest): how many searches
SALT = os.urandom(16)  # new at every start, so nobody can turn what we count back into an address

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
# Without this, another website could reach the search through a name that points to this computer.
app.add_middleware(TrustedHostMiddleware, allowed_hosts=[HOST, "localhost", *HOSTS])


@app.middleware("http")
async def at_the_door(request: Request, call_next) -> Response:
    """Only invited browsers get in, unless the site is open. Every reply says what browsers and search engines may do with it."""
    path = request.url.path
    # Everybody can delete their own story, also when the site is closed: the number of the story is secret enough.
    open_to_all = path.startswith("/join/") or path in ("/api/join", "/api/forget") or (path == "/" and PAGE_URL)
    if INVITE and not OPEN and not open_to_all and not visitor(request):
        reply = HTMLResponse(CLOSED, 403)
    else:
        reply = await call_next(request)
    # Browsers may keep the page's files, but must ask if they changed. Otherwise old and new files mix.
    reply.headers.setdefault("Cache-Control", "no-cache")
    reply.headers["X-Robots-Tag"] = "noindex, nofollow"
    reply.headers["X-Content-Type-Options"] = "nosniff"
    reply.headers["X-Frame-Options"] = "DENY"
    reply.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return reply


# Added last, so it is the outermost: a refusal must be readable for the page too.
app.add_middleware(
    CORSMiddleware, allow_origins=origins, allow_methods=["POST"], allow_headers=["Authorization", "Content-Type"],
)  # fmt: skip


CLOSED = """<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>Twice Told</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#f6e9cd;color:#4a2c1c;
font:20px/1.5 Palatino,Georgia,serif;text-align:center"><div style="padding:24px;max-width:26em">
<h1 style="margin:0 0 8px">The library is closed</h1>
It is open to invited friends for now. If you have an invite link, please open it again.</div></body></html>"""


def signed(browser: str) -> str:
    """A pass that only we can make. A new invite secret makes all the old passes worthless."""
    return f"{browser}.{hmac.new(INVITE.encode(), browser.encode(), hashlib.sha256).hexdigest()}"


def visitor(request: Request) -> str:
    """The random number of an invited browser, or nothing. It is never saved with a story."""
    # A page at another address can't use our cookie, because many browsers block it there. It sends its pass itself.
    shown = request.headers.get("Authorization", "").removeprefix("Bearer ") or request.cookies.get(COOKIE, "")
    browser = shown.partition(".")[0]
    return browser if browser and hmac.compare_digest(shown.encode(), signed(browser).encode()) else ""


def guest(request: Request) -> bool:
    """Somebody without an invite, on a site that is open to everybody."""
    return OPEN and not visitor(request)


def address(request: Request) -> str:
    """Stands for the internet address of a guest, to count their searches. Never saved or printed."""
    shown = request.client.host if request.client else ""
    if "K_SERVICE" in os.environ:
        # Google adds the real address at the end. Anything before it was written by the visitor.
        shown = request.headers.get("X-Forwarded-For", "").rpartition(",")[2].strip()
    try:
        # One home gets a whole block of the long addresses, so the block counts as one visitor.
        if ip_address(shown).version == 6:
            shown = str(ip_network(f"{shown}/64", strict=False))
    except ValueError:
        shown = ""  # all unknown addresses count as one visitor
    return hashlib.blake2b(shown.encode(), key=SALT, digest_size=16).hexdigest()


def right(code: str) -> bool:
    return bool(INVITE) and hmac.compare_digest(code.encode(), INVITE.encode())


@app.get("/join/{code}")
def join(code: str, request: Request) -> Response:
    """The invite link. It leaves a cookie and goes to the page, so the secret is not in the address."""
    if not right(code):
        return HTMLResponse(CLOSED, 403)
    if PAGE_URL:
        return RedirectResponse(f"{PAGE_URL}#{INVITE}", 303)  # for invite links from before the page moved
    reply = RedirectResponse("/", 303)
    if not visitor(request):
        reply.set_cookie(
            COOKIE, signed(uuid.uuid4().hex), max_age=KEEP_DAYS * 86400,
            httponly=True, samesite="lax", secure=request.url.hostname not in (HOST, "localhost"),
        )  # fmt: skip
    return reply


class Invite(BaseModel):
    code: str = ""


@app.post("/api/join")
def api_join(body: Invite, request: Request) -> dict:
    """A page changes its invite for a pass, or checks the pass it has. A guest gets none. This also wakes the server."""
    browser = visitor(request) or (uuid.uuid4().hex if right(body.code) else "")
    if INVITE and not browser and not OPEN:
        raise HTTPException(403, "closed")
    return {"pass": signed(browser) if browser else "", "guest": OPEN and not browser}


class Story(BaseModel):
    story: str


class Yes(BaseModel):
    receipt: str  # what the search gave the page


class No(BaseModel):
    id: str  # which saved search


class Vote(BaseModel):
    id: str  # which search
    vote: Literal["up", "down"]
    scene: int | None = None  # which of the shown scenes, or None when nothing was shown


@app.get("/")
def page(request: Request) -> Response:
    if PAGE_URL:
        return RedirectResponse(PAGE_URL + (f"#{INVITE}" if visitor(request) else ""), 303)
    if not PAGE.exists():
        raise HTTPException(404, f"{PAGE.relative_to(ROOT)} is missing. It is not in git yet.")
    return HTMLResponse(connect(PAGE.read_text(encoding="utf-8"), *library()))


@app.get("/privacy.html")
def privacy() -> Response:
    if not PRIVACY.exists():
        raise HTTPException(404, f"{PRIVACY.relative_to(ROOT)} is missing. It is not in git yet.")
    return HTMLResponse(with_contact(PRIVACY.read_text(encoding="utf-8")))


def with_contact(html: str) -> str:
    """The privacy page with the way to reach us. Without an email address, that is the profile on GitHub."""
    way = (
        f'<a href="mailto:{escape(CONTACT)}">{escape(CONTACT)}</a>'
        if CONTACT
        else f'send me a private message on LinkedIn or X. Both are on <a href="{MAKER}">my GitHub profile</a>. '
        "Please don’t use a GitHub issue, because everybody can read those"
    )
    return html.replace("{contact}", way)


def library() -> tuple[int, int]:
    """How many scenes and books a story is compared with."""
    db = sqlite3.connect(DB_PATH)
    hidden = f"WHERE book_id NOT IN ({','.join('?' * len(HIDDEN))})"
    counts = db.execute(f"SELECT COUNT(*), COUNT(DISTINCT book_id) FROM passages {hidden}", list(HIDDEN)).fetchone()
    db.close()
    return counts


def connect(html: str, scenes: int, books: int) -> str:
    """The page marked as live, with the real size of the library for its captions."""
    live = f'<body data-live="true" data-scenes="{scenes}" data-books="{books}" data-unit="books"'
    html = re.sub(r"<body\b", live, html, count=1)
    if re.fullmatch(r"[0-9a-f-]{36}", UMAMI):
        # Counts visits without cookies. The page never gives it a word of the story.
        # async: where Umami is slow or blocked, the page must not wait for it.
        script = f'<script async src="https://cloud.umami.is/script.js" data-website-id="{UMAMI}"></script>'
        html = html.replace("</head>", f"  {script}\n</head>", 1)
    return html


@app.post("/api/search")
def api_search(body: Story, request: Request) -> StreamingResponse:
    story = " ".join(body.story.split())
    if not SHORTEST <= len(story) <= LONGEST:
        raise HTTPException(422, f"A story has {SHORTEST} to {LONGEST} characters.")
    stranger = guest(request)
    today = now().date().isoformat()
    me = (today, address(request) if stranger else visitor(request))
    for old in [k for k in list(told) if k[0] != today]:
        told.pop(old, None)
    if (INVITE or OPEN) and told[me] >= (GUEST_EACH if stranger else LIMIT_EACH):
        raise HTTPException(429, "you")
    limit = int(LIMIT * GUEST_SHARE) if stranger else LIMIT
    if not store().take(limit):
        raise HTTPException(429, "full")
    told[me] += 1
    lines = (json.dumps(step, ensure_ascii=False) + "\n" for step in steps(story, limit))
    return StreamingResponse(lines, media_type="application/x-ndjson")


def steps(story: str, limit: int) -> Iterator[dict]:
    """Tell the page when each real step is done. The story is never printed."""
    started = time.monotonic()
    ordered: list[dict] = []
    try:
        ordered = search(story)
        yield {"step": "found", "books": [peek(c) for c in ordered]}
        found = time.monotonic()
        ordered = read(story, ordered, limit)
        picked = pick(ordered)
        scenes = [show(scene) for scene in picked]
        done = time.monotonic()
        print(f"search {found - started:.1f} s, reading {done - found:.1f} s, {len(scenes)} shown")
        seconds = {"search": round(found - started, 1), "reading": round(done - found, 1)}
        yield {"step": "done", "receipt": receipt(story, ordered, picked, scenes, seconds), "results": scenes}
    except Exception as e:
        # Only the kind of error: its message could hold the story.
        print(f"search failed: {type(e).__name__} {getattr(e, 'status_code', '')}")
        why = "blocked" if blocked(e) else "broken"
        yield {"step": "failed", "why": why}


def read(story: str, candidates: list[dict], limit: int) -> list[dict]:
    """Rerank, and try once more after a wrong answer or a busy server. The second try is paid too."""
    try:
        return rerank(story, candidates, MODEL)[0]
    except Exception as e:
        if blocked(e) or not store().take(limit):
            raise
        print(f"reading again after {type(e).__name__} {getattr(e, 'status_code', '')}")
        return rerank(story, candidates, MODEL)[0]


def peek(scene: dict) -> dict:
    """The title and the first words of a scene, for the magnifying glass."""
    words = " ".join(scene["text"].split())
    return {"title": name(scene)[0], "text": words if len(words) <= PEEK else words[:PEEK].rsplit(" ", 1)[0]}


def seal(packed: str) -> str:
    """Shows that we made a receipt. All our servers have the same invite, so each accepts those of the others."""
    key = f"receipt {INVITE}".encode() if INVITE else SALT
    return hmac.new(key, packed.encode(), hashlib.sha256).hexdigest()


def receipt(story: str, ordered: list[dict], picked: list[dict], scenes: list[dict], seconds: dict) -> str:
    """The search with what was really asked and shown, for the page to hand back if the person lets us keep it."""
    row = {
        "id": uuid.uuid4().hex,
        "story": story,
        "model": MODEL,
        "seconds": seconds,
        "failed": "",  # older searches can have a word here
        # Without the text of the scenes, which is in our own database under the same number, and the links.
        "shown": [
            {"id": p["id"], "book_id": p["book_id"]} | {k: v for k, v in s.items() if k not in ("text", "links")}
            for p, s in zip(picked, scenes, strict=True)
        ],
        # The other scenes too: the ones that were not shown are as useful for improving the search.
        "read": [{k: s.get(k) for k in ("id", "book_id", "title", "score", "grade", "reason")} for s in ordered],
    }
    packed = json.dumps(row)
    return f"{seal(packed)}.{packed}"


def known(search_id: str) -> dict | None:
    return store().get(search_id) if re.fullmatch(r"[0-9a-f]{32}", search_id) else None


@app.post("/api/keep")
def api_keep(body: Yes) -> dict:
    """The person said yes: save the search. Only one that we really made, and only once."""
    shown, _, packed = body.receipt.partition(".")
    if not hmac.compare_digest(shown.encode(), seal(packed).encode()):
        raise HTTPException(422, "This is not an answer from here.")
    row = json.loads(packed)
    try:
        if not known(row["id"]):  # a second yes must not wipe out the votes
            store().add(row)
    except Exception as e:
        print(f"not saved: {type(e).__name__}")
        raise HTTPException(503, "It could not be saved.") from None
    return {"id": row["id"]}


@app.post("/api/forget", status_code=204)
def api_forget(body: No) -> None:
    """The person took their yes back. Nobody else knows the id."""
    if known(body.id):
        store().delete(body.id)


@app.post("/api/feedback", status_code=204)
def api_feedback(body: Vote) -> None:
    """Add a thumb up or down to a saved search. The last vote for a scene counts."""
    asked = known(body.id)
    if not asked:
        raise HTTPException(404, "This search is not saved, so it can't get feedback.")
    shown = len(asked["shown"])
    if not (body.scene is None if shown == 0 else body.scene is not None and 0 <= body.scene < shown):
        raise HTTPException(422, "There is no such scene in this answer.")
    store().note(body.id, "votes", body.scene, body.vote)


def show(scene: dict) -> dict:
    """Only what the page needs."""
    title, collection, place = name(scene)
    places = [f"in {collection}" if collection else "", place]
    db = sqlite3.connect(DB_PATH)
    (last,) = db.execute(
        "SELECT MAX(position) FROM passages WHERE book_id = ? AND chapter = ?",
        (scene["book_id"], scene["chapter"]),
    ).fetchone()
    db.close()
    return {
        "title": title,
        "author": scene["author"],
        "place": ", ".join(p for p in places if p) or "no chapter title",
        "grade": scene["grade"],
        "reason": scene["reason"],
        "quote": scene.get("quote", ""),  # for the picture to share. Empty: the page chooses one itself
        "text": scene["text"],
        "before": scene["position"] > 1,  # the chapter starts earlier than this scene
        "after": scene["position"] < last,
        "links": links(scene["book_id"], scene["title"], scene["author"]),
    }


# The page's own files. Added after the routes above, so they never hide the search.
for folder in ("css", "js", "assets", "data"):
    app.mount(f"/{folder}", StaticFiles(directory=APP / folder, check_dir=False), name=folder)


def use_constants() -> None:
    """Answer without Gemini. These searches get their own file, so they never mix with real ones."""
    global search, rerank, store
    search, rerank, store = constants.search, constants.rerank, saved.File
    saved.FILE = saved.FILE.with_name("test_searches.db")


def main() -> None:
    online = "K_SERVICE" in os.environ  # only Cloud Run sets this
    test = "--test" in sys.argv[1:]
    if test and (online or INVITE):
        raise SystemExit("--test gives every story the same answer, so it is not for a site with invited people.")
    if test:
        use_constants()
        print("Test: every story gets the same answer, and Gemini is not used.")
    if online and not (INVITE and HOSTS):
        raise SystemExit("Online, the site needs TWICE_TOLD_INVITE and TWICE_TOLD_HOSTS: every search costs money.")
    # With an invite there is no list of requests, because it would hold the invite link.
    uvicorn.run(app, host="0.0.0.0" if online else HOST, port=int(os.environ.get("PORT") or (TEST_PORT if test else PORT)), access_log=not INVITE)


if __name__ == "__main__":
    main()
