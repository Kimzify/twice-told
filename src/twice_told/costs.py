"""Add up what every part of the project cost, and write it to COSTS.md.

    python -m twice_told.costs

This costs nothing: it reads the saved answers, which hold the tokens that Google counted.
Google gives no count for vectors, so those are estimated from the length of the texts.
"""

from dataclasses import dataclass
from datetime import date, timedelta
from pathlib import Path

import numpy as np

from twice_told import cards, embed, evaluate_rerank, make_eval, scenes
from twice_told.gemini import read_answer
from twice_told.library import ROOT, open_db
from twice_told.prices import CHEAP_UNTIL, FLEX, PRICES, dollars

REPORT = ROOT / "COSTS.md"
FLASH, LITE, PRO = "gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-pro-preview"

CHARACTERS_PER_TOKEN = 4.24  # measured on all scenes, with the tokens counted for their cards
FIRST_BOOKS = 5869  # scenes there were when the old embedding versions were compared
INSTRUCTION_TRIAL = 1.4  # six instructions and the card trial on 600 scenes each, estimated
CARD_LENGTH = 220  # characters in an average experience
PER_SEARCH = 0.0131  # average of 60 test searches with 20 scenes


def dollars_of(files: list[Path], model: str) -> float:
    """What these saved answers cost, at the price of the day each was made."""
    return sum(dollars(read_answer(file), model, date.fromtimestamp(file.stat().st_mtime)) for file in files)


def dollars_later(files: list[Path], model: str) -> float:
    """What the same answers would cost at half price, after the price of 3.8 Flash has doubled."""
    day = CHEAP_UNTIL + timedelta(days=1)
    return sum(dollars(read_answer(file) | {"tier": FLEX}, model, day) for file in files)


def vectors(model: str, texts: int, characters: int) -> float:
    tokens = characters / CHARACTERS_PER_TOKEN
    if model == embed.MODEL:
        tokens += texts * len(embed.PREFIX["document"]) / CHARACTERS_PER_TOKEN
    return tokens * PRICES[model][0] / 1e6


@dataclass
class Row:
    part: str
    model: str
    requests: int | str
    dollars: float


def table(rows: list[Row]) -> str:
    lines = ["| Part | Model | Requests | Cost |", "|---|---|---|---|"]
    for row in rows:
        requests = f"{row.requests:,}" if isinstance(row.requests, int) else row.requests
        lines.append(f"| {row.part} | {row.model} | {requests} | ${row.dollars:.2f} |")
    lines.append(f"| **Together** | | | **${total(rows):.2f}** |")
    return "\n".join(lines)


def total(rows: list[Row]) -> float:
    return sum(row.dollars for row in rows)


def saved(folder: Path, model: str = "") -> list[Path]:
    return sorted((folder / model).glob("*.json"))


def answer_rows() -> list[Row]:
    """The scenes and the cards, which Gemini made once for the library."""
    split, made = saved(scenes.ANSWERS, FLASH), saved(cards.ANSWERS, FLASH)
    return [
        Row("Split chapters into scenes", "3.8 Flash", len(split), dollars_of(split, FLASH)),
        Row("Write the story cards", "3.8 Flash", len(made), dollars_of(made, FLASH)),
    ]


def vector_rows(lengths: dict[int, int]) -> list[Row]:
    """The vectors of the library. `lengths` has the characters of every scene."""
    experiences = len(np.load(cards.vectors_path())["ids"])
    return [
        Row("Vectors of the scenes*", "Embedding 2", len(lengths),
            vectors(embed.MODEL, len(lengths), sum(lengths.values()))),
        Row("Vectors of the cards*", "Embedding 2", experiences,
            vectors(embed.MODEL, experiences, experiences * CARD_LENGTH)),
    ]  # fmt: skip


