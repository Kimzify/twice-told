"""Read what people asked and what they got, and mark which answers were right. Only on your computer.

    uv run python -m twice_told.review

Then open http://127.0.0.1:8010. This shows the searches made on this computer. For those of the
site, start it with the settings of the site (see deploy/DEPLOY.md):

    uv run --env-file cloud.env --env-file site.env python -m twice_told.review

Reading and marking cost nothing.
"""

import sqlite3
from contextlib import closing
from pathlib import Path
from typing import Literal

import uvicorn
from fastapi import FastAPI, HTTPException
from fastapi.responses import HTMLResponse
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from twice_told.clean import DB_PATH
from twice_told.saved import store

HOST, PORT = "127.0.0.1", 8010
PAGE = Path(__file__).with_name("review.html")

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
# These are personal stories: no other website may reach them through a name that points here.
app.add_middleware(TrustedHostMiddleware, allowed_hosts=[HOST, "localhost"])


class Mark(BaseModel):
    id: str = Field(pattern="^[0-9a-f]{32}$")
    scene: int | None = None  # None: it was right, or wrong, to show nothing
    mark: Literal["right", "partly", "wrong"] | None  # None takes the mark away


class Gone(BaseModel):
    id: str = Field(pattern="^[0-9a-f]{32}$")


def share(part: int, whole: int) -> dict:
    return {"part": part, "whole": whole}


def numbers(rows: list[dict]) -> dict:
    """How good the answers were. Every number says out of how many, because a few stories prove little."""
    answered = [r for r in rows if not r["failed"]]
    shown = [r for r in answered if r["shown"]]
    nothing = [r["marks"]["none"] for r in answered if r["marks"].get("none")]
    marks = [[m for k, m in r["marks"].items() if m and k != "none"] for r in shown]
    marked = [m for m in marks if m]
    # Only answers with a mark on every scene. Counting the others as soon as one is right looks too good.
    known = [m for m, r in zip(marks, shown, strict=True) if len(m) == len(r["shown"])]
    firsts = [r["marks"]["scene1"] for r in shown if r["marks"].get("scene1")]
    votes = [v for r in answered for v in r["votes"].values()]
    return {
        "searches": len(rows),
        "failed": len(rows) - len(answered),
        "marked": len(marked) + len(nothing),
        "at least one right": share(sum("right" in m for m in known), len(known)),
        "first scene right": share(firsts.count("right"), len(firsts)),
        "scenes right": share(sum(m.count("right") for m in marked), sum(map(len, marked))),
        "right to show nothing": share(nothing.count("right"), len(nothing)),
        "thumbs up": share(votes.count("up"), len(votes)),
    }


def texts(ids: set[int]) -> dict[int, str]:
    """The scenes, which are saved only by number."""
    if not DB_PATH.exists():
        return {}
    with closing(sqlite3.connect(DB_PATH)) as db:
        found = (db.execute("SELECT id, text FROM passages WHERE id = ?", (i,)).fetchone() for i in ids)
        return {row[0]: row[1] for row in found if row}


@app.get("/")
def page() -> HTMLResponse:
    return HTMLResponse(PAGE.read_text(encoding="utf-8"))


@app.get("/api/searches")
def searches() -> dict:
    rows = store().all()
    return {
        "numbers": numbers(rows),
        "rows": rows,
        "texts": texts({s["id"] for r in rows for s in r["shown"]}),
    }


@app.post("/api/mark")
def mark(body: Mark) -> dict:
    row = store().get(body.id)
    if not row:
        raise HTTPException(404, "This search is deleted.")
    shown = len(row["shown"])
    if not (body.scene is None if shown == 0 else body.scene is not None and 0 <= body.scene < shown):
        raise HTTPException(422, "There is no such scene in this answer.")
    store().note(body.id, "marks", body.scene, body.mark)
    return {"numbers": numbers(store().all())}


@app.post("/api/delete")
def delete(body: Gone) -> dict:
    store().delete(body.id)
    return {"numbers": numbers(store().all())}


if __name__ == "__main__":
    uvicorn.run(app, host=HOST, port=PORT)
