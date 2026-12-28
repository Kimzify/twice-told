import sqlite3
import time
from concurrent.futures import ThreadPoolExecutor
from functools import cache

import pytest

from twice_told import gemini, library, scenes
from twice_told.clean import SCENE_BREAK
from twice_told.prices import PRICES
from twice_told.scenes import (
    MAX_WORDS,
    cut,
    find_all,
    find_starts,
    load_chapters,
    number,
    save,
    words,
)


def para(n: int, name: str = "w") -> str:
    return " ".join([name] * n)


def reply(*starts: int) -> dict:
    return {"scenes": [{"start": s, "change": "x"} for s in starts], "tokens_in": 1, "tokens_out": 1}


@pytest.fixture(autouse=True)
def answers(tmp_path, monkeypatch):
    monkeypatch.setattr(scenes, "ANSWERS", tmp_path)
    monkeypatch.setattr(gemini, "FLEX_WAITS", (0, 0))
    for made_up in ("m", "m1", "m2"):
        monkeypatch.setitem(PRICES, made_up, (0, 0))


def test_paragraphs_are_numbered_from_one():
    assert number(["A.", "B."]) == "[1] A.\n\n[2] B."


def test_cuts_where_the_model_says():
    a, b, c = para(200, "a"), para(200, "b"), para(200, "c")
    assert cut([a, b, c], {1, 3}) == [[a, b], [c]]


def test_authors_own_break_always_cuts_and_is_not_kept_as_text():
    a, b = para(200, "a"), para(200, "b")
    assert cut([a, SCENE_BREAK, b], {1}) == [[a], [b]]


def test_tiny_scene_joins_its_shorter_neighbour():
    long, tiny, short = para(500, "l"), para(20, "t"), para(200, "s")
    assert cut([long, tiny, short], {1, 2, 3}) == [[long], [tiny, short]]
    assert cut([short, tiny, long], {1, 2, 3}) == [[short, tiny], [long]]


def test_long_scene_is_split_into_similar_pieces_between_paragraphs():
    pieces = cut([para(100)] * 25, {1})
    assert [words(p) for p in pieces] == [800, 800, 900]


def test_one_huge_paragraph_is_left_whole():
    assert cut([para(1500)], {1}) == [[para(1500)]]


def test_splitting_never_leaves_a_tiny_piece():
    greeting, letter, reply_ = para(2, "g"), para(2400, "l"), para(300, "r")
    assert cut([greeting, letter], {1}) == [[greeting, letter]]
    assert cut([greeting, letter, reply_], {1}) == [[greeting, letter], [reply_]]


def test_the_same_question_is_only_paid_for_once():
    calls = []

    def ask(text, model):
        calls.append(model)
        return reply(1, 2)

    for model in ("m1", "m1", "m2"):
        assert list(find_starts(["A.", "B."], model, ask).starts) == [1, 2]
    assert calls == ["m1", "m2"]


def test_wrong_answer_is_an_error_and_is_not_saved():
    with pytest.raises(ValueError, match=r"don't exist: \[3\]"):
        find_starts(["A.", "B."], "m", lambda *_: reply(1, 3))
    with pytest.raises(ValueError, match="no scenes"):
        find_starts(["A.", "B."], "m", lambda *_: reply())
    assert list(find_starts(["A.", "B."], "m", lambda *_: reply(1)).starts) == [1]


class Refused(Exception):
    def __init__(self, status, name="status_code"):
        setattr(self, name, status)


def failing(errors: list):
    calls = []

    def ask(text, model):
        calls.append(text)
        time.sleep(0.01)  # real answers take time, and the limits rely on that
        if len(calls) <= len(errors):
            raise errors[len(calls) - 1]
        return reply(1)

    return ask, calls


@pytest.mark.parametrize("name", ["status_code", "code"])  # Google's library uses both
def test_busy_server_is_asked_again(name):
    ask, calls = failing([Refused(429, name), Refused(503, name)])
    answers, failures, _ = find_all({(1, 1): ["A."]}, ask)
    assert len(calls) == 3 and (1, 1) in answers and not failures


