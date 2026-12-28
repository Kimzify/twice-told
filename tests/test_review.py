import sqlite3

import pytest
from fastapi.testclient import TestClient

from twice_told import library, pack, review, saved


def row(letter, shown=2, marks=None, votes=None, failed=""):
    scenes = [{"id": n + 1, "title": "Emma"} for n in range(shown)]
    return {"id": letter * 32, "story": "s", "shown": scenes, "read": [], "failed": failed,
            "marks": marks or {}, "votes": votes or {}}  # fmt: skip


def test_the_numbers_count_only_what_is_known():
    n = review.numbers([
        row("a", marks={"scene1": "right", "scene2": "wrong"}, votes={"scene1": "up"}),
        row("b", marks={"scene1": "partly", "scene2": "wrong"}, votes={"scene1": "down"}),
        row("c", marks={"scene1": "right"}),  # one scene is not marked yet
        row("d", marks={"scene1": None}),  # a mark that was taken away
        row("e", shown=0, marks={"none": "right"}),
        row("f", shown=0, failed="broken"),
    ])  # fmt: skip
    assert (n["searches"], n["failed"], n["marked"]) == (6, 1, 4)
    assert n["at least one right"] == {"part": 1, "whole": 2}
    assert n["first scene right"] == {"part": 2, "whole": 3}
    assert n["scenes right"] == {"part": 2, "whole": 5}
    assert n["right to show nothing"] == {"part": 1, "whole": 1}
    assert n["thumbs up"] == {"part": 1, "whole": 2}


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setattr(saved, "FILE", tmp_path / "searches.db")
    monkeypatch.setattr(review, "store", saved.File)
    monkeypatch.setattr(library, "DB_PATH", tmp_path / "none.db")
    saved.File().add(row("a"))
    return TestClient(review.app, base_url="http://127.0.0.1:8010")


def test_mark_and_delete(client):
    assert "Check the answers" in client.get("/").text
    assert client.post("/api/mark", json={"id": "a" * 32, "scene": 0, "mark": "right"}).json()["numbers"]["marked"] == 1
    assert client.get("/api/searches").json()["rows"][0]["marks"] == {"scene1": "right"}
    assert client.post("/api/mark", json={"id": "a" * 32, "scene": 2, "mark": "right"}).status_code == 422
    assert client.post("/api/mark", json={"id": "b" * 32, "scene": 0, "mark": "right"}).status_code == 404
    assert client.post("/api/delete", json={"id": "a" * 32}).json()["numbers"]["searches"] == 0


def test_other_websites_cannot_read_the_stories(client):
    assert client.get("/api/searches", headers={"Host": "example.com"}).status_code == 400
    assert client.post("/api/delete", content='{"id": "x"}', headers={"Content-Type": "text/plain"}).status_code == 422


def test_the_packed_library_has_the_scenes_but_not_the_chapters(tmp_path):
    with sqlite3.connect(tmp_path / "a.db") as db:
        db.execute("CREATE TABLE chapters (heading, text)")
        db.execute("CREATE TABLE passages (text)")
        db.execute("INSERT INTO chapters VALUES ('I', 'long')")
        db.execute("INSERT INTO passages VALUES ('scene')")
    pack.copy_books(tmp_path / "a.db", tmp_path / "b.db")
    small = sqlite3.connect(tmp_path / "b.db")
    assert small.execute("SELECT * FROM chapters").fetchall() == [("I", "")]
    assert small.execute("SELECT * FROM passages").fetchall() == [("scene",)]
    assert sqlite3.connect(tmp_path / "a.db").execute("SELECT text FROM chapters").fetchone() == ("long",)
