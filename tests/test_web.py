import json
import sqlite3

import pytest
from fastapi.testclient import TestClient

from twice_told import saved, web

STORY = "I hid how ill I was, because I did not want my family to worry about me."
SCENE = {
    "id": 1, "book_id": 1, "chapter": 1, "position": 2, "title": "Emma", "author": "Jane Austen",
    "story": None, "part": None, "heading": "CHAPTER I", "text": "One.\n\nTwo.", "score": 0.1,
}


@pytest.fixture
def client(monkeypatch, tmp_path):
    monkeypatch.setattr(web, "show", lambda scene: {"title": scene["title"], "links": {}})
    monkeypatch.setattr(saved, "FILE", tmp_path / "searches.db")
    monkeypatch.setattr(web, "store", saved.File)
    monkeypatch.setattr(web, "INVITE", "")
    monkeypatch.setattr(web, "OPEN", False)
    web.told.clear()
    return TestClient(web.app, base_url="http://127.0.0.1:8000")


def fake(monkeypatch, grade=3, error=None):
    asked = []

    def rerank(story, scenes, model):
        asked.append(story)
        if error:
            raise error
        return [s | {"grade": grade, "reason": "r"} for s in scenes], None

    monkeypatch.setattr(web, "search", lambda story: [SCENE])
    monkeypatch.setattr(web, "rerank", rerank)
    return asked


def ask(client, story=STORY, **more):
    reply = client.post("/api/search", json={"story": story, **more})
    return [json.loads(line) for line in reply.text.splitlines()]


def test_every_real_step_is_told_in_order(client, monkeypatch):
    fake(monkeypatch)
    found, done = ask(client)
    assert found == {"step": "found", "books": [{"title": "Emma", "text": "One. Two."}]}
    assert done == {"step": "done", "receipt": done["receipt"], "results": [{"title": "Emma", "links": {}}]}


def test_nothing_fits(client, monkeypatch):
    fake(monkeypatch, grade=1)
    assert ask(client)[-1]["results"] == []


def test_the_glass_gets_the_first_whole_words():
    text = web.peek(SCENE | {"text": "word " * 200})["text"]
    assert len(text) <= web.PEEK and text.endswith("word")


def keep(client, **more):
    """Search, say yes, and get the id of the saved search."""
    return client.post("/api/keep", json={"receipt": ask(client, **more)[-1]["receipt"]}).json()["id"]


@pytest.mark.parametrize("more", [{}, {"save": True}, {"save": False}])  # pages from before still send "save"
def test_nothing_is_saved_before_a_yes(client, monkeypatch, more):
    fake(monkeypatch)
    ask(client, **more)
    assert saved.File().all() == []


def test_a_search_is_saved_with_its_answer_after_a_yes(client, monkeypatch):
    fake(monkeypatch)
    search_id = keep(client)
    (row,) = saved.File().all()
    assert (row["id"], row["story"], row["failed"]) == (search_id, STORY, "")
    assert row["shown"] == [{"id": 1, "book_id": 1, "title": "Emma"}]
    assert row["read"][0]["grade"] == 3 and row["read"][0]["reason"] == "r"
    assert saved.FILE.stat().st_mode & 0o077 == 0


def test_a_second_yes_does_not_wipe_out_the_votes(client, monkeypatch):
    fake(monkeypatch)
    yes = {"receipt": ask(client)[-1]["receipt"]}
    search_id = client.post("/api/keep", json=yes).json()["id"]
    client.post("/api/feedback", json={"id": search_id, "vote": "up", "scene": 0})
    assert client.post("/api/keep", json=yes).json()["id"] == search_id
    assert saved.File().all()[0]["votes"] == {"scene1": "up"}


def test_a_yes_can_be_taken_back(client, monkeypatch):
    fake(monkeypatch)
    search_id = keep(client)
    for wrong in ["", "0" * 32]:
        assert client.post("/api/forget", json={"id": wrong}).status_code == 204
    assert len(saved.File().all()) == 1
    assert client.post("/api/forget", json={"id": search_id}).status_code == 204
    assert saved.File().all() == []


def test_a_story_can_be_deleted_without_an_invite(client, monkeypatch):
    fake(monkeypatch)
    search_id = keep(client)
    monkeypatch.setattr(web, "INVITE", "open-sesame")
    monkeypatch.setattr(web, "OPEN", False)
    assert client.post("/api/keep", json={"receipt": ""}).status_code == 403
    assert client.post("/api/forget", json={"id": search_id}).status_code == 204
    assert saved.File().all() == []


