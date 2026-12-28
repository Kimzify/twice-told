import json

import pytest
from fastapi.testclient import TestClient

from twice_told import constants, gemini, saved, settings, web
from twice_told.library import DB_PATH
from twice_told.rerank import from_book

pytestmark = pytest.mark.skipif(not DB_PATH.exists(), reason="needs the books")


def test_a_test_search_never_reaches_gemini(monkeypatch, tmp_path):
    def paid():
        raise AssertionError("Gemini was asked")

    monkeypatch.setattr(gemini, "make_client", paid)
    monkeypatch.setattr(saved, "FILE", tmp_path / "searches.db")
    monkeypatch.setattr(settings, "INVITE", "")
    for name in ("search", "rerank", "store"):  # so that they are put back after the test
        monkeypatch.setattr(web, name, getattr(web, name))
    web.use_constants()
    client = TestClient(web.app, base_url="http://127.0.0.1:8001")
    reply = client.post("/api/search", json={"story": "We were dry and warm, and it rained all night long."})
    found, done = [json.loads(line) for line in reply.text.splitlines()]
    assert len(found["books"]) == 20
    assert [r["grade"] for r in done["results"]] == [3, 2, 2]
    # A search with constants must not be judged later as a real one.
    assert (tmp_path / "test_searches.db").exists() and not (tmp_path / "searches.db").exists()


def test_the_quotes_are_in_the_scenes():
    for scene in constants.rerank("", constants.search(""), "")[0][:3]:
        assert scene["quote"] == from_book(scene["quote"], scene["text"])


@pytest.mark.parametrize("name", ["K_SERVICE", "INVITE"])
def test_invited_people_never_get_constants(monkeypatch, name):
    monkeypatch.setattr(web.sys, "argv", ["web", "--test"])
    monkeypatch.setattr(settings, "INVITE", "secret" if name == "INVITE" else "")
    if name == "K_SERVICE":
        monkeypatch.setenv(name, "x")
    monkeypatch.setattr(web.uvicorn, "run", lambda *a, **k: pytest.fail("it started"))
    with pytest.raises(SystemExit):
        web.main()
