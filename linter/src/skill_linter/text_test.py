"""Tests for text helpers: code-fence stripping and token estimation."""

from skill_linter.text import estimate_tokens, strip_fenced_code


def test_strip_fenced_code_removes_code_blocks_but_preserves_line_numbers() -> None:
    md = "line 1\n```bash\necho try again\n```\nline 5"

    stripped = strip_fenced_code(md)

    assert stripped.split("\n") == ["line 1", "", "", "", "line 5"]


def test_estimate_tokens_handles_empty_and_non_empty_inputs() -> None:
    assert estimate_tokens("   ") == 0
    assert estimate_tokens("12345678") == 2
