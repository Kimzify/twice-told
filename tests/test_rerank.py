import pytest

from twice_told.rerank import QUOTE, Reply, from_book, pick, question, rerank

SCENES = [{"id": i, "book_id": i % 4, "text": f"text of scene {i};"} for i in range(100, 130)]


def choose(*wanted):
    """A pretend model that finds the wanted scenes in the question, wherever they are."""

    def ask(text, model):
        parts = text.split('<scene number="')[1:]
        number = {int(p.split("text of scene ")[1].split(";")[0]): int(p.split('"')[0]) for p in parts}
        return Reply([{"scene": number[i], "grade": g, "reason": f"why {i}"} for i, g in wanted])

    return ask


def test_chosen_scenes_come_first_and_the_others_keep_their_order():
    result, _ = rerank("story", SCENES, "m", choose((120, 3), (105, 2)))
    ids = [s["id"] for s in result]
    assert ids[:2] == [120, 105]
    assert ids[2:] == [s["id"] for s in SCENES if s["id"] not in (120, 105)]
    assert (result[0]["reason"], result[0]["text"]) == ("why 120", "text of scene 120;")


def test_grades_decide_when_the_order_disagrees():
    result, _ = rerank("story", SCENES, "m", choose((101, 1), (102, 3), (103, 3)))
    assert [s["id"] for s in result[:3]] == [102, 103, 101]


def test_the_model_does_not_see_the_order_of_the_search():
    seen = []
    ask = lambda text, model: seen.append(text) or choose((100, 1))(text, model)
    rerank("story", SCENES, "m", ask)
    rerank("story", SCENES, "m", ask)
    assert seen[0] == seen[1] != question("story", SCENES)
    assert all(s["text"] in seen[0] for s in SCENES)


def test_a_scene_named_twice_is_kept_once():
    result, _ = rerank("story", SCENES, "m", choose((101, 3), (101, 1)))
    assert len(result) == len(SCENES) and result[0]["grade"] == 3


@pytest.mark.parametrize("best", [[], [{"scene": 31, "grade": 3, "reason": ""}], [{"scene": 0, "grade": 3, "reason": ""}]])
def test_wrong_answers_are_refused(best):
    with pytest.raises(ValueError):
        rerank("story", SCENES, "m", lambda text, model: Reply(best))


BOOK = "\u201cWhere were you going?\u201d she asked.\n\nI don\u2019t _remember_ now\u2014I was just walking across a big field."


@pytest.mark.parametrize(
    "quote",
    [
        "I don\u2019t remember now\u2014I was just walking across a big field.",
        "I don't remember now-I was just walking across a big field.",
        '"i don\'t _remember_ now\u2014I was  just walking across a big field."',
    ],
)
def test_a_quote_gets_the_exact_words_of_the_book(quote):
    assert from_book(quote, BOOK) == "I don\u2019t remember now\u2014I was just walking across a big field."


def test_a_quote_can_start_with_someone_speaking():
    assert from_book('"Where were you going?" she asked.', BOOK) == "\u201cWhere were you going?\u201d she asked."


@pytest.mark.parametrize(
    "quote",
    [
        "",
        '"',
        "I do not remember now, I was walking across a field.",  # changed words
        "\u201cWhere were you going?\u201d I was just walking across a big field.",  # words left out
        "alking across a big field.",  # half a word
        "a big field.",  # too short for a picture
    ],
)
def test_a_quote_that_is_not_in_the_scene_is_dropped(quote):
    assert from_book(quote, BOOK) == ""


def test_a_quote_too_long_for_the_picture_is_dropped():
    assert from_book("word " * 100, "word " * 200) == "" and QUOTE[1] < 500


def test_a_scene_gets_its_quote_or_an_empty_one():
    def ask(text, model):
        return Reply([{"scene": n, "grade": 3, "reason": "", "quote": q} for n, q in [(1, BOOK[-32:]), (2, "Not in any book at all.")]])

    result, _ = rerank("story", [{"id": i, "book_id": i, "text": BOOK} for i in (1, 2)], "m", ask)
    assert [s["quote"] for s in result] == [BOOK[-32:], ""]


def test_shown_scenes_are_good_and_from_different_books():
    scenes = [
        {"id": 1, "book_id": 1, "grade": 3},
        {"id": 2, "book_id": 1, "grade": 3},
        {"id": 3, "book_id": 2, "grade": 2},
        {"id": 4, "book_id": 3, "grade": 1},
        {"id": 5, "book_id": 4},
    ]
    assert [s["id"] for s in pick(scenes)] == [1, 3]
    assert pick(scenes[3:]) == []


def test_one_per_book_keeps_the_first_of_each():
    from twice_told.evaluate_rerank import one_per_book

    scenes = [{"id": 1, "book_id": 1}, {"id": 2, "book_id": 2}, {"id": 3, "book_id": 1}]
    assert [s["id"] for s in one_per_book(scenes)] == [1, 2]
