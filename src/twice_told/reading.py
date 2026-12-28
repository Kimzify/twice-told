"""The pages to read: plain text about the library, for people who search the web and for programs that read it.

The first page is drawn by a script, so search engines and AI assistants find almost no words on it. These
pages need no script. pages.py writes them next to it, only while the site is open to everybody:

    scenes/          the subjects, with a link to each
    scenes/<name>/   three or four scenes about one subject, picked by hand
    books/           all the books of the library
    about/           how the search works, and answers to common questions
    llms.txt         the same in short, for AI assistants
    sitemap.xml      the addresses of all pages

The subjects are in reading.json. Every quote there must be in the scene with that number, word for word
(tests/test_reading.py checks it). Change "updated" when the texts change: search engines are told that date.
"""

import json
import re
from dataclasses import dataclass
from html import escape
from itertools import cycle, groupby
from pathlib import Path

from twice_told.library import ROOT, load_books
from twice_told.search import HIDDEN

READING = ROOT / "reading.json"
TEMPLATE = "reading.html"  # in design/app
BOOK_PAGE = "https://www.gutenberg.org/ebooks/{}"
FRIENDS = ["mori", "folio", "pip", "luma", "nook", "nova", "inki"]  # one stands next to each title
CODE = "https://github.com/Kimzify/twice-told"

SITEMAP = """<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
{lines}
</urlset>
"""

TRY = """    <aside class="try">
      <h2>What is your story?</h2>
      <p>Write something that happened to you, in your own language, and get the scenes from {books} classic books that come closest.</p>
      <a class="go" href="{root}">Tell your story</a>
    </aside>"""


def books() -> list[dict]:
    return [book for book in load_books() if book["id"] not in HIDDEN]


def family_name(book: dict) -> str:
    return book["author"].split()[-1]


def quoted(text: str) -> str:
    """The author's paragraphs. Three dots show where we stop in the middle of a sentence or a speech."""
    text = escape(text, quote=False)
    if text.count("“") > text.count("”"):
        text += " …”"
    elif text[-1] not in ".!?”’":
        text = text.rstrip(",;—") + " …"
    return "".join(f"<p>{part}</p>" for part in text.split("\n\n"))


def questions(scenes: int, count: int) -> list[tuple[str, str]]:
    """What people ask, with answers that are also in the README and on the privacy page."""
    return [
        ("What does it do?", f"You write a true story from your life, between 50 and 1,000 characters. Twice Told compares it with {scenes:,} scenes from {count} classic books, and shows up to three scenes where somebody lives through something similar. You read the author’s own words, not a summary."),
        ("Is it free?", "Yes. There is no account and there are no advertisements. All visitors share 100 searches a day, so on a busy day it can be full until the next one."),
        ("Which languages can I write in?", "Any language you like. The story and the scenes are compared by meaning, without translation. The search was tested in English, Persian, Dutch, Spanish, Turkish, Arabic and Chinese. The books themselves are in English."),
        ("How does it find a scene?", "The books were cut into scenes in advance, and for each scene a short card says what the people in it go through, without names or places. Your story is compared with the scenes and the cards. Then Google’s Gemini reads the best twenty scenes and chooses. If none is close enough, you are told so."),
        ("Does AI write the scenes?", "No. The text always comes from the book. AI only searches and chooses."),
        ("How good is it?", "In a test with 30 very short stories, the right scene was among the ones shown for 87% of them. That is a small test, and AI models wrote its stories, so real stories are probably harder."),
        ("What happens to my story?", "Google’s Gemini reads it to compare it with the scenes. It is only saved if you tick “Save my story”, and then deleted after about 6 months."),
        ("Is this Nathaniel Hawthorne’s “Twice-Told Tales”?", "No, that is a book of short stories from 1837. Twice Told is a website."),
    ]  # fmt: skip


@dataclass
class Page:
    path: str  # such as "scenes/homesickness/"
    title: str
    about: str  # what search engines show below the title
    heading: str
    body: str  # {root} in it becomes the way back to the first page
    parents: tuple[tuple[str, str], ...] = ()  # the pages between the first page and this one: name and path


