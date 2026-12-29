"""Make the website's page ready for GitHub Pages. Only the page: the search stays on the server.

    uv run --env-file site.env python -m twice_told.pages <folder> <address of the server> [<another one>]

With more than one server, the page asks them in this order and uses the first that answers.

deploy/page.sh does this and puts the result online. GitHub Pages can only hand out files, so what the
server writes into the page (front.py: connect) is written here once, and is as old as the last publish.

Browsers keep the files of GitHub Pages for 10 minutes. The code is therefore in a folder named after its
content, so a browser never mixes old and new files. The folder of the last version stays, for browsers
that still have the last page.

While the site is open to everybody, the pages to read are made too (reading.py).
"""

import hashlib
import json
import re
import shutil
import sys
from html import escape
from pathlib import Path
from urllib.parse import urlsplit

from twice_told import reading, settings
from twice_told.front import (
    APP,
    PAGE,
    PRIVACY,
    check_coffee,
    connect,
    library_size,
    statistics,
    with_contact,
)
from twice_told.pack import SKIP

HIDE = '<meta name="robots" content="noindex, nofollow">'
# Bing and others read a file with this name before they believe that a message about new pages is from us
# (https://www.indexnow.org). It is no secret: everybody can see it. deploy/page.sh sends the message.
INDEXNOW = "6f0c1d5b9a7e4c38b2d1e6a4f7905c83"
PREVIEW_NOTE = "This is a preview. Nothing you type is sent."
LIVE_NOTE = "Processed by Google Gemini."  # the same as NOTE in live-search.js, for readers without scripts

# The invite is in the part of the address after #, which browsers never send to a server. It is taken out
# of the address before anything else runs, so the statistics and a shared screen don't show it. When
# somebody opens an invite link in a tab that already has the page, only this part changes: load it again.
TAKE_INVITE = """<script>
    if (location.hash.length > 1) {
      window.invite = location.hash.slice(1);
      history.replaceState(null, '', location.pathname + location.search);
    }
    addEventListener('hashchange', () => location.reload());
  </script>"""

README = """# The page of Twice Told

The published files of https://twicetoldstory.com/. They are made by a program, so changes here are lost with the next version.

The code is in the branch main: https://github.com/Kimzify/twice-told
"""


def version(app: Path) -> str:
    """Changes when any file of the code or the styles changes."""
    seal = hashlib.sha256()
    for file in sorted(f for folder in ("css", "js") for f in (app / folder).rglob("*") if f.suffix in (".css", ".js")):
        seal.update(f"{file.relative_to(app)}\n".encode() + file.read_bytes())
    return f"v-{seal.hexdigest()[:10]}"


def introduce(html: str, books: int) -> str:
    """What search engines and messengers show about the page. While the site is only for invited people, they must stay away."""
    if not (settings.OPEN and settings.PAGE_URL):
        return HIDE
    title = re.search(r"<title>(.*?)</title>", html).group(1)
    about = f"Write a true story from your life, in any language, and read the scenes from {books} classic books where somebody lives through something similar. Free, without an account."
    picture = f"{settings.PAGE_URL}assets/preview.jpg"
    facts = {
        "@context": "https://schema.org", "@type": "WebApplication", "name": "Twice Told", "url": settings.PAGE_URL,
        "description": about, "image": picture, "applicationCategory": "EntertainmentApplication",
        "operatingSystem": "Any", "isAccessibleForFree": True, "offers": {"@type": "Offer", "price": 0, "priceCurrency": "EUR"},
    }  # fmt: skip
    tags = {
        "og:type": "website", "og:site_name": "Twice Told", "og:url": settings.PAGE_URL, "og:title": title, "og:description": about,
        "og:image": picture, "og:image:width": "1280", "og:image:height": "672",
        "og:image:alt": "A painted library with a wooden sign that says Twice Told, and eight small characters below it",
    }  # fmt: skip
    lines = [
        f'<meta name="description" content="{about}">',
        f'<link rel="canonical" href="{escape(settings.PAGE_URL)}">',
        *(f'<meta property="{name}" content="{escape(text)}">' for name, text in tags.items()),
        '<meta name="twitter:card" content="summary_large_image">',
        f'<script type="application/ld+json">{json.dumps(facts)}</script>',
    ]
    if settings.GOOGLE:
        lines.append(f'<meta name="google-site-verification" content="{escape(settings.GOOGLE)}">')
    return "\n  ".join(lines)


