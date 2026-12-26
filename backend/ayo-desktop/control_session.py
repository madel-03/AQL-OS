"""User-driven, interruptible Windows sessions. Only the native approval button can commit."""
import base64
from locken_theme import T, panel_style
import ctypes
import json
import subprocess
from pathlib import Path
import threading
from time import monotonic

from PySide6.QtCore import Qt, QTimer, Signal
from PySide6.QtGui import QColor, QPainter, QPen, QPixmap
from PySide6.QtWidgets import (QCheckBox, QComboBox, QDialog, QHBoxLayout, QLabel, QLineEdit,
                               QPushButton, QPlainTextEdit, QVBoxLayout, QScrollArea)

from control_plan import (ACTIONS, STEPS, Approval, ControlError, ModelUnavailable, generate, plan_context,
                          safe_label, validate)
from local_reply import HYBRID, windows_ocr

ROOT = Path(__file__).resolve().parent
HELPER = ROOT / "Locken-Window.exe"
if not HELPER.is_file():
    HELPER = ROOT / "build" / HELPER.name


def button(text, handler, name=""):
    widget = QPushButton(text)
    widget.setAutoDefault(False)
    widget.setObjectName(name)
    widget.clicked.connect(handler)
    return widget


def label(text=""):
    widget = QLabel(text)
    widget.setTextFormat(Qt.PlainText)
    widget.setWordWrap(True)
    return widget


def foreground(handle, activate=False):
    api = ctypes.WinDLL("user32")
    api.SetForegroundWindow.argtypes = [ctypes.c_void_p]
    api.GetForegroundWindow.restype = ctypes.c_void_p
    if activate:
        api.SetForegroundWindow(handle)
    return api.GetForegroundWindow() == handle


