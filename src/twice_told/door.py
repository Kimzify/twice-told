"""Who may come in, and how often they may search. Nothing here is ever saved with a story.

A friend opened the invite link, and has a pass that only we can make. A guest has none, and may only
search while the site is open to everybody.
"""

import hashlib
import hmac
import os
import uuid
from collections import Counter
from ipaddress import ip_address, ip_network

from fastapi import Request

from twice_told import settings
from twice_told.saved import now

COOKIE = "twice_told"
SALT = os.urandom(16)  # new at every start, so nobody can turn what we count back into an address

told: Counter[tuple[str, str]] = Counter()  # day and browser (or address of a guest): how many searches


def right(code: str) -> bool:
    return bool(settings.INVITE) and hmac.compare_digest(code.encode(), settings.INVITE.encode())


def signed(browser: str) -> str:
    """A pass that only we can make. A new invite secret makes all the old passes worthless."""
    return f"{browser}.{hmac.new(settings.INVITE.encode(), browser.encode(), hashlib.sha256).hexdigest()}"


def new_pass() -> str:
    return signed(uuid.uuid4().hex)


def visitor(request: Request) -> str:
    """The random number of an invited browser, or nothing. It is never saved with a story."""
    # A page at another address can't use our cookie, because many browsers block it there. It sends its pass itself.
    shown = request.headers.get("Authorization", "").removeprefix("Bearer ") or request.cookies.get(COOKIE, "")
    browser = shown.partition(".")[0]
    return browser if browser and hmac.compare_digest(shown.encode(), signed(browser).encode()) else ""


def guest(request: Request) -> bool:
    """Somebody without an invite, on a site that is open to everybody."""
    return settings.OPEN and not visitor(request)


def address(request: Request) -> str:
    """Stands for the internet address of a guest, to count their searches. Never saved or printed."""
    shown = request.client.host if request.client else ""
    if settings.online():
        # Google adds the real address at the end. Anything before it was written by the visitor.
        shown = request.headers.get("X-Forwarded-For", "").rpartition(",")[2].strip()
    try:
        # One home gets a whole block of the long addresses, so the block counts as one visitor.
        if ip_address(shown).version == 6:
            shown = str(ip_network(f"{shown}/64", strict=False))
    except ValueError:
        shown = ""  # all unknown addresses count as one visitor
    return hashlib.blake2b(shown.encode(), key=SALT, digest_size=16).hexdigest()


def counted_as(request: Request) -> tuple[str, str]:
    """Today and this person, to count their searches in `told`. Forgets the days before."""
    today = now().date().isoformat()
    for old in [k for k in list(told) if k[0] != today]:
        told.pop(old, None)
    return today, address(request) if guest(request) else visitor(request)


def had_enough(request: Request) -> bool:
    """This person used all their own searches of today."""
    if not (settings.INVITE or settings.OPEN):
        return False
    return told[counted_as(request)] >= (settings.GUEST_EACH if guest(request) else settings.LIMIT_EACH)


def limit_for(request: Request) -> int:
    """How many searches everybody together may have done today, before this person has to wait."""
    return int(settings.LIMIT * settings.GUEST_SHARE) if guest(request) else settings.LIMIT
