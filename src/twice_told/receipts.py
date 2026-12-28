"""A receipt is a whole search with our seal on it.

The page gets it with the answer, and sends it back if the person lets us keep the search. So nothing is
saved before a yes, and only searches that we really made can be saved.
"""

import hashlib
import hmac
import json
import uuid

from twice_told import settings
from twice_told.door import SALT
from twice_told.rerank import MODEL


def seal(packed: str) -> str:
    """Shows that we made a receipt. All our servers have the same invite, so each accepts those of the others."""
    key = f"receipt {settings.INVITE}".encode() if settings.INVITE else SALT
    return hmac.new(key, packed.encode(), hashlib.sha256).hexdigest()


def write(story: str, ordered: list[dict], picked: list[dict], scenes: list[dict], seconds: dict) -> str:
    """The search with what was really asked and shown. `scenes` is `picked` in the shape for the page."""
    row = {
        "id": uuid.uuid4().hex,
        "story": story,
        "model": MODEL,
        "seconds": seconds,
        "failed": "",  # older searches can have a word here
        # Without the text of the scenes, which is in our own database under the same number.
        "shown": [
            {"id": p["id"], "book_id": p["book_id"]} | {k: v for k, v in s.items() if k != "text"}
            for p, s in zip(picked, scenes, strict=True)
        ],
        # The other scenes too: the ones that were not shown are as useful for improving the search.
        "read": [{k: s.get(k) for k in ("id", "book_id", "title", "score", "grade", "reason")} for s in ordered],
    }
    packed = json.dumps(row)
    return f"{seal(packed)}.{packed}"


def read(receipt: str) -> dict | None:
    """The search in a receipt, or nothing if we didn't make it."""
    shown, _, packed = receipt.partition(".")
    return json.loads(packed) if hmac.compare_digest(shown.encode(), seal(packed).encode()) else None