class ControlSession(QDialog):
    planned = Signal(int, object)
    received = Signal(object, object)

    def __init__(self, desktop):
        super().__init__(None, Qt.Window | Qt.WindowStaysOnTopHint)
        self.desktop = desktop
        self.setWindowTitle("لوكين  ·  جلسة تحكم")
        self.setLayoutDirection(Qt.RightToLeft)
        self.setMinimumWidth(402)
        self.resize(440, 620)
        self.setStyleSheet(panel_style())
        box = QVBoxLayout(self)
        box.setContentsMargins(18, 16, 18, 18)
        box.setSpacing(10)
        header = QHBoxLayout()
        title = label("لوكين   /   جلسة تحكم")
        title.setStyleSheet("font-weight:600; font-size:18px; color:{ink};".format(**T))
        header.addWidget(title, 1)
        self.stop_button = button("إيقاف  ·  Esc", self.stop, "stop")
        header.addWidget(self.stop_button)
        box.addLayout(header)
        picker = QHBoxLayout()
        self.targets = QComboBox()
        self.targets.setMinimumWidth(140)
        self.targets.setSizeAdjustPolicy(QComboBox.AdjustToMinimumContentsLengthWithIcon)
        self.targets.setAccessibleName("النافذة التي يراها لوكين")
        picker.addWidget(self.targets, 1)
        picker.addWidget(button("تحديث", self.refresh))
        box.addLayout(picker)
        self.privacy = label()
        self.location = label()
        self.location.setStyleSheet("color:{brass}; border: 1px solid {line}; border-radius:6px; padding:3px 8px;".format(**T))
        box.addWidget(self.location, 0, Qt.AlignRight)
        box.addWidget(self.privacy)
        self.share = QCheckBox("مشاركة الطلب ونص النافذة مع نموذج لوكين طوال الجلسة")
        box.addWidget(self.share)
        self.preview = label("اختر نافذة مفتوحة أو ابدأ بمسودة جديدة.")
        self.preview.setMinimumHeight(152)
        self.preview.setAlignment(Qt.AlignCenter)
        self.preview.setStyleSheet("background:{surface}; color:{muted}; border:1px solid {line}; border-radius:10px;".format(**T))
        box.addWidget(self.preview)
        self.large = None
        self.zoom = button("تكبير المعاينة", self.enlarge)
        self.zoom.setEnabled(False)
        tools = QHBoxLayout()
        tools.addWidget(self.zoom)
        self.privacy_toggle = button("تفاصيل الخصوصية", self.privacy_info)
        self.privacy_toggle.setCheckable(True)
        tools.addWidget(self.privacy_toggle)
        self.disclosure = label()
        self.disclosure.hide()
        box.addWidget(self.disclosure)
        box.addLayout(tools)
        self.status = label()
        self.status.setStyleSheet("color: {brass}; font-weight: 600;".format(**T))
        box.addWidget(self.status)
        self.details = QPlainTextEdit()
        self.details.setReadOnly(True)
        self.details.setPlaceholderText("هنا يظهر اقتراح لوكين والنتيجة بعد كل خطوة.")
        self.details.setMinimumHeight(92)
        box.addWidget(self.details, 1)
        self.fill_text = QLineEdit()
        self.fill_text.setMaxLength(1000)
        self.fill_text.setAccessibleName("النص قبل الكتابة")
        self.fill_text.setPlaceholderText("عدّل النص قبل الموافقة")
        self.fill_text.hide()
        box.addWidget(self.fill_text)
        self.approve = button("موافقة", self.commit, "go")
        self.approve.setEnabled(False)
        box.addWidget(self.approve)
        self.resume = button("تابع من الوضع الحالي", self.retry_plan, "go")
        self.resume.hide()
        box.addWidget(self.resume)
        self.entry = QLineEdit()
        self.entry.setMaxLength(800)
        self.entry.setPlaceholderText("وش تبي أحقق؟ تقدر تعدّل الطلب هنا…")
        self.entry.returnPressed.connect(self.submit)
        box.addWidget(self.entry)
        footer = QHBoxLayout()
        self.go = button("اقترح الخطوة", self.submit, "go")
        self.mic = button("شغّل المايك", desktop.voice_toggle.toggle)
        footer.addWidget(self.go, 1)
        footer.addWidget(self.mic)
        footer.addWidget(button("طلب جديد", self.reset))
        box.addLayout(footer)
        self.phase = "thinking"
        self.cancel = threading.Event()
        self.pending = None
        self.worker = None
        self.generation = 0
        self.busy = False
        self.mode = desktop.analysis_mode
        self.view = {"nodes": []}
        self.original = ""
        self.history = []
        self.edits = []
        self.previous = None
        self.deadline = QTimer(self, singleShot=True)
        self.deadline.timeout.connect(self.expire)
        self.planned.connect(self.on_plan)
        self.received.connect(self.read_worker)
        self.targets.currentIndexChanged.connect(self.reset)
        self.share.toggled.connect(self.permission_changed)
        self.entry.textEdited.connect(self.interrupt)
        self.finished.connect(lambda _: self.reset())
        self.desktop.voice_toggle.toggled.connect(self.update_mic)
        self.desktop.voice.stopped.connect(self.update_mic)
        self.update_mic()

    def update_mic(self, *_):
        self.mic.setText("وقّف المايك" if self.desktop.voice_toggle.isChecked() else "شغّل المايك")

    def privacy_info(self):
        info = ("يُرسل نص النافذة إلى Groq أو Cerebras بموافقتك. لا تُرسل صورة النافذة."
                if self.mode == HYBRID else "يعمل التحليل على جهازك باستخدام Ollama.")
        self.disclosure.setText(info)
        self.disclosure.setVisible(self.privacy_toggle.isChecked())

    def showEvent(self, event):
        super().showEvent(event)
        if not hasattr(ctypes, "WinDLL"):
            return
        self.hotkey = ctypes.WinDLL("user32").RegisterHotKey(
            ctypes.c_void_p(int(self.winId())), 0x4151, 0x4006, ord("X"))
        self.stop_button.setText("إيقاف · Ctrl+Shift+X" if self.hotkey else "إيقاف · Esc (الاختصار العام غير متاح)")

    def hideEvent(self, event):
        if getattr(self, "hotkey", False):
            ctypes.WinDLL("user32").UnregisterHotKey(ctypes.c_void_p(int(self.winId())), 0x4151)
            self.hotkey = False
        super().hideEvent(event)

    def nativeEvent(self, event_type, message):
        if event_type == b"windows_generic_MSG" and getattr(self, "hotkey", False):
            from ctypes.wintypes import MSG
            msg = MSG.from_address(int(message))
            if msg.message == 0x0312 and msg.wParam == 0x4151:
                self.stop()
                return True, 0
        return super().nativeEvent(event_type, message)

    def enlarge(self):
        if not self.large:
            return
        dialog = QDialog(self)
        dialog.setWindowTitle("مراجعة النافذة المحددة")
        area = QScrollArea()
        view = QLabel()
        view.setPixmap(self.large)
        area.setWidget(view)
        box = QVBoxLayout(dialog)
        box.addWidget(area)
        rect = self.screen().availableGeometry()
        dialog.resize(int(rect.width()*.82), int(rect.height()*.8))
        self.enlarged = dialog
        dialog.exec()
        self.enlarged = None
        dialog.deleteLater()

    def clear_preview(self):
        self.large = None
        self.zoom.setEnabled(False)
        if getattr(self, "enlarged", None):
            self.enlarged.reject()

    def start(self):
        if not self.isVisible():
            self.mode = self.desktop.analysis_mode
            self.location.setText("تحليل سحابي" if self.mode == HYBRID else "محلي على جهازك")
            self.privacy_info()
            self.share.setVisible(self.mode == HYBRID)
            self.share.setChecked(False)
            self.privacy.setText(
                "الصورة تبقى على الجهاز. يُرسل الطلب والنص المقروء وأسماء العناصر وقيمها للتحليل السحابي عند الطلب وبعد كل خطوة. تجنب النوافذ الحساسة."
                if self.mode == HYBRID else "التحليل محلي على جهازك. تُقرأ النافذة عند الطلب وبعد كل خطوة."
            )
            self.show()
            self.refresh()
        self.raise_()
        self.activateWindow()
        self.entry.setFocus()

    def interrupt(self, *_):
        if self.busy or self.pending or not self.resume.isHidden():
            self.invalidate()
            self.status.setText("أوقفت الخطوات التالية. أرسل التعديل لاقتراح جديد.")

    def invalidate(self):
        self.fill_text.clear()
        self.fill_text.hide()
        self.clear_preview()
        self.cancel.set()
        self.cancel = threading.Event()
        self.generation += 1
        self.deadline.stop()
        self.detach()
        self.pending = None
        self.approve.setEnabled(False)
        self.resume.hide()
        self.approve.show()
        self.approve.setText("في انتظار اقتراح")
        self.busy = False
        self.desktop.voice.update_activity()

    def detach(self):
        old, self.worker = self.worker, None
        if old is not None and old.poll() is None:
            old.kill()

    def reset(self, *_):
        self.invalidate()
        self.history = []
        self.before = []
        self.original = ""
        self.edits = []
        self.previous = None
        self.view = {"nodes": []}
        self.entry.clear()
        self.details.clear()
        self.preview.setText("معاينة نافذة واحدة عند الطلب" if self.targets.currentData() else "مسودة مفكرة جديدة  ·  ما فيه مشاركة شاشة")
        self.status.setText("جاهز لطلبك")
        self.share.setChecked(False)

    def permission_changed(self, enabled):
        if not enabled:
            self.invalidate()

    def stop(self):
        self.reset()
        self.status.setText("توقفت الجلسة. أي خطوة سبق تنفيذها تبقى كما هي.")

    def reject(self):
        self.stop()
        super().reject()

    def fail(self, message):
        self.invalidate()
        self.status.setText(message)

    def expire(self):
        self.fail("انتهت مهلة الخطوة. راجع النافذة وأعد الطلب.")

    def retry_plan(self):
        if self.resume.isHidden() or self.busy or not self.original or self.entry.text().strip():
            return
        if self.mode == HYBRID and not self.share.isChecked():
            return
        self.invalidate()
        self.after_step = False
        self.busy = True
        self.observe()

    def refresh(self):
        self.reset()
        self.targets.blockSignals(True)
        self.targets.clear()
        self.targets.addItem("مسودة مفكرة جديدة", None)
        self.targets.blockSignals(False)
        self.preview.setText("مسودة مفكرة جديدة  ·  ما فيه مشاركة شاشة")
        self.status.setText("أبحث عن نوافذ مدعومة…")
        self.start_helper(True)

    def start_helper(self, listing=False):
        self.detach()
        if not HELPER.is_file():
            self.fail("مكوّن ويندوز غير موجود. شغّل build-window.cmd من مجلد البرنامج.")
            return
        try:
            proc = subprocess.Popen([str(HELPER)] + (["--windows"] if listing else []),
                                    stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                    stderr=subprocess.DEVNULL, creationflags=subprocess.CREATE_NO_WINDOW)
        except OSError:
            self.fail("تعذر بدء مكوّن النافذة.")
            return
        self.worker = proc
        self.deadline.start(20000)
        data = None if listing else {"target": self.targets.currentData()}
        self.exchange(proc, data)

    def exchange(self, proc, data, final=False):
        def run():
            try:
                payload = (json.dumps(data, ensure_ascii=True) + "\n").encode("ascii")
                if final or data is None:
                    response, _ = proc.communicate(payload, timeout=12)
                else:
                    proc.stdin.write(payload)
                    proc.stdin.flush()
                    response = proc.stdout.readline(4000000)
                msg = json.loads(response)
            except (ValueError, OSError, subprocess.SubprocessError):
                msg = {"type": "error", "code": "changed"}
            try:
                self.received.emit(proc, msg)
            except RuntimeError:
                pass
        threading.Thread(target=run, daemon=True).start()

    def read_worker(self, proc, msg):
        if self.worker is not proc:
            return
        self.deadline.stop()
        if msg["type"] == "windows":
            self.detach()
            for item in msg["windows"]:
                self.targets.addItem(item["app"] + "  ·  " + safe_label(item["title"])[:65], item)
            self.status.setText("اختر النافذة ثم اكتب أو نادِ «يا لوكين»." if msg["windows"] else
                                "افتح الحاسبة أو المفكرة أو تطبيق Office ثم اضغط تحديث.")
        elif msg["type"] == "snapshot":
            self.view = msg
            self.expires_at = monotonic() + 285
            self.render_preview()
            if getattr(self, "after_step", False):
                self.after_step = False
                if self.before == msg["nodes"] and not self.history[-1]["verified"]:
                    self.fail("أرسلت الضغط لكن ما ظهر تغيير أقدر أتحقق منه. توقفت دون تكراره.")
                    return
                if len(self.history) >= STEPS:
                    self.fail("وصلت لحد ست خطوات. راجع النتيجة وابدأ طلبًا جديدًا.")
                    return
            self.request_plan()
        elif msg["type"] == "result":
            self.detach()
            self.history[-1]["verified"] = bool(msg["verified"])
            self.status.setText("أعيد قراءة النافذة…")
            self.after_step = True
            gen = self.generation
            QTimer.singleShot(540, lambda: self.observe() if gen == self.generation else None)
        else:
            self.fail("أوقفت القراءة لوجود حقل خاص." if msg.get("code") == "private" else
                      "تغيّرت النافذة أو تعذّر التحقق. راجع النتيجة قبل تحديث النوافذ.")

    def render_preview(self, node=None):
        view = self.view
        pix = QPixmap()
        if not view.get("image") or not pix.loadFromData(base64.b64decode(view["image"]), "JPG"):
            self.preview.setText("تتوفر أسماء العناصر فقط. تأكد من الهدف قبل الموافقة.")
            return
        if node:
            p = QPainter(pix)
            p.scale(pix.width()/max(1, view["width"]), pix.height()/max(1, view["height"]))
            p.setPen(QPen(QColor(T["brass"]), 5))
            tint = QColor(T["brass"])
            tint.setAlpha(42)
            p.setBrush(tint)
            p.drawRect(*node["rect"])
            p.end()
        self.large = pix
        self.zoom.setEnabled(True)
        self.preview.setPixmap(pix.scaled(354, 152, Qt.KeepAspectRatio, Qt.SmoothTransformation))

    def spoken(self, request):
        if request.strip(" .،!؟").lower() in ("توقف", "وقف", "وقّف", "إيقاف", "الغ", "الغاء", "stop", "cancel"):
            self.stop()
            return
        self.entry.setText(request[:800])
        self.submit()

    def submit(self):
        goal = self.entry.text().strip()
        if not goal:
            return
        self.invalidate()
        if self.mode == HYBRID and not self.share.isChecked():
            self.status.setText("راجع خيار المشاركة قبل إرسال الطلب. ما أرسلت أي بيانات.")
            return
        if len(self.edits) >= 5 or len(self.history) >= STEPS:
            self.fail("وصلت لحد الجلسة. ابدأ طلبًا جديدًا.")
            return
        if self.original:
            self.edits.append(goal)
        else:
            self.original = goal
        self.entry.clear()
        self.details.setPlainText(goal)
        self.after_step = False
        self.busy = True
        self.observe()

    def observe(self):
        if self.targets.currentData():
            self.status.setText("أقرأ عناصر النافذة المحددة…")
            self.phase = "scanning"
            self.desktop.island.set_state(self.phase)
            self.start_helper()
        else:
            self.expires_at = monotonic() + 300
            self.request_plan()

    def request_plan(self):
        self.phase = "thinking"
        self.desktop.island.set_state(self.phase)
        self.status.setText("أفهم الطلب وأراجع الخطوة " + str(1 + len(self.history)) + "…")
        self.deadline.start(65000)
        gen = self.generation
        try:
            context = plan_context(self.targets.currentData(), self.original, self.edits, self.previous,
                                   self.history, self.view)
        except ControlError as error:
            self.fail(str(error))
            return
        image = self.view.get("image")
        mode = self.mode
        cancellation = self.cancel
        def run(token):
            try:
                data = context
                if image and len(data) < 11500:
                    # OCR runs on the chosen window only. Its output is data, never an action.
                    screen_text = windows_ocr(image)
                    if screen_text:
                        obj = json.loads(data)
                        obj["visible_text"] = safe_label(screen_text.replace("\n", " "))[:1000]
                        data = json.dumps(obj, ensure_ascii=False)
                if cancellation.is_set():
                    return
                result = generate(data, mode, token)
            except ControlError as error:
                result = error
            except Exception:
                result = ModelUnavailable("تعذر الاتصال بنموذج لوكين." if mode == HYBRID else
                                          "تعذر تشغيل نموذج الجهاز. تحقق من الخدمة المحلية أو اختر الوضع التلقائي.")
            try:
                self.planned.emit(gen, result)
            except RuntimeError:
                pass

        def start(token=""):
            if gen == self.generation:
                threading.Thread(target=run, args=(token,), daemon=True).start()
        if mode == HYBRID:
            self.desktop.get_cloud_token(start)
        else:
            start()

    def on_plan(self, generation, raw):
        if generation != self.generation or not self.busy:
            return
        self.deadline.stop()
        try:
            if isinstance(raw, ControlError):
                raise raw
            plan = validate(raw, self.view, note=self.targets.currentData() is None)
        except ModelUnavailable as error:
            self.fail(str(error))
            self.details.setPlainText(self.original + "\nخطوات سابقة: " + str(len(self.history)) +
                                      "\nالمتابعة تعيد قراءة الحالة وتطلب اقتراحًا جديدًا قبل أي تنفيذ.")
            self.approve.hide()
            self.resume.show()
            return
        except ControlError as error:
            self.fail(str(error))
            return
        action = plan["action"]
        self.busy = False
        if action in ("answer", "ask"):
            self.details.setPlainText(plan["text"])
            self.previous = plan
            self.invalidate()
            self.status.setText("رد لوكين  ·  تقدر تكمل على نفس الطلب")
            return
        if monotonic() >= self.expires_at:
            self.expire()
            return
        if action == "draft":
            self.details.setPlainText(plan["text"])
            self.approve.setText("مراجعة النص في نافذة المفكرة")
        else:
            node = next(n for n in self.view["nodes"] if n["id"] == plan["id"])
            self.render_preview(node)
            title = safe_label(node["name"]) or node["kind"] + " #" + str(node["id"])
            self.details.setPlainText(ACTIONS[action] + "  ·  " + title + "\n" +
                                      self.targets.currentText() + ("\nعدّل النص أدناه قبل الكتابة" if action == "fill" else "\n" + node["value"]))
            if action == "fill":
                self.fill_text.setText(plan["text"])
                self.fill_text.show()
            self.approve.setText("أوافق على " + ACTIONS[action] + " هذا العنصر")
        self.pending = Approval(generation, plan, self.expires_at)
        self.previous = plan
        self.status.setText("راجع الخطوة أو عدّل طلبك قبل الموافقة")
        self.deadline.start(max(1, int((self.expires_at - monotonic()) * 1000)))
        self.approve.setEnabled(True)
        self.desktop.island.set_state("approval")

    def commit(self):
        if not self.pending:
            return
        try:
            if self.pending.plan["action"] == "fill":
                edited = dict(self.pending.plan, text=self.fill_text.text())
                validate(json.dumps(edited, ensure_ascii=False), self.view)
            plan = self.pending.consume(self.generation)
            if plan["action"] == "fill":
                plan["text"] = self.fill_text.text()
                self.fill_text.hide()
        except ControlError as error:
            self.fail(str(error))
            return
        self.pending = None
        self.approve.setEnabled(False)
        self.deadline.stop()
        if plan["action"] == "draft":
            self.accept()
            self.desktop.open_notepad_preview(plan["text"])
            return
        if not self.worker or self.worker.poll() is not None:
            self.fail("انتهت صلاحية النافذة. أعد القراءة.")
            return
        self.phase = "tool"
        self.desktop.island.set_state(self.phase)
        self.before = self.view["nodes"]
        self.busy = True
        gen = self.generation
        handle = self.targets.currentData()["handle"]
        foreground(handle, activate=True)
        self.status.setText("بانتظار النافذة. اضغط على شريط عنوانها إذا ما ظهرت في المقدمة.")
        self.deadline.start(8500)

        def send():
            if gen != self.generation:
                return
            if not foreground(handle):
                self.fail("تغيّرت النافذة النشطة. أوقفت التنفيذ.")
                return
            self.history.append(dict(plan, verified=False))
            self.previous = None
            self.deadline.start(8000)
            self.exchange(self.worker, plan, final=True)

        def check_focus():
            if gen != self.generation:
                return
            if not foreground(handle):
                QTimer.singleShot(150, check_focus)
                return
            self.status.setText("أنفذ الخطوة المعتمدة…")
            QTimer.singleShot(350, send)
        check_focus()