def scenes_page(themes: list[dict]) -> Page:
    links = "\n".join(
        f'      <li><a href="{{root}}scenes/{t["slug"]}/">Scenes about {escape(t["name"])}</a><small>{escape(t["short"])}</small></li>'
        for t in themes
    )
    return Page(
        "scenes/", "Scenes from classic books, by what happens in them | Twice Told",
        f"Real scenes from classic books, by life experience: {', '.join(t['name'] for t in themes[:4])} and more. Each with the author’s own words.",
        "Scenes from classic books, by what people go through",
        "    <p>Most lists of books are sorted by author or by century. This one is sorted by what happens to people. "
        "Each page has a few scenes about one experience, with the author’s own words.</p>\n"
        f'    <ul class="list">\n{links}\n    </ul>',
    )  # fmt: skip


def theme_page(themes: list[dict], place: int) -> Page:
    """A few scenes about one subject."""
    theme = themes[place]
    body = [f"    <p>{escape(theme['intro'])}</p>", *map(scene_section, theme["scenes"])]
    # The next three subjects, in a circle, so that every page is linked from others.
    more = [themes[(place + n) % len(themes)] for n in range(1, 4) if n < len(themes)]
    near = ", ".join(f'<a href="{{root}}scenes/{t["slug"]}/">{escape(t["name"])}</a>' for t in more)
    body.append(f'    <h2>More scenes</h2>\n    <p>About {near}, or <a href="{{root}}scenes/">all subjects</a>.</p>' if more else "")
    heading = f"Scenes about {theme['name']} in classic books"
    return Page(
        f"scenes/{theme['slug']}/", f"{heading} | Twice Told", theme["about"], heading, "\n".join(body), (("Scenes", "scenes/"),)
    )


def scene_section(scene: dict) -> str:
    return (
        f"    <section>\n      <h2>{escape(scene['title'])}</h2>\n"
        f'      <p class="by">{escape(scene["author"])}, {escape(scene["where"])}</p>\n'
        f"      <p>{escape(scene['about'])}</p>\n      <blockquote>{quoted(scene['quote'])}</blockquote>\n"
        f'      <p><a href="{BOOK_PAGE.format(scene["book"])}">Read {escape(scene["title"])} at Project Gutenberg</a></p>\n    </section>'
    )


def books_page(library: list[dict], scenes: int) -> Page:
    """All the books, by author."""
    shelves = []
    for author, theirs in groupby(sorted(library, key=lambda b: (family_name(b), b["author"], b["title"])), lambda b: b["author"]):
        items = "".join(f'<li><a href="{BOOK_PAGE.format(b["id"])}">{escape(b["title"])}</a></li>' for b in theirs)
        shelves.append(f'    <h2>{escape(author)}</h2>\n    <ul class="books">{items}</ul>')
    return Page(
        "books/", f"The {len(library)} classic books in the library | Twice Told",
        f"All {len(library)} classic books that Twice Told searches for a scene like your own story, by author, with links to read them for free.",
        f"The {len(library)} books in the library",
        f"    <p>Your story is compared with {scenes:,} scenes from these books. Most are novels. There are also short stories, "
        "diaries and memoirs. Each link goes to the whole book at Project Gutenberg, free to read.</p>\n" + "\n".join(shelves),
    )  # fmt: skip


def about_page(answers: list[tuple[str, str]], count: int) -> Page:
    """How it works, with the answers to common questions."""
    return Page(
        "about/", "How Twice Told works: find a book scene like your own story",
        f"Twice Told finds scenes in {count} classic books that are like a true story from your life. How the search works, which languages, and what happens to your story.",
        "How Twice Told works",
        "    <p>Twice Told is a free website that finds your own story in a classic book. One person makes it, and the "
        f'<a href="{CODE}">code is open</a>.</p>\n'
        + "\n".join(f"    <h2>{escape(q)}</h2>\n    <p>{escape(a)}</p>" for q, a in answers)
        + '\n    <h2>Where to start</h2>\n    <p>Read some <a href="{root}scenes/">scenes by subject</a>, or see <a href="{root}books/">all the books</a>. '
        "The subjects and scenes on those pages were chosen with the help of AI, which also wrote the short introductions. The quotes are the authors’ own words.</p>",
    )  # fmt: skip


