import os
import unittest
import json
from unittest.mock import patch
from pathlib import Path
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
import PySide6
if hasattr(os, "add_dll_directory"):
    qt_dll_dir = os.add_dll_directory(os.path.dirname(PySide6.__file__))
from PySide6.QtCore import QUrl
from PySide6.QtGui import QGuiApplication
from PySide6.QtQml import QQmlApplicationEngine
from app import Desktop
from store import Store


class UiTests(unittest.TestCase):
    def test_qml_boots_and_chat_selection(self):
        app = QGuiApplication.instance() or QGuiApplication([])
        bridge = Desktop(Store(":memory:"))
        engine = QQmlApplicationEngine()
        engine.rootContext().setContextProperty("desktop", bridge)
        warnings = []
        engine.warnings.connect(lambda items: warnings.extend(item.toString() for item in items))
        engine.load(QUrl.fromLocalFile(str(Path(__file__).resolve().with_name("Main.qml"))))
        self.assertTrue(engine.rootObjects(), warnings)
        app.processEvents()
        bridge.modelsReady.emit(json.dumps([{"name":"demo:1b", "label":"demo · light"}]))
        bridge.previewReady.emit(json.dumps({"files":["first.txt", "second.txt"], "conflicts":["taken.txt"]}))
        app.processEvents()
        self.assertFalse(warnings, warnings)
        engine.deleteLater()

    def test_selective_plan_reuses_preview_paths(self):
        bridge = Desktop(Store(":memory:"))
        bridge.plan = ["first", "second", "third"]
        with patch.object(Desktop, "moveFiles") as move:
            bridge.moveSelected([-1])
            bridge.moveSelected([0, 3])
            bridge.moveSelected([])
            move.assert_not_called()
            bridge.moveSelected([0, 2, 2])
            self.assertEqual(bridge.plan, ["first", "third"])
            move.assert_called_once_with(False)
