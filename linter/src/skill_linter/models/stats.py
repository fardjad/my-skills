"""Context-budget stats models and their weak metric entities."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class StageMetrics:
    chars: int
    tokens: int


@dataclass(frozen=True)
class BodyMetrics(StageMetrics):
    lines: int


@dataclass(frozen=True)
class ResourceMetrics(StageMetrics):
    file_count: int
    unused_files: tuple[str, ...]


@dataclass(frozen=True)
class SkillStats:
    folder: str
    name: str
    stage1_metadata: StageMetrics
    stage2_body: BodyMetrics
    stage3_resources: ResourceMetrics


@dataclass(frozen=True)
class CatalogStats:
    skills: tuple[SkillStats, ...]

    @property
    def total_stage1_tokens(self) -> int:
        return sum(s.stage1_metadata.tokens for s in self.skills)

    @property
    def total_stage2_tokens(self) -> int:
        return sum(s.stage2_body.tokens for s in self.skills)

    @property
    def total_stage3_tokens(self) -> int:
        return sum(s.stage3_resources.tokens for s in self.skills)
