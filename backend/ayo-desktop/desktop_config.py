"""Packaged deployment settings and compatibility with existing installations."""
import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DEPLOYMENT = json.loads((ROOT / 'assets' / 'locken-deployment.json').read_text(encoding='utf-8'))


def setting(name, default):
    return os.environ.get("LOCKEN_" + name) or os.environ.get("AQL_" + name) or default


def voice_directory():
    data = Path(os.environ['LOCALAPPDATA'])
    current = data / "Locken" / "voice"
    previous = data / "AQL" / "voice"
    if not (current / "model/model.bin").is_file() and (previous / "model/model.bin").is_file():
        return previous
    return current


def desktop_settings():
    from PySide6.QtCore import QSettings
    settings = QSettings("Locken", "Desktop")
    if not settings.contains("migrated"):
        old = QSettings("AQL", "Desktop")
        for key, new in (("orbPosition", "orbPosition"), ("analysisMode", "analysisMode"),
                         ("showIsland", "showOrb")):
            if old.contains(key) and not settings.contains(new):
                settings.setValue(new, old.value(key))
        settings.setValue("migrated", True)
    return settings


def existing_profile():
    # Keep accounts, IndexedDB and unsynced work in place. Never copy a live Chromium DB.
    for base in ('APPDATA', 'LOCALAPPDATA'):
        if not os.environ.get(base):
            continue
        root = Path(os.environ[base])
        if os.path.isdir(root / 'Locken' / 'QtWebEngine' / 'Locken' / 'Local Storage'):
            return None
        previous = root / 'AQL' / 'QtWebEngine' / 'AQL'
        if os.path.isdir(previous):
            return previous
    return None
