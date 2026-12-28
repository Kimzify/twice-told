"""Turn raw Gutenberg files into clean chapters, and report every word removed.

Each book's own patterns live in books.json under "clean". The text itself is
never reworded: only layout is changed.
"""

import re
import unicodedata
from collections.abc import Iterable
from dataclasses import dataclass, field
from itertools import pairwise

from twice_told.download import RAW_DIR
from twice_told.library import load_books, open_db

SCENE_BREAK = "* * *"
GAP = "\x00"  # marks where a picture or footnote was, while cleaning
NEVER = "(?!)"  # a pattern that matches nothing

# Words that are not a part of the text, as main() reports them.
QUOTATION = "opening quotations"
SUMMARY = "chapter summaries"
HEADING = "headings (stored separately)"
BREAK = "scene-break lines (now a marker)"

SCHEMA = """
DROP TABLE IF EXISTS chapters;
DROP TABLE IF EXISTS books;
CREATE TABLE books (
    id INTEGER PRIMARY KEY, title TEXT NOT NULL, author TEXT NOT NULL, language TEXT NOT NULL
);
CREATE TABLE chapters (
    book_id INTEGER NOT NULL REFERENCES books(id),
    position INTEGER NOT NULL,  -- 1, 2, 3... through the whole book
    story TEXT,                 -- in a collection, the story this belongs to
    part TEXT,                  -- e.g. "BOOK I. The Shimerdas"
    heading TEXT NOT NULL,
    text TEXT NOT NULL,         -- paragraphs separated by a blank line
    PRIMARY KEY (book_id, position)
);
"""


@dataclass
class Chapter:
    story: str | None
    part: str | None
    heading: str
    paragraphs: list[str] = field(default_factory=list)


def count(text: str) -> int:
    return len(text.split())


def cut_license(raw: str) -> str:
    start = re.search(r"^\*\*\* START OF .*$", raw, re.MULTILINE)
    end = re.search(r"^\*\*\* END OF ", raw, re.MULTILINE)
    return raw[start.end() : end.start()]


def remove_pictures(text: str, chapter: str) -> str:
    """Drop [Illustration...] tags. Keep a chapter heading that sits inside one."""
    out, position = [], 0
    while (start := text.find("[Illustration", position)) != -1:
        out.append(text[position:start])
        # Captions contain brackets of their own, so find the one that closes this tag.
        depth, end = 0, start
        while True:
            depth += {"[": 1, "]": -1}.get(text[end], 0)
            end += 1
            if depth == 0:
                break
        for line in text[start + 1 : end - 1].splitlines():
            if re.fullmatch(chapter, line.strip(), re.IGNORECASE):
                out.append(line.strip())
        out.append(GAP)
        position = end
    return close_gaps("".join(out) + text[position:])


def remove_footnotes(text: str, expected: int) -> str:
    """Drop notes such as "[3] A devotion said at noon." and the [3] that points to them."""
    note = r"\n[ \t]*\n[ \t]*\[(?:\d+|\*)\]\s.*?(?=\n[ \t]*\n|\Z)"
    text, notes = re.subn(note, f"\n\n{GAP}", text, flags=re.DOTALL)
    text, marks = re.subn(r"\[(?:\d+|\*)\]", "", text)
    if not notes == marks == expected:
        raise ValueError(f"expected {expected} footnotes but found {notes} notes and {marks} marks")
    return close_gaps(text)


def remove_patterns(text: str, patterns: dict[str, int]) -> str:
    """Drop what is special to one file, such as "[Picture: Boot]", if it is there that often."""
    for pattern, expected in patterns.items():
        text, found = re.subn(pattern, "", text, flags=re.MULTILINE)
        if found != expected:
            raise ValueError(f"expected {expected} of {pattern!r} but found {found}")
    return text


def close_gaps(text: str) -> str:
    """Rejoin sentences that a picture or footnote cut in two."""
    text = re.sub(rf"(?<=[a-z,;])\s*{GAP}[\s{GAP}]*(?=[a-z])", "\n", text)
    return text.replace(GAP, "")


