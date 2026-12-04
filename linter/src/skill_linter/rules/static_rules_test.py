"""Tests for deterministic static rules."""

from pathlib import Path

from skill_linter.config import CheckConfig
from skill_linter.models.severity import Severity
from skill_linter.parser import load_skill_dir, parse_skill_markdown
from skill_linter.rules.static_rules import (
    STATIC_RULE_META,
    check_static_catalog,
    check_static_skill,
)


def _doc(text: str, *, folder: str = "sample-skill", files: set[str] | None = None):
    return parse_skill_markdown(
        text,
        folder=folder,
        root=Path(f"/tmp/{folder}"),
        skill_file=Path(f"/tmp/{folder}/SKILL.md"),
        files=frozenset((files or set()) | {"SKILL.md"}),
    )


def _valid_skill(body: str = "# Sample\n", *, folder: str = "demo-skill", files: set[str] | None = None):
    raw = (
        "---\n"
        f"name: {folder}\n"
        "description: Use when running deterministic skill quality checks.\n"
        "---\n\n"
        f"{body}"
    )
    return _doc(raw, folder=folder, files=files)


def test_valid_frontmatter_produces_no_static_diagnostics() -> None:
    doc = _doc(
        "---\n"
        "name: sample-skill\n"
        "description: Use when auditing API endpoints and verifying response schemas.\n"
        "metadata:\n"
        '  version: "1.0"\n'
        "---\n\n# Sample\n"
    )

    assert list(check_static_skill(doc, CheckConfig(), "sample-skill/SKILL.md")) == []


def test_missing_frontmatter_stops_with_single_frontmatter_error() -> None:
    doc = _doc("# No frontmatter here\n")

    diags = list(check_static_skill(doc, CheckConfig(), "sample-skill/SKILL.md"))

    assert [(d.rule, d.line) for d in diags] == [("frontmatter", 1)]


def test_tabs_in_frontmatter_are_reported() -> None:
    doc = _doc("---\nname:\tsample-skill\n---\n")

    rules = [d.rule for d in check_static_skill(doc, CheckConfig(), "sample-skill/SKILL.md")]

    assert "frontmatter-tabs" in rules


def test_flags_name_mismatch_non_spec_tools_field_and_non_string_metadata() -> None:
    doc = _doc(
        "---\n"
        "name: wrong-name\n"
        "description: Short desc\n"
        "tools: bash\n"
        "metadata:\n"
        "  version: 1.0\n"
        "---\n"
    )

    rules = {d.rule for d in check_static_skill(doc, CheckConfig(), "sample-skill/SKILL.md")}

    assert rules == {"name-matches-folder", "tools-field", "metadata-format"}


def test_flags_description_exceeding_default_100_token_stage1_budget() -> None:
    long_desc = "Use when " + ("analyzing service logs and metrics " * 14)
    doc = _doc(f"---\nname: sample-skill\ndescription: {long_desc}\n---\n")

    rules = [d.rule for d in check_static_skill(doc, CheckConfig(), "sample-skill/SKILL.md")]

    assert rules == ["description-budget"]


def test_max_lines_counts_body_lines_not_frontmatter() -> None:
    body = "\n".join(f"line {i}" for i in range(20))
    doc = _valid_skill(body)

    assert list(check_static_skill(doc, CheckConfig(max_body_lines=21), "demo-skill/SKILL.md")) == []
    assert [
        d.rule for d in check_static_skill(doc, CheckConfig(max_body_lines=20), "demo-skill/SKILL.md")
    ] == ["max-lines"]


def test_flags_broken_parent_escape_unused_file_and_blocks_mcp_json_as_error() -> None:
    doc = _valid_skill(
        "See [missing](references/missing.md) and [outside](../other/SKILL.md).\n"
        "Run `scripts/used.py`.\n",
        files={"scripts/used.py", "scripts/orphan.py", "references/.gitkeep", ".mcp.json"},
    )

    diags = list(check_static_skill(doc, CheckConfig(), "demo-skill/SKILL.md"))

    assert {(d.rule, d.severity) for d in diags} == {
        ("broken-references", Severity.ERROR),
        ("unused-resources", Severity.WARN),
        ("no-mcp-json", Severity.ERROR),
    }