def test_the_privacy_page_can_delete_what_the_page_saved():
    if not web.PRIVACY.exists():
        pytest.skip("the page is not in git")
    name = "'twice-told stories'"
    assert name in web.PRIVACY.read_text(encoding="utf-8")
    assert name in (web.APP / "js/ui/server.js").read_text(encoding="utf-8")


def test_only_our_own_answers_can_be_saved(client, monkeypatch):
    fake(monkeypatch)
    real = ask(client)[-1]["receipt"]
    for wrong in ["", "é.{}", real.replace("family", "friends")]:
        assert client.post("/api/keep", json={"receipt": wrong}).status_code == 422
    assert saved.File().all() == []


def test_the_last_vote_is_added_to_the_search(client, monkeypatch):
    fake(monkeypatch)
    search_id = keep(client)
    for vote in ["up", "down"]:
        assert client.post("/api/feedback", json={"id": search_id, "vote": vote, "scene": 0}).status_code == 204
    assert saved.File().all()[0]["votes"] == {"scene1": "down"}


def test_feedback_when_nothing_fits(client, monkeypatch):
    fake(monkeypatch, grade=1)
    search_id = keep(client)
    assert client.post("/api/feedback", json={"id": search_id, "vote": "down"}).status_code == 204
    (row,) = saved.File().all()
    assert row["votes"] == {"none": "down"} and row["shown"] == [] and row["read"][0]["id"] == 1


def test_the_page_hears_when_saving_fails(client, monkeypatch):
    fake(monkeypatch)

    def broken(self, row):
        raise OSError

    monkeypatch.setattr(saved.File, "add", broken)
    assert client.post("/api/keep", json={"receipt": ask(client)[-1]["receipt"]}).status_code == 503


def test_the_daily_limit_holds_before_anything_is_paid(client, monkeypatch):
    asked = fake(monkeypatch)
    monkeypatch.setattr(web, "LIMIT", 2)
    ask(client), ask(client)
    reply = client.post("/api/search", json={"story": STORY})
    assert (reply.status_code, reply.json()["detail"], len(asked)) == (429, "full", 2)


def test_a_second_try_counts_for_the_limit(client, monkeypatch):
    asked = fake(monkeypatch, error=ValueError("x"))
    monkeypatch.setattr(web, "LIMIT", 1)
    ask(client)
    assert len(asked) == 1


@pytest.fixture
def online(client, monkeypatch):
    monkeypatch.setattr(web, "INVITE", "open-sesame")
    return client


def test_only_invited_people_get_in(online, monkeypatch):
    asked = fake(monkeypatch)
    monkeypatch.setattr(web, "library", lambda: (1, 1))
    for path in ["/", "/js/main.js", "/assets/characters/mori.webp", "/join/wrong"]:
        assert online.get(path).status_code == 403, path
    assert online.post("/api/search", json={"story": STORY}).status_code == 403
    assert online.post("/api/feedback", json={"id": "x", "vote": "up"}).status_code == 403
    online.cookies.set(web.COOKIE, "me.0000")
    assert online.post("/api/search", json={"story": STORY}).status_code == 403
    online.cookies.clear()
    assert not asked

    reply = online.get("/join/open-sesame", follow_redirects=False)
    assert (reply.status_code, reply.headers["location"]) == (303, "/")
    assert "httponly" in reply.headers["set-cookie"].lower()
    assert ask(online)[-1]["step"] == "done"
    monkeypatch.setattr(web, "INVITE", "a new secret")
    assert online.post("/api/search", json={"story": STORY}).status_code == 403


def test_one_browser_cannot_use_up_the_day(online, monkeypatch):
    fake(monkeypatch)
    monkeypatch.setattr(web, "LIMIT_EACH", 1)
    online.get("/join/open-sesame", follow_redirects=False)
    ask(online)
    reply = online.post("/api/search", json={"story": STORY})
    assert (reply.status_code, reply.json()["detail"]) == (429, "you")


def test_the_visitor_is_not_saved_with_the_story(online, monkeypatch):
    fake(monkeypatch)
    online.get("/join/open-sesame", follow_redirects=False)
    keep(online)
    assert online.cookies[web.COOKIE].partition(".")[0] not in json.dumps(saved.File().all())


def test_the_site_does_not_go_online_without_an_invite(monkeypatch):
    monkeypatch.setenv("K_SERVICE", "twice-told")
    monkeypatch.setattr(web, "INVITE", "")
    monkeypatch.setattr(web.uvicorn, "run", lambda *a, **k: pytest.fail("it is open to everyone"))
    with pytest.raises(SystemExit):
        web.main()


