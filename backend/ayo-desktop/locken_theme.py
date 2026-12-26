"""Shared visual tokens for Qt Widgets, QML and the web bundle."""
import json
from pathlib import Path

from PySide6.QtGui import QFont, QFontDatabase

ASSETS = Path(__file__).resolve().parent / "assets"
T = json.loads((ASSETS / "locken.json").read_text(encoding="utf-8"))
T["line"] = f"#{round(T['hairline'] * 255):02x}" + T["brass"][1:]


def load_fonts(app):
    for font in (ASSETS / "fonts").glob("*.ttf"):
        QFontDatabase.addApplicationFont(str(font))
    app.setFont(QFont(T["body"], 11))


def panel_style():
    return """
        QDialog, QMenu, QMessageBox {{background: {background}; border: 1px solid {line};}}
        QWidget {{font: 14px '{body}'; color: {ink};}}
        QLabel {{color: {muted};}}
        QLineEdit, QTextEdit, QPlainTextEdit, QComboBox, QComboBox QAbstractItemView {{
            background: {surface}; color: {ink}; padding: 8px; border-radius: 7px;
            border: 1px solid {line}; selection-background-color: {brass}; selection-color: {background};
        }}
        QLineEdit:focus, QPlainTextEdit:focus, QTextEdit:focus, QComboBox:focus {{border-color: {brass};}}
        QPushButton, QMenu::item {{padding: 7px 10px; border-radius: 7px; background: {surface}; border: 1px solid {line};}}
        QPushButton:hover, QMenu::item:selected {{color: {brass}; border-color: {brass};}}
        QPushButton#go, QPushButton#send {{background: {brass}; color: {background}; font-weight: 600;}}
        QPushButton#stop {{border-color: {signal}; color: {ink};}}
        QPushButton:disabled, QPushButton#go:disabled, QPushButton#send:disabled {{background: {surface}; color: {muted};}}
        QProgressBar {{background: {surface}; border: none;}}
        QProgressBar::chunk {{background: {brass};}}
    """.format(**T)
