"""Exercise the Windows overlay without recording, launching apps, or contacting an API."""

import os
import sys
import unittest
from unittest.mock import patch

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
from PySide6.QtCore import QCoreApplication, QEvent, QPoint, QSettings, Qt
from PySide6.QtGui import QIcon, QImage, QPixmap
from PySide6.QtTest import QTest
from PySide6.QtWidgets import QApplication, QMessageBox
from desktop_commands import intent, notepad_draft, open_service, today_summary
from local_reply import HYBRID, OFFLINE
from orb import STATES, DesktopOrb
from voice_assistant import SCREEN, wake_request
from web_desktop import DesktopWindow


class CommandTests(unittest.TestCase):
    def test_local_whisper_variants(self):
        self.assertEqual(intent(wake_request("يا لوكين، افتح تقويم")), "calendar")
        self.assertEqual(intent(wake_request("يا لوكين افتح سبوتي فايا")), "spotify")
        self.assertIn("خبز", notepad_draft(wake_request("يا لوكين افتح المفكرة وكتب ليقائمة المشترايات")))
        self.assertIn("خبز", notepad_draft(wake_request("يا لوكين، افتح المفكرة واكتب ليقائمة المشتريات")))
        self.assertEqual(notepad_draft("افتح المفكرة واكتب لي مَرحبًا  بالعالم"), "مَرحبًا  بالعالم")
        self.assertIsNone(notepad_draft("لا تفتح المفكرة واكتب لي قائمة مشتريات"))

    def test_only_direct_commands(self):
        for text in ("افتح سبوتيفاي", "شغّل سبوتفاي", "Open Spotify!"):
            self.assertEqual(intent(text), "spotify")
        self.assertEqual(intent("افتح جيميل"), "mail")
        self.assertEqual(intent("افتح تقويمي"), "calendar")
        self.assertEqual(intent("شيك على تقويمي اليوم"), "today")
        self.assertEqual(intent("read my emails"), "read_mail")
        for text in ("افتح https://example.org", "افتح جيميل وبعدها سبوتيفاي",
                     "لا تفتح جيميل", "مكتوب افتح التقويم", "open spotify & more"):
            self.assertIsNone(intent(text))
        self.assertFalse(SCREEN.search("لا تصور الشاشة"))
        self.assertTrue(SCREEN.search("وش المشكلة اللي على شاشتي؟"))

    def test_wake_word_preserves_command(self):
        self.assertEqual(wake_request("يا لوكين، افتح المفكرة واكتب لي قائمة مشتريات"),
                         "افتح المفكرة واكتب لي قائمة مشتريات")
        self.assertEqual(wake_request("يا لوكين!"), "")
        self.assertIsNone(wake_request("Hey Jarvis, open Spotify"))
        self.assertEqual(wake_request("Hey Locken, open Spotify"), "open Spotify")
        self.assertIsNone(wake_request("مكتوب يا لوكين افتح التقويم"))

    @patch("desktop_commands.QDesktopServices.openUrl", return_value=True)
    def test_fixed_destinations(self, opener):
        for key, url in (("mail", "https://mail.google.com/"), ("calendar", "https://calendar.google.com/")):
            open_service(key)
            self.assertEqual(opener.call_args.args[0].toString(), url)
        for registered, url in ((True, "spotify:"), (False, "https://open.spotify.com/")):
            with patch("desktop_commands.spotify_registered", return_value=registered):
                open_service("spotify")
                self.assertEqual(opener.call_args.args[0].toString(), url)

    @patch("desktop_commands.requests.Session")
    def test_calendar_uses_existing_session_and_only_reads(self, session):
        self.assertIn("سجّل", today_summary(""))
        session.assert_not_called()
        api = session.return_value.__enter__.return_value
        api.get.return_value.json.return_value = {"events": [
            {"start": {"date": "2026-12-15"}, "title": "يوم المعرض"},
            {"start": {"dateTime": "2026-12-15T10:00:00+03:00"}, "title": "مراجعة"},
        ]}
        result = today_summary("test-session")
        self.assertIn("طوال اليوم", result)
        self.assertIn("مراجعة", result)
        self.assertTrue(api.get.call_args.args[0].endswith("/api/calendar/events"))
        self.assertFalse(api.get.call_args.kwargs["allow_redirects"])
        api.post.assert_not_called()
        api.get.return_value.status_code = 409
        self.assertIn("ربط", today_summary("test-session"))


class OverlayTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = QApplication.instance() or QApplication(["Locken-Orb-Tests"])

    def test_all_states_paint_and_pause_when_hidden(self):
        orb = DesktopOrb()
        orb.place()
        orb.show()
        self.assertTrue(orb.timer.isActive())
        for state in STATES:
            orb.set_state(state)
            frame = orb.grab().toImage().convertToFormat(QImage.Format_ARGB32)
            self.assertGreater(frame.pixelColor(frame.rect().center()).alpha(), 200)
            self.assertEqual(frame.pixelColor(0, 0).alpha(), 0)
        orb.hide()
        self.assertFalse(orb.timer.isActive())

    def test_drag_does_not_count_as_a_click(self):
        orb = DesktopOrb()
        orb.place(QPoint(50, 50))
        events = []
        orb.clicked.connect(lambda: events.append("click"))
        orb.moved.connect(lambda _: events.append("move"))
        orb.show()
        try:
            origin = orb.pos()
            center = orb.rect().center()
            QTest.mousePress(orb, Qt.LeftButton, pos=center)
            QTest.mouseMove(orb, center + QPoint(30, 20))
            QTest.mouseRelease(orb, Qt.LeftButton)
            self.assertEqual(events, ["move"])
            self.assertNotEqual(origin, orb.pos())
        finally:
            orb.hide()

    @unittest.skipUnless(sys.platform == "win32", "Native Windows controls")
    def test_window_workflow(self):
        with patch("web_desktop.install_interface", return_value="<html></html>"), \
                patch("web_desktop.existing_profile", return_value=None), \
                patch("web_desktop.DesktopWindow.ensure_bridge"), \
                patch("web_desktop.desktop_settings", return_value=QSettings("Locken-Test", "Orb")), \
                patch("web_desktop.DesktopWindow.load_site") as load, \
                patch("web_desktop.QSystemTrayIcon.show"), \
                patch("notepad_control.subprocess.Popen") as writer, \
                patch("voice_assistant.QMessageBox.question",return_value=QMessageBox.Yes), \
                patch("voice_assistant.open_service", return_value="opened") as launch, \
                patch("voice_assistant.desktop_answer") as answer:
            window = DesktopWindow(QIcon())
            try:
                window.launch()
                self.assertTrue(window.island.isVisible())
                self.assertFalse(window.voice.enabled)
                load.assert_not_called()
                QTest.mouseClick(window.island, Qt.LeftButton)
                self.assertTrue(window.quick_chat.isVisible())
                with patch.object(window.voice, "enable") as enable:
                    QTest.mouseClick(window.quick_mic, Qt.LeftButton)
                    enable.assert_called_once_with(True)
                    self.assertFalse(window.quick_chat.isVisible())
                voice = window.voice
                voice.enabled = voice.ready = True
                with patch.object(voice, "reply", side_effect=lambda _: setattr(voice, "busy", False)):
                    voice.handle_phrase("افتح سبوتيفاي")
                    launch.assert_not_called()
                    voice.handle_phrase("يا لوكين")
                    self.assertEqual(window.island.state, "listening")
                    voice.handle_phrase("افتح سبوتيفاي")
                    self.app.processEvents()
                    launch.assert_called_once_with("spotify")
                    self.assertEqual(window.island.state, "tool")
                    voice.handle_phrase("يا لوكين افتح المفكرة واكتب لي قائمة مشتريات")
                    self.assertEqual(window.island.state, "approval")
                    self.assertIn("خبز", window.notepad_session.editor.toPlainText())
                    writer.assert_not_called()
                    window.notepad_session.reject()
                    # While the control panel is open, the same utterance must use the
                    # model, never the standalone shortcut or a previous approval.
                    previous_mode = window.analysis_mode
                    window.analysis_mode = HYBRID
                    with patch("control_session.ControlSession.start_helper"), \
                            patch.object(window, "get_cloud_token") as token:
                        window.open_control()
                        panel = window.control
                        self.assertTrue(panel.isVisible())
                        voice.handle_phrase("يا لوكين افتح المفكرة واكتب لي قائمة مشتريات")
                        token.assert_not_called()
                        panel.share.setChecked(True)
                        voice.handle_phrase("يا لوكين رتّب لي مقاضي الأسبوع لشخصين")
                        token.assert_called_once()
                        self.assertIn("لشخصين", panel.original)
                        panel.on_plan(panel.generation, '{"action":"draft","text":"خبز وفاكهة"}')
                        self.assertEqual(window.island.state, "approval")
                        self.assertFalse(window.notepad_session.isVisible())
                        voice.handle_phrase("يا لوكين توقف")
                        self.assertIsNone(panel.pending)
                        self.assertFalse(panel.share.isChecked())
                        writer.assert_not_called()
                        panel.reject()
                    window.analysis_mode = previous_mode
                    with patch.object(window, "capture_quick_frame") as capture:
                        voice.handle_phrase("يا لوكين وش مكتوب على الشاشة")
                        capture.assert_called_once()
                        frame = QPixmap(20, 10)
                        frame.fill(Qt.white)
                        window.preview_quick_frame(frame, "test")
                        self.assertEqual(window.island.state, "approval")
                        answer.assert_not_called()
                        answer.return_value = "افتح جيميل"
                        window.send_quick_request()
                        self.assertEqual(window.island.state, "scanning")
                        for _ in range(100):
                            if not window.quick_waiting:
                                break
                            QTest.qWait(10)
                        self.assertFalse(window.quick_waiting)
                        self.assertEqual(answer.call_args.kwargs["mode"], OFFLINE)
                        self.assertEqual(window.quick_reply.toPlainText(), "افتح جيميل")
                        launch.assert_called_once_with("spotify")
                        writer.assert_not_called()
                        answer.reset_mock()
                voice.enable(False)
                self.assertEqual(window.island.state, "muted")
                window.quick_input.setText("افتح جيميل")
                window.send_quick_request()
                self.app.processEvents()
                launch.assert_called_with("mail")
                self.assertFalse(window.quick_waiting)
                self.assertEqual(window.quick_reply.toPlainText(), "opened")
                answer.assert_not_called()
                load.assert_not_called()
            finally:
                window.quit()
                window.web.setPage(None)
                window.deleteLater()
                QCoreApplication.sendPostedEvents(None, QEvent.DeferredDelete)
