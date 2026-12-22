import numpy as np
import pytest
from qdrant_client import QdrantClient

from twice_told import store


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(store, "DIMENSIONS", 2)
    return QdrantClient(":memory:")


FACTS = {7: {"title": "A"}, 9: {"title": "B"}, 12: {"title": "C"}}
VECTORS = np.array([[1.0, 0.0, 5.0], [0.0, 1.0, 5.0], [1.0, 1.0, 5.0]])
# Scene 7 has two experiences, scene 9 has none.
CARD_IDS = np.array([7, 7, 12])
CARDS = np.array([[-1.0, 0.0, 5.0], [0.0, 1.0, 5.0], [1.0, 0.0, 5.0]])


def test_nearest_scene_comes_back_with_its_own_facts(client):
    store.build(client, np.array([7, 9, 12]), VECTORS, CARD_IDS, CARDS, FACTS)
    found = store.nearest(client, np.array([0.1, 1.0]), limit=2, cards=False)
    assert [(p.id, p.payload["title"]) for p in found] == [(9, "B"), (12, "C")]


def test_building_twice_leaves_no_old_scenes(client):
    store.build(client, np.array([7, 9, 12]), VECTORS, CARD_IDS, CARDS, FACTS)
    store.build(client, np.array([7]), VECTORS[:1], CARD_IDS[:1], CARDS[:1], {7: {"title": "A"}})
    assert client.count(store.COLLECTION).count == 1


def test_vectors_of_other_scenes_are_refused(client):
    with pytest.raises(ValueError):
        store.build(client, np.array([7, 9, 13]), VECTORS, CARD_IDS, CARDS, FACTS)


def test_text_and_card_count_together(client):
    store.build(client, np.array([7, 9, 12]), VECTORS, CARD_IDS, CARDS, FACTS)
    found = store.nearest(client, np.array([0.1, 1.0]), limit=3)
    # By text: 9, 12, 7. By card: 7 (its second experience fits), 12. Scene 9 has no card.
    assert {p.id for p in found} == {7, 9, 12}
    assert found[-1].id == 9


def test_cards_of_unknown_scenes_are_refused(client):
    with pytest.raises(ValueError):
        store.build(client, np.array([7, 9, 12]), VECTORS, np.array([7, 7, 99]), CARDS, FACTS)


def test_equal_scores_always_come_in_the_same_order(client):
    # Scene 9 is first by text and second by card, scene 7 the other way around.
    texts = np.array([[0.5, 1.0], [0.0, 1.0]])
    cards = np.array([[0.0, 1.0], [0.5, 1.0]])
    facts = {7: FACTS[7], 9: FACTS[9]}
    store.build(client, np.array([7, 9]), texts, np.array([7, 9]), cards, facts)
    found = store.nearest(client, np.array([0.0, 1.0]), limit=2)
    assert found[0].score == found[1].score
    assert [p.id for p in found] == [7, 9]


@pytest.mark.parametrize("cards", [True, False])
def test_books_can_be_left_out(client, cards):
    facts = {i: f | {"book_id": book} for (i, f), book in zip(FACTS.items(), [1, 2, 2])}
    store.build(client, np.array([7, 9, 12]), VECTORS, CARD_IDS, CARDS, facts)

    def found(**more):
        return {p.id for p in store.nearest(client, np.array([0.1, 1.0]), limit=3, cards=cards, **more)}

    assert found() == {7, 9, 12} and found(without=(2,)) == {7} and found(without=(1, 2)) == set()
