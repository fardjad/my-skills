"""Tests for shared skill-directory file classification and safe reads."""

from pathlib import Path

from skill_linter.files import read_skill_file_from_root
from skill_linter.parser import list_skill_files


def test_read_skill_file_reads_bundled_files_and_blocks_escapes_and_dotenv(tmp_path: Path) -> None:
    skill_dir = tmp_path / "my-skill"
    (skill_dir / "scripts").mkdir(parents=True)
    (skill_dir / "scripts" / "run.py").write_text("print('hi')\nprint('bye')\n", encoding="utf-8")
    (skill_dir / ".env").write_text("SECRET=123\n", encoding="utf-8")
    (skill_dir / "blob.bin").write_bytes(b"\x00\x01\x02")
    (tmp_path / "outside.txt").write_text("top-secret\n", encoding="utf-8")

    content = read_skill_file_from_root(skill_dir, "scripts/run.py")
    assert content == "1: print('hi')\n2: print('bye')"

    escape = read_skill_file_from_root(skill_dir, "../outside.txt")
    assert "escapes" in escape and "top-secret" not in escape

    absolute = read_skill_file_from_root(skill_dir, str(tmp_path / "outside.txt"))
    assert "relative" in absolute and "top-secret" not in absolute

    dotenv = read_skill_file_from_root(skill_dir, ".env")
    assert "forbidden" in dotenv and "SECRET" not in dotenv

    binary = read_skill_file_from_root(skill_dir, "blob.bin")
    assert "binary" in binary


def test_list_skill_files_ignores_pycache_and_ds_store(tmp_path: Path) -> None:
    skill_dir = tmp_path / "my-skill"
    (skill_dir / "scripts" / "__pycache__").mkdir(parents=True)
    (skill_dir / "SKILL.md").write_text("---\nname: my-skill\n---\n", encoding="utf-8")
    (skill_dir / "scripts" / "tool.py").write_text("print('ok')\n", encoding="utf-8")
    (skill_dir / "scripts" / "__pycache__" / "tool.cpython-313.pyc").write_bytes(b"\x00\x01")
    (skill_dir / ".DS_Store").write_bytes(b"\x00")

    assert list_skill_files(skill_dir) == frozenset({"SKILL.md", "scripts/tool.py"})
