import numpy as np
import pytest

from twice_told import embed
from twice_told.embed import PREFIX, normalize, request, version
from twice_told.evaluate import find_ranks, mrr, recall, shorten


def test_vectors_get_length_one():
    assert np.linalg.norm(normalize(np.array([[3.0, 4.0], [0.0, 9.0]])), axis=1) == pytest.approx(1)


def test_place_of_the_right_scene():
    scenes = normalize(np.array([[1.0, 0.0], [1.0, 1.0], [0.0, 1.0]]))
    queries = normalize(np.array([[1.0, 0.1], [1.0, 0.1], [0.1, 1.0]]))
    assert find_ranks(queries, scenes, np.array([0, 2, 2])).tolist() == [1, 3, 1]


def test_recall_and_mrr():
    ranks = np.array([1, 2, 40, 10])
    assert recall(ranks, 10) == 0.75 and recall(ranks, 1) == 0.25
    assert mrr(ranks) == pytest.approx((1 + 1 / 2 + 1 / 40 + 1 / 10) / 4)


def test_short_vectors_have_length_one_again():
    assert shorten(np.array([[3.0, 4.0, 5.0]]), 2).tolist() == [pytest.approx([0.6, 0.8])]


def test_each_model_is_told_what_is_a_story_and_what_is_a_scene():
    old = request("hello", "query", "gemini-embedding-001")
    assert old["contents"] == "hello" and old["config"] == {"task_type": "RETRIEVAL_QUERY"}
    new = request("hello", "document", "gemini-embedding-2")
    assert new["contents"] == PREFIX["document"] + "hello" and "config" not in new


def test_new_instructions_give_a_new_name(monkeypatch):
    before = version()
    monkeypatch.setitem(embed.PREFIX, "document", "something else: ")
    assert version() != before
    assert version("gemini-embedding-001") == "gemini-embedding-001"