def test_directory_reference_marks_contained_resources_as_used() -> None:
    doc = _valid_skill("Scripts live in `scripts/`.\n", files={"scripts/a.py", "scripts/b.py"})

    assert list(check_static_skill(doc, CheckConfig(), "demo-skill/SKILL.md")) == []


def test_inline_commands_with_placeholders_fenced_blocks_and_script_tests() -> None:
    doc = _valid_skill(
        "Run `python3 <skill-directory>/scripts/sync_env.py path/to/.env.example`.\n"
        "```bash\n"
        "python3 $SKILL_DIR/scripts/helper.py --check\n"
        "cat scripts/hypothetical_example.py\n"
        "```\n",
        files={
            "scripts/sync_env.py",
            "scripts/sync_env_test.py",
            "scripts/helper.py",
            "scripts/orphan.py",
        },
    )

    diags = list(check_static_skill(doc, CheckConfig(), "demo-skill/SKILL.md"))

    assert [(d.rule, d.message) for d in diags] == [
        ("unused-resources", "unused resource 'scripts/orphan.py' is never referenced from SKILL.md"),
    ]


def test_inline_command_with_missing_script_reports_broken_reference() -> None:
    doc = _valid_skill(
        "Run `python3 <skill-directory>/scripts/missing.py`.\n",
        files={"scripts/actual.py"},
    )

    diags = list(check_static_skill(doc, CheckConfig(), "demo-skill/SKILL.md"))

    assert any(d.rule == "broken-references" and "scripts/missing.py" in d.message for d in diags)


def test_detects_personal_home_paths(tmp_path: Path) -> None:
    skill_dir = tmp_path / "leaky-skill"
    skill_dir.mkdir()
    (skill_dir / "SKILL.md").write_text(
        "---\n"
        "name: leaky-skill\n"
        "description: Use when testing clean-room checks on skill files.\n"
        "---\n\n"
        "Read /Users/alice/work/config.yaml\n",
        encoding="utf-8",
    )

    doc = load_skill_dir(skill_dir)
    assert doc is not None
    rules = [d.rule for d in check_static_skill(doc, CheckConfig(), "leaky-skill/SKILL.md")]

    assert rules == ["no-local-paths"]


def test_allows_generic_placeholder_usernames(tmp_path: Path) -> None:
    skill_dir = tmp_path / "clean-skill"
    skill_dir.mkdir()
    (skill_dir / "SKILL.md").write_text(
        "---\n"
        "name: clean-skill\n"
        "description: Use when verifying clean-room examples without false positives.\n"
        "---\n\n"
        "Example path: /Users/your-user/project\n",
        encoding="utf-8",
    )

    doc = load_skill_dir(skill_dir)
    assert doc is not None

    assert list(check_static_skill(doc, CheckConfig(), "clean-skill/SKILL.md")) == []


def test_detects_duplicate_frontmatter_names_across_catalog() -> None:
    s1 = _doc(
        "---\nname: sample-lookup\ndescription: Use when checking unique catalog names.\n---\n",
        folder="sample-a",
    )
    s2 = _doc(
        "---\nname: sample-lookup\ndescription: Use when checking unique catalog names.\n---\n",
        folder="sample-b",
    )

    diags = list(check_static_catalog([s1, s2], CheckConfig()))

    assert [(d.skill, d.rule) for d in diags] == [("sample-b", "duplicate-name")]


def test_static_dir_contains_only_one_module_per_rule() -> None:
    static_dir = Path(__file__).parent / "static"
    files = {p.name for p in static_dir.iterdir() if p.is_file()}
    expected = {f"{rule_id.replace('-', '_')}.py" for rule_id in STATIC_RULE_META}
    assert files == expected
