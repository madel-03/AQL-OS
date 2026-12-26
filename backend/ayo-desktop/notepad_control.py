"""Write approved text into a dedicated, empty Windows Notepad document."""

import ctypes
import os
import subprocess
import tempfile
from ctypes import wintypes
from pathlib import Path

from PySide6.QtCore import QElapsedTimer, QTimer, Signal
from PySide6.QtWidgets import QDialog, QDialogButtonBox, QLabel, QPlainTextEdit, QVBoxLayout


class NotepadSession(QDialog):
    activity_changed = Signal()

    def __init__(self, parent, draft=""):
        super().__init__(parent)
        self.setWindowTitle("التحكم المرئي · المفكرة")
        self.resize(470, 330)
        self.user32 = ctypes.WinDLL("user32", use_last_error=True)
        self.user32.IsWindowVisible.argtypes = [wintypes.HWND]
        self.user32.GetForegroundWindow.restype = wintypes.HWND
        self.user32.GetClassNameW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
        self.user32.GetWindowTextW.argtypes = [wintypes.HWND, wintypes.LPWSTR, ctypes.c_int]
        self.user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
        self.user32.SendMessageTimeoutW.argtypes = [
            wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM,
            wintypes.UINT, wintypes.UINT, ctypes.POINTER(ctypes.c_size_t),
        ]
        self.user32.SendMessageTimeoutW.restype = wintypes.LPARAM
        self.status = QLabel("راجع النص ثم وافق على كتابته في مستند مفكرة مؤقت.")
        self.status.setWordWrap(True)
        self.editor = QPlainTextEdit(draft)
        self.buttons = QDialogButtonBox()
        self.run_button = self.buttons.addButton("افتح المفكرة واكتب", QDialogButtonBox.AcceptRole)
        self.run_button.setAutoDefault(False)
        self.expiry = QTimer(self, singleShot=True)
        self.expiry.timeout.connect(self.expire)
        self.expiry.start(300000)
        self.close_button = self.buttons.addButton("إغلاق", QDialogButtonBox.RejectRole)
        self.run_button.clicked.connect(self.start)
        self.close_button.clicked.connect(self.reject)
        layout = QVBoxLayout(self)
        for widget in (self.status, self.editor, self.buttons):
            layout.addWidget(widget)
        self.clock = QElapsedTimer()
        self.poll = QTimer(self, interval=150)
        self.poll.timeout.connect(self.step)
        self.finished.connect(self.poll.stop)

    def expire(self):
        self.run_button.setEnabled(False)
        self.status.setText("انتهت مهلة المراجعة. اطلب مسودة جديدة.")
        self.activity_changed.emit()

    def start(self):
        if not self.run_button.isEnabled() or not self.expiry.isActive():
            return
        self.text = self.editor.toPlainText()
        if not self.text.strip() or len(self.text) > 4000 or "\x00" in self.text:
            self.status.setText("اكتب نصًا صالحًا من ١ إلى ٤٠٠٠ حرف.")
            return
        self.expiry.stop()
        self.run_button.setEnabled(False)
        self.editor.setReadOnly(True)
        self.close_button.setText("إيقاف")
        self.status.setText("أفتح مستندًا جديدًا في المفكرة…")
        try:
            with tempfile.NamedTemporaryFile(prefix="Locken-", suffix=".txt", delete=False) as document:
                self.document = Path(document.name)
            subprocess.Popen([str(Path(os.environ["SystemRoot"]) / "System32" / "notepad.exe"), str(self.document)])
        except OSError:
            self.finish("تعذّر فتح المفكرة.")
            return
        self.clock.start()
        self.poll.start()
        self.activity_changed.emit()

    def step(self):
        if self.clock.elapsed() >= 12000:
            self.finish("تعذّر تحديد مستند لوكين في المفكرة. خلّ المستند الجديد في المقدمة ثم أعد المحاولة.")
            return
        window = self.user32.GetForegroundWindow()
        if not self.is_target(window):
            return
        editors = self.find_editors(window)
        if len(editors) != 1:
            return
        editor = editors[0]
        try:
            if self.message(editor, 0x000E) != 0:
                self.finish("توقفت لأن المفكرة تعرض نصًا موجودًا.")
                return
            if self.user32.GetForegroundWindow() != window or not self.is_target(window):
                self.finish("توقفت لأن النافذة النشطة تغيّرت.")
                return
            self.status.setText("أكتب النص في المفكرة…")
            value = ctypes.create_unicode_buffer(self.text.replace("\n", "\r\n"))
            written = self.message(editor, 0x000C, pointer=ctypes.addressof(value))
            actual = ctypes.create_unicode_buffer(len(value) + 1)
            self.message(editor, 0x000D, len(actual), ctypes.addressof(actual))
            if written and actual.value.replace("\r\n", "\n") == self.text:
                self.finish("تمت الكتابة والتحقق من النص. استخدم «حفظ باسم» للاحتفاظ به.")
            else:
                self.finish("تعذّر التحقق من النص. راجع ما ظهر في المفكرة.")
        except OSError:
            self.finish("نافذة المفكرة لم تستجب. راجعها قبل إعادة المحاولة.")

    def is_target(self, window):
        if not window:
            return False
        title = ctypes.create_unicode_buffer(512)
        self.user32.GetWindowTextW(window, title, len(title))
        if self.document.stem not in title.value:
            return False
        name = ctypes.create_unicode_buffer(128)
        self.user32.GetClassNameW(window, name, len(name))
        if name.value != "Notepad":
            return False
        pid = wintypes.DWORD()
        self.user32.GetWindowThreadProcessId(window, ctypes.byref(pid))
        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        kernel.OpenProcess.restype = wintypes.HANDLE
        kernel.QueryFullProcessImageNameW.argtypes = [
            wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)
        ]
        kernel.CloseHandle.argtypes = [wintypes.HANDLE]
        process = kernel.OpenProcess(0x1000, False, pid.value)
        if not process:
            return False
        try:
            path = ctypes.create_unicode_buffer(1024)
            size = wintypes.DWORD(len(path))
            return bool(kernel.QueryFullProcessImageNameW(process, 0, path, ctypes.byref(size))) and (
                Path(path.value).name.casefold() == "notepad.exe"
            )
        finally:
            kernel.CloseHandle(process)

    def find_editors(self, window):
        editors = []
        callback_type = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

        @callback_type
        def collect(handle, _):
            name = ctypes.create_unicode_buffer(128)
            self.user32.GetClassNameW(handle, name, len(name))
            if name.value in {"Edit", "RichEditD2DPT"} and self.user32.IsWindowVisible(handle):
                editors.append(handle)
            return True

        self.user32.EnumChildWindows(window, collect, 0)
        return editors

    def message(self, window, code, size=0, pointer=0):
        result = ctypes.c_size_t()
        if not self.user32.SendMessageTimeoutW(window, code, size, pointer, 2, 350, ctypes.byref(result)):
            raise OSError("Notepad did not respond")
        return result.value

    def finish(self, text):
        self.poll.stop()
        self.activity_changed.emit()
        self.close_button.setText("إغلاق")
        self.status.setText(text)