def test_threads_starting_together_share_one_client(monkeypatch):
    made = []

    @cache
    def slow_client():
        time.sleep(0.02)
        made.append(1)
        return object()

    monkeypatch.setattr(gemini, "make_client", slow_client)
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(lambda _: gemini.gemini(), range(8)))
    assert len(made) == 1


@pytest.mark.parametrize("name", ["status_code", "code"])
def test_refusal_is_not_asked_again_and_is_reported(name):
    ask, calls = failing([Refused(402, name)])
    answers, failures, _ = find_all({(1, 1): ["A."]}, ask)
    assert len(calls) == 1 and not answers and "Refused" in failures[1, 1]


def test_a_blocked_chapter_is_one_scene_and_not_a_failure():
    ask, calls = failing([gemini.Blocked("refused")])
    answers, failures, dollars = find_all({(1, 1): ["A.", "B."]}, ask)
    assert len(calls) == 1 and not failures and dollars == 0
    assert list(answers[1, 1].starts) == [1]


def many(n: int) -> dict:
    return {(1, i): [f"Chapter {i}."] for i in range(n)}


def test_stops_after_too_many_failures(monkeypatch):
    monkeypatch.setattr(scenes, "AT_ONCE", 1)
    ask, calls = failing([Refused(402)] * 100)
    find_all(many(100), ask)
    assert len(calls) < 20


def test_stops_at_the_spending_limit(monkeypatch):
    monkeypatch.setattr(scenes, "AT_ONCE", 1)
    calls = []

    def ask(text, model):
        calls.append(text)
        time.sleep(0.01)  # real answers take time, and the limits rely on that
        return reply(1) | {"tokens_in": 4_000_000}  # $3 each

    _, _, dollars = find_all(many(100), ask)
    assert dollars > scenes.MAX_DOLLARS and len(calls) < 20


def test_scenes_are_saved_in_order():
    chapters = {(7, 1): [para(200, "a"), para(200, "b")], (7, 2): [para(200, "c")]}
    answers, _, _ = find_all(chapters, lambda text, _: reply(*range(1, text.count("[") + 1)))
    db = sqlite3.connect(":memory:")
    assert save(db, chapters, answers) == 3
    rows = db.execute("SELECT book_id, chapter, position, words, substr(text, 1, 1) FROM passages")
    assert rows.fetchall() == [(7, 1, 1, 200, "a"), (7, 1, 2, 200, "b"), (7, 2, 1, 200, "c")]


@pytest.mark.skipif(not library.DB_PATH.exists(), reason="needs the book database")
def test_no_word_of_a_real_book_is_lost_or_moved():
    for _, paragraphs in load_chapters(64317):
        pieces = cut(paragraphs, set(range(1, len(paragraphs), 7)))
        assert [p for s in pieces for p in s] == [p for p in paragraphs if p != SCENE_BREAK]
        assert all(words(s) <= MAX_WORDS * 1.5 for s in pieces)


def test_long_chapter_is_asked_in_parts_that_begin_with_a_whole_scene(monkeypatch):
    monkeypatch.setattr(scenes, "MAX_ASK", 40)
    asked = []

    def ask(text, model):
        asked.append(text.count("["))
        return reply(*(n for n in (1, 3) if n <= asked[-1]))

    chapter = [para(10, name) for name in "abcdefg"]
    # Parts: a-d, then c-f because c began the last scene, then e-g, where the chapter ends.
    assert list(find_starts(chapter, "m", ask).starts) == [1, 3, 5, 7]
    assert asked == [4, 4, 3]


def test_long_chapter_without_a_second_scene_still_moves_on(monkeypatch):
    monkeypatch.setattr(scenes, "MAX_ASK", 20)
    answer = find_starts([para(10, n) for n in "abcde"], "m", lambda *_: reply(1))
    assert list(answer.starts) == [1, 3, 5]


def test_saved_answers_do_not_count_as_new_costs():
    ask = lambda text, _: reply(1) | {"tokens_in": 1_000_000}
    assert find_all({(1, 1): ["A."]}, ask)[2] > 0
    assert find_all({(1, 1): ["A."]}, ask)[2] == 0