@pytest.fixture
def public(online, monkeypatch):
    """Open to everybody, and friends still have their invite."""
    monkeypatch.setattr(web, "OPEN", True)
    return online


def friend(client):
    return {"Authorization": f"Bearer {client.post('/api/join', json={'code': 'open-sesame'}).json()['pass']}"}


def refused(client, headers=None):
    return client.post("/api/search", json={"story": STORY}, headers=headers or {}).json().get("detail")


def test_everybody_can_search_when_the_site_is_open(public, monkeypatch):
    fake(monkeypatch)
    for code in ["", "wrong"]:
        assert public.post("/api/join", json={"code": code}).json() == {"pass": "", "guest": True}
    assert ask(public)[-1]["step"] == "done"
    door = public.post("/api/join", json={"code": "open-sesame"}).json()
    assert door["pass"] and door["guest"] is False


def test_a_guest_has_fewer_searches_than_a_friend(public, monkeypatch):
    fake(monkeypatch)
    monkeypatch.setattr(web, "GUEST_EACH", 1)
    ask(public)
    assert refused(public) == "you"
    assert refused(public, {"Authorization": "Bearer me.0000"}) == "you"  # a false pass is no pass
    assert public.post("/api/search", json={"story": STORY}, headers=friend(public)).status_code == 200


def test_guests_leave_a_part_of_the_day_for_friends(public, monkeypatch):
    asked = fake(monkeypatch)
    monkeypatch.setattr(web, "LIMIT", 10)
    monkeypatch.setattr(web, "GUEST_EACH", 100)
    for _ in range(7):
        ask(public)
    assert refused(public) == "full"
    known = friend(public)
    for _ in range(3):
        assert public.post("/api/search", json={"story": STORY}, headers=known).status_code == 200
    assert refused(public, known) == "full" and len(asked) == 10


def test_a_second_try_of_a_guest_stays_in_the_share_of_guests(public, monkeypatch):
    asked = fake(monkeypatch, error=ValueError("x"))
    monkeypatch.setattr(web, "LIMIT", 2)  # one for guests
    ask(public)
    assert len(asked) == 1


def test_friends_are_asked_too(public, monkeypatch):
    fake(monkeypatch)
    reply = public.post("/api/search", json={"story": STORY}, headers=friend(public))
    assert "receipt" in reply.text and saved.File().all() == []


def test_guests_are_counted_by_the_address_that_google_adds(public, monkeypatch, capsys):
    fake(monkeypatch)
    monkeypatch.setenv("K_SERVICE", "twice-told")
    monkeypatch.setattr(web, "GUEST_EACH", 1)

    def search_from(*path):
        reply = public.post("/api/search", json={"story": STORY}, headers={"X-Forwarded-For": ", ".join(path)})
        if reply.status_code == 200:
            public.post("/api/keep", json={"receipt": json.loads(reply.text.splitlines()[-1])["receipt"]})
        return reply.status_code

    assert search_from("203.0.113.7") == 200
    assert search_from("198.51.100.1", "203.0.113.7") == 429  # the first one is invented by the visitor
    assert search_from("203.0.113.8") == 200
    assert search_from("2001:db8:1:2::1") == 200
    assert search_from("2001:db8:1:2:ffff::9") == 429  # the same home
    assert search_from("2001:db8:1:3::1") == 200
    assert search_from("nonsense") == 200 and search_from("") == 429
    everything = json.dumps(saved.File().all()) + str(web.told) + capsys.readouterr().out
    assert "203.0.113" not in everything and "2001:db8" not in everything


def test_yesterday_is_forgotten(public, monkeypatch):
    fake(monkeypatch)
    web.told[("2020-01-01", "somebody")] = 5
    ask(public)
    assert len(web.told) == 1 and "2020-01-01" not in str(web.told)


def test_the_privacy_page_says_how_to_reach_us(client, monkeypatch):
    monkeypatch.setattr(web, "CONTACT", "")
    assert web.MAKER in web.with_contact("ask: {contact}")
    monkeypatch.setattr(web, "CONTACT", "hello@example.com")
    assert web.with_contact("ask: {contact}") == 'ask: <a href="mailto:hello@example.com">hello@example.com</a>'
    monkeypatch.setattr(web, "CONTACT", '"><script>')
    assert "<script" not in web.with_contact("ask: {contact}")
    if web.PRIVACY.exists():
        assert "{contact}" not in client.get("/privacy.html").text


