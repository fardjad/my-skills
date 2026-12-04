"""Shared constants and helpers for deterministic static rules."""

from __future__ import annotations

import posixpath
import re
from typing import Callable, Iterator, Sequence
from urllib.parse import unquote

from skill_linter.config import CheckConfig
from skill_linter.files import is_resource_path
from skill_linter.models.diagnostic import Diagnostic
from skill_linter.models.skill import SkillDocument
from skill_linter.text import strip_fenced_code

SingleSkillRuleCheck = Callable[[SkillDocument, CheckConfig, str], Iterator[Diagnostic]]
CatalogRuleCheck = Callable[[Sequence[SkillDocument], CheckConfig], Iterator[Diagnostic]]

KEBAB_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")

_LINK_RE = re.compile(r'\]\(\s*<?([^)\s>]+)>?(?:\s+["\'][^)]*["\'])?\s*\)')
_INLINE_CODE_RE = re.compile(r"`([^`\n]+)`")
_RESOURCE_TOKEN_RE = re.compile(
    r"(?:^|[\s\"'(=]|(?:\.|<[^>]+>|\$\{?[A-Za-z_][A-Za-z0-9_]*\}?)/)"
    r"((?:references|scripts|assets)/(?:[^\s`\"'()<>|;&]*)?)"
)
_SCRIPT_TEST_NAME_RE = re.compile(r"^(?:test_.*|.*_test\.[^.]+|.*\.(?:test|spec)\.[^.]+)$")
_SCHEME_RE = re.compile(r"^[a-z][a-z0-9+.-]*:", re.IGNORECASE)
_NOT_A_PATH_RE = re.compile(r"[<>*{}$]")


def skill_directories(files: frozenset[str]) -> set[str]:
    directories: set[str] = set()
    for rel_file in files:
        parts = rel_file.split("/")
        for idx in range(1, len(parts)):
            directories.add("/".join(parts[:idx]))
    return directories


def extract_resource_tokens(text: str) -> list[str]:
    tokens: list[str] = []
    for match in _RESOURCE_TOKEN_RE.finditer(text):
        token = match.group(1).rstrip(".,:")
        if token:
            tokens.append(token)
    return tokens


def is_script_test_file(rel_file: str) -> bool:
    if not rel_file.startswith("scripts/"):
        return False
    parts = rel_file.split("/")
    if any(part in ("tests", "__tests__") for part in parts[1:-1]):
        return True
    return bool(_SCRIPT_TEST_NAME_RE.match(parts[-1]))


def inspect_references(body: str, files: frozenset[str]) -> tuple[list[str], set[str]]:
    text = strip_fenced_code(body)
    directories = skill_directories(files)

    targets: list[str] = []
    seen: set[str] = set()
    for match in _LINK_RE.finditer(text):
        val = match.group(1)
        if val not in seen:
            seen.add(val)
            targets.append(val)
    for code_match in _INLINE_CODE_RE.finditer(text):
        for val in extract_resource_tokens(code_match.group(1)):
            if val not in seen:
                seen.add(val)
                targets.append(val)

    broken: list[str] = []
    referenced: set[str] = set()
    for raw in targets:
        if (
            _SCHEME_RE.match(raw)
            or raw.startswith("#")
            or raw.startswith("/")
            or _NOT_A_PATH_RE.search(raw)
        ):
            continue
        clean = unquote(re.split(r"[?#]", raw, maxsplit=1)[0])
        if not clean:
            continue
        resolved = posixpath.normpath(clean).rstrip("/")
        if resolved in ("", "."):
            continue
        if resolved == ".." or resolved.startswith("../"):
            broken.append(f"reference '{raw}' points outside the skill folder")
        elif resolved not in files and resolved not in directories:
            broken.append(f"reference '{raw}' does not exist in the skill folder")
        else:
            referenced.add(resolved)
    return broken, referenced


def find_unused_resources(body: str, files: frozenset[str]) -> list[str]:
    """Return sorted resource paths under references/, scripts/, assets/ never referenced in SKILL.md."""
    _, referenced = inspect_references(body, files)
    directories = skill_directories(files)

    # Also treat existing resource paths mentioned inside fenced code blocks as referenced
    # (without triggering broken-references on hypothetical example paths in fenced blocks).
    for raw in extract_resource_tokens(body):
        if _NOT_A_PATH_RE.search(raw):
            continue
        resolved = posixpath.normpath(unquote(re.split(r"[?#]", raw, maxsplit=1)[0])).rstrip("/")
        if resolved in files or resolved in directories:
            referenced.add(resolved)

    unused: list[str] = []
    for rel_file in files:
        if not is_resource_path(rel_file):
            continue
        if posixpath.basename(rel_file).startswith("."):
            continue
        if is_script_test_file(rel_file):
            continue
        parts = rel_file.split("/")
        if not any("/".join(parts[:idx]) in referenced for idx in range(1, len(parts) + 1)):
            unused.append(rel_file)
    return sorted(unused)
