"""Which websites may embed the scan and receive its result.

A shop adds ``embed.js`` (frontend/public/embed.js) to its page; the scan opens in an iframe (or a popup) and, when it
finishes, posts its result to that page. Two rules keep that to the websites the operator registered:

* the HTML is served with ``Content-Security-Policy: frame-ancestors 'self' <origins>``, so only those sites can frame it;
* the page posts its result only to an origin on the list (``embed_origins`` in /api/config), never to ``*``.

Set ``GLOVESIZE_EMBED_ORIGINS`` to a comma-separated list of origins, e.g.
``https://shop.example.com,https://www.example.com``. Empty (the default): only this site itself may embed the scan.
"""

from __future__ import annotations

import os
import re

ENV = "GLOVESIZE_EMBED_ORIGINS"
# An origin is a scheme, a host and an optional port: no path, query or wildcard. Plain http only for local testing.
_ORIGIN = re.compile(
    r"^(https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*|http://(localhost|127\.0\.0\.1))(:\d{1,5})?$"
)


def embed_origins() -> list[str]:
    """The registered origins, normalised (lower case, no trailing slash). Raises on an entry that is not an origin, so a
    typo fails at startup instead of silently blocking the shop."""
    out: list[str] = []
    for part in os.environ.get(ENV, "").split(","):
        origin = part.strip().rstrip("/").lower()
        if not origin:
            continue
        if not _ORIGIN.match(origin):
            raise ValueError(f"{ENV}: {part.strip()!r} is not an origin such as https://shop.example.com")
        if origin not in out:
            out.append(origin)
    return out


def frame_ancestors() -> str:
    """The Content-Security-Policy value that lets only this site and the registered origins frame the pages."""
    return "frame-ancestors " + " ".join(["'self'", *embed_origins()])