def test_hidden_books_are_not_in_the_numbers(monkeypatch, tmp_path):
    monkeypatch.setattr(web, "DB_PATH", tmp_path / "books.db")
    with sqlite3.connect(web.DB_PATH) as db:
        db.execute("CREATE TABLE passages (book_id)")
        db.executemany("INSERT INTO passages VALUES (?)", [(1,), (1,), (2,), (16,)])
    monkeypatch.setattr(web, "HIDDEN", {16: "why"})
    assert web.library() == (3, 2)
    monkeypatch.setattr(web, "HIDDEN", {})
    assert web.library() == (4, 3)


PAGE = "https://somebody.example/library/"


@pytest.fixture
def apart(online, monkeypatch):
    """The page is at another address than the server."""
    monkeypatch.setattr(web, "PAGE_URL", PAGE)
    web.origins.append("https://somebody.example")
    yield online
    web.origins.remove("https://somebody.example")


def test_a_page_elsewhere_changes_its_invite_for_a_pass(apart, monkeypatch):
    asked = fake(monkeypatch)
    for code in ["", "wrong"]:
        assert apart.post("/api/join", json={"code": code}).status_code == 403
    for headers in [{}, {"Authorization": "Bearer me.0000"}, {"Authorization": "Bearer open-sesame"}]:
        assert apart.post("/api/search", json={"story": STORY}, headers=headers).status_code == 403
    assert not asked

    card = apart.post("/api/join", json={"code": "open-sesame"}).json()["pass"]
    headers = {"Authorization": f"Bearer {card}"}
    assert apart.post("/api/join", json={}, headers=headers).json() == {"pass": card, "guest": False}
    assert apart.post("/api/search", json={"story": STORY}, headers=headers).status_code == 200
    monkeypatch.setattr(web, "LIMIT_EACH", 1)
    assert apart.post("/api/search", json={"story": STORY}, headers=headers).json()["detail"] == "you"
    monkeypatch.setattr(web, "INVITE", "a new secret")
    assert apart.post("/api/join", json={}, headers=headers).status_code == 403


def test_only_our_own_page_can_read_the_answers(apart):
    def allowed(origin):
        ask_first = {"Origin": origin, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "authorization,content-type"}
        first = apart.options("/api/search", headers=ask_first).headers.get("access-control-allow-origin")
        refused = apart.post("/api/search", json={"story": STORY}, headers={"Origin": origin})
        assert refused.status_code == 403
        return {first, refused.headers.get("access-control-allow-origin")}

    assert allowed("https://somebody.example") == {"https://somebody.example"}
    assert allowed("https://somebody.example.evil.com") == {None}


def test_old_links_lead_to_the_page(apart):
    def goes_to(path):
        reply = apart.get(path, follow_redirects=False)
        return reply.status_code, reply.headers.get("location")

    assert goes_to("/") == (303, PAGE)  # no invite, so none is given away
    assert goes_to("/join/wrong") == (403, None)
    assert goes_to("/join/open-sesame") == (303, f"{PAGE}#open-sesame")
    apart.cookies.set(web.COOKIE, web.signed("me"))
    assert goes_to("/") == (303, f"{PAGE}#open-sesame")


@pytest.mark.parametrize(
    "change, status",
    [({"id": "unknown"}, 404), ({"vote": "maybe"}, 422), ({"scene": 1}, 422), ({"scene": -1}, 422), ({"scene": None}, 422)],
)
def test_wrong_feedback_is_not_saved(client, monkeypatch, change, status):
    fake(monkeypatch)
    vote = {"id": keep(client), "vote": "up", "scene": 0} | change
    assert client.post("/api/feedback", json=vote).status_code == status
    assert saved.File().all()[0]["votes"] == {}


@pytest.mark.parametrize("story", ["", "Too short.", " " * 80, "a" * 1001])
def test_wrong_length_is_refused_before_anything_is_paid(client, monkeypatch, story):
    asked = fake(monkeypatch)
    assert client.post("/api/search", json={"story": story}).status_code == 422
    assert not asked


def test_an_error_is_tried_twice_and_never_shows_the_story(client, monkeypatch, capsys):
    asked = fake(monkeypatch, error=ValueError(f"wrong: {STORY}"))
    assert ask(client)[-1] == {"step": "failed", "why": "broken"}
    printed = capsys.readouterr()
    assert len(asked) == 2 and "family" not in printed.out + printed.err


class Blocked(Exception):
    status_code = 400


