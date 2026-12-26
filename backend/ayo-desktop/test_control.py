import json
import os
import unittest
from time import monotonic
from unittest.mock import Mock, patch
os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
from PySide6.QtWidgets import QApplication
from PySide6.QtGui import QAction
from PySide6.QtTest import QTest
from control_plan import Approval, ControlError, ModelUnavailable, generate, plan_context, validate, HYBRID
from control_session import ControlSession

VIEW = {"nodes": [
    dict(id=2, kind="Edit", name="City", value="", action="fill"),
    dict(id=3, kind="Button", name="Update", value="", action="press"),
    dict(id=4, kind="Button", name="إرسال", value="", action="press"),
    dict(id=5, kind="Edit", name="Name", value="Existing", action="fill")
]}


class Controls(unittest.TestCase):
    @patch("control_plan.requests.Session")
    def test_unavailable_provider_does_not_retry_automatically(self, session):
        post = session.return_value.__enter__.return_value.post
        for status in (429, 503):
            post.reset_mock()
            post.return_value.status_code = status
            with self.assertRaises(ModelUnavailable):
                generate("{}", HYBRID, "test")
            post.assert_called_once()

    def test_proposal_is_bound_to_snapshot(self):
        self.assertEqual(validate('{"id":3,"action":"press"}', VIEW)["id"], 3)
        for obj in [
            {"action": "press", "id": 0}, {"action": "press", "id": True},
            {"action": "press", "id": 2}, {"action": "press", "id": 4},
            {"action": "fill", "id": 5, "text": "overwritten"},
            {"action": "fill", "id": 2, "text": "a\nb"},
            {"action": "press", "id": 3, "x": 28}, {"action": "press", "id": 3, "target": "app"},
            {"action": "run", "text": "anything"}, {"action": "draft", "text": "other app"},
        ]:
            with self.assertRaises(ControlError):
                validate(json.dumps(obj), VIEW)

    def test_garbage_never_executes(self):
        for value in ("", "null", "go to menu", '["press"]', '{"action":"press","id":4,"id":3}'):
            with self.assertRaises(ControlError):
                validate(value, VIEW)

    def test_approval_expires_and_cannot_replay(self):
        grant = Approval(7, {"action": "press", "id": 3}, monotonic() + 5)
        with self.assertRaises(ControlError):
            grant.consume(6)
        self.assertEqual(grant.consume(7)["action"], "press")
        with self.assertRaises(ControlError):
            grant.consume(7)
        with self.assertRaises(ControlError):
            Approval(7, {}, monotonic() - 1).consume(7)

    def test_context_never_contains_image_or_window_identity(self):
        text = plan_context({"app": "winword", "handle": "secret_handle"}, "test", [], None, [],
                            dict(VIEW, image="secret_pixels"))
        self.assertNotIn("secret_", text)
        self.assertNotIn("action", json.loads(text)["controls"][2])

    def test_note_can_be_revised_but_cannot_click(self):
        note = validate('{"action":"draft","text":"milk"}', VIEW, True)
        self.assertIn("milk", plan_context(None, "food", ["no dairy"], note, [], {"nodes": []}))
        with self.assertRaises(ControlError):
            validate('{"action":"press","id":3}', VIEW, True)


class ControlPanel(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = QApplication.instance() or QApplication(["Locken session tests"])

    def setUp(self):
        self.host = Mock(analysis_mode=HYBRID)
        self.host.voice_toggle = QAction()
        self.panel = ControlSession(self.host)
        self.panel.targets.addItem("note", None)

    def tearDown(self):
        self.panel.reject()

    def test_no_cloud_without_opt_in_and_stop_drops_late_plan(self):
        panel = self.panel
        panel.entry.setText("اكتب مسودة")
        panel.submit()
        self.host.get_cloud_token.assert_not_called()
        panel.share.setChecked(True)
        panel.submit()
        self.host.get_cloud_token.assert_called_once()
        gen = panel.generation
        panel.spoken("توقف")
        panel.on_plan(gen, '{"action":"draft","text":"late"}')
        self.assertFalse(panel.approve.isEnabled())
        self.assertFalse(panel.share.isChecked())
        self.host.open_notepad_preview.assert_not_called()

    def test_only_approved_edited_text_reaches_helper(self):
        panel = self.panel
        panel.targets.addItem("form", {"handle": 123, "app": "LockenTestForm"})
        panel.targets.setCurrentIndex(1)
        panel.view = VIEW
        panel.expires_at = monotonic() + 60
        panel.busy = True
        panel.on_plan(panel.generation, '{"action":"fill","id":2,"text":"London"}')
        helper = Mock()
        helper.poll.return_value = None
        panel.worker = helper
        with patch("control_session.foreground", return_value=True), patch.object(panel, "exchange") as send:
            panel.fill_text.setText("الرياض")
            send.assert_not_called()
            panel.commit()
            QTest.qWait(500)
            send.assert_called_once_with(helper, {"action":"fill", "id":2, "text":"الرياض"}, final=True)
            self.assertIsNone(panel.pending)

    def test_edit_invalidates_and_stop_cancels_delay(self):
        panel = self.panel
        panel.targets.addItem("form", {"handle": 123, "app": "LockenTestForm"})
        panel.targets.setCurrentIndex(1)
        panel.view = VIEW
        panel.expires_at = monotonic() + 60
        panel.busy = True
        panel.on_plan(panel.generation, '{"action":"press","id":3}')
        panel.entry.textEdited.emit("change")
        self.assertFalse(panel.approve.isEnabled())
        panel.busy = True
        panel.on_plan(panel.generation, '{"action":"press","id":3}')
        helper = Mock()
        helper.poll.return_value = None
        panel.worker = helper
        with patch("control_session.foreground", return_value=True):
            panel.commit()
            panel.stop()
            QTest.qWait(450)
        helper.communicate.assert_not_called()

    def test_spoken_revision_needs_new_review(self):
        panel = self.panel
        panel.share.setChecked(True)
        panel.spoken("قائمة مشتريات")
        panel.on_plan(panel.generation, '{"action":"draft","text":"حليب"}')
        self.assertTrue(panel.approve.isEnabled())
        panel.spoken("بدل الحليب بعصير")
        self.assertFalse(panel.approve.isEnabled())
        panel.on_plan(panel.generation, '{"action":"draft","text":"عصير"}')
        panel.commit()
        self.host.open_notepad_preview.assert_called_once_with("عصير")

    def test_resume_after_limit_rereads_without_replaying_or_reusing_permission(self):
        panel = self.panel
        panel.targets.addItem("form", {"handle": 123, "app": "LockenTestForm"})
        panel.targets.setCurrentIndex(1)
        panel.share.setChecked(True)
        panel.history = [dict(action="fill", id=2, verified=True, text="test")]
        panel.original = "اكتب ثم حدّث"
        panel.busy = True
        old = panel.generation
        with patch.object(panel, "start_helper") as observe, patch.object(panel, "exchange") as execute:
            panel.on_plan(old, ModelUnavailable("busy"))
            self.assertFalse(panel.resume.isHidden())
            observe.assert_not_called()
            panel.resume.click()
            panel.resume.click()
            observe.assert_called_once_with()
            panel.on_plan(old, '{"action":"press","id":3}')
            self.assertIsNone(panel.pending)
            self.assertEqual(len(panel.history), 1)
            panel.on_plan(panel.generation, ModelUnavailable("busy"))
            panel.share.setChecked(False)
            panel.resume.click()
            observe.assert_called_once()
            execute.assert_not_called()
