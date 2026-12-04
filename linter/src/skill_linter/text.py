"""Pure text, Markdown, and token-estimation helpers."""

from __future__ import annotations

import math
import re

_FENCE_RE = re.compile(r"^\s*(`{3,}|~{3,})")


def estimate_tokens(text: str) -> int:
    """Deterministic ~4-chars-per-token approximation (offline, provider-independent)."""
    stripped = text.strip()
    if not stripped:
        return 0
    return math.ceil(len(stripped) / 4)


def strip_fenced_code(markdown: str) -> str:
    """Remove fenced code blocks (``` and ~~~) while preserving line count."""
    out: list[str] = []
    fence_char: str | None = None
    fence_len = 0

    for line in markdown.split("\n"):
        match = _FENCE_RE.match(line)
        if fence_char is None:
            if match:
                fence_char = match.group(1)[0]
                fence_len = len(match.group(1))
                out.append("")
            else:
                out.append(line)
        else:
            if match and match.group(1)[0] == fence_char and len(match.group(1)) >= fence_len:
                fence_char = None
                fence_len = 0
            out.append("")
    return "\n".join(out)
