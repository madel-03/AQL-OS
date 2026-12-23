import hashlib
import json
import os
import re
import sys
from urllib.parse import urlencode, urlsplit
from pathlib import Path

from PySide6.QtCore import QEvent, QLockFile, QSettings, QStandardPaths, QUrl, Qt, QTimer, Signal
from PySide6.QtGui import QActionGroup, QCursor, QDesktopServices, QIcon, QKeySequence, QPixmap
from PySide6.QtNetwork import QLocalServer, QLocalSocket
from PySide6.QtWebEngineCore import QWebEnginePage, QWebEngineProfile, QWebEngineScript
from PySide6.QtWebEngineWidgets import QWebEngineView
from PySide6.QtWidgets import (
    QApplication, QDialog, QHBoxLayout, QLabel, QLineEdit, QMainWindow, QMenu, QMessageBox, QProgressBar,
    QPushButton, QStackedWidget, QSystemTrayIcon, QTextEdit, QVBoxLayout, QWidget,
)


from desktop_commands import notepad_draft
from control_session import ControlSession
from local_bridge import LocalBridge
from local_reply import FULL_LOCAL, HYBRID, OFFLINE
from notepad_control import NotepadSession
from orb import DesktopOrb
from screen_crop import crop_frame
from voice_assistant import VoiceAssistant, encode_frame


SITE = QUrl(os.environ.get("AQL_SITE_URL", "https://aql-os-orcin.vercel.app/"))
_site = urlsplit(SITE.toString())
SITE_ORIGIN = f"{_site.scheme}://{_site.netloc}"
ANALYSIS_MODES = {
    HYBRID: ("تلقائي", "الأسئلة والنص المقروء من اللقطة تُرسل إلى Groq أو Cerebras. الأسئلة البصرية ترسل الصورة إلى Gemini."),
    OFFLINE: ("بدون اتصال", "قراءة النص وتحليله على جهازك."),
    FULL_LOCAL: ("محلي كامل", "النص والصورة يُحلّلان على جهازك. وصف الصور قد يبطئ الكمبيوتر."),
}

READ_AQL_SESSION = """
(() => {
    if (location.origin !== __AQL_ORIGIN__) return "";
    try {
        const keys = Object.keys(localStorage).filter(key => /^sb-[a-z0-9]+-auth-token$/.test(key));
        if (keys.length !== 1) return "";
        const session = JSON.parse(localStorage.getItem(keys[0]));
        const token = session?.access_token;
        return typeof token === "string" && /^[A-Za-z0-9_.-]{40,4096}$/.test(token)
            && session.expires_at * 1000 > Date.now() + 10000 ? token : "";
    } catch { return ""; }
})()
"""


