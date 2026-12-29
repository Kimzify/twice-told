"""The settings of the website. All are optional on your own computer, and come from the environment:

    TWICE_TOLD_INVITE   a secret. Only people who opened /join/<secret> get in. Needed online.
    TWICE_TOLD_OPEN     1: everybody may search. Guests (people without an invite) get fewer searches
    TWICE_TOLD_CONTACT  the email address on the privacy page
    TWICE_TOLD_COFFEE   the name of our page at Buy Me a Coffee. Without it, nothing on the site mentions one
    TWICE_TOLD_HOSTS    the names the site answers to, with commas between them. Needed online.
    TWICE_TOLD_PAGE     the address of the page when it is somewhere else (pages.py). This is then only the server
    TWICE_TOLD_LIMIT    paid searches a day, for everyone together
    UMAMI_WEBSITE_ID    turns on the visitor statistics
    GOOGLE_SITE_VERIFICATION  shows Google Search Console that the page is ours
    PORT                where it listens. If empty: 8000, or 8001 with --test
    K_SERVICE           set by Cloud Run. Without it, only this computer can open the site

Write settings.OPEN and not `from ... import OPEN`, so that there is one place to change a setting.
"""

import os

INVITE = os.environ.get("TWICE_TOLD_INVITE", "")
OPEN = os.environ.get("TWICE_TOLD_OPEN", "") == "1"
CONTACT = os.environ.get("TWICE_TOLD_CONTACT", "")
COFFEE = os.environ.get("TWICE_TOLD_COFFEE", "").strip()
HOSTS = [h.strip() for h in os.environ.get("TWICE_TOLD_HOSTS", "").split(",") if h.strip()]
PAGE_URL = os.environ.get("TWICE_TOLD_PAGE", "")
UMAMI = os.environ.get("UMAMI_WEBSITE_ID", "")
GOOGLE = os.environ.get("GOOGLE_SITE_VERIFICATION", "")

LIMIT = int(os.environ.get("TWICE_TOLD_LIMIT", "100"))  # a day, for everyone together
LIMIT_EACH = 20  # a day, for one invited browser. Only in memory: LIMIT is the one that guards the money
GUEST_EACH = 5  # a day, for one internet address. In memory too
GUEST_SHARE = 0.7  # of LIMIT. The rest of the day is kept for invited people


def online() -> bool:
    """On Cloud Run, which is the only one that sets this."""
    return "K_SERVICE" in os.environ
