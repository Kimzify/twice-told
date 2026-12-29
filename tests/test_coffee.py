"""The cup on the first page: a link to our page at Buy Me a Coffee, which is only there when we have one."""

import re

import pytest
from fastapi.testclient import TestClient

from twice_told import constants, front, pages, settings, web

CUP = '<a id="coffee" hidden target="_blank">cup</a>'
LINE = '<ul><li id="coffee" hidden>about the cup</li></ul>'
NAME = "a-name-for-the-tests"  # not a real page
in_design = pytest.mark.skipif(not web.PAGE.exists(), reason="the page is not in git")


@pytest.fixture(autouse=True)
def no_address(monkeypatch):
    monkeypatch.setattr(settings, "COFFEE", "")


def test_without_an_address_everything_stays_hidden():
    assert front.coffee() == "" and front.with_coffee(CUP + LINE) == CUP + LINE
    front.check_coffee()  # an empty setting is fine


@pytest.mark.parametrize("start", ["", "buymeacoffee.com/", "www.buymeacoffee.com/", "https://buymeacoffee.com/", "https://www.buymeacoffee.com/"])
@pytest.mark.parametrize("end", ["", "/"])
def test_the_setting_is_the_name_or_the_whole_address(monkeypatch, start, end):
    monkeypatch.setattr(settings, "COFFEE", start + NAME + end)
    front.check_coffee()
    assert front.coffee() == f"https://buymeacoffee.com/{NAME}"
    html = front.with_coffee(CUP + LINE)
    assert f'<a id="coffee" href="https://buymeacoffee.com/{NAME}" target="_blank">' in html
    assert '<li id="coffee">' in html and "hidden" not in html


@pytest.mark.parametrize(
    "wrong",
    [constants.COFFEE, "https://buymeacoffee.com/", "https://buymeacoffee.com.evil.example/me", "https://evil.example/buymeacoffee.com/me",
     "two words", "<name>", 'me" onclick="', "me?ref=1", "me/shop", "javascript:alert(1)", ".."],
)  # fmt: skip
def test_a_wrong_address_is_never_shown_and_stops_the_start(monkeypatch, wrong):
    monkeypatch.setattr(settings, "COFFEE", wrong)
    assert front.coffee() == "" and "hidden" in front.with_coffee(CUP)
    with pytest.raises(SystemExit):
        front.check_coffee()


def test_the_example_of_the_test_leads_to_nobody():
    # example.com is kept free for examples: https://www.rfc-editor.org/rfc/rfc2606
    assert constants.COFFEE.startswith("https://example.com/")


@pytest.fixture
def app(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "OPEN", False)
    for name, text in {"index.html": f'<meta charset="utf-8"><body >{CUP}</body>', "privacy.html": LINE}.items():
        (tmp_path / "app").mkdir(exist_ok=True)
        (tmp_path / "app" / name).write_text(text)
    for folder in ("css", "js", "assets", "data"):
        (tmp_path / "app" / folder).mkdir()
    (tmp_path / "out" / ".git").mkdir(parents=True)
    monkeypatch.setattr(pages, "APP", tmp_path / "app")
    monkeypatch.setattr(pages, "library_size", lambda: (2, 1))
    monkeypatch.setattr(pages.sys, "argv", ["pages", str(tmp_path / "out"), "https://server.example"])
    return tmp_path / "out"


def test_the_published_pages_follow_the_setting(app, monkeypatch):
    pages.main()
    for name in ("index.html", "privacy.html"):
        assert 'id="coffee" hidden' in (app / name).read_text()
    monkeypatch.setattr(settings, "COFFEE", NAME)
    pages.main()
    assert f'href="https://buymeacoffee.com/{NAME}"' in (app / "index.html").read_text()
    assert '<li id="coffee">' in (app / "privacy.html").read_text()


def test_the_example_can_not_be_published(app, monkeypatch):
    monkeypatch.setattr(settings, "COFFEE", constants.COFFEE)
    with pytest.raises(SystemExit):
        pages.main()
    assert not (app / "index.html").exists()


@in_design
def test_the_page_has_one_cup_and_no_part_of_the_other_company(monkeypatch):
    html = web.PAGE.read_text(encoding="utf-8")
    private = web.PRIVACY.read_text(encoding="utf-8")
    assert html.count('<a id="coffee" hidden') == 1 and private.count('<li id="coffee" hidden>') == 1
    (link,) = re.findall(r'<a id="coffee".*?</a>', html, re.S)
    assert 'target="_blank"' in link and "noopener" in link and 'aria-label="Buy me a coffee' in link
    files = [f for f in web.APP.rglob("*") if f.suffix in (".html", ".js", ".css")]
    for file in files:
        text = file.read_text(encoding="utf-8").lower()
        assert "buymeacoffee.com" not in text and "example.com/buy" not in text, file.name


@in_design
def test_the_test_site_shows_the_example(monkeypatch):
    for name in ("search", "rerank", "store"):
        monkeypatch.setattr(web, name, getattr(web, name))
    monkeypatch.setattr(web.saved, "FILE", web.saved.FILE)
    monkeypatch.setattr(front, "coffee", front.coffee)
    monkeypatch.setattr(web, "library_size", lambda: (2, 1))
    monkeypatch.setattr(settings, "INVITE", "")
    monkeypatch.setattr(settings, "PAGE_URL", "")
    client = TestClient(web.app, base_url="http://127.0.0.1:8000")
    assert 'id="coffee" hidden' in client.get("/").text and 'id="coffee" hidden' in client.get("/privacy.html").text
    web.use_constants()
    assert f'<a id="coffee" href="{constants.COFFEE}"' in client.get("/").text
    assert '<li id="coffee">' in client.get("/privacy.html").text
