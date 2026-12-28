import json
import re
import sqlite3
from xml.etree import ElementTree

import pytest

from twice_told import reading
from twice_told.library import DB_PATH
from twice_told.search import HIDDEN

URL = "https://somebody.example/library/"
THEMES = json.loads(reading.READING.read_text(encoding="utf-8"))["themes"]
TEMPLATE = "<title>{title}</title>{tags}<style>p { margin: 0 }</style><a href='{root}'></a>{friend}<h1>{heading}</h1>{body}"


@pytest.fixture
def out(tmp_path):
    (tmp_path / reading.TEMPLATE).write_text(TEMPLATE)
    (tmp_path / "out").mkdir()
    made = reading.write(tmp_path, tmp_path / "out", URL, 30832, "<!-- statistics -->")
    assert len(made) == len(set(made)) == len(THEMES) + 4
    return tmp_path / "out"


@pytest.mark.skipif(not DB_PATH.exists() or not DB_PATH.stat().st_size, reason="the books are not here")
def test_every_quote_is_in_its_scene_word_for_word():
    db = sqlite3.connect(DB_PATH)
    for scene in (s for t in THEMES for s in t["scenes"]):
        book, title, author, text = db.execute(
            "SELECT b.id, b.title, b.author, p.text FROM passages p JOIN books b ON b.id = p.book_id WHERE p.id = ?", [scene["scene"]]
        ).fetchone()
        assert (book, title, author) == (scene["book"], scene["title"], scene["author"])
        assert scene["quote"] in text, title
    db.close()


def test_the_subjects_are_complete():
    known = {b["id"] for b in reading.books()}
    assert len({t["slug"] for t in THEMES}) == len({t["about"] for t in THEMES}) == len(THEMES)
    for theme in THEMES:
        assert re.fullmatch(r"[a-z-]+", theme["slug"]) and len(theme["about"]) <= 160
        assert len(theme["scenes"]) >= 3 and all(s["book"] in known for s in theme["scenes"])


def test_every_page_has_its_own_words_and_working_links(out):
    pages = sorted(out.rglob("index.html"))
    titles = set()
    for file in pages:
        html = file.read_text()
        path = file.parent.relative_to(out).as_posix() + "/"
        assert f'<link rel="canonical" href="{URL}{path}">' in html and "<!-- statistics -->" in html
        assert html.count("<h1>") == 1 and "{root}" not in html and "p { margin: 0 }" in html
        crumbs = json.loads(html.split('ld+json">')[1].split("</script>")[0])
        assert crumbs["itemListElement"][-1]["item"] == URL + path
        titles.add(re.search("<title>(.*?)</title>", html)[1])
        for link in re.findall(r'href="(\.\./[^"]*)"', html):
            target = (file.parent / link).resolve()
            assert target == out.resolve() or (target / "index.html").exists(), link
    assert len(titles) == len(pages)


def test_the_sitemap_and_the_list_for_assistants_name_every_page(out):
    places = [e.text for e in ElementTree.parse(out / "sitemap.xml").iter() if e.tag.endswith("loc")]
    assert places[0] == URL and len(places) == len(THEMES) + 4
    short = (out / "llms.txt").read_text()
    assert short.startswith("# Twice Told\n") and all(place in short for place in places)


def test_hidden_books_are_not_in_the_list(out):
    html = (out / "books/index.html").read_text()
    assert HIDDEN and not any(f"/ebooks/{number}\"" in html for number in HIDDEN)
    assert html.count("/ebooks/") == len(reading.books())


def test_a_quote_that_stops_early_says_so():
    assert reading.quoted("He said it.") == "<p>He said it.</p>"
    assert reading.quoted("He went,") == "<p>He went …</p>"
    assert reading.quoted("“I wanted it.").endswith("it. …”</p>")
    assert reading.quoted("a < b.\n\nc.") == "<p>a &lt; b.</p><p>c.</p>"
