"""DEP-002: CI ignores GHSA-rr9w-vmjp-9cg9 (Pillow ImageMath crash, no fixed
release on 2026-12-22) only because the application never uses ImageMath.
This fails as soon as that stops being true."""

from pathlib import Path

APP = Path(__file__).resolve().parents[1] / "app"


def test_application_never_uses_pillow_imagemath() -> None:
    offenders = [str(p) for p in APP.rglob("*.py") if "ImageMath" in p.read_text(encoding="utf-8")]
    assert offenders == []