def remove_layout_codes(text: str) -> str:
    text = re.sub(r"/\* (?:NIND |RIGHT )?(.*?) \*/", r"\1", text)
    # A visiting card drawn as a box: drop the frame, keep what is written on it.
    text = re.sub(r"^(?:/c|c/|\+-+\+)$\n?", "", text, flags=re.MULTILINE)
    return re.sub(r"^\|(.*)\|$", r"  \1", text, flags=re.MULTILINE)


def typical_width(text: str) -> int:
    """How long a line gets in this file before it wraps."""
    lengths = sorted(len(line) for line in text.split("\n") if line.strip())
    return lengths[int(len(lengths) * 0.9)]


def keeps_its_lines(lines: list[str], width: int) -> bool:
    """True for verse, tables and signs, where the line breaks are deliberate.

    Either the block is indented and narrow (letters are indented too, but run
    full width), or most lines stop well before they had to and the next one
    starts with a capital. Neither sign is enough alone: some files wrap prose
    unevenly. Some scripts have no capitals, so books in those languages need another sign.
    """
    if len(lines) < 2:
        return False
    if any(line.startswith("  ") for line in lines) and max(len(x.strip()) for x in lines) < 63:
        return True
    deliberate = 0
    for line, after in pairwise(lines):
        spare = width - len(line.rstrip()) - 1 - len(after.split()[0])
        first_letter = next((c for c in after if c.isalpha()), "")
        deliberate += spare > 12 and first_letter.isupper()
    return deliberate > (len(lines) - 1) / 2


def join_lines(block: str, width: int) -> str:
    lines = block.split("\n")
    if keeps_its_lines(lines, width):
        text = "\n".join(" ".join(line.split()) for line in lines)
    else:
        text = " ".join(block.split())
    # Underscores only ever mean emphasis here, and a few have lost their partner.
    return text.replace("_", "").replace("--", "—")


def clean(raw: str, rules: dict) -> tuple[list[Chapter], dict[str, int]]:
    """Return the chapters, and how many words each rule removed."""
    raw = unicodedata.normalize("NFC", raw.replace("\r\n", "\n"))
    rules = {"chapter": NEVER} | rules  # a novel without chapters becomes one chapter without a heading

    text, removed = remove_extras(raw, rules)
    book = Blocks(text, rules)
    first = find_start(book, rules)
    last = book.only(
        (i for i in range(first, len(book.paragraphs)) if book.paragraphs[i].endswith(rules["last_words"])),
        "last_words",
    )
    removed["before the story"] = sum(map(count, book.paragraphs[:first]))
    removed["after the story"] = sum(map(count, book.paragraphs[last + 1 :]))
    strays = {
        book.only((i for i in range(first, last + 1) if book.paragraphs[i] == s), f"stray {s!r}")
        for s in rules.get("strays", [])
    }
    removed["stray lines"] = sum(count(book.paragraphs[i]) for i in strays)

    reader = Reader(book, rules, strays)
    reader.read(first, last)
    removed |= reader.removed
    check(reader, rules, count(raw), removed)
    return reader.chapters, removed


def remove_extras(raw: str, rules: dict) -> tuple[str, dict[str, int]]:
    """Drop what is not the author's: the license, pictures, codes and notes."""
    steps = {
        "license": cut_license,
        "pictures": lambda text: remove_pictures(text, rules["chapter"]),
        "layout codes": remove_layout_codes,
    }
    if "footnotes" in rules:
        steps["footnotes"] = lambda text: remove_footnotes(text, rules["footnotes"])
    steps["notes and pictures of this file"] = lambda text: remove_patterns(text, rules.get("remove", {}))

    text, removed = raw, {}
    for name, step in steps.items():
        before, text = text, step(text)
        removed[name] = count(before) - count(text)
    return text, removed