def test_a_blocked_story_is_not_sent_again(client, monkeypatch):
    asked = fake(monkeypatch, error=Blocked("{'error': {'code': 'prohibited_content'}}"))
    assert ask(client)[-1] == {"step": "failed", "why": "blocked"}
    assert len(asked) == 1


def test_other_websites_cannot_use_the_search(client, monkeypatch):
    asked = fake(monkeypatch)
    body = json.dumps({"story": STORY})
    # A browser sends this kind of request from any website without asking us first.
    assert client.post("/api/search", content=body, headers={"Content-Type": "text/plain"}).status_code == 422
    wrong = {"Host": "example.com", "Content-Type": "application/json"}
    assert client.post("/api/search", content=body, headers=wrong).status_code == 400
    assert not asked


def test_page_is_marked_live_with_the_real_numbers():
    html = web.connect('<html><body class="x"><p>body</p></body></html>', 23516, 100)
    assert '<body data-live="true" data-scenes="23516" data-books="100" data-unit="books" class="x">' in html
    assert html.count("data-live") == 1


def test_statistics_only_with_a_real_id(monkeypatch):
    page = "<html><head></head><body></body></html>"
    assert "umami" not in web.connect(page, 1, 1)
    monkeypatch.setattr(web, "UMAMI", "0b1e0000-1111-2222-3333-444455556666")
    assert 'data-website-id="0b1e0000-1111-2222-3333-444455556666"></script>\n</head>' in web.connect(page, 1, 1)
    assert "<script async" in web.connect(page, 1, 1)  # a slow Umami must not hold up the page
    monkeypatch.setattr(web, "UMAMI", '"><script>')
    assert "<script" not in web.connect(page, 1, 1)


@pytest.mark.skipif(not web.PAGE.exists(), reason="the page is not in git")
@pytest.mark.parametrize(
    "needed",
    [
        "stage", "view", "edge", "pen", "ask", "story", "mic", "tongue", "count", "hint", "say",
        "book", "above", "back", "give", "below", "more", "titles", "prev", "place", "next", "none", "share", "card", "mine", "line", "send", "keep", "post", "said",
        "friends", "meet", "cast", "rate", "bar", "play", "time", "ending", "speed", "hide", "show",
        "private", "choice", "privacy", "example", "whole", "free", "buy", "shops",
    ],
)
def test_page_has_every_element_the_scripts_use(needed):
    assert f'id="{needed}"' in web.PAGE.read_text(encoding="utf-8")


@pytest.mark.skipif(not web.PAGE.exists(), reason="the page is not in git")
def test_page_and_its_files_are_served(client, monkeypatch):
    monkeypatch.setattr(web, "library", lambda: (23516, 100))
    assert 'data-live="true"' in client.get("/").text
    for path in ["/js/main.js", "/css/base.css", "/css/extras.css", "/data/examples.json", "/assets/characters/mori.webp"]:
        reply = client.get(path)
        assert reply.status_code == 200, path
        assert reply.headers["cache-control"] == "no-cache", path
    assert client.get("/js/%2e%2e/%2e%2e/pyproject.toml").status_code == 404


@pytest.mark.parametrize("position, before, after", [(1, False, True), (2, True, True), (3, True, False)])
def test_a_scene_says_if_the_chapter_goes_on(monkeypatch, tmp_path, position, before, after):
    monkeypatch.setattr(web, "DB_PATH", tmp_path / "books.db")
    with sqlite3.connect(web.DB_PATH) as db:
        db.execute("CREATE TABLE passages (book_id, chapter, position)")
        db.executemany("INSERT INTO passages VALUES (1, 1, ?)", [(1,), (2,), (3,)])
    scene = web.show(SCENE | {"position": position, "grade": 3, "reason": "r", "quote": "One."})
    assert scene["quote"] == "One."
    assert (scene["before"], scene["after"]) == (before, after)
    assert scene["place"] == "CHAPTER I" and not {"id", "score"} & set(scene)


def test_a_scene_from_a_collection_leads_to_the_whole_book(monkeypatch, tmp_path):
    monkeypatch.setattr(web, "DB_PATH", tmp_path / "books.db")
    with sqlite3.connect(web.DB_PATH) as db:
        db.execute("CREATE TABLE passages (book_id, chapter, position)")
        db.execute("INSERT INTO passages VALUES (1, 1, 2)")
    scene = web.show(SCENE | {"title": "Dubliners", "story": "ARABY", "grade": 3, "reason": "r"})
    assert scene["title"] == "Araby"
    assert "keywords=Dubliners+Jane+Austen" in scene["links"]["shops"][0]["url"]
