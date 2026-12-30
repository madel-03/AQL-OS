r"""Run after tests\build-fixture.cmd on an interactive Windows desktop. No live accounts or prompts."""
import json
import os
from contextlib import nullcontext
from pathlib import Path
import subprocess
import sys
from unittest.mock import Mock, patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from PySide6.QtGui import QAction
from PySide6.QtTest import QTest
from PySide6.QtWidgets import QApplication
from control_session import ControlSession, ROOT
from local_reply import OFFLINE, HYBRID


def until(condition, panel):
    status = ""
    for _ in range(1600):
        if status != panel.status.text():
            status = panel.status.text()
            print(status, flush=True)
        if condition():
            return
        if not panel.busy and not panel.pending:
            break
        QTest.qWait(20)
    raise AssertionError((panel.status.text(), panel.details.toPlainText(),
                          [(n["kind"], n["name"], n["action"]) for n in panel.view["nodes"]]))


def planner(context, *_):
    data = json.loads(context)
    step = len(data["observed_steps"])
    if step == 3:
        return json.dumps({"action": "answer", "text": "Reviewed"})
    mode = ["fill", "toggle", "press"][step]
    item = next(n for n in data["controls"] if n.get("action") == mode and
                (mode != "press" or n["name"] == "Update"))
    plan = {"id": item["id"], "action": mode}
    if mode == "fill":
        plan["text"] = "تجربة لوكين"
    return json.dumps(plan)


app = QApplication(["Locken integration"])
desktop = Mock(analysis_mode=OFFLINE)
desktop.voice_toggle = QAction()
fixture_path = ROOT / "build/LockenTestForm.exe"
fixture = None


def spawn_fixture(args, **kwargs):
    global fixture
    assert args == [str(fixture_path)] and fixture is None
    fixture = subprocess.Popen(args, stdout=subprocess.PIPE, text=True,
                               creationflags=subprocess.CREATE_NO_WINDOW, **kwargs)
    return fixture