def published(html: str, folder: str, server: str, scenes: int, books: int) -> str:
    """The page for another address: where the server is, and where the code is."""
    html = connect(html, scenes, books)
    html = html.replace(PREVIEW_NOTE, LIVE_NOTE)
    if settings.OPEN and settings.PAGE_URL:
        html = html.replace('id="read" href="scenes/" hidden', 'id="read" href="scenes/"', 1)
        html = html.replace("</body>", f"  {reading.without_script(scenes, books)}\n</body>", 1)
    html = html.replace("<body ", f'<body data-server="{server}" ', 1)
    html = html.replace("data-website-id=", 'data-exclude-hash="true" data-website-id=', 1)
    html = re.sub(r'(href|src)="(css|js)/', rf'\1="{folder}/\2/', html)
    first = f'<meta charset="utf-8">\n  {introduce(html, books)}\n  {TAKE_INVITE}'
    return html.replace('<meta charset="utf-8">', first, 1)


def build(app: Path, out: Path, server: str, size: tuple[int, int]) -> str:
    folder = version(app)
    before = out / "index.html"
    last = re.findall(r'src="(v-[0-9a-f]{10})/', before.read_text(encoding="utf-8")) if before.exists() else []
    for old in out.glob("v-*"):
        if old.name not in (folder, *last):
            shutil.rmtree(old)
    for part in ("css", "js"):
        shutil.copytree(app / part, out / folder / part, ignore=SKIP, dirs_exist_ok=True)
    for part in ("assets", "data"):
        shutil.rmtree(out / part, ignore_errors=True)
        shutil.copytree(app / part, out / part, ignore=SKIP)
    html = (app / PAGE.name).read_text(encoding="utf-8")
    before.write_text(published(html, folder, server, *size), encoding="utf-8")
    private = (app / PRIVACY.name).read_text(encoding="utf-8")
    (out / PRIVACY.name).write_text(with_contact(private), encoding="utf-8")
    for part in ("scenes", "books", "about"):
        shutil.rmtree(out / part, ignore_errors=True)
    for name in ("sitemap.xml", "llms.txt", f"{INDEXNOW}.txt"):
        (out / name).unlink(missing_ok=True)
    if settings.OPEN and settings.PAGE_URL:
        reading.write(app, out, settings.PAGE_URL, size[0], statistics())
        (out / f"{INDEXNOW}.txt").write_text(INDEXNOW, encoding="utf-8")
    (out / "README.md").write_text(README, encoding="utf-8")
    # GitHub reads the name of our own domain from this file. Without the file, it forgets the domain.
    host = urlsplit(settings.PAGE_URL).netloc
    if host and not host.endswith(".github.io"):
        (out / "CNAME").write_text(f"{host}\n", encoding="utf-8")
    else:
        (out / "CNAME").unlink(missing_ok=True)
    (out / ".nojekyll").touch()  # GitHub must hand out the files as they are
    return folder


def main() -> None:
    out, servers = Path(sys.argv[1]), [address.rstrip("/") for address in sys.argv[2:]]
    if not servers or not all(re.fullmatch(r"https://[a-z0-9.-]+|http://localhost:\d+", s) for s in servers):
        raise SystemExit("After the folder comes the address of the server, such as https://example.run.app")
    # The folder is emptied in part, so it must be the one made for this.
    if not (out / ".git").exists():
        raise SystemExit(f"{out} is not a copy of the repository of the page")
    check_coffee()
    print(f"{out}: {build(APP, out, ' '.join(servers), library_size())}")


if __name__ == "__main__":
    main()
