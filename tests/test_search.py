import pytest

from twice_told import search
from twice_told.rerank import Reply, rerank

SCENE = {"title": "Emma", "author": "Jane Austen", "story": None, "part": None, "heading": "CHAPTER I"}


@pytest.mark.parametrize(
    "facts, expected",
    [
        ({}, "Emma, Jane Austen, CHAPTER I"),
        ({"part": "PART TWO"}, "Emma, Jane Austen, PART TWO, CHAPTER I"),
        ({"story": "EMMA"}, "Emma, Jane Austen, CHAPTER I"),
        ({"story": "FAMILY HAPPINESS"}, "Family Happiness (in Emma), Jane Austen, CHAPTER I"),
        ({"story": "THE KISS", "heading": "THE KISS"}, "The Kiss (in Emma), Jane Austen"),
    ],
)
def test_source(facts, expected):
    assert search.source(SCENE | facts) == expected


def test_answer_is_empty_when_nothing_is_similar(monkeypatch):
    scenes = [{"id": i, "book_id": i, "text": "t"} for i in range(5)]
    poor = [{"scene": n, "grade": 1, "reason": ""} for n in range(1, 6)]
    monkeypatch.setattr(search, "search", lambda story: scenes)
    monkeypatch.setattr(search, "rerank", lambda *a: rerank(*a, ask=lambda *q: Reply(poor)))
    assert search.answer("story") == []


def test_a_story_never_gets_a_hidden_book(monkeypatch):
    asked = {}
    monkeypatch.setattr(search, "embed", lambda *a: None)
    monkeypatch.setattr(search, "shorten", lambda *a: ["vector"])
    monkeypatch.setattr(search, "find", lambda vector, limit, **more: asked.update(more) or [])
    search.search("my story")
    assert asked == {"without": tuple(search.HIDDEN)} and 16 in search.HIDDEN