panel = ControlSession(desktop)
try:
    panel.move(15, 20)
    # The panel runs without stealing focus from the throwaway target.
    if "--automatic" not in sys.argv:
        spawn_fixture([str(fixture_path)])
        hwnd, started = fixture.stdout.readline().split()
        target = {"pid": fixture.pid, "handle": int(hwnd), "started": started,
                  "app": "LockenTestForm", "title": "Locken control test"}
        panel.targets.addItem("Test", target)
        if "--wait-focus" in sys.argv:
            from control_session import foreground
            for _ in range(550):
                if foreground(int(hwnd)):
                    break
                QTest.qWait(100)
            assert foreground(int(hwnd))
    panel.entry.setText("جرّب النموذج")
    if "--simulate-focus" in sys.argv:
        os.environ["LOCKEN_FIXTURE_FOCUS"] = "mock"
        focus = patch("control_session.foreground", return_value=True)
    else:
        focus = nullcontext()
    with focus, patch("control_session.HELPER", ROOT / "build/Locken-TestWindow.exe"), \
            patch("control_session.generate", side_effect=planner):
        if "--automatic" in sys.argv:
            # Only the install directory lookup is replaced. Launch the real fixture.
            with patch("control_session.installed", return_value=fixture_path), patch("app_target.subprocess") as processes:
                processes.Popen.side_effect = spawn_fixture
                panel.refresh()
                panel.spoken("افتح LockenTestForm واكتب تجربة لوكين")
                until(lambda: panel.pending, panel)
                assert panel.pending.plan["action"]=="launch"
                processes.Popen.assert_not_called()
                panel.approve.click()
                until(lambda: panel.pending, panel)
                processes.Popen.assert_called_once()
            assert panel.targets.currentData()["pid"] == fixture.pid
            assert not panel.history and panel.fill_text.text() == "تجربة لوكين"
            assert not any(n["value"] for n in panel.view["nodes"] if n["action"] == "fill")
            panel.approve.click()
            until(lambda: "تمت الكتابة" in panel.status.text(), panel)
            print("Verified automatic selection and approved entry.")
            raise SystemExit(0)
        if "--plan" in sys.argv:
            assert "--simulate-focus" not in sys.argv
            panel.mode=HYBRID
            desktop.get_cloud_token.side_effect=lambda callback:callback("fixture")
            panel.refresh()
            with patch("control_session.visual_plan") as vision:
                panel.spoken("فعّل المعاينة لي")
                until(lambda:panel.pending,panel)
                assert panel.pending.plan["action"]=="analyze"
                vision.assert_not_called()
                view=panel.view
                x,y,w,h=next(n["rect"] for n in view["nodes"] if n["name"]=="Preview")
                vision.return_value=json.dumps(dict(action="click",label="Preview",
                    x=round((x+w/2)*1000/view["width"]),y=round((y+h/2)*1000/view["height"])))
                panel.approve.click()
                until(lambda:panel.pending,panel)
                assert vision.call_args.args[1]==view["image"] and not panel.history
                assert panel.pending.plan["action"]=="click"
                panel.approve.click()
                until(lambda:panel.pending,panel)
                assert any(n["name"]=="Preview" and n["value"]=="On" for n in panel.view["nodes"])
                assert panel.pending.plan["action"]=="analyze" and vision.call_count==1
                panel.stop()
                assert panel.pending is None
                print("Verified visual planning with simulated cloud, native click and renewed consent")
            raise SystemExit(0)
        if "--visual" in sys.argv:
            assert "--simulate-focus" not in sys.argv
            panel.refresh()
            panel.spoken("اضغط على Preview")
            until(lambda: panel.pending, panel)
            assert panel.targets.currentData()["pid"]==fixture.pid
            assert panel.pending.plan["action"]=="click"
            panel.approve.click()
            until(lambda: not panel.busy, panel)
            assert "أرسلت الحركة" in panel.status.text()
            panel.spoken("اضغط على Title")
            until(lambda: panel.pending, panel)
            assert panel.pending.plan["action"]=="click"
            panel.approve.click()
            until(lambda: not panel.busy, panel)
            assert "أرسلت الحركة" in panel.status.text()
            panel.spoken("اكتب مرحبا لوكين")
            until(lambda: panel.pending, panel)
            assert panel.pending.plan["action"]=="type"
            panel.approve.click()
            until(lambda: "تمت الكتابة" in panel.status.text(),panel)
            print("Verified Unicode keyboard input")
            panel.spoken("اضغط Tab")
            until(lambda: panel.pending, panel)
            assert any(n["name"]=="Preview" and n["value"]=="On" for n in panel.view["nodes"])
            assert panel.pending.plan["action"]=="key"
            panel.approve.click()
            until(lambda: not panel.busy, panel)
            assert "أرسلت الحركة" in panel.status.text()
            print("Verified native mouse click and Tab dispatch")
            raise SystemExit(0)
        panel.visual.setChecked(False)
        panel.entry.setText("جرّب النموذج")
        panel.submit()
        for index, kind in enumerate(["fill", "toggle", "press"]):
            until(lambda: panel.pending, panel)
            assert panel.pending.plan["action"] == kind
            assert panel.view["image"]
            assert len(panel.history) == index
            if index == 1:
                assert any("تجربة" in n["value"] for n in panel.view["nodes"])
            # The test clicks the approval button programmatically. Leave the fixture
            # in the foreground, as a user can also do manually during the focus wait.
            QTest.qWait(180)
            panel.approve.click()
            panel.approve.click()
            print("approved", kind, "history", len(panel.history), flush=True)
        until(lambda: panel.details.toPlainText() == "Reviewed", panel)
        assert len(panel.history) == 3
        assert panel.history[0]["verified"] and panel.history[1]["verified"]
        assert any(n["name"] == "Updated" for n in panel.view["nodes"])
        print("Verified text, toggle and button state in the disposable test window.")
finally:
    panel.reject()
    if fixture is not None:
        fixture.terminate()
        fixture.wait(timeout=5)
    QTest.qWait(250)