class Blocks:
    """The text in blocks, which are separated by blank lines. Most blocks are a paragraph, some are a heading."""

    def __init__(self, text: str, rules: dict) -> None:
        self.rules = rules
        self.blocks: list[str] = []
        self.blanks_above: list[int] = []  # how many blank lines stand above each block
        blanks = 0
        for piece in re.split(r"(\n\s*\n)", text):
            if piece.strip():
                self.blocks.append(piece.strip("\n"))
                self.blanks_above.append(blanks)
            else:
                blanks = piece.count("\n") - 1
        width = typical_width(text)
        self.paragraphs = [join_lines(b, width) for b in self.blocks]

    def lines(self, i: int) -> list[str]:
        return [line.strip() for line in self.blocks[i].split("\n")]

    def heading(self, i: int) -> str:
        number, *title = (line.replace("_", "") for line in self.lines(i))
        if len(number.split()) > 2:  # the title starts on the first line and wraps
            return " ".join(" ".join([number, *title]).split())
        return f"{number.rstrip('.')}: {' '.join(title)}" if title else number

    def is_heading(self, i: int, kind: str) -> bool:
        # The whole block must match, so a table of contents, which lists several
        # headings in one block, is not taken for a chapter.
        block = "\n".join(self.lines(i))
        return kind in self.rules and bool(re.fullmatch(self.rules[kind], block, re.IGNORECASE))

    @staticmethod
    def only(matches: Iterable[int], what: str) -> int:
        found = list(matches)
        if len(found) != 1:
            raise ValueError(f"{what} should match one paragraph but matches {len(found)}")
        return found[0]


def find_start(book: Blocks, rules: dict) -> int:
    """The first block of the story: its first words, or the headings that stand above them."""
    # The earliest match: the letters in Frankenstein all open with the same line.
    first = next(i for i, p in enumerate(book.paragraphs) if p.startswith(rules["first_words"]))
    # What stands between a chapter heading and its text: a title or a summary.
    between = "chapter_title_follows" in rules or "summaries" in rules
    if book.is_heading(first - 1, "section"):
        first -= 1
    if book.is_heading(first - 1, "chapter"):  # such as an introduction, which has no title
        first -= 1
    elif book.is_heading(first - 1 - between, "chapter"):
        first -= 1 + between
    if rules.get("part_quotations"):
        while not book.is_heading(first, "part"):
            first -= 1
    if rules.get("part_title_follows") and book.is_heading(first - 2, "part"):
        first -= 2
    while book.is_heading(first - 1, "part"):
        first -= 1
    if book.is_heading(first - 1, "story"):
        first -= 1
        while book.lines(first - 1) == book.lines(first):  # the title page repeats the title
            first -= 1
    return first


