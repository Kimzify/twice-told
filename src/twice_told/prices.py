"""What Gemini costs, for the spending limits and for COSTS.md."""

from datetime import date

# Dollars per million tokens, in and out. Thinking is billed as output.
PRICES = {
    "gemini-3.8-flash": (0.75, 3.75),
    "gemini-3.5-flash-lite": (0.30, 2.50),
    "gemini-3.1-pro-preview": (2.00, 12.00),
    "gemini-embedding-2": (0.20, 0),
    "gemini-embedding-001": (0.15, 0),
}
CHEAP_UNTIL = date(2026, 12, 31)  # after this day 3.8 Flash costs twice as much
FLEX = "flex"  # half price, for work that can wait some minutes for its answer


def price(model: str, day: date, tier: str | None = None) -> tuple[float, float]:
    into, out = PRICES[model]
    times = 2 if model == "gemini-3.8-flash" and day > CHEAP_UNTIL else 1
    if tier == FLEX:
        times /= 2
    return into * times, out * times


def dollars(answer: dict, model: str, day: date | None = None) -> float:
    """What an answer cost. It only counts as half price if Google said so in the answer."""
    into, out = price(model, day or date.today(), answer.get("tier"))
    return (answer["tokens_in"] * into + answer["tokens_out"] * out) / 1e6
