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

The parts: settings.py (what can be changed), door.py (who may search, and how often), front.py (the files
of the page), receipts.py (the proof of a search) and saved.py (the searches that people let us keep).
"""

import json
import os
import re
import sys
import time
from collections.abc import Iterator
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

import uvicorn
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import HTMLResponse, RedirectResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from starlette.middleware.cors import CORSMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from twice_told import constants, door, front, receipts, saved, settings
from twice_told.front import APP, PAGE, PRIVACY, connect, library_size, with_contact
from twice_told.gemini import blocked
from twice_told.library import ROOT, open_db
from twice_told.rerank import MODEL, pick, rerank
from twice_told.saved import KEEP_DAYS, has_scene, store
from twice_told.search import name, search

HOST, PORT, TEST_PORT = "127.0.0.1", 8000, 8001
SHORTEST, LONGEST = 50, 1000  # characters, the same as in the page
PEEK = 420  # characters of each scene that the magnifying glass can show


def origin(url: str) -> str:
    """The part of an address that browsers compare: https://example.org/page → https://example.org"""
    parts = urlsplit(url)
    return f"{parts.scheme}://{parts.netloc}"


# The only other website whose scripts may read our answers.
origins = [origin(settings.PAGE_URL)] if settings.PAGE_URL else []

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
# Without this, another website could reach the search through a name that points to this computer.
app.add_middleware(TrustedHostMiddleware, allowed_hosts=[HOST, "localhost", *settings.HOSTS])


@app.middleware("http")
async def at_the_door(request: Request, call_next) -> Response:
    """Only invited browsers get in, unless the site is open. Every reply says what browsers and search engines may do with it."""
    path = request.url.path
    # Everybody can delete their own story, also when the site is closed: the number of the story is secret enough.
    open_to_all = path.startswith("/join/") or path in ("/api/join", "/api/forget") or (path == "/" and settings.PAGE_URL)
    if settings.INVITE and not settings.OPEN and not open_to_all and not door.visitor(request):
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


@app.get("/join/{code}")
def join(code: str, request: Request) -> Response:
    """The invite link. It leaves a cookie and goes to the page, so the secret is not in the address."""
    if not door.right(code):
        return HTMLResponse(CLOSED, 403)
    if settings.PAGE_URL:
        return RedirectResponse(f"{settings.PAGE_URL}#{settings.INVITE}", 303)  # for invite links from before the page moved
    reply = RedirectResponse("/", 303)
    if not door.visitor(request):
        reply.set_cookie(
            door.COOKIE, door.new_pass(), max_age=KEEP_DAYS * 86400,
            httponly=True, samesite="lax", secure=request.url.hostname not in (HOST, "localhost"),
        )  # fmt: skip
    return reply


class Invite(BaseModel):
    code: str = ""


@app.post("/api/join")
def api_join(body: Invite, request: Request) -> dict:
    """A page changes its invite for a pass, or checks the pass it has. A guest gets none. This also wakes the server."""
    browser = door.visitor(request)
    if browser:
        shown = door.signed(browser)
    else:
        shown = door.new_pass() if door.right(body.code) else ""
    if settings.INVITE and not shown and not settings.OPEN:
        raise HTTPException(403, "closed")
    return {"pass": shown, "guest": settings.OPEN and not shown}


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


def file_of_the_page(file: Path) -> str:
    if not file.exists():
        raise HTTPException(404, f"{file.relative_to(ROOT)} is missing. It is not in git yet.")
    return file.read_text(encoding="utf-8")


@app.get("/")
def page(request: Request) -> Response:
    if settings.PAGE_URL:
        invite = f"#{settings.INVITE}" if door.visitor(request) else ""
        return RedirectResponse(settings.PAGE_URL + invite, 303)
    return HTMLResponse(connect(file_of_the_page(PAGE), *library_size()))


@app.get("/privacy.html")
def privacy() -> Response:
    return HTMLResponse(with_contact(file_of_the_page(PRIVACY)))


@app.post("/api/search")
def api_search(body: Story, request: Request) -> StreamingResponse:
    story = " ".join(body.story.split())
    if not SHORTEST <= len(story) <= LONGEST:
        raise HTTPException(422, f"A story has {SHORTEST} to {LONGEST} characters.")
    if door.had_enough(request):
        raise HTTPException(429, "you")
    limit = door.limit_for(request)
    if not store().take(limit):
        raise HTTPException(429, "full")
    door.told[door.counted_as(request)] += 1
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
        receipt = receipts.write(story, ordered, picked, scenes, seconds)
        yield {"step": "done", "receipt": receipt, "results": scenes}
    except Exception as e:
        # Only the kind of error: its message could hold the story.
        print(f"search failed: {type(e).__name__} {getattr(e, 'status_code', '')}")
        yield {"step": "failed", "why": "blocked" if blocked(e) else "broken"}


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


def known(search_id: str) -> dict | None:
    return store().get(search_id) if re.fullmatch(r"[0-9a-f]{32}", search_id) else None


@app.post("/api/keep")
def api_keep(body: Yes) -> dict:
    """The person said yes: save the search. Only one that we really made, and only once."""
    row = receipts.read(body.receipt)
    if not row:
        raise HTTPException(422, "This is not an answer from here.")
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
    if not has_scene(asked, body.scene):
        raise HTTPException(422, "There is no such scene in this answer.")
    store().note(body.id, "votes", body.scene, body.vote)


def show(scene: dict) -> dict:
    """Only what the page needs."""
    title, collection, place = name(scene)
    places = [f"in {collection}" if collection else "", place]
    with open_db() as db:
        (last,) = db.execute(
            "SELECT MAX(position) FROM passages WHERE book_id = ? AND chapter = ?",
            (scene["book_id"], scene["chapter"]),
        ).fetchone()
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
    }


# The page's own files. Added after the routes above, so they never hide the search.
for folder in ("css", "js", "assets", "data"):
    app.mount(f"/{folder}", StaticFiles(directory=APP / folder, check_dir=False), name=folder)


def use_constants() -> None:
    """Answer without Gemini. These searches get their own file, so they never mix with real ones. The cup of coffee leads nowhere."""
    global search, rerank, store
    search, rerank, store = constants.search, constants.rerank, saved.File
    saved.FILE = saved.FILE.with_name("test_searches.db")
    front.coffee = lambda: constants.COFFEE


def main() -> None:
    test = "--test" in sys.argv[1:]
    if test and (settings.online() or settings.INVITE):
        raise SystemExit("--test gives every story the same answer, so it is not for a site with invited people.")
    if test:
        use_constants()
        print("Test: every story gets the same answer, and Gemini is not used.")
    if settings.online() and not (settings.INVITE and settings.HOSTS):
        raise SystemExit("Online, the site needs TWICE_TOLD_INVITE and TWICE_TOLD_HOSTS: every search costs money.")
    front.check_coffee()
    host = "0.0.0.0" if settings.online() else HOST
    port = int(os.environ.get("PORT") or (TEST_PORT if test else PORT))
    # With an invite there is no list of requests, because it would hold the invite link.
    uvicorn.run(app, host=host, port=port, access_log=not settings.INVITE)


if __name__ == "__main__":
    main()
