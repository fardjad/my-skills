"""3-stage progressive-loading context-budget analysis (Stage 1 / Stage 2 / Stage 3)."""

from __future__ import annotations

from pathlib import Path
from skill_linter.files import is_binary_bytes, is_resource_path
from skill_linter.models.skill import SkillDocument
from skill_linter.models.stats import BodyMetrics, CatalogStats, ResourceMetrics, SkillStats, StageMetrics
from skill_linter.parser import discover_skill_dirs, load_skill_dir
from skill_linter.rules.static_helpers import find_unused_resources
from skill_linter.text import estimate_tokens



def analyze_skill(skill: SkillDocument) -> SkillStats:
    """Compute Stage 1 (always-loaded), Stage 2 (body), and Stage 3 (on-demand resources) budgets."""
    name = skill.get_str("name") or skill.folder
    description = skill.get_str("description")
    stage1_text = f"{name}\n{description}" if description else name

    res_chars = 0
    res_tokens = 0
    res_count = 0
    for rel_file in sorted(skill.files):
        if not is_resource_path(rel_file):
            continue
        if Path(rel_file).name.startswith("."):
            continue
        res_count += 1
        try:
            raw = (skill.root / rel_file).read_bytes()
        except OSError:
            continue
        if is_binary_bytes(raw):
            continue
        try:
            decoded = raw.decode("utf-8")
        except UnicodeDecodeError:
            continue
        res_chars += len(decoded)
        res_tokens += estimate_tokens(decoded)
    unused = tuple(find_unused_resources(skill.body, skill.files))
    return SkillStats(
        folder=skill.folder,
        name=name,
        stage1_metadata=StageMetrics(chars=len(stage1_text), tokens=estimate_tokens(stage1_text)),
        stage2_body=BodyMetrics(
            chars=len(skill.body),
            tokens=estimate_tokens(skill.body),
            lines=len(skill.body.splitlines()),
        ),
        stage3_resources=ResourceMetrics(
            chars=res_chars,
            tokens=res_tokens,
            file_count=res_count,
            unused_files=unused,
        ),
    )


def analyze_catalog(target: Path) -> CatalogStats:
    """Compute 3-stage stats for a skill folder or a catalog directory."""
    stats: list[SkillStats] = []
    for skill_dir in discover_skill_dirs(target):
        doc = load_skill_dir(skill_dir)
        if doc is not None:
            stats.append(analyze_skill(doc))
    return CatalogStats(skills=tuple(stats))
