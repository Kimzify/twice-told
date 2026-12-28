"""Keep what people asked and what they got, to check how good the search is.

On your own computer this is the file data/searches.db. Online it is Firestore, Google's database,
because a site on Cloud Run forgets its files when it sleeps. Set TWICE_TOLD_STORE=firestore for that.

A search is only saved when the person says yes. It is saved without a name, an address or anything else
about the person, and deleted after KEEP_DAYS. The same place counts the searches of each day, so that the
daily limit holds after a restart.
"""

import json
import os
import sqlite3
from contextlib import closing
from datetime import UTC, datetime, timedelta
from functools import cache

from twice_told.library import ROOT

FILE = ROOT / "data" / "searches.db"  # personal stories: data/ is not in git, keep it that way
KEEP_DAYS = 180  # the page promises 6 months


def now() -> datetime:
    return datetime.now(UTC)


def key(scene: int | None) -> str:
    """The name of a shown scene in votes and marks. None: nothing was shown."""
    return "none" if scene is None else f"scene{scene + 1}"


def has_scene(search: dict, scene: int | None) -> bool:
    """Can this scene get a vote or a mark? None is only right when nothing was shown."""
    shown = len(search["shown"])
    return shown == 0 if scene is None else 0 <= scene < shown


def stamped(row: dict) -> dict:
    """A new search, with its time and with room for votes (from people) and marks (from us)."""
    return row | {"time": now().isoformat(timespec="seconds"), "votes": {}, "marks": {}}


class File:
    """One SQLite file."""

    def open(self) -> sqlite3.Connection:
        if not FILE.exists():
            FILE.parent.mkdir(exist_ok=True)
            # Only this computer's user can read the file.
            os.close(os.open(FILE, os.O_WRONLY | os.O_CREAT, 0o600))
        db = sqlite3.connect(FILE, timeout=10, isolation_level=None)
        db.execute("CREATE TABLE IF NOT EXISTS searches (id TEXT PRIMARY KEY, expires TEXT, row TEXT)")
        db.execute("CREATE TABLE IF NOT EXISTS days (day TEXT PRIMARY KEY, used INTEGER NOT NULL)")
        return db

    def take(self, limit: int) -> bool:
        """Use one search of today. False when there are none left."""
        with closing(self.open()) as db:
            # One statement, so two searches at the same time can't both take the last one.
            done = db.execute(
                "INSERT INTO days SELECT ?, 1 WHERE ? > 0 "
                "ON CONFLICT (day) DO UPDATE SET used = used + 1 WHERE used < ?",
                (now().date().isoformat(), limit, limit),
            )
            return done.rowcount == 1

    def add(self, row: dict) -> None:
        with closing(self.open()) as db:
            db.execute("DELETE FROM searches WHERE expires < ?", (now().isoformat(),))
            expires = (now() + timedelta(days=KEEP_DAYS)).isoformat()
            db.execute("INSERT INTO searches VALUES (?, ?, ?)", (row["id"], expires, json.dumps(stamped(row))))

    def get(self, search_id: str) -> dict | None:
        with closing(self.open()) as db:
            found = db.execute("SELECT row FROM searches WHERE id = ?", (search_id,)).fetchone()
        return json.loads(found[0]) if found else None

    def note(self, search_id: str, kind: str, scene: int | None, value: str | None) -> None:
        """Write a vote or a mark. The last one counts."""
        path = f"$.{kind}.{key(scene)}"
        with closing(self.open()) as db:
            db.execute("UPDATE searches SET row = json_set(row, ?, ?) WHERE id = ?", (path, value, search_id))

    def all(self) -> list[dict]:
        """Every saved search, the newest first."""
        with closing(self.open()) as db:
            rows = [json.loads(r) for (r,) in db.execute("SELECT row FROM searches WHERE expires >= ?", (now().isoformat(),))]
        return sorted(rows, key=lambda r: r["time"], reverse=True)

    def delete(self, search_id: str) -> None:
        with closing(self.open()) as db:
            db.execute("DELETE FROM searches WHERE id = ?", (search_id,))


class Firestore:
    """The same, in Google's database. `expires` is deleted by a rule there, see deploy/DEPLOY.md."""

    WAIT = 10  # seconds

    def __init__(self, client=None) -> None:
        if client is None:
            from google.cloud import firestore

            client = firestore.Client()
        self.client = client

    def search(self, search_id: str):
        return self.client.collection("searches").document(search_id)

    def take(self, limit: int) -> bool:
        from google.cloud import firestore

        day = self.client.collection("days").document(now().date().isoformat())

        @firestore.transactional
        def once(transaction) -> bool:
            used = (day.get(transaction=transaction, timeout=self.WAIT).to_dict() or {}).get("used", 0)
            if used >= limit:
                return False
            transaction.set(day, {"used": used + 1})
            return True

        return once(self.client.transaction())

    def add(self, row: dict) -> None:
        expires = now() + timedelta(days=KEEP_DAYS)
        self.search(row["id"]).set(stamped(row) | {"expires": expires}, timeout=self.WAIT)

    def get(self, search_id: str) -> dict | None:
        return self.plain(self.search(search_id).get(timeout=self.WAIT).to_dict())

    def note(self, search_id: str, kind: str, scene: int | None, value: str | None) -> None:
        self.search(search_id).update({f"{kind}.{key(scene)}": value}, timeout=self.WAIT)

    def all(self) -> list[dict]:
        rows = [self.plain(d.to_dict()) for d in self.client.collection("searches").stream(timeout=60)]
        return sorted(rows, key=lambda r: r["time"], reverse=True)

    def delete(self, search_id: str) -> None:
        self.search(search_id).delete(timeout=self.WAIT)

    @staticmethod
    def plain(row: dict | None) -> dict | None:
        """Without the date that only Firestore needs: it can't be written as JSON."""
        return row and {k: v for k, v in row.items() if k != "expires"}


@cache
def store() -> File | Firestore:
    return Firestore() if os.environ.get("TWICE_TOLD_STORE") == "firestore" else File()
