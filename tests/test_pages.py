import pytest

from twice_told import pages, web

HTML = """<html><head>
  <meta charset="utf-8">
  <link rel="stylesheet" href="css/base.css">
</head><body><p>the <body> of</p>
<script type="module" src="js/main.js"></script></body></html>"""
SERVER = "https://server.example"


@pytest.fixture
def app(tmp_path):
    files = {"index.html": HTML, "privacy.html": "ask: {contact}", "css/base.css": "a", "js/main.js": "b", "assets/mori.webp": "c", "data/examples.json": "[]"}
    for name, text in files.items():
        file = tmp_path / "app" / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(text)
    (tmp_path / "app" / "js" / ".DS_Store").write_text("private")
    (tmp_path / "out").mkdir()
    return tmp_path / "app"


def build(app):
    return pages.build(app, app.parent / "out", SERVER, (23516, 100))


def test_the_page_knows_its_server_and_its_files(app):
    folder = build(app)
    out = app.parent / "out"
    html = (out / "index.html").read_text()
    assert f'<body data-server="{SERVER}" data-live="true" data-scenes="23516" data-books="100"' in html
    assert html.count("data-server") == 1 and "noindex" in html
    for link in [f"{folder}/css/base.css", f"{folder}/js/main.js"]:
        assert f'"{link}"' in html and (out / link).exists()
    assert (out / "assets/mori.webp").exists() and (out / "data/examples.json").exists()
    assert not list(out.rglob(".DS_Store"))


def test_the_privacy_page_is_published_too(app, monkeypatch):
    monkeypatch.setattr(web, "CONTACT", "hello@example.com")
    build(app)
    assert "mailto:hello@example.com" in (app.parent / "out" / "privacy.html").read_text()


def test_the_invite_is_taken_before_the_statistics_start(app, monkeypatch):
    monkeypatch.setattr(web, "UMAMI", "0b1e0000-1111-2222-3333-444455556666")
    monkeypatch.setattr(web, "INVITE", "open-sesame")
    build(app)
    html = (app.parent / "out" / "index.html").read_text()
    assert html.index("history.replaceState") < html.index("umami") and 'data-exclude-hash="true"' in html
    assert "open-sesame" not in html


def test_only_the_last_version_stays(app):
    made = []
    for text in ["one", "two", "two", "three"]:
        (app / "js" / "main.js").write_text(text)
        made.append(build(app))
    assert made[1] == made[2] and len(set(made)) == 3
    assert {f.name for f in (app.parent / "out").glob("v-*")} == {made[2], made[3]}


def test_a_wrong_folder_is_not_touched(tmp_path, monkeypatch):
    (tmp_path / "data").mkdir()
    monkeypatch.setattr(pages.sys, "argv", ["pages", str(tmp_path), SERVER])
    with pytest.raises(SystemExit):
        pages.main()
    assert (tmp_path / "data").exists()


def test_the_page_can_have_two_servers(app, monkeypatch):
    out = app.parent / "out"
    (out / ".git").mkdir()
    monkeypatch.setattr(pages, "APP", app)
    monkeypatch.setattr(pages, "library", lambda: (23516, 100))
    monkeypatch.setattr(pages.sys, "argv", ["pages", str(out), "https://laptop.example/", SERVER])
    pages.main()
    assert f'data-server="https://laptop.example {SERVER}"' in (out / "index.html").read_text()
    monkeypatch.setattr(pages.sys, "argv", ["pages", str(out), SERVER, 'https://x" onload="'])
    with pytest.raises(SystemExit):
        pages.main()
