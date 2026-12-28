from datetime import date
from types import SimpleNamespace

import pytest
from google.genai import types

from twice_told import cards, gemini, scenes
from twice_told.prices import dollars

DAY = date(2026, 12, 31)
ANSWER = {"tokens_in": 1_000_000, "tokens_out": 1_000_000}


def test_half_price_counts_only_if_google_confirms_it():
    assert dollars(ANSWER | {"tier": "flex"}, "gemini-3.8-flash", DAY) == pytest.approx(2.25)
    assert dollars(ANSWER | {"tier": "standard"}, "gemini-3.8-flash", DAY) == pytest.approx(4.50)
    assert dollars(ANSWER | {"tier": None}, "gemini-3.8-flash", DAY) == pytest.approx(4.50)
    assert dollars(ANSWER, "gemini-3.8-flash", DAY) == pytest.approx(4.50)  # older saved answers


def google(text="{}", finish="STOP", traffic="ON_DEMAND_FLEX", refused=None):
    """Stands in for Google's library, and builds the same kind of reply. Keeps what was sent."""
    sent = {}

    def generate_content(**request):
        sent.update(request)
        candidate = {"content": {"parts": [{"text": text}]}, "finish_reason": finish}
        return types.GenerateContentResponse(
            candidates=[] if refused else [candidate],
            prompt_feedback={"block_reason": refused} if refused else None,
            usage_metadata={
                "prompt_token_count": 1,
                "candidates_token_count": 2,
                "thoughts_token_count": 3,
                "traffic_type": traffic,
            },
        )

    return SimpleNamespace(models=SimpleNamespace(generate_content=generate_content)), sent


@pytest.mark.parametrize("module, key", [(scenes, "scenes"), (cards, "experiences")])
@pytest.mark.parametrize("traffic, tier", [("ON_DEMAND_FLEX", "flex"), ("ON_DEMAND", "standard")])
def test_scenes_and_cards_ask_for_half_price(module, key, traffic, tier, monkeypatch):
    client, sent = google(f'{{"{key}": []}}', traffic=traffic)
    monkeypatch.setattr(gemini, "gemini", lambda: client)
    answer = module.ask_gemini("text", "gemini-3.8-flash")
    assert answer == {key: [], "tokens_in": 1, "tokens_out": 5, "tier": tier}
    config = sent["config"]
    assert config.system_instruction == module.PROMPT
    assert config.response_json_schema == module.SCHEMA
    assert config.http_options.headers["X-Vertex-AI-LLM-Shared-Request-Type"] == "flex"
    assert config.http_options.timeout == 900_000  # this library counts in milliseconds


@pytest.mark.parametrize(
    "reply, error",
    [
        ({"refused": "SAFETY"}, gemini.Blocked),
        ({"refused": "PROHIBITED_CONTENT"}, gemini.Blocked),
        ({"finish": "SAFETY"}, gemini.Blocked),
        ({"finish": "MAX_TOKENS"}, ValueError),
        ({"text": ""}, ValueError),
    ],
)
def test_a_refusal_is_not_the_same_as_a_broken_answer(reply, error, monkeypatch):
    monkeypatch.setattr(gemini, "gemini", lambda: google(**reply)[0])
    with pytest.raises(error):
        gemini.ask_flex("text", "gemini-3.8-flash", "prompt", {})
