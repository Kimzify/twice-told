"""Turn raw Gutenberg files into clean chapters, and report every word removed.

Each book's own patterns live in books.json under "clean". The text itself is
never reworded: only layout is changed.
"""

import re
import sqlite3
import unicodedata
from dataclasses import dataclass, field

from twice_told.download import RAW_DIR, ROOT, load_books

DB_PATH = ROOT / "data" / "twice_told.db"
SCENE_BREAK = "* * *"
GAP = "\x00"  # marks where a picture or footnote was, while cleaning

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
    for line, after in zip(lines, lines[1:]):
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
    removed = {}
    raw = unicodedata.normalize("NFC", raw.replace("\r\n", "\n"))
    # A novel without chapters becomes one chapter without a heading.
    rules = {"chapter": "(?!)"} | rules

    text = cut_license(raw)
    removed["license"] = count(raw) - count(text)
    before, text = text, remove_pictures(text, rules["chapter"])
    removed["pictures"] = count(before) - count(text)
    before, text = text, remove_layout_codes(text)
    removed["layout codes"] = count(before) - count(text)

    if "footnotes" in rules:
        before, text = text, remove_footnotes(text, rules["footnotes"])
        removed["footnotes"] = count(before) - count(text)

    before, text = text, remove_patterns(text, rules.get("remove", {}))
    removed["notes and pictures of this file"] = count(before) - count(text)

    # Keep each block with the number of blank lines above it.
    blocks, blanks_above, blanks = [], [], 0
    for piece in re.split(r"(\n\s*\n)", text):
        if piece.strip():
            blocks.append(piece.strip("\n"))
            blanks_above.append(blanks)
        else:
            blanks = piece.count("\n") - 1
    width = typical_width(text)
    paragraphs = [join_lines(b, width) for b in blocks]

    def lines_of(i: int) -> list[str]:
        return [line.strip() for line in blocks[i].split("\n")]

    def heading_of(i: int) -> str:
        number, *title = (line.replace("_", "") for line in lines_of(i))
        if len(number.split()) > 2:  # the title starts on the first line and wraps
            return " ".join(" ".join([number, *title]).split())
        return f"{number.rstrip('.')}: {' '.join(title)}" if title else number

    def is_heading(i: int, kind: str) -> bool:
        # The whole block must match, so a table of contents, which lists several
        # headings in one block, is not taken for a chapter.
        block = "\n".join(lines_of(i))
        return kind in rules and bool(re.fullmatch(rules[kind], block, re.IGNORECASE))

    def only(matches: list[int], what: str) -> int:
        if len(matches) != 1:
            raise ValueError(f"{what} should match one paragraph but matches {len(matches)}")
        return matches[0]

    # The earliest match: the letters in Frankenstein all open with the same line.
    first = next(i for i, p in enumerate(paragraphs) if p.startswith(rules["first_words"]))
    # What stands between a chapter heading and its text: a title or a summary.
    between = "chapter_title_follows" in rules or "summaries" in rules
    if is_heading(first - 1, "section"):
        first -= 1
    if is_heading(first - 1, "chapter"):  # such as an introduction, which has no title
        first -= 1
    elif is_heading(first - 1 - between, "chapter"):
        first -= 1 + between
    if rules.get("part_quotations"):
        while not is_heading(first, "part"):
            first -= 1
    if rules.get("part_title_follows") and is_heading(first - 2, "part"):
        first -= 2
    while is_heading(first - 1, "part"):
        first -= 1
    if is_heading(first - 1, "story"):
        first -= 1
        while lines_of(first - 1) == lines_of(first):  # the title page repeats the title
            first -= 1
    last = only([i for i in range(first, len(paragraphs)) if paragraphs[i].endswith(rules["last_words"])], "last_words")
    removed["before the story"] = sum(map(count, paragraphs[:first]))
    removed["after the story"] = sum(map(count, paragraphs[last + 1 :]))

    strays = {
        only([i for i in range(first, last + 1) if paragraphs[i] == s], f"stray {s!r}")
        for s in rules.get("strays", [])
    }
    removed["stray lines"] = sum(count(paragraphs[i]) for i in strays)

    chapters: list[Chapter] = []
    chapter = story = part = None
    headings = breaks = quoted = summaries = sections = 0
    i = first
    while i <= last:
        p = paragraphs[i]
        if i in strays:
            pass
        elif is_heading(i, "story"):
            chapter, story, part = None, " ".join(p.split()), None  # a long title wraps
            headings += count(p)
        elif is_heading(i, "part"):
            part = heading_of(i)
            headings += count(p)
            if rules.get("part_title_follows"):
                i += 1
                part = f"{part} {paragraphs[i]}"
                headings += count(paragraphs[i])
            while rules.get("part_quotations") and not is_heading(i + 1, "chapter"):
                i += 1
                quoted += count(paragraphs[i])
        elif is_heading(i, "chapter"):
            number = lines_of(i)[0]
            chapter = Chapter(story, part, heading_of(i))
            chapters.append(chapter)
            headings += count(p)
            if re.fullmatch(rules.get("chapter_title_follows", "(?!)"), number):
                i += 1
                chapter.heading = f"{number.rstrip('.')}: {paragraphs[i]}"
                headings += count(paragraphs[i])
            if rules.get("summaries"):
                i += 1
                summaries += count(paragraphs[i])
            # An opening quotation ends where the gap is wider than usual.
            for _ in range(rules["quotations"].get(number, 1) if "quotations" in rules else 0):
                end = next((j for j in range(i + 2, min(i + 8, last + 1)) if blanks_above[j] > 1), None)
                if end is None:
                    raise ValueError(f"can't see where the quotation ends in {number}")
                quoted += sum(map(count, paragraphs[i + 1 : end]))
                i = end - 1
        else:
            if chapter is None:
                # Short stories have no chapters, and some open before chapter I.
                chapter = Chapter(story, part, story or "")
                chapters.append(chapter)
            if is_heading(i, "section"):
                # A number inside a chapter, where a new scene starts. The first has nothing above it.
                sections += 1
                headings += count(p)
                if chapter.paragraphs:
                    chapter.paragraphs.append(SCENE_BREAK)
            elif re.fullmatch(r"—{5,}|\*( ?\*){2,}", p):
                chapter.paragraphs.append(SCENE_BREAK)
                breaks += count(p)
            else:
                chapter.paragraphs.append(p)
        i += 1
    removed["opening quotations"] = quoted
    removed["chapter summaries"] = summaries
    removed["headings (stored separately)"] = headings
    removed["scene-break lines (now a marker)"] = breaks

    kept = words_in(chapters)
    if kept + sum(removed.values()) != count(raw):
        raise ValueError(f"words unaccounted for: {count(raw) - kept - sum(removed.values())}")
    if len(chapters) != rules["chapters"]:
        raise ValueError(f"expected {rules['chapters']} chapters but found {len(chapters)}")
    if sections != rules.get("sections", 0):
        raise ValueError(f"expected {rules.get('sections', 0)} sections but found {sections}")
    for kind, found in (
        ("parts", {(c.story, c.part) for c in chapters if c.part}),
        ("stories", {c.story for c in chapters if c.story}),
    ):
        if len(found) != rules.get(kind, 0):
            raise ValueError(f"expected {rules.get(kind, 0)} {kind} but found {len(found)}")
    if empty := [c.heading for c in chapters if not c.paragraphs]:
        raise ValueError(f"chapters without text: {empty}")
    return chapters, removed


def words_in(chapters: list[Chapter]) -> int:
    return sum(count(p) for c in chapters for p in c.paragraphs if p != SCENE_BREAK)


def main() -> None:
    db = sqlite3.connect(DB_PATH)
    with db:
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
    db.close()


if __name__ == "__main__":
    main()
