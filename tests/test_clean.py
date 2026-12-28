"""One test per cleaning rule on tiny texts, then checks on the real books."""

import re

import pytest

from twice_told.clean import SCENE_BREAK, clean
from twice_told.download import RAW_DIR
from twice_told.library import load_books

RULES = {"chapter": r"CHAPTER [IVX]+\.?", "chapters": 2, "first_words": "It began", "last_words": "the end."}


def book(body: str) -> str:
    return f"Title: X\n\n*** START OF X ***\n\n{body}\n\n*** END OF X ***\n\nlicense"


def paragraphs(body: str, **changes) -> list[list[str]]:
    chapters, _ = clean(book(body), RULES | changes)
    return [c.paragraphs for c in chapters]


TWO = "CHAPTER I.\n\nIt began.\n\n{}\n\nCHAPTER II.\n\nThis is the end."


def middle(text: str) -> list[str]:
    return paragraphs(TWO.format(text))[0][1:]


def test_license_contents_and_preface_are_removed():
    body = "PREFACE.\n\nA critic writes.\n\nCHAPTER I.\nCHAPTER II.\n\n" + TWO.format("More.") + "\n\nPrinter."
    assert paragraphs(body) == [["It began.", "More."], ["This is the end."]]


def test_contents_with_blank_lines_is_not_taken_for_a_chapter():
    assert len(paragraphs("CHAPTER I.\n\nCHAPTER II.\n\n" + TWO.format("More."))) == 2


def test_picture_is_removed_with_its_caption_and_inner_brackets():
    assert middle("One.\n\n[Illustration:\n\n“A ball”\n\n[_Copyright 1894._]]\n\nTwo.") == ["One.", "Two."]


def test_sentence_split_by_pictures_is_rejoined():
    assert middle("glad to\n\n[Illustration]\n\n[Illustration: x]\n\nread aloud.") == ["glad to read aloud."]


def test_chapter_heading_inside_a_picture_is_kept():
    body = TWO.format("More.").replace("CHAPTER I.", "[Illustration: PRIDE\n\nChapter I.]")
    assert len(paragraphs(body)) == 2


def test_wrapped_lines_join_but_verse_keeps_its_lines():
    assert middle("a long line\nthat wraps.") == ["a long line that wraps."]
    assert middle("  Then wear the gold hat,\n  if that will move her;") == [
        "Then wear the gold hat,\nif that will move her;"
    ]


def test_indented_letter_is_joined():
    line = "     " + "word " * 14
    assert "\n" not in middle(f"{line}\n{line}")[0]


PROSE = "\n".join(["an ordinary line of prose that runs the full width of the page here"] * 20)


def test_verse_without_indentation_keeps_its_lines():
    verse = "Again we meet to celebrate\nWith badge and solemn rite,\nOur anniversary."
    assert middle(f"{PROSE}\n\n{verse}")[1] == verse


def test_unevenly_wrapped_prose_is_joined():
    uneven = "“My dear Victor,” cried he, “what,\nis the matter? Do not laugh.”"
    assert "\n" not in middle(f"{PROSE}\n\n{uneven}")[1]


def test_prose_that_wraps_slightly_early_before_a_capital_is_joined():
    early = "“She might have the decency not to telephone him at dinner.\nDon’t you think?”"
    assert "\n" not in middle(f"{PROSE}\n\n{early}")[1]


def test_title_under_the_chapter_number_becomes_part_of_the_heading():
    body = "CHAPTER I.\nA START\n\nIt began.\n\nCHAPTER II.\nA FINISH\n\nThis is the end."
    chapters, _ = clean(book(body), RULES | {"chapter": r"CHAPTER [IVX]+\.\n.+"})
    assert [c.heading for c in chapters] == ["CHAPTER I: A START", "CHAPTER II: A FINISH"]


def test_stray_line_is_removed_only_if_it_is_there():
    assert middle_with("One.\n\nv\n\nTwo.", strays=["v"]) == ["One.", "Two."]
    with pytest.raises(ValueError, match="stray 'v'"):
        middle_with("One.", strays=["v"])


def middle_with(text: str, **changes) -> list[str]:
    return paragraphs(TWO.format(text), **changes)[0][1:]


def test_emphasis_dashes_layout_codes_and_unicode():
    assert middle("It was _you_--I know.") == ["It was you—I know."]
    assert middle("     /* RIGHT “Hunsford, _15th October_. */") == ["“Hunsford, 15th October."]
    assert middle("A\u0301ntonia.") == ["\u00c1ntonia."]


def test_scene_break_becomes_a_marker():
    for line in ("-" * 72, "* * * * *", "*****"):
        assert middle(f"One.\n\n{line}\n\nTwo.") == ["One.", SCENE_BREAK, "Two."]


NOTE = "he went home[1]\n\n[1] In Latin.\n\nand slept."


