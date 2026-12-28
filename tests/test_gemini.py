from types import SimpleNamespace

import pytest

from twice_told import gemini


def client(asked, **reply):
    usage = SimpleNamespace(total_input_tokens=7, total_output_tokens=2, total_thought_tokens=3)
    reply = SimpleNamespace(**{"status": "completed", "output_text": '{"best": []}', "usage": usage} | reply)
    return SimpleNamespace(interactions=SimpleNamespace(create=lambda **q: asked.append(q) or reply))


def test_a_question_that_cannot_wait_counts_thinking_and_is_not_kept_by_google(monkeypatch):
    asked = []
    monkeypatch.setattr(gemini, "gemini", lambda: client(asked))
    answer, tokens = gemini.ask_now("text", "a model", "a prompt", {"type": "object"})
    assert answer == {"best": []} and tokens == {"tokens_in": 7, "tokens_out": 5}
    assert asked[0]["store"] is False and asked[0]["system_instruction"] == "a prompt"


@pytest.mark.parametrize("wrong", [{"status": "failed"}, {"output_text": ""}])
def test_an_unfinished_answer_is_an_error(monkeypatch, wrong):
    monkeypatch.setattr(gemini, "gemini", lambda: client([], **wrong))
    with pytest.raises(ValueError):
        gemini.ask_now("text", "a model", "a prompt", {})


def test_the_same_question_is_kept_in_the_same_file(tmp_path):
    file = gemini.answer_file(tmp_path, "m", "p", {}, "text")
    gemini.keep_answer(file, {"a": "é"})
    assert gemini.read_answer(gemini.answer_file(tmp_path, "m", "p", {}, "text")) == {"a": "é"}
    assert gemini.answer_file(tmp_path, "m", "another prompt", {}, "text") != file
