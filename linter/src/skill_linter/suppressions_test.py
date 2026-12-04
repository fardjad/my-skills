"""Tests for inline HTML comment suppressions and per-skill skill-linter.toml overrides."""

import json
from pathlib import Path

from skill_linter.cli import main
from skill_linter.config import CheckConfig
from skill_linter.lint import lint_catalog
from skill_linter.models.llm import LlmEvaluation, LlmFinding, LlmVerdict


class _FakeJudge:
    async def evaluate(
        self,
        system_prompt: str,
        user_prompt: str,
        *,
        skill_root: Path | None = None,
    ) -> LlmEvaluation:
        return LlmEvaluation(
            findings=(
                LlmFinding(
                    rule_id="llm-verifiable-steps",
                    verdict=LlmVerdict.FAIL,
                    reason="Missing verification step.",
                    line=None,
                ),
            )
        )


def _write_skill(root: Path, folder: str, raw: str) -> Path:
    skill_dir = root / folder
    skill_dir.mkdir(parents=True, exist_ok=True)
    (skill_dir / "SKILL.md").write_text(raw, encoding="utf-8")
    return skill_dir


def test_inline_skill_and_next_line_suppressions_filter_static_and_llm_diagnostics(
    tmp_path: Path,
) -> None:
    _write_skill(
        tmp_path,
        "demo-skill",
        "---\n"
        "name: demo-skill\n"
        "description: Use when testing inline suppressions.\n"
        "tools: bash\n"
        "---\n\n"
        "<!-- skill-linter-disable: tools-field, llm-verifiable-steps -- intentional test fixture -->\n"
        "<!-- skill-linter-disable-next-line: no-local-paths -- intentional example path -->\n"
        "Example: /Users/alice/workspace\n"
        "Unmarked: /Users/bob/workspace\n",
    )

    report = lint_catalog(tmp_path, judge=_FakeJudge())

    assert [(d.rule, d.line) for d in report.diagnostics] == [("no-local-paths", 10)]


def test_invalid_inline_suppressions_are_reported_and_fenced_examples_ignored(
    tmp_path: Path,
) -> None:
    _write_skill(
        tmp_path,
        "demo-skill",
        "---\n"
        "name: demo-skill\n"
        "description: Use when testing suppression validation.\n"
        "---\n\n"
        "```markdown\n"
        "<!-- skill-linter-disable: fake-rule -->\n"
        "```\n"
        "<!-- skill-linter-disable: max-lines -->\n"
        "<!-- skill-linter-disable: nonexistent-rule -- testing unknown rule -->\n",
    )

    report = lint_catalog(tmp_path)

    assert [d.rule for d in report.diagnostics] == ["invalid-suppression", "invalid-suppression"]
    assert "reason" in report.diagnostics[0].message
    assert "nonexistent-rule" in report.diagnostics[1].message


def test_auto_discovered_skill_linter_toml_applies_per_skill_overrides(
    tmp_path: Path, capsys
) -> None:
    skills_dir = tmp_path / ".agents" / "skills"
    _write_skill(
        skills_dir,
        "adopted-skill",
        "---\nname: adopted-skill\ndescription: Use when testing adopted skill override.\n---\n\nSee /Users/alice/work\n",
    )
    _write_skill(
        skills_dir,
        "local-skill",
        "---\nname: local-skill\ndescription: Use when testing non-overridden skill.\n---\n\nSee /Users/bob/work\n",
    )
    (tmp_path / "skill-linter.toml").write_text(
        '[skill-linter.overrides."adopted-skill"]\nno-local-paths = "off"\n',
        encoding="utf-8",
    )

    code = main(["check", str(skills_dir), "--no-llm", "--format", "json"])
    payload = json.loads(capsys.readouterr().out)

    assert code == 0
    assert [(d["skill"], d["rule"]) for d in payload["diagnostics"]] == [
        ("local-skill", "no-local-paths")
    ]
    assert CheckConfig.discover(skills_dir) == (tmp_path / "skill-linter.toml").resolve()