class DesktopWindow(QMainWindow):
    bridge_request = Signal(str, object, object)

    def __init__(self, icon):
        super().__init__()
        self.settings = QSettings("AQL", "Desktop")
        self.exiting = False
        self.bridge = None
        self.bridge_request.connect(self.run_bridge_action)
        self.analysis_mode = self.settings.value("analysisMode", HYBRID)
        if self.analysis_mode not in ANALYSIS_MODES:
            self.analysis_mode = HYBRID
        self.setWindowTitle("عقل | AQL")
        self.resize(1180, 800)
        self.profile = QWebEngineProfile("AQL", self)
        self.web = QWebEngineView(self)
        self.web.setPage(QWebEnginePage(self.profile, self.web))
        self.install_voice_guidance()
        self.renderer_retries = 0
        self.site_started = False
        self.build_web_shell()

        self.island = DesktopOrb()
        self.island.place(self.settings.value("orbPosition", None))
        self.island.clicked.connect(self.toggle_quick_chat)
        self.island.moved.connect(self.orb_moved)
        QApplication.instance().screenRemoved.connect(self.relocate_orb)
        self.voice_card = QLabel()
        self.voice_card.setWindowFlags(Qt.Tool | Qt.FramelessWindowHint | Qt.WindowStaysOnTopHint |
                                       Qt.WindowDoesNotAcceptFocus | Qt.WindowTransparentForInput)
        self.voice_card.setAttribute(Qt.WA_ShowWithoutActivating)
        self.voice_card.setTextFormat(Qt.PlainText)
        self.voice_card.setAlignment(Qt.AlignRight | Qt.AlignVCenter)
        self.voice_card.setWordWrap(True)
        self.voice_card.setStyleSheet(
            "QLabel { background: #19161c; color: #fff5ec; border: 1px solid #994037;"
            " border-right: 3px solid #ff7159; padding: 10px 15px; font: 15px 'Segoe UI'; }"
        )
        self.voice_card_timer = QTimer(self)
        self.voice_card_timer.setSingleShot(True)
        self.voice_card_timer.timeout.connect(self.voice_card.hide)

        self.tray = QSystemTrayIcon(icon, self)
        self.tray.setToolTip("عقل | AQL")
        self.menu = QMenu(self)
        self.menu.setLayoutDirection(Qt.RightToLeft)
        self.island.menu_requested.connect(lambda pos: self.menu.popup(pos))
        self.menu.addAction("افتح عقل", self.restore)
        self.menu.addAction("اسأل جارفس", self.show_quick_chat)
        self.control = None
        self.menu.addAction("جلسة تحكم", self.open_control)
        self.menu.addAction("التحكم المرئي · المفكرة", self.open_notepad_preview)
        self.overlay = self.menu.addAction("أظهر كرة عقل على سطح المكتب")
        self.overlay.setCheckable(True)
        self.overlay.setChecked(self.settings.value("showIsland", True, type=bool))
        self.overlay.toggled.connect(self.set_overlay)
        self.voice = VoiceAssistant(self)
        self.voice_toggle = self.menu.addAction("استمع لنداء يا جارفس")
        self.voice_toggle.setCheckable(True)
        self.voice_toggle.toggled.connect(self.toggle_microphone)
        self.mic_button.clicked.connect(
            lambda: self.voice_toggle.setChecked(not self.voice_toggle.isChecked())
        )
        self.voice.status.connect(self.show_voice_status)
        self.voice.mic_state.connect(self.update_microphone_label)
        self.voice.mic_level.connect(self.mic_meter.setValue)
        self.voice.mic_level.connect(self.island.set_level)
        self.voice.activity.connect(self.update_orb_state)
        self.voice.stopped.connect(self.clear_voice_toggle)
        self.voice.answered.connect(self.save_last_reply)
        self.build_quick_chat()
        self.build_analysis_menu(self.menu.addMenu("وضع تحليل اللقطات"))
        self.last_reply = ""
        self.reply_action = self.menu.addAction("آخر رد من جارفس", self.open_last_reply)
        self.reply_action.setEnabled(False)
        self.menu.addAction("جرّب صوت جارفس", self.voice.preview_voice)
        self.menu.addSeparator()
        local = self.menu.addMenu("ربط الموقع محليًا")
        local.addAction("انسخ مفتاح الربط", self.copy_bridge_key)
        local.addAction("ألغِ الربط المحلي", self.revoke_bridge)
        self.menu.addAction("خروج من عقل", self.quit)
        self.tray.setContextMenu(self.menu)
        self.tray.activated.connect(self.on_tray)
        self.tray.show()
        self.idle_timer = QTimer(self)
        self.idle_timer.setSingleShot(True)
        self.idle_timer.timeout.connect(self.freeze_idle_website)

    def launch(self):
        if not self.overlay.isChecked():
            self.restore()
            return
        self.update_island()
        self.show_voice_status("اضغط على الكرة للسؤال وتشغيل المايك. اسحبها لتغيير مكانها.")

    def orb_moved(self, point):
        self.settings.setValue("orbPosition", point)
        for widget in (self.quick_chat, self.voice_card):
            if widget.isVisible():
                widget.move(self.island.beside(widget))

    def relocate_orb(self, _screen):
        self.island.place(self.island.pos())
        self.orb_moved(self.island.pos())

    def update_orb_state(self, state):
        session = getattr(self, "notepad_session", None)
        if session and session.isVisible() and session.poll.isActive():
            state = "tool"
        elif session and session.isVisible() and session.run_button.isEnabled():
            state = "approval"
        elif self.quick_frame is not None:
            state = "approval"
        elif self.control and self.control.isVisible():
            if self.control.pending:
                state = "approval"
            elif self.control.busy:
                state = self.control.phase
        self.island.set_state(state)

    def open_control(self):
        if self.voice.busy or self.quick_capturing:
            self.show_voice_status("انتظر حتى ينتهي الطلب الحالي.")
            return
        editor = getattr(self, "notepad_session", None)
        if editor and editor.isVisible():
            editor.raise_()
            return
        self.quick_chat.reject()
        self.voice_card.hide()
        if self.control is None:
            self.control = ControlSession(self)
        if not self.control.isVisible():
            self.control.move(self.island.beside(self.control))
        self.control.start()

    def copy_bridge_key(self):
        prompt = ("يسمح المفتاح لموقع عقل على هذا الكمبيوتر بفتح المجلدات المحددة وطلب لقطة شاشة. "
                  "الصق المفتاح في خدمات الجهاز داخل موقع عقل. تقدر تلغي الربط من هذه القائمة.")
        if QMessageBox.question(self, "ربط الموقع محليًا", prompt) != QMessageBox.Yes:
            return
        if self.bridge is None:
            try:
                port = int(os.environ.get("AQL_LOCAL_BRIDGE_PORT", "8765"))
                if not 1 <= port <= 65535:
                    raise ValueError("Invalid port")
                self.bridge = LocalBridge(port, SITE_ORIGIN, self.bridge_request.emit)
                self.bridge.start()
            except (ValueError, OSError):
                self.bridge = None
                self.show_voice_status("تعذّر تشغيل الربط المحلي. تحقق من المنفذ.")
                return
        QApplication.clipboard().setText(self.bridge.new_key())
        self.show_voice_status("تم نسخ مفتاح الربط المحلي.")

    def revoke_bridge(self):
        if self.bridge:
            self.bridge.key = ""
        self.show_voice_status("تم إلغاء الربط المحلي.")

    def run_bridge_action(self, key, action, result):
        if not result.set_running_or_notify_cancel():
            return
        if self.exiting or self.bridge is None or not self.bridge.authorized(key):
            result.set_result({"error": "invalid_key"})
            return
        name, folder = action
        try:
            if name == "open_folder":
                places = {
                    "desktop": QStandardPaths.DesktopLocation,
                    "documents": QStandardPaths.DocumentsLocation,
                    "downloads": QStandardPaths.DownloadLocation,
                }
                location = QStandardPaths.writableLocation(places[folder])
                opened = bool(location and Path(location).is_dir()
                              and QDesktopServices.openUrl(QUrl.fromLocalFile(location)))
                result.set_result({"ok": True} if opened else {"error": "folder_unavailable"})
            elif name == "screenshot":
                screen = QApplication.screenAt(QCursor.pos()) or QApplication.primaryScreen()
                frame = screen.grabWindow(0) if screen else None
                image = encode_frame(frame, 1280) if frame is not None and not frame.isNull() else None
                result.set_result({"ok": True, "image": "data:image/jpeg;base64," + image}
                                  if image else {"error": "capture_failed"})
            else:
                result.set_result({"error": "unsupported_action"})
        except (KeyError, OSError, RuntimeError):
            result.set_result({"error": "action_failed"})

    def freeze_idle_website(self):
        page = self.web.page()
        if (not self.isVisible() or self.isMinimized()) and page.recommendedState() != QWebEnginePage.LifecycleState.Active:
            page.setLifecycleState(QWebEnginePage.LifecycleState.Frozen)

    def showEvent(self, event):
        super().showEvent(event)
        if hasattr(self, "idle_timer"):
            self.idle_timer.stop()
            self.web.page().setLifecycleState(QWebEnginePage.LifecycleState.Active)

    def hideEvent(self, event):
        super().hideEvent(event)
        if hasattr(self, "idle_timer") and not self.exiting:
            self.idle_timer.start(10000)

    def build_analysis_menu(self, menu):
        group = QActionGroup(menu)
        group.setExclusive(True)
        for mode, (title, _) in ANALYSIS_MODES.items():
            action = menu.addAction(title)
            action.setCheckable(True)
            group.addAction(action)
            action.setChecked(self.analysis_mode == mode)
            action.triggered.connect(lambda _checked, choice=mode: self.set_analysis_mode(choice))

    def set_analysis_mode(self, mode):
        if self.control and self.control.isVisible() and self.analysis_mode != mode:
            self.control.reject()
        self.analysis_mode = mode
        self.settings.setValue("analysisMode", mode)
        title, detail = ANALYSIS_MODES[mode]
        self.quick_mode.setText(title)
        self.quick_mode.setToolTip(detail)
        self.quick_privacy.setText(detail)

    def get_cloud_token(self, callback):
        if not self.site_started:
            self.load_site()
        if self.load_timer.isActive():
            def loaded(ok):
                self.web.loadFinished.disconnect(loaded)
                if not self.exiting:
                    if ok:
                        self.get_cloud_token(callback)
                    else:
                        callback("")
            self.web.loadFinished.connect(loaded)
            return
        url = self.web.url()
        if (url.scheme(), url.host(), url.port(443)) != (SITE.scheme(), SITE.host(), SITE.port(443)):
            callback("")
            return
        page = self.web.page()
        page.setLifecycleState(QWebEnginePage.LifecycleState.Active)

        def received(token):
            if self.exiting:
                return
            callback(token if isinstance(token, str) else "")
            if not self.isVisible() or self.isMinimized():
                self.idle_timer.start(10000)

        # Isolated JS world. The token is passed only to the authenticated AQL API.
        page.runJavaScript(READ_AQL_SESSION.replace('__AQL_ORIGIN__', json.dumps(SITE_ORIGIN)), 1, received)

    def build_quick_chat(self):
        self.quick_frame = None
        self.voice_preview = False
        self.speak_quick_reply = False
        self.quick_capturing = False
        self.quick_waiting = False
        self.quick_product_waiting = False
        self.quick_product_query = ''
        self.quick_chat = QDialog(None, Qt.Tool | Qt.WindowStaysOnTopHint | Qt.FramelessWindowHint)
        self.quick_chat.setWindowTitle("اسأل جارفس")
        self.quick_chat.setFixedWidth(396)
        self.quick_chat.setLayoutDirection(Qt.RightToLeft)
        self.quick_chat.setStyleSheet(
            "QDialog { background: #161419; border: 1px solid #69403c; }"
            "QWidget { font: 14px 'Segoe UI'; color: #fff4ef; }"
            "QLabel { color: #cbc1c0; font-size: 13px; }"
            "QLineEdit, QTextEdit { background: #211e25; border: 1px solid #49414a;"
            " border-radius: 9px; padding: 10px; selection-background-color: #85382b; }"
            "QLineEdit:focus { border-color: #ff8b6d; }"
            "QPushButton { background: #312a32; padding: 7px 10px; border-radius: 7px; }"
            "QPushButton:hover { background: #503638; } QPushButton:disabled { color: #ada2aa; }"
            "QPushButton#send { background: #ff8669; color: #20100c; font-weight: bold; }"
            "QPushButton#send:disabled { background: #754335; color: #ffe3d8; }"
            "QPushButton#mic { background: #452725; color: #ffb5a3; }"
            "QPushButton#close { background: transparent; font-size: 20px; padding: 0 6px; }"
        )
        layout = QVBoxLayout(self.quick_chat)
        layout.setContentsMargins(16, 14, 16, 16)
        layout.setSpacing(10)
        header = QHBoxLayout()
        title = QLabel("عقل   /   جارفس")
        title.setStyleSheet("font: bold 16px 'Segoe UI'; color: #fff4ed;")
        header.addWidget(title)
        header.addStretch()
        self.quick_mic = QPushButton("شغّل المايك")
        self.quick_mic.setObjectName("mic")
        self.quick_mic.setAutoDefault(False)
        self.quick_mic.clicked.connect(self.toggle_quick_mic)
        header.addWidget(self.quick_mic)
        close = QPushButton("×")
        close.setAccessibleName("إغلاق")
        close.setObjectName("close")
        close.setAutoDefault(False)
        close.clicked.connect(self.quick_chat.reject)
        header.addWidget(close)
        layout.addLayout(header)
        live = QPushButton("جلسة تحكم  ·  اختر نافذة ووجّه عقل")
        live.setAutoDefault(False)
        live.clicked.connect(self.open_control)
        layout.addWidget(live)
        self.quick_listening = QLabel("شغّل المايك ثم قل «يا جارفس» أو اكتب طلبك.")
        self.quick_listening.setTextFormat(Qt.PlainText)
        self.quick_listening.setWordWrap(True)
        layout.addWidget(self.quick_listening)
        self.quick_input = QLineEdit()
        self.quick_input.setPlaceholderText("اكتب سؤالك أو الصق صورة…")
        self.quick_input.installEventFilter(self)
        self.quick_input.setMaxLength(2000)
        self.quick_input.returnPressed.connect(self.send_quick_request)
        layout.addWidget(self.quick_input)

        self.quick_preview = QLabel()
        self.quick_preview.setAlignment(Qt.AlignCenter)
        self.quick_preview.hide()
        layout.addWidget(self.quick_preview)
        self.quick_privacy = QLabel(ANALYSIS_MODES[self.analysis_mode][1])
        self.quick_privacy.setWordWrap(True)
        layout.addWidget(self.quick_privacy)
        self.quick_status = QLabel()
        self.quick_status.setWordWrap(True)
        self.quick_status.setTextFormat(Qt.PlainText)
        layout.addWidget(self.quick_status)
        self.quick_reply = QTextEdit()
        self.quick_reply.setReadOnly(True)
        self.quick_reply.setFixedHeight(134)
        self.quick_reply.hide()
        layout.addWidget(self.quick_reply)
        self.quick_store = QPushButton("افتح نتائج الشراء")
        self.quick_store.setAutoDefault(False)
        self.quick_store.clicked.connect(lambda: self.open_store_results(self.quick_product_query))
        self.quick_store.hide()
        layout.addWidget(self.quick_store)

        controls = QHBoxLayout()
        self.quick_capture_button = QPushButton("لقطة شاشة")
        self.quick_capture_button.setAutoDefault(False)
        self.quick_capture_button.clicked.connect(self.choose_capture_screen)
        controls.addWidget(self.quick_capture_button)
        self.quick_remove = QPushButton("إزالة اللقطة")
        self.quick_remove.setAutoDefault(False)
        self.quick_remove.clicked.connect(self.clear_quick_frame)
        self.quick_remove.hide()
        controls.addWidget(self.quick_remove)
        self.quick_crop = QPushButton("قص الصورة")
        self.quick_crop.setAutoDefault(False)
        self.quick_crop.clicked.connect(self.crop_quick_image)
        self.quick_crop.hide()
        controls.addWidget(self.quick_crop)
        controls.addStretch()
        self.quick_send = QPushButton("إرسال")
        self.quick_send.setObjectName("send")
        self.quick_send.setAutoDefault(False)
        self.quick_send.clicked.connect(lambda: self.send_quick_request())
        controls.addWidget(self.quick_send)
        layout.addLayout(controls)
        self.quick_mode = QPushButton(ANALYSIS_MODES[self.analysis_mode][0])
        self.quick_mode.setAutoDefault(False)
        self.quick_mode.setToolTip(ANALYSIS_MODES[self.analysis_mode][1])
        self.quick_mode.clicked.connect(self.open_analysis_menu)
        footer = QHBoxLayout()
        footer.addWidget(self.quick_mode)
        product = QPushButton("ابحث عن منتج")
        product.setAutoDefault(False)
        product.clicked.connect(self.open_product_search)
        footer.addWidget(product)
        main = QPushButton("افتح عقل")
        main.setAutoDefault(False)
        main.clicked.connect(self.restore)
        footer.addWidget(main)
        layout.addLayout(footer)
        self.quick_chat.installEventFilter(self)
        self.quick_chat.finished.connect(lambda _: self.clear_quick_frame())
        self.voice.typed_answered.connect(self.show_quick_reply)

    def eventFilter(self, watched, event):
        if watched is getattr(self, "quick_chat", None) and event.type() == QEvent.Resize:
            self.quick_chat.move(self.island.beside(self.quick_chat))
        if (watched is getattr(self, "quick_input", None) and event.type() == QEvent.Type.KeyPress
                and event.matches(QKeySequence.StandardKey.Paste) and not self.quick_waiting):
            image = QApplication.clipboard().image()
            if not image.isNull():
                self.preview_quick_frame(QPixmap.fromImage(image), "الصورة جاهزة. اكتب سؤالك واضغط إرسال.")
                return True
        return super().eventFilter(watched, event)

    def open_product_search(self):
        if self.quick_waiting:
            return
        query = self.quick_input.text().strip()
        if self.quick_frame is not None:
            self.send_quick_request(product=True)
            return
        if not query:
            self.quick_status.setText("اكتب اسم المنتج أو موديله أولًا. إذا عندك صورة، اسأل جارفس عن الاسم.")
            return
        self.open_store_results(query)

    def open_store_results(self, query):
        if not query:
            return
        url = "https://www.google.com/search?" + urlencode({"tbm": "shop", "q": query})
        if not QDesktopServices.openUrl(QUrl(url)):
            self.quick_status.setText("تعذّر فتح المتصفح.")

    def open_analysis_menu(self):
        menu = QMenu(self.quick_chat)
        self.build_analysis_menu(menu)
        menu.exec(self.quick_mode.mapToGlobal(self.quick_mode.rect().bottomLeft()))

    def crop_quick_image(self):
        if self.quick_frame is None:
            return
        result = crop_frame(self.quick_frame, self.quick_chat)
        if result is not None and not result.isNull():
            self.preview_quick_frame(result, "تم القص. أرسل الجزء المحدد مع سؤالك.")

    def preview_quick_frame(self, frame, status):
        self.quick_frame = frame
        self.voice.update_activity()
        self.quick_preview.setPixmap(frame.scaled(300, 135, Qt.KeepAspectRatio, Qt.SmoothTransformation))
        self.quick_preview.show()
        self.quick_remove.show()
        self.quick_crop.show()
        self.quick_privacy.show()
        self.quick_status.setText(status)
        self.quick_chat.adjustSize()

    def show_quick_chat(self):
        self.voice_card.hide()
        self.quick_chat.adjustSize()
        self.quick_chat.move(self.island.beside(self.quick_chat))
        self.quick_chat.show()
        self.quick_chat.raise_()
        self.quick_chat.activateWindow()
        self.quick_input.setFocus()

    def toggle_quick_mic(self):
        if not self.voice_toggle.isChecked() and not self.quick_frame and not self.quick_input.text():
            self.quick_chat.reject()
        self.voice_toggle.toggle()

    def toggle_quick_chat(self):
        if self.control and self.control.isVisible():
            self.control.showNormal()
            self.control.raise_()
            self.control.activateWindow()
            return
        if self.quick_chat.isVisible():
            self.quick_chat.reject()
        else:
            self.show_quick_chat()

    def clear_quick_frame(self):
        self.quick_frame = None
        self.voice_preview = False
        self.voice.update_activity()
        self.quick_preview.clear()
        self.quick_preview.hide()
        self.quick_remove.hide()
        self.quick_crop.hide()
        if not self.quick_waiting:
            self.quick_status.clear()
        self.quick_chat.adjustSize()

    def choose_capture_screen(self):
        screens = QApplication.screens()
        if len(screens) == 1:
            self.capture_quick_frame(screens[0])
            return
        menu = QMenu(self.quick_chat)
        menu.setTitle("اختر الشاشة")
        choices = {}
        for index, screen in enumerate(screens, 1):
            size = screen.size()
            label = f"الشاشة {index} · {screen.name()} · {size.width()} × {size.height()}"
            if screen is self.quick_chat.screen():
                label += " (شاشة جارفس)"
            choices[menu.addAction(label)] = screen
        position = self.quick_capture_button.mapToGlobal(self.quick_capture_button.rect().bottomLeft())
        selected = menu.exec(position)
        if selected is not None:
            self.capture_quick_frame(choices[selected])

    def preview_voice_screen(self, request):
        if self.quick_capturing or self.quick_frame is not None or self.quick_input.text().strip():
            self.show_voice_status("عندك طلب مفتوح. أرسله أو امسحه قبل أخذ لقطة جديدة.")
            return False
        self.voice_preview = True
        self.quick_input.setText(request)
        self.capture_quick_frame(QApplication.screenAt(QCursor.pos()) or QApplication.primaryScreen())
        return True

    def capture_quick_frame(self, screen):
        self.quick_capturing = True
        self.quick_chat.hide()
        self.island.hide()
        self.voice_card.hide()
        QTimer.singleShot(220, lambda: self.finish_quick_capture(screen))

    def finish_quick_capture(self, screen):
        if self.exiting or not self.quick_capturing:
            return
        self.quick_capturing = False
        if screen not in QApplication.screens():
            screen = QApplication.primaryScreen()
        frame = screen.grabWindow(0)
        if frame.isNull():
            self.clear_quick_frame()
            self.quick_status.setText("تعذّر أخذ لقطة للشاشة.")
        else:
            self.preview_quick_frame(frame, "راجع اللقطة وقصّ أي معلومات خاصة قبل الإرسال.")
        self.update_island()
        self.show_quick_chat()

    def send_quick_request(self, *, product=False):
        text = self.quick_input.text().strip()
        if self.quick_waiting or (not text and self.quick_frame is None):
            return
        if self.voice.busy:
            self.quick_status.setText("جارفس يرد على طلب آخر. أرسل بعد ما يخلص.")
            return
        if not product and self.quick_frame is None and self.offer_notepad_request(text):
            self.quick_input.clear()
            self.quick_status.setText("راجع نافذة التحكم المرئي وأكّد الكتابة.")
            return
        if self.quick_frame is not None and re.search(
            r"[اأ]بحث|دور لي|[اأ]شتري|شراء|سعر|رابط|\b(?:buy|shop|price|find)\b", text, re.I
        ):
            product = True
        self.quick_product_query = ""
        self.quick_store.hide()
        prompt = text or "صف ما يظهر على الشاشة."
        if product:
            prompt = ("حدّد المنتج الظاهر إن أمكن. ابدأ بسطر SEARCH_QUERY: ثم الاسم والموديل بكلمات البحث. "
                      "إذا تعذّر التحديد اكتب SEARCH_QUERY: UNKNOWN. بعدها اشرح بجملة قصيرة. "
                      "لا تختلق اسمًا أو سعرًا.")
            if text:
                prompt += "\nتفاصيل المستخدم: " + text
        if not self.voice.ask(prompt, frame=self.quick_frame, typed=True):
            self.quick_status.setText("تعذّر تجهيز الطلب. جرّب مرة ثانية.")
            return
        self.quick_waiting = True
        self.speak_quick_reply = self.voice_preview
        self.quick_product_waiting = product
        self.quick_send.setEnabled(False)
        self.quick_capture_button.setEnabled(False)
        self.quick_input.clear()
        self.clear_quick_frame()
        self.quick_status.setText("جارٍ تجهيز الرد…")
        self.quick_reply.hide()
        self.quick_chat.adjustSize()

    def show_quick_reply(self, text):
        self.quick_waiting = False
        product, self.quick_product_waiting = self.quick_product_waiting, False
        if product and text.upper().startswith("SEARCH_QUERY:"):
            first, _, reply = text.partition("\n")
            query = first.split(":", 1)[1].strip()
            if 0 < len(query) <= 120 and query.upper() != "UNKNOWN" and "://" not in query:
                if not self.quick_input.text().strip():
                    self.quick_input.setText(query)
                self.quick_product_query = query
                self.quick_store.show()
                text = reply.strip() or query
            else:
                text = reply.strip() or "ما قدرت أحدد اسم المنتج من الصورة."
        self.quick_send.setEnabled(True)
        self.quick_capture_button.setEnabled(True)
        self.quick_reply.setPlainText(text)
        self.quick_reply.show()
        self.quick_status.clear()
        self.quick_chat.adjustSize()
        if self.speak_quick_reply and self.voice.enabled:
            self.voice.reply(text)
        elif not self.quick_chat.isVisible():
            self.show_voice_status(text)
        self.speak_quick_reply = False

    def open_notepad_preview(self, draft=""):
        if self.control and self.control.isVisible():
            self.control.reject()
        current = getattr(self, "notepad_session", None)
        if current and current.isVisible():
            current.raise_()
            current.activateWindow()
            return
        if current:
            current.deleteLater()
        self.notepad_session = NotepadSession(self, draft)
        self.notepad_session.finished.connect(lambda _: self.voice.update_activity())
        self.notepad_session.activity_changed.connect(self.voice.update_activity)
        self.notepad_session.show()
        self.notepad_session.raise_()
        self.notepad_session.activateWindow()
        self.voice.update_activity()

    def offer_notepad_request(self, request):
        draft = notepad_draft(request)
        if not draft:
            return False
        self.open_notepad_preview(draft)
        return True

    def install_voice_guidance(self):
        script = QWebEngineScript()
        script.setName("AQL desktop microphone guidance")
        script.setInjectionPoint(QWebEngineScript.InjectionPoint.DocumentCreation)
        script.setWorldId(QWebEngineScript.ScriptWorldId.ApplicationWorld)
        script.setRunsOnSubFrames(False)
        script.setSourceCode("""
            if (location.origin === __ORIGIN__) {
                window.addEventListener('click', event => {
                    const button = event.target instanceof Element &&
                        event.target.closest('.voice-presence .voice-main-toggle');
                    if (!button) return;
                    event.preventDefault();
                    event.stopImmediatePropagation();
                    let notice = button.parentElement.querySelector('[data-aql-desktop-mic]');
                    if (!notice) {
                        notice = document.createElement('p');
                        notice.dataset.aqlDesktopMic = 'true';
                        notice.setAttribute('role', 'status');
                        button.after(notice);
                    }
                    notice.textContent = 'استخدم زر «شغّل المايك» أعلى نافذة عقل، ثم قل «يا جارفس».';
                }, true);
            }
        """.replace("__ORIGIN__", json.dumps(SITE_ORIGIN)))
        self.web.page().scripts().insert(script)

    def build_web_shell(self):
        shell = QWidget(self)
        shell.setStyleSheet(
            "QWidget { background: #151522; color: #f1edf9; font: 14px 'Segoe UI'; }"
            " QPushButton { background: #28243b; border: 1px solid #51476c; border-radius: 8px;"
            " padding: 6px 12px; } QPushButton:hover { background: #393152; }"
            " QProgressBar { background: #252339; border: 0; border-radius: 3px; }"
            " QProgressBar::chunk { background: #a8ebd8; border-radius: 3px; }"
        )
        layout = QVBoxLayout(shell)
        layout.setContentsMargins(0, 0, 0, 0)
        layout.setSpacing(0)
        toolbar = QHBoxLayout()
        toolbar.setContentsMargins(12, 8, 12, 8)
        orb_mode = QPushButton("وضع الكرة العائمة")
        orb_mode.clicked.connect(self.enter_orb_mode)
        toolbar.addWidget(orb_mode)
        toolbar.addStretch()
        self.mic_meter = QProgressBar()
        self.mic_meter.setAccessibleName("مستوى المايك")
        self.mic_meter.setRange(0, 100)
        self.mic_meter.setValue(0)
        self.mic_meter.setTextVisible(False)
        self.mic_meter.setFixedSize(66, 6)
        self.mic_meter.hide()
        self.mic_label = QLabel("المايك متوقف")
        self.mic_button = QPushButton("شغّل المايك")
        control = QPushButton("التحكم المرئي")
        control.clicked.connect(self.open_control)
        toolbar.addWidget(control)
        for item in (self.mic_meter, self.mic_label, self.mic_button):
            toolbar.addWidget(item)
        layout.addLayout(toolbar)

        self.pages = QStackedWidget()
        self.pages.addWidget(self.web)
        waiting = QWidget()
        center = QVBoxLayout(waiting)
        center.setAlignment(Qt.AlignCenter)
        self.web_status = QLabel()
        self.web_status.setAlignment(Qt.AlignCenter)
        self.web_status.setWordWrap(True)
        self.web_status.setMaximumWidth(420)
        center.addWidget(self.web_status)
        self.retry_button = QPushButton("أعد تحميل الموقع")
        self.retry_button.clicked.connect(self.retry_site)
        center.addWidget(self.retry_button)
        browser = QPushButton("افتح في المتصفح")
        browser.clicked.connect(lambda: QDesktopServices.openUrl(SITE))
        center.addWidget(browser)
        self.pages.addWidget(waiting)
        layout.addWidget(self.pages, 1)
        self.setCentralWidget(shell)

        self.load_timer = QTimer(self)
        self.load_timer.setSingleShot(True)
        self.load_timer.timeout.connect(self.website_timed_out)
        self.web.loadFinished.connect(self.website_loaded)
        self.web.renderProcessTerminated.connect(self.renderer_terminated)

    def retry_site(self):
        self.renderer_retries = 0
        self.load_site()

    def renderer_terminated(self, _status, _exit_code):
        self.website_problem("توقفت صفحة عقل عن العرض.")
        if self.renderer_retries == 0:
            self.renderer_retries += 1
            QTimer.singleShot(0, self.load_site)

    def load_site(self):
        self.site_started = True
        self.web_status.setText("يفتح موقع عقل…")
        self.pages.setCurrentIndex(1)
        self.retry_button.setEnabled(False)
        self.load_timer.start(25000)
        self.web.load(SITE)

    def website_loaded(self, ok):
        self.load_timer.stop()
        self.retry_button.setEnabled(True)
        if ok:
            self.pages.setCurrentIndex(0)
        else:
            self.website_problem("تعذر تحميل موقع عقل. تأكد من اتصال الإنترنت وحاول مرة ثانية.")

    def website_timed_out(self):
        self.website_problem("تحميل موقع عقل أخذ وقتًا أطول من المعتاد.")

    def website_problem(self, text):
        self.load_timer.stop()
        self.web_status.setText(text)
        self.retry_button.setEnabled(True)
        self.pages.setCurrentIndex(1)

    def toggle_microphone(self, enabled):
        self.mic_button.setText("وقّف المايك" if enabled else "شغّل المايك")
        self.quick_mic.setText(self.mic_button.text())
        self.mic_meter.setVisible(enabled)
        self.voice.enable(enabled)

    def update_microphone_label(self, text):
        self.mic_label.setText(text[:64])
        self.mic_label.setToolTip(text)
        self.quick_listening.setText(text)

    def save_last_reply(self, answer):
        self.last_reply = answer
        self.reply_action.setEnabled(True)

    def open_last_reply(self):
        dialog = QDialog(self)
        dialog.setWindowFlag(Qt.WindowStaysOnTopHint)
        dialog.setWindowTitle("آخر رد من جارفس")
        dialog.resize(520, 300)
        layout = QVBoxLayout(dialog)
        reply = QTextEdit(dialog)
        reply.setReadOnly(True)
        reply.setPlainText(self.last_reply)
        layout.addWidget(reply)
        dialog.exec()

    def clear_voice_toggle(self):
        self.voice_toggle.blockSignals(True)
        self.voice_toggle.setChecked(False)
        self.voice_toggle.blockSignals(False)
        self.mic_button.setText("شغّل المايك")
        self.quick_mic.setText(self.mic_button.text())
        self.mic_meter.hide()
        self.speak_quick_reply = False

    def show_voice_status(self, text):
        if self.exiting:
            return
        self.tray.setToolTip(text[:120])
        if self.quick_chat.isVisible():
            self.quick_listening.setText(text if len(text) <= 120 else text[:119] + "…")
            self.quick_chat.adjustSize()
            return
        screen = self.island.screen() if self.island.isVisible() else self.screen()
        area = screen.availableGeometry()
        width = min(360, area.width() - 32)
        message = text if len(text) <= 480 else text[:477] + "…"
        self.voice_card.setText("جارفس  ·  " + message)
        self.voice_card.setFixedWidth(width)
        self.voice_card.setFixedHeight(max(44, self.voice_card.heightForWidth(width)))
        if self.island.isVisible():
            self.voice_card.move(self.island.beside(self.voice_card))
        else:
            self.voice_card.move(area.x() + (area.width() - width) // 2, area.top() + 12)
        self.voice_card.show()
        self.voice_card_timer.start(6000 if len(text) < 45 else 14000)

    def on_tray(self, reason):
        if reason == QSystemTrayIcon.Trigger:
            self.restore()

    def set_overlay(self, enabled):
        self.settings.setValue("showIsland", enabled)
        if not enabled and not self.tray.isSystemTrayAvailable():
            self.restore()
        self.update_island()

    def enter_orb_mode(self):
        self.overlay.setChecked(True)
        self.hide()
        self.update_island()

    def update_island(self):
        if self.exiting or self.quick_capturing or not self.overlay.isChecked() or (self.isVisible() and not self.isMinimized()):
            self.island.hide()
            return
        self.island.place(self.island.pos())
        self.island.show()

    def changeEvent(self, event):
        super().changeEvent(event)
        if hasattr(self, "idle_timer") and event.type() == event.Type.WindowStateChange:
            if self.isMinimized():
                self.idle_timer.start(10000)
            elif self.isVisible():
                self.idle_timer.stop()
                self.web.page().setLifecycleState(QWebEnginePage.LifecycleState.Active)
        if hasattr(self, "overlay"):
            QTimer.singleShot(0, self.update_island)

    def closeEvent(self, event):
        if self.exiting:
            event.accept()
        else:
            event.ignore()
            if self.tray.isSystemTrayAvailable():
                self.hide()
            else:
                self.showMinimized()
            self.update_island()

    def restore(self):
        if self.control and self.control.isVisible():
            self.control.reject()
        self.quick_capturing = False
        self.quick_chat.reject()
        self.voice_card.hide()
        if not self.site_started:
            self.load_site()
        self.showNormal()
        self.raise_()
        self.activateWindow()
        self.update_island()

    def quit(self):
        self.exiting = True
        if self.control:
            self.control.reject()
        if self.bridge:
            self.bridge.stop()
        self.voice.enable(False)
        self.quick_chat.close()
        self.island.hide()
        self.voice_card.hide()
        self.tray.hide()
        QApplication.quit()


def main():
    app = QApplication(sys.argv)
    app.setApplicationName("AQL")
    app.setApplicationDisplayName("عقل | AQL")
    app.setQuitOnLastWindowClosed(False)
    icon = QIcon(str(Path(__file__).resolve().parent / "assets" / "aql.ico"))
    app.setWindowIcon(icon)
    profile_path = Path(QStandardPaths.writableLocation(QStandardPaths.AppLocalDataLocation))
    profile_path.mkdir(parents=True, exist_ok=True)
    instance = "AQL.Desktop." + hashlib.sha256(str(profile_path).encode()).hexdigest()[:20]
    lock = QLockFile(str(profile_path / "desktop.lock"))
    lock.setStaleLockTime(0)
    if not lock.tryLock(150):
        client = QLocalSocket()
        client.connectToServer(instance)
        if client.waitForConnected(1500):
            client.disconnectFromServer()
            return 0
        QMessageBox.warning(None, "عقل | AQL", "عقل شغّال بالفعل أو نافذته ما زالت تفتح.")
        return 1

    server = QLocalServer()
    server.setSocketOptions(QLocalServer.UserAccessOption)
    if not server.listen(instance):
        QMessageBox.warning(None, "عقل | AQL", "تعذر تجهيز نافذة عقل. جرّب تشغيله مرة ثانية.")
        return 1

    window = DesktopWindow(icon)

    def reopen():
        while server.hasPendingConnections():
            client = server.nextPendingConnection()
            client.disconnectFromServer()
            client.deleteLater()
        window.restore()

    server.newConnection.connect(reopen)
    window.launch()
    return app.exec()


if __name__ == "__main__":
    sys.exit(main())
