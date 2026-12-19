"""Check the exam paper itself, before using it to grade anything."""

import re
from collections import defaultdict

import pytest
from pydantic import ValidationError

from twice_told.stories import Story, load_stories

STORIES = load_stories()
PERSIAN = re.compile(r"[\u0600-\u06FF]")


def test_ids_are_unique():
    ids = [s.id for s in STORIES]
    assert len(ids) == len(set(ids))


@pytest.mark.parametrize("story", STORIES, ids=lambda s: s.id)
def test_text_is_in_the_declared_language(story):
    letters = [c for c in story.text if c.isalpha()]
    persian_share = sum(bool(PERSIAN.match(c)) for c in letters) / len(letters)
    assert persian_share > 0.9 if story.language == "fa" else persian_share == 0


@pytest.mark.parametrize("story", STORIES, ids=lambda s: s.id)
def test_persian_text_has_no_arabic_letters(story):
    # Arabic yeh and kaf look like the Persian ones but are different characters.
    assert not set("\u064a\u0643") & set(story.text + story.essence + story.false_match)


def test_pairs_have_one_story_per_language():
    pairs = defaultdict(list)
    for s in STORIES:
        if s.pair_id:
            pairs[s.pair_id].append(s.language)
    assert pairs and all(sorted(langs) == ["en", "fa"] for langs in pairs.values())


def test_a_misspelled_field_is_rejected():
    row = STORIES[0].model_dump() | {"langauge": "fa"}
    with pytest.raises(ValidationError):
        Story(**row)