def test_footnote_and_its_mark_are_removed_and_the_sentence_rejoined():
    assert middle_with(NOTE, footnotes=1) == ["he went home and slept."]


def test_unexpected_number_of_footnotes_is_an_error():
    with pytest.raises(ValueError, match="expected 2 footnotes but found 1 notes and 1 marks"):
        middle_with(NOTE, footnotes=2)
    with pytest.raises(ValueError, match="found 0 notes and 1 marks"):
        middle_with("A mark[1] without a note.", footnotes=1)


QUOTED = "CHAPTER I.\n\nA poem,\n\nin two verses.\n\n\nIt began.\n\nMore.\n\nCHAPTER II.\n\n{}This is the end."


def test_opening_quotation_is_removed_up_to_the_wide_gap():
    body = QUOTED.format("A proverb.\n\n\n")
    rules = {"first_words": "A poem", "quotations": {}}
    assert paragraphs(body, **rules) == [["It began.", "More."], ["This is the end."]]


def test_chapter_listed_without_a_quotation_is_left_alone():
    rules = {"first_words": "A poem", "quotations": {"CHAPTER II.": 0}}
    assert paragraphs(QUOTED.format(""), **rules)[1] == ["This is the end."]


def test_missing_quotation_is_an_error_instead_of_lost_text():
    with pytest.raises(ValueError, match="quotation ends in CHAPTER II"):
        paragraphs(QUOTED.format(""), first_words="A poem", quotations={})


def test_each_chapter_in_a_collection_knows_its_story():
    body = (
        "STORY A\n\nSTORY A\n\nPART I\n\nCHAPTER I.\n\nIt began.\n\n"
        "STORY B\n\nIt was short.\n\n"
        "STORY C\n\nA prologue.\n\nCHAPTER I.\n\nThis is the end."
    )
    rules = {"story": "STORY [ABC]", "stories": 3, "part": "PART I", "parts": 1, "chapters": 4}
    chapters, _ = clean(book(body), RULES | rules)
    assert [(c.story, c.part, c.heading) for c in chapters] == [
        ("STORY A", "PART I", "CHAPTER I."),
        ("STORY B", None, "STORY B"),
        ("STORY C", None, "STORY C"),
        ("STORY C", None, "CHAPTER I."),
    ]


def test_wrong_number_of_stories_or_parts_is_an_error():
    body = "STORY A\n\nPART I\n\n" + TWO.format("More.")
    rules = {"story": "STORY A", "stories": 1, "part": "PART I", "parts": 1}
    paragraphs(body, **rules)
    with pytest.raises(ValueError, match="expected 2 stories but found 1"):
        paragraphs(body, **rules | {"stories": 2})
    with pytest.raises(ValueError, match="expected 2 parts but found 1"):
        paragraphs(body, **rules | {"parts": 2})


def test_part_title_in_its_own_paragraph_joins_the_part():
    body = "Phase the First:\n\nThe Maiden\n\n" + TWO.format("More.")
    rules = {"part": r"Phase the \w+:", "parts": 1, "part_title_follows": True}
    chapters, _ = clean(book(body), RULES | rules)
    assert {c.part for c in chapters} == {"Phase the First: The Maiden"}


def test_wrong_chapter_count_is_an_error():
    with pytest.raises(ValueError, match="expected 3 chapters but found 2"):
        paragraphs(TWO.format("More."), chapters=3)


def test_notes_special_to_one_file_are_removed_and_counted():
    rules = {"remove": {r"\[Picture: [^\]]*\] ?": 2}}
    assert middle_with("[Picture: Boot] One.\n\n[Picture: Cat]\n\nTwo.", **rules) == ["One.", "Two."]
    with pytest.raises(ValueError, match="but found 1"):
        middle_with("[Picture: Boot] One.", **rules)


def test_novel_without_chapters_is_one_chapter_without_a_heading():
    chapters, _ = clean(
        book("By X\n\nIt began.\n\nThis is the end."),
        {"chapters": 1, "first_words": "It began", "last_words": "the end."},
    )
    assert [(c.heading, c.paragraphs) for c in chapters] == [("", ["It began.", "This is the end."])]


def test_chapter_title_in_its_own_paragraph_joins_the_heading():
    body = "CHAPTER I.\n\nA Start\n\nIt began.\n\nCONCLUSION\n\nThis is the end."
    rules = {"chapter": r"CHAPTER I\.|CONCLUSION", "chapter_title_follows": "CHAPTER .+"}
    chapters, _ = clean(book(body), RULES | rules)
    assert [c.heading for c in chapters] == ["CHAPTER I: A Start", "CONCLUSION"]


