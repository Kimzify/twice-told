"""Add up what every part of the project cost, and write it to COSTS.md.

    python -m twice_told.costs

This costs nothing: it reads the saved answers, which hold the tokens that Google counted.
Google gives no count for vectors, so those are estimated from the length of the texts.
"""

import json
import sqlite3
from datetime import date
from pathlib import Path

import numpy as np

from twice_told import cards, embed, evaluate_rerank, make_eval, scenes
from twice_told.clean import DB_PATH
from twice_told.download import ROOT

REPORT = ROOT / "COSTS.md"

# Dollars per million tokens, in and out. Thinking is billed as output.
PRICES = {
    "gemini-3.8-flash": (0.75, 3.75),
    "gemini-3.5-flash-lite": (0.30, 2.50),
    "gemini-3.1-pro-preview": (2.00, 12.00),
    "gemini-embedding-2": (0.20, 0),
    "gemini-embedding-001": (0.15, 0),
}
CHEAP_UNTIL = date(2026, 12, 31)  # after this day 3.8 Flash costs twice as much
CHARACTERS_PER_TOKEN = 4.24  # measured on all scenes, with the tokens counted for their cards
FIRST_BOOKS = 5869  # scenes there were when the old embedding versions were compared
INSTRUCTION_TRIAL = 1.4  # six instructions and the card trial on 600 scenes each, estimated
PER_SEARCH = 0.0131  # average of 60 test searches with 20 scenes


def price(model: str, day: date) -> tuple[float, float]:
    into, out = PRICES[model]
    twice = 2 if model == "gemini-3.8-flash" and day > CHEAP_UNTIL else 1
    return into * twice, out * twice


def dollars_of(files: list[Path], model: str) -> float:
    """What these saved answers cost, at the price of the day each was made."""
    total = 0.0
    for file in files:
        answer = json.loads(file.read_text(encoding="utf-8"))
        into, out = price(model, date.fromtimestamp(file.stat().st_mtime))
        total += (answer["tokens_in"] * into + answer["tokens_out"] * out) / 1e6
    return total


def vectors(model: str, texts: int, characters: int) -> float:
    tokens = characters / CHARACTERS_PER_TOKEN
    if model == embed.MODEL:
        tokens += texts * len(embed.PREFIX["document"]) / CHARACTERS_PER_TOKEN
    return tokens * PRICES[model][0] / 1e6


def table(rows: list[tuple[str, str, int | str, float]]) -> str:
    lines = ["| Part | Model | Requests | Cost |", "|---|---|---|---|"]
    for part, model, requests, dollars in rows:
        n = f"{requests:,}" if isinstance(requests, int) else requests
        lines.append(f"| {part} | {model} | {n} | ${dollars:.2f} |")
    lines.append(f"| **Together** | | | **${sum(r[3] for r in rows):.2f}** |")
    return "\n".join(lines)


def main() -> None:
    db = sqlite3.connect(DB_PATH)
    # Books that are cleaned but have no scenes yet have cost nothing.
    books = db.execute("SELECT count(DISTINCT book_id) FROM passages").fetchone()[0]
    lengths = dict(db.execute("SELECT id, length(text) FROM passages"))
    db.close()
    first = [n for i, n in lengths.items() if i <= FIRST_BOOKS]
    experiences = len(np.load(cards.vectors_path())["ids"])
    old = embed.VECTORS / "gemini-embedding-2-d17794.npz", embed.VECTORS / "gemini-embedding-001.npz"

    def saved(folder: Path, model: str = "") -> list[Path]:
        return sorted((folder / model).glob("*.json"))

    flash, lite, pro = "gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-pro-preview"
    split, made = saved(scenes.ANSWERS, flash), saved(cards.ANSWERS, flash)
    card_length = 220  # characters in an average experience
    library = [
        ("Split chapters into scenes", "3.8 Flash", len(split), dollars_of(split, flash)),
        ("Write the story cards", "3.8 Flash", len(made), dollars_of(made, flash)),
        ("Vectors of the scenes*", "Embedding 2", len(lengths),
         vectors(embed.MODEL, len(lengths), sum(lengths.values()))),
        ("Vectors of the cards*", "Embedding 2", experiences,
         vectors(embed.MODEL, experiences, experiences * card_length)),
    ]
    lite_split, pro_split = saved(scenes.ANSWERS, lite), saved(scenes.ANSWERS, pro)
    stories = saved(make_eval.ANSWERS)
    ranked = {m: saved(evaluate_rerank.ANSWERS, m) for m in (flash, lite)}
    tests = [
        ("Compare models for splitting (*The Great Gatsby*)", "3.1 Pro, 3.5 Flash-Lite",
         len(lite_split) + len(pro_split), dollars_of(lite_split, lite) + dollars_of(pro_split, pro)),
        ("Write the first test stories", "3.8 Flash", len(stories), dollars_of(stories, flash)),
        ("Compare embedding models on all scenes*", "Embedding 2, Embedding 001",
         len(first) * len(old),
         vectors(embed.MODEL, len(first), sum(first))
         + vectors("gemini-embedding-001", len(first), sum(first))),
        ("Compare embedding instructions, and try cards*", "Embedding 2", "about 11,000",
         INSTRUCTION_TRIAL),
        ("Test the reranker", "3.8 Flash", len(ranked[flash]), dollars_of(ranked[flash], flash)),
        ("Test the cheaper reranker", "3.5 Flash-Lite", len(ranked[lite]),
         dollars_of(ranked[lite], lite)),
    ]
    built, tested = sum(r[3] for r in library), sum(r[3] for r in tests)
    flash_part, vector_part = library[0][3] + library[1][3], library[2][3] + library[3][3]
    book, book_later = built / books, (2 * flash_part + vector_part) / books
    searches = "\n".join(
        f"| {n:,} | ${n * PER_SEARCH:,.2f} | ${n * PER_SEARCH * 2:,.2f} |" for n in (100, 1000, 10_000)
    )
    prices = "\n".join(f"| {m} | ${a:.2f} | {f'${b:.2f}' if b else '–'} |" for m, (a, b) in PRICES.items())
    REPORT.write_text(f"""# What Twice Told costs

Made by `python -m twice_told.costs` on {date.today():%d %B %Y}. Run it again after new work, instead of editing this file.

**So far: about ${built + tested:.0f}.** ${built:.2f} built the library of {books} books ({len(lengths):,} scenes) and ${tested:.2f} went to tests and comparisons.

## 1. Building the library (paid once)

{table(library)}

That is about ${book:.2f} for an average book. After 31 December 2026 a new book will cost about ${book_later:.2f}.

## 2. Tests and comparisons (paid once)

{table(tests)}

## 3. Every search on the website

Almost all of it is the reranker, which reads 20 scenes. The vector of the story costs less than a hundredth of a cent, and Qdrant is free because it runs on our own computer.

| Searches | Until 31 December 2026 | After that |
|---|---|---|
| 1 | {PER_SEARCH * 100:.1f} cents | {PER_SEARCH * 200:.1f} cents |
{searches}

## Prices

Dollars per 1 million tokens. 3.8 Flash will cost twice as much after 31 December 2026.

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
""", encoding="utf-8")
    print(f"${built:.2f} library + ${tested:.2f} tests = ${built + tested:.2f}, written to {REPORT.name}")


if __name__ == "__main__":
    main()
