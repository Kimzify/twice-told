"""The test stories: what one looks like, and how to load them all."""

import json
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

STORIES_PATH = Path(__file__).parents[2] / "eval" / "stories.json"


class Story(BaseModel):
    # An unknown field is usually a typo, so refuse it instead of ignoring it.
    model_config = ConfigDict(extra="forbid")

    id: str = Field(pattern=r"^s\d{2}$")
    language: Literal["fa", "en"]
    author: Literal["claude", "user"]
    # What this story checks about the system.
    tests: Literal["basic", "cross_language", "lexical_trap", "out_of_corpus"]
    # Two stories with the same pair_id tell the same events in two languages.
    pair_id: str | None = None
    text: str = Field(min_length=200)
    # Written before any search is run, so results can't influence them.
    essence: str = Field(min_length=20)
    false_match: str = Field(min_length=20)


def load_stories(path: Path = STORIES_PATH) -> list[Story]:
    return [Story(**row) for row in json.loads(path.read_text(encoding="utf-8"))]


if __name__ == "__main__":
    for s in load_stories():
        print(f"{s.id}  {s.language}  {s.tests:<15} {len(s.text.split()):>3} words  {s.essence}")
