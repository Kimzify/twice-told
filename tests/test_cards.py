from datetime import date

from twice_told import cards
from twice_told.prices import price
from twice_told.scenes import Blocked


def test_a_card_is_asked_for_once(tmp_path, monkeypatch):
    monkeypatch.setattr(cards, "ANSWERS", tmp_path)
    asked = []

    def ask(text, model):
        asked.append(text)
        return {"experiences": [" She waits. ", ""], "tokens_in": 1, "tokens_out": 1}

    first = cards.make_card("Emma", "a scene", "m", ask)
    assert cards.make_card("Emma", "a scene", "m", ask) == first | {"new": False}
    assert first["experiences"] == ["She waits."]
    assert len(asked) == 1
    cards.make_card("Emma", "another scene", "m", ask)
    assert len(asked) == 2


def card(new):
    return {"experiences": ["x"], "tokens_in": 1_000_000, "tokens_out": 0, "new": new}


def test_a_run_stops_when_new_cards_cost_too_much(monkeypatch):
    monkeypatch.setattr(cards, "AT_ONCE", 1)
    scenes = {i: ("Emma", str(i)) for i in range(200)}
    made, _ = cards.make_all(scenes, lambda title, text: card(new=True))
    assert cards.MAX_DOLLARS / price(cards.MODEL, date.today())[0] <= len(made) < 20
    made, failures = cards.make_all(scenes, lambda title, text: card(new=False))
    assert len(made) == 200 and not failures


class Refused(Exception):
    status_code = 400


def test_a_blocked_scene_gets_an_empty_card_but_other_errors_are_failures():
    def make(title, text):
        if text == "blocked":
            raise Blocked("refused")
        if text == "wrong":
            raise Refused("invalid request")
        return card(new=False)

    made, failures = cards.make_all({1: ("", "blocked"), 2: ("", "wrong"), 3: ("", "fine")}, make)
    assert made[1]["experiences"] == [] and made[3]["experiences"] == ["x"]
    assert list(failures) == [2]