def test_introduction_without_a_title_keeps_its_heading():
    body = "INTRODUCTION\n\nIt began.\n\nCHAPTER I.\n\nA Start\n\nThis is the end."
    rules = {"chapter": r"CHAPTER I\.|INTRODUCTION", "chapter_title_follows": "CHAPTER .+"}
    chapters, _ = clean(
        book(body), rules | {"chapters": 2, "first_words": "It began", "last_words": "the end."}
    )
    assert [c.heading for c in chapters] == ["INTRODUCTION", "CHAPTER I: A Start"]


def test_titles_lose_their_line_breaks_and_emphasis():
    body = "THE LONG\n     TITLE\n\nPART I.\n_The Saints._\n\nCHAPTER I.\n_A Start_\n\nIt began and this is the end."
    rules = {"story": r"THE LONG\nTITLE", "stories": 1, "part": r"PART I\.\n.+", "parts": 1}
    chapters, _ = clean(
        book(body),
        rules
        | {"chapter": r"CHAPTER I\.\n.+", "chapters": 1}
        | {"first_words": "It began", "last_words": "the end."},
    )
    assert [(c.story, c.part, c.heading) for c in chapters] == [
        ("THE LONG TITLE", "PART I: The Saints.", "CHAPTER I: A Start")
    ]


def test_chapter_summaries_are_removed():
    body = "CHAPTER I.\n\nA boat.—Rain.\n\nIt began.\n\nCHAPTER II.\n\nHome.\n\nThis is the end."
    assert paragraphs(body, summaries=True) == [["It began."], ["This is the end."]]


def test_quotation_under_a_part_does_not_join_the_chapter_before_it():
    body = "PART A\n\nA poem.\n\nCHAPTER I.\n\nIt began.\n\nPART B\n\nA verse.\n\nMore.\n\nCHAPTER II.\n\nThis is the end."
    assert paragraphs(body, part="PART [AB]", parts=2, part_quotations=True) == [
        ["It began."],
        ["This is the end."],
    ]


def test_numbered_sections_become_scene_breaks():
    body = "CHAPTER I.\n\nI\n\nIt began.\n\nII\n\nMore.\n\nCHAPTER II.\n\nThis is the end."
    rules = {"section": "[IVX]+", "sections": 2}
    assert paragraphs(body, **rules) == [["It began.", SCENE_BREAK, "More."], ["This is the end."]]
    assert [c.heading for c in clean(book(body), RULES | rules)[0]] == ["CHAPTER I.", "CHAPTER II."]
    with pytest.raises(ValueError, match="expected 3 sections but found 2"):
        paragraphs(body, **rules | {"sections": 3})


def test_long_opening_quotation_is_removed_whole():
    poem = "\n\n".join(f"Verse {n}." for n in range(6))
    body = f"CHAPTER I.\n\n{poem}\n\n\nIt began.\n\nMore.\n\nCHAPTER II.\n\nThis is the end."
    rules = {"first_words": "Verse 0", "quotations": {"CHAPTER II.": 0}}
    assert paragraphs(body, **rules)[0] == ["It began.", "More."]


REAL = [b for b in load_books() if "clean" in b and (RAW_DIR / f"{b['id']}.txt").exists()]


def letters(text: str) -> list[str]:
    # Emphasis can cover part of a word, as in "any_thing_", so drop the marks first.
    # Numbers count apart from letters, because a footnote mark can stick to a word: "Byron5".
    return re.findall(r"[^\W\d]+|\d+", text.replace("_", ""))


@pytest.mark.parametrize("real", REAL, ids=lambda b: b["title"])
def test_real_book_keeps_the_authors_words_in_order(real):
    raw = (RAW_DIR / f"{real['id']}.txt").read_text(encoding="utf-8")
    chapters, _ = clean(raw, real["clean"])
    source = iter(letters(raw))
    # `word in source` consumes the iterator, so this only passes if order is kept.
    for chapter in chapters:
        for paragraph in chapter.paragraphs:
            for word in letters(paragraph):
                assert word in source, f"{word!r} is new or out of order in {chapter.heading}"


@pytest.mark.parametrize("real", REAL, ids=lambda b: b["title"])
def test_real_book_has_no_leftovers_or_broken_paragraphs(real):
    raw = (RAW_DIR / f"{real['id']}.txt").read_text(encoding="utf-8")
    text = [p for c in clean(raw, real["clean"])[0] for p in c.paragraphs if p != SCENE_BREAK]
    assert not [p for p in text if re.search(r"\[Illustration|Project Gutenberg|/\*|\*/|_|\^|\x00|--|  ", p)]
    # A sentence cut in two ends without punctuation and goes on in lower case.
    # Verse and signatures do that legitimately, so look at full-length prose only.
    pairs = [(a, b) for a, b in zip(text, text[1:]) if len(a) > 60 and "\n" not in a]
    # "broken": how many the file itself has, because it lost a line.
    cut = [(a, b) for a, b in pairs if re.search(r"[a-z]$", a) and re.match(r"[a-z]", b) and "\n" not in b]
    assert len(cut) == real["clean"].get("broken", 0), cut