def trial_rows(lengths: dict[int, int]) -> list[Row]:
    """Everything that was only made to compare and to measure."""
    lite_split, pro_split = saved(scenes.ANSWERS, LITE), saved(scenes.ANSWERS, PRO)
    stories = saved(make_eval.ANSWERS)
    ranked, ranked_lite = saved(evaluate_rerank.ANSWERS, FLASH), saved(evaluate_rerank.ANSWERS, LITE)
    first = [n for i, n in lengths.items() if i <= FIRST_BOOKS]
    compared = (embed.MODEL, "gemini-embedding-001")
    return [
        Row("Compare models for splitting (*The Great Gatsby*)", "3.1 Pro, 3.5 Flash-Lite",
            len(lite_split) + len(pro_split), dollars_of(lite_split, LITE) + dollars_of(pro_split, PRO)),
        Row("Write the first test stories", "3.8 Flash", len(stories), dollars_of(stories, FLASH)),
        Row("Compare embedding models on all scenes*", "Embedding 2, Embedding 001",
            len(first) * len(compared), sum(vectors(model, len(first), sum(first)) for model in compared)),
        Row("Compare embedding instructions, and try cards*", "Embedding 2", "about 11,000", INSTRUCTION_TRIAL),
        Row("Test the reranker", "3.8 Flash", len(ranked), dollars_of(ranked, FLASH)),
        Row("Test the cheaper reranker", "3.5 Flash-Lite", len(ranked_lite), dollars_of(ranked_lite, LITE)),
    ]  # fmt: skip


def report(books: int, scene_count: int, library: list[Row], tests: list[Row], library_later: float) -> str:
    """The text of COSTS.md. `library_later`: what the library would cost after the price has doubled."""
    built, tested = total(library), total(tests)
    searches = "\n".join(
        f"| {n:,} | ${n * PER_SEARCH:,.2f} | ${n * PER_SEARCH * 2:,.2f} |" for n in (100, 1000, 10_000)
    )
    prices = "\n".join(f"| {m} | ${a:.2f} | {f'${b:.2f}' if b else '–'} |" for m, (a, b) in PRICES.items())
    return f"""# What Twice Told costs

Made by `python -m twice_told.costs` on {date.today():%d %B %Y}. Run it again after new work, instead of editing this file.

**So far: about ${built + tested:.0f}.** ${built:.2f} built the library of {books} books ({scene_count:,} scenes) and ${tested:.2f} went to tests and comparisons.

## 1. Building the library (paid once)

{table(library)}

That is about ${built / books:.2f} for an average book. After 31 December 2026 a new book will cost about ${library_later / books:.2f}: the price of 3.8 Flash doubles, but scenes and cards are now asked for at half price (Flex), because they can wait.

## 2. Tests and comparisons (paid once)

{table(tests)}

## 3. Every search on the website

Almost all of it is the reranker, which reads 20 scenes. The vector of the story costs less than a hundredth of a cent, and Qdrant is free because it runs on our own computer.

| Searches | Until 31 December 2026 | After that |
|---|---|---|
| 1 | {PER_SEARCH * 100:.1f} cents | {PER_SEARCH * 200:.1f} cents |
{searches}

## Prices

Dollars per 1 million tokens. 3.8 Flash will cost twice as much after 31 December 2026. With Flex it costs half of the price on that day.

| Model | In | Out |
|---|---|---|
{prices}

## What these numbers leave out

- Rows with * are estimates from the length of the texts. The others use the tokens that Google counted.
- Searches tried by hand are not saved, so they are missing. They cost about 1.3 cents each.
- A request that failed and was asked again may have been billed twice.
- Claude, which wrote the code, is not included.
- Hosting the website is not included, because it isn't online yet.

**The real bill** is in the Google Cloud console under Billing → Reports. It also shows whether credits or the card paid.
"""


def main() -> None:
    with open_db() as db:
        # Books that are cleaned but have no scenes yet have cost nothing.
        books = db.execute("SELECT count(DISTINCT book_id) FROM passages").fetchone()[0]
        lengths = {i: length for i, length in db.execute("SELECT id, length(text) FROM passages")}
    answers, vectors_made, tests = answer_rows(), vector_rows(lengths), trial_rows(lengths)
    library = answers + vectors_made
    asked = saved(scenes.ANSWERS, FLASH) + saved(cards.ANSWERS, FLASH)
    library_later = dollars_later(asked, FLASH) + total(vectors_made)
    REPORT.write_text(report(books, len(lengths), library, tests, library_later), encoding="utf-8")
    built, tested = total(library), total(tests)
    print(f"${built:.2f} library + ${tested:.2f} tests = ${built + tested:.2f}, written to {REPORT.name}")


if __name__ == "__main__":
    main()