def head(page: Page, url: str, extra: str) -> str:
    """What search engines and messengers read about a page."""
    address = url + page.path
    trail = [("Twice Told", url), *((name, url + path) for name, path in page.parents), (page.heading, address)]
    crumbs = {
        "@context": "https://schema.org", "@type": "BreadcrumbList",
        "itemListElement": [{"@type": "ListItem", "position": n, "name": name, "item": to} for n, (name, to) in enumerate(trail, 1)],
    }  # fmt: skip
    tags = {
        "og:type": "article", "og:site_name": "Twice Told", "og:url": address, "og:title": page.heading,
        "og:description": page.about, "og:image": f"{url}assets/preview.jpg",
    }  # fmt: skip
    lines = [
        f'<meta name="description" content="{escape(page.about)}">',
        f'<link rel="canonical" href="{escape(address)}">',
        *(f'<meta property="{name}" content="{escape(text)}">' for name, text in tags.items()),
        '<meta name="twitter:card" content="summary_large_image">',
        f'<script type="application/ld+json">{json.dumps(crumbs)}</script>',
    ]
    return "\n  ".join([*lines, extra] if extra else lines)


def render(page: Page, template: str, url: str, friend: str, books: int, extra: str) -> str:
    """The whole page. `friend` stands next to the title."""
    root = "../" * page.path.count("/")
    parts = {
        "title": escape(page.title), "tags": head(page, url, extra), "root": root, "heading": escape(page.heading), "friend": friend,
        "body": f"{page.body.replace('{root}', root)}\n{TRY.format(books=books, root=root)}",
    }  # fmt: skip
    # Only the names above: the styles in the template have curly brackets of their own.
    return re.sub(r"\{(title|tags|root|heading|friend|body)\}", lambda m: parts[m[1]], template)


def sitemap(url: str, pages: list[Page], updated: str) -> str:
    lines = [f"  <url><loc>{escape(url)}</loc></url>"]
    lines += [f"  <url><loc>{escape(url + page.path)}</loc><lastmod>{updated}</lastmod></url>" for page in pages]
    return SITEMAP.format(lines="\n".join(lines))


def write(app: Path, out: Path, url: str, scenes: int, extra: str = "") -> list[str]:
    """Make all the pages in `out`. `extra` goes into the head of each one. Gives back the address of every page."""
    template = (app / TEMPLATE).read_text(encoding="utf-8")
    data = json.loads(READING.read_text(encoding="utf-8"))
    themes, library = data["themes"], books()
    answers = questions(scenes, len(library))
    pages = [
        scenes_page(themes),
        *(theme_page(themes, place) for place in range(len(themes))),
        books_page(library, scenes),
        about_page(answers, len(library)),
    ]
    for page, friend in zip(pages, cycle(FRIENDS), strict=False):
        file = out / page.path / "index.html"
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(render(page, template, url, friend, len(library), extra), encoding="utf-8")
    (out / "sitemap.xml").write_text(sitemap(url, pages, data["updated"]), encoding="utf-8")
    (out / "llms.txt").write_text(for_assistants(url, scenes, library, themes, answers), encoding="utf-8")
    return [url, *(url + page.path for page in pages)]


def for_assistants(url: str, scenes: int, library: list[dict], themes: list[dict], answers: list) -> str:
    """The form of https://llmstxt.org: a title, a summary, then links with a few words each."""
    return "\n".join([
        "# Twice Told", "",
        f"> A free website: write a true story from your life, in any language, and read the scenes from {len(library)} classic books where somebody lives through something similar.", "",
        f"The search needs a person and a browser: open {url} and write the story there. The pages below are plain text.", "",
        "## Pages", "",
        f"- [How it works]({url}about/): the search, languages, limits and privacy",
        f"- [Books]({url}books/): all {len(library)} books, by author",
        f"- [Scenes]({url}scenes/): all subjects", "",
        "## Scenes by subject", "",
        *(f"- [{t['name'][0].upper()}{t['name'][1:]}]({url}scenes/{t['slug']}/): {', '.join(s['title'] for s in t['scenes'])}" for t in themes), "",
        "## Questions", "",
        *(f"- **{q}** {a}" for q, a in answers), "",
    ])  # fmt: skip


def without_script(scenes: int, count: int) -> str:
    """What the first page says where scripts are off. Most AI assistants read a page that way."""
    return f"""<noscript>
    <div style="position:fixed;inset:0;z-index:9;overflow:auto;padding:24px;background:#f6e9cd;color:#4a2c1c">
      <h2>Twice Told finds your own story in a classic book</h2>
      <p>Write a true story from your life, in any language. Twice Told compares it with {scenes:,} scenes from {count} classic books, and shows up to three scenes where somebody lives through something similar, in the author’s own words. It is free, without an account.</p>
      <p>The search needs JavaScript. These pages don’t: <a href="scenes/">scenes from classic books by subject</a>, <a href="books/">all the books</a>, <a href="about/">how it works</a>.</p>
    </div>
  </noscript>"""
