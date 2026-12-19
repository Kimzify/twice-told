"""Download the books in books.json into data/raw, exactly as Gutenberg serves them."""

import json
import re
import ssl
import time
import urllib.error
import urllib.request
from pathlib import Path

import certifi

ROOT = Path(__file__).parents[2]
RAW_DIR = ROOT / "data" / "raw"
URL = "https://www.gutenberg.org/cache/epub/{id}/pg{id}.txt"
WAIT_SECONDS = 2  # what Gutenberg asks of automated downloads
# The Mac's own certificate list is missing the root that Gutenberg uses.
TLS = ssl.create_default_context(cafile=certifi.where())


def load_books() -> list[dict]:
    return json.loads((ROOT / "books.json").read_text(encoding="utf-8"))


def in_order(books: list[dict]) -> list[int]:
    """Book ids, older batches first, so new books never change the numbers of older scenes."""
    return [b["id"] for b in sorted(books, key=lambda b: (b.get("batch", 1), b["id"]))]


def problem_with(raw: bytes, book: dict) -> str | None:
    """Say what is wrong with a downloaded file, or None if it looks right."""
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError as e:
        return f"not valid UTF-8: {e}"
    header = re.search(r"^Title: (.+)", text, re.MULTILINE)
    if not header:
        return "no Title line, so this is not a Gutenberg book"
    found = header[1].strip().replace("’", "'")
    if book["title"].lower() not in found.lower():
        return f"expected {book['title']!r} but got {found!r}"
    if "*** START OF" not in text or "*** END OF" not in text:
        return "start or end marker missing, so the file may be cut short"
    return None


def download(book: dict) -> bytes:
    request = urllib.request.Request(
        URL.format(id=book["id"]), headers={"User-Agent": "twice-told/0.0.1"}
    )
    with urllib.request.urlopen(request, timeout=30, context=TLS) as response:
        return response.read()


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    failed = []
    for book in load_books():
        path = RAW_DIR / f"{book['id']}.txt"
        if path.exists():
            print(f"have  {book['id']:>6}  {book['title']}", flush=True)
            continue
        try:
            raw = download(book)
            problem = problem_with(raw, book)
        except urllib.error.HTTPError as e:
            problem = str(e)
        except OSError as e:
            # Not about this one book: every other download would fail the same way.
            raise SystemExit(f"Can't reach Gutenberg, stopping at {book['title']}: {e}")
        if problem:
            failed.append(book["title"])
            print(f"FAIL  {book['id']:>6}  {book['title']}: {problem}", flush=True)
        else:
            # Saved only after the checks, so a bad file never counts as "have".
            path.write_bytes(raw)
            print(f"got   {book['id']:>6}  {book['title']}  {len(raw) / 1e6:.2f} MB", flush=True)
        time.sleep(WAIT_SECONDS)
    if failed:
        raise SystemExit(f"{len(failed)} failed: {', '.join(failed)}. Run again to retry them.")


if __name__ == "__main__":
    main()