class Reader:
    """Goes through the blocks of the story, and puts each one in its chapter."""

    def __init__(self, book: Blocks, rules: dict, strays: set[int]) -> None:
        self.book, self.rules, self.strays = book, rules, strays
        self.chapters: list[Chapter] = []
        self.sections = 0
        # Where we are now.
        self.i = 0
        self.last = 0
        self.story: str | None = None
        self.part: str | None = None
        self.chapter: Chapter | None = None
        self.removed = dict.fromkeys((QUOTATION, SUMMARY, HEADING, BREAK), 0)

    def read(self, first: int, last: int) -> None:
        self.i, self.last = first, last
        while self.i <= last:
            if self.i in self.strays:
                pass
            elif self.book.is_heading(self.i, "story"):
                self.start_story()
            elif self.book.is_heading(self.i, "part"):
                self.start_part()
            elif self.book.is_heading(self.i, "chapter"):
                self.start_chapter()
            else:
                self.add_to_chapter()
            self.i += 1

    def take(self, kind: str) -> str:
        """The paragraph where we are. It is not a part of the text, so its words count as removed."""
        paragraph = self.book.paragraphs[self.i]
        self.removed[kind] += count(paragraph)
        return paragraph

    def start_story(self) -> None:
        title = self.take(HEADING)
        self.chapter, self.story, self.part = None, " ".join(title.split()), None  # a long title wraps

    def start_part(self) -> None:
        self.take(HEADING)
        self.part = self.book.heading(self.i)
        if self.rules.get("part_title_follows"):
            self.i += 1
            self.part += f" {self.take(HEADING)}"
        while self.rules.get("part_quotations") and not self.book.is_heading(self.i + 1, "chapter"):
            self.i += 1
            self.take(QUOTATION)

    def start_chapter(self) -> None:
        self.take(HEADING)
        number = self.book.lines(self.i)[0]
        self.chapter = Chapter(self.story, self.part, self.book.heading(self.i))
        self.chapters.append(self.chapter)
        if re.fullmatch(self.rules.get("chapter_title_follows", NEVER), number):
            self.i += 1
            self.chapter.heading = f"{number.rstrip('.')}: {self.take(HEADING)}"
        if self.rules.get("summaries"):
            self.i += 1
            self.take(SUMMARY)
        if "quotations" in self.rules:
            for _ in range(self.rules["quotations"].get(number, 1)):
                self.skip_quotation(number)

    def skip_quotation(self, number: str) -> None:
        """An opening quotation ends where the gap is wider than usual."""
        places = range(self.i + 2, min(self.i + 8, self.last + 1))
        end = next((j for j in places if self.book.blanks_above[j] > 1), None)
        if end is None:
            raise ValueError(f"can't see where the quotation ends in {number}")
        while self.i < end - 1:
            self.i += 1
            self.take(QUOTATION)

    def add_to_chapter(self) -> None:
        if self.chapter is None:
            # Short stories have no chapters, and some open before chapter I.
            self.chapter = Chapter(self.story, self.part, self.story or "")
            self.chapters.append(self.chapter)
        paragraph = self.book.paragraphs[self.i]
        if self.book.is_heading(self.i, "section"):
            # A number inside a chapter, where a new scene starts. The first has nothing above it.
            self.sections += 1
            self.take(HEADING)
            if self.chapter.paragraphs:
                self.chapter.paragraphs.append(SCENE_BREAK)
        elif re.fullmatch(r"—{5,}|\*( ?\*){2,}", paragraph):
            self.take(BREAK)
            self.chapter.paragraphs.append(SCENE_BREAK)
        else:
            self.chapter.paragraphs.append(paragraph)


def check(reader: Reader, rules: dict, words: int, removed: dict[str, int]) -> None:
    """Every word is kept or counted as removed, and the book has the parts that books.json promises."""
    chapters = reader.chapters
    kept = words_in(chapters)
    if kept + sum(removed.values()) != words:
        raise ValueError(f"words unaccounted for: {words - kept - sum(removed.values())}")
    for kind, expected, found in (
        ("chapters", rules["chapters"], len(chapters)),
        ("sections", rules.get("sections", 0), reader.sections),
        ("parts", rules.get("parts", 0), len({(c.story, c.part) for c in chapters if c.part})),
        ("stories", rules.get("stories", 0), len({c.story for c in chapters if c.story})),
    ):
        if found != expected:
            raise ValueError(f"expected {expected} {kind} but found {found}")
    if empty := [c.heading for c in chapters if not c.paragraphs]:
        raise ValueError(f"chapters without text: {empty}")


def words_in(chapters: list[Chapter]) -> int:
    return sum(count(p) for c in chapters for p in c.paragraphs if p != SCENE_BREAK)


def main() -> None:
    with open_db() as db, db:  # the second one saves everything at the end, or nothing
        db.executescript(SCHEMA)
        for book in load_books():
            if "clean" not in book:
                continue
            raw = (RAW_DIR / f"{book['id']}.txt").read_text(encoding="utf-8")
            chapters, removed = clean(raw, book["clean"])
            db.execute(
                "INSERT INTO books VALUES (?, ?, ?, ?)",
                (book["id"], book["title"], book["author"], book["language"]),
            )
            db.executemany(
                "INSERT INTO chapters VALUES (?, ?, ?, ?, ?, ?)",
                [
                    (book["id"], n, c.story, c.part, c.heading, "\n\n".join(c.paragraphs))
                    for n, c in enumerate(chapters, 1)
                ],
            )
            print(f"\n{book['title']}: {len(chapters)} chapters, {words_in(chapters):,} words kept")
            for rule, words in removed.items():
                if words:
                    print(f"  {words:>6,}  {rule}")


if __name__ == "__main__":
    main()
