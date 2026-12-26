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
from local_reply import OFFLINE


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
fixture = subprocess.Popen([str(ROOT / "build/LockenTestForm.exe")], stdout=subprocess.PIPE,
                           creationflags=subprocess.CREATE_NO_WINDOW, text=True)
panel = ControlSession(desktop)
try:
    hwnd, started = fixture.stdout.readline().split()
    target = {"pid": fixture.pid, "handle": int(hwnd), "started": started,
              "app": "LockenTestForm", "title": "Locken control test"}
    panel.move(15, 20)
    # The panel runs without stealing focus from the throwaway target.
    panel.targets.addItem("Test", target)
    panel.entry.setText("جرّب النموذج")
    if "--simulate-focus" in sys.argv:
        os.environ["LOCKEN_FIXTURE_FOCUS"] = "mock"
        focus = patch("control_session.foreground", return_value=True)
    else:
        focus = nullcontext()
    with focus, patch("control_session.HELPER", ROOT / "build/Locken-TestWindow.exe"), \
            patch("control_session.generate", side_effect=planner):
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
    fixture.terminate()
    fixture.wait(timeout=5)
    QTest.qWait(250)
