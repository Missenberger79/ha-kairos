"""Gemeinsame Fixtures für die Kairos-Tests.

Home Assistant lädt Custom-Integrationen aus dem Paket ``custom_components``.
Dieses Projekt ist aber direkt der Integrationsordner (ohne
``custom_components/kairos/`` darüber). Damit die Tests trotzdem laufen, wird
die Integration beim Start in einen temporären Ordner
``<tmp>/custom_components/kairos`` kopiert und dieser vorne in sys.path gesetzt.
"""
from __future__ import annotations

import atexit
import shutil
import sys
import tempfile
from pathlib import Path

import pytest

INTEGRATION_DIR = Path(__file__).resolve().parents[1]

_tmp_root = Path(tempfile.mkdtemp(prefix="kairos-tests-"))
atexit.register(shutil.rmtree, _tmp_root, ignore_errors=True)

_package_dir = _tmp_root / "custom_components"
_package_dir.mkdir()
(_package_dir / "__init__.py").write_text('"""Custom components (Test)."""\n')
shutil.copytree(
    INTEGRATION_DIR,
    _package_dir / "kairos",
    ignore=shutil.ignore_patterns("tests", "__pycache__", ".pytest_cache", "*.pyc"),
)
sys.path.insert(0, str(_tmp_root))


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    """Custom-Integrationen in jedem Test erlauben."""
    yield
