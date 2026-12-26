import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from desktop_config import existing_profile, voice_directory


class DesktopConfigurationTests(unittest.TestCase):
    def test_roaming_profile_reused_without_copying_session(self):
        with TemporaryDirectory() as folder, patch.dict(os.environ, {'APPDATA': folder, 'LOCALAPPDATA': folder}):
            self.assertIsNone(existing_profile())
            saved = Path(folder) / 'AQL' / 'QtWebEngine' / 'AQL'
            saved.mkdir(parents=True)
            self.assertEqual(existing_profile(), saved)
            (Path(folder) / 'Locken' / 'QtWebEngine' / 'Locken' / 'Local Storage').mkdir(parents=True)
            self.assertIsNone(existing_profile())

    def test_missing_roaming_directory_checks_local_profile(self):
        with TemporaryDirectory() as folder:
            saved = Path(folder) / 'AQL' / 'QtWebEngine' / 'AQL'
            saved.mkdir(parents=True)
            with patch.dict(os.environ, {'APPDATA': str(saved / 'missing'), 'LOCALAPPDATA': folder}):
                self.assertEqual(existing_profile(), saved)

    def test_new_install_and_existing_voice_models(self):
        with TemporaryDirectory() as folder, patch.dict(os.environ, {'LOCALAPPDATA': folder}):
            current = Path(folder) / 'Locken' / 'voice'
            self.assertEqual(voice_directory(), current)
            old = Path(folder) / 'AQL' / 'voice'
            for installation in (old, current):
                (installation / 'model').mkdir(parents=True)
                (installation / 'model' / 'model.bin').touch()
                self.assertEqual(voice_directory(), installation)
