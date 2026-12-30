import base64
import json
from desktop_config import voice_directory
from pathlib import Path
import re
import threading
from time import monotonic
import unicodedata

import requests
from PySide6.QtCore import QByteArray, QBuffer, QIODevice, QObject, QProcess, Qt, QTimer, Signal
from PySide6.QtTextToSpeech import QTextToSpeech
from PySide6.QtWidgets import QMessageBox

from desktop_commands import intent, open_service, today_summary
from local_reply import HYBRID, OFFLINE, desktop_answer


SCREEN = re.compile(
    r"^(?:(?:شوف|شف|حلل|اشرح|فسر|افحص|اقر[اأ]|أقر[اأ]|ترجم|صور|التقط|طالع|وش|ايش|إيش|ما).{0,80}"
    r"(?:شاش[هة]|شاشتي|لوح[هة]\s+العرض)|وش\s+(?:قدامي|مكتوب)|"
    r"(?:look at|check|read|explain|describe|translate|what's on|what is on)\b.{0,50}\bscreen\b)", re.I
)
TRANSLATION = re.compile(r"ترجم|ترجمة|translate", re.I)
READ_TEXT = re.compile(r"وش\s+مكتوب|اقر[اأ]|أقر[اأ]|\bread\b", re.I)


def encode_frame(frame, max_edge):
    data = QByteArray()
    buffer = QBuffer(data)
    buffer.open(QIODevice.WriteOnly)
    if max(frame.width(), frame.height()) > max_edge:
        frame = frame.scaled(max_edge, max_edge, Qt.KeepAspectRatio, Qt.SmoothTransformation)
    return base64.b64encode(bytes(data)).decode("ascii") if frame.save(buffer, "JPG", 88) else None


def wake_request(text):
    characters = [(index, character) for index, character in enumerate(text)
                  if not unicodedata.combining(character) and character != "ـ"]
    normalized = "".join(character for _, character in characters)
    match = re.match(r"^[\s،.!]*(?:يا+\s*|ي(?=لو)|(?:هاي|هي|hey|hi|okay|ok)\s+)"
                     r"(?:لو+\s*(?:ك(?:ي+|ا|و)?ن|ك\s+[اإ]ن|كي|قين|گين|جين|غين)|لكين|"
                     r"lo+c?k(?:e|i|a)?n|lock\s+(?:in|en)|lo\s+ken)\b[\s،:,.!?؟-]*(.*)",
                     normalized, re.IGNORECASE)
    if not match:
        return None
    start = match.start(1)
    return text[characters[start][0]:].strip() if start < len(characters) else ""


class VoiceAssistant(QObject):
    status = Signal(str)
    answered = Signal(str)
    typed_answered = Signal(str)
    request_finished = Signal(int, str)
    mic_state = Signal(str)
    mic_level = Signal(int)
    activity = Signal(str)
    stopped = Signal()

    def __init__(self, window):
        super().__init__(window)
        self.listener = QProcess(self)
        self.listener.readyReadStandardOutput.connect(self.read_transcripts)
        self.listener.finished.connect(self.on_exit)
        self.listener.errorOccurred.connect(self.on_error)
        self.speaker = QTextToSpeech("winrt", self) if "winrt" in QTextToSpeech.availableEngines() else QTextToSpeech(self)
        for locale in self.speaker.availableLocales():
            if locale.name().startswith("ar"):
                self.speaker.setLocale(locale)
                break
        self.speaker.setRate(-0.12)
        self.speaker.setPitch(-0.08)
        self.enabled = False
        self.busy = False
        self.typed_request = False
        self.request_id = 0
        self.listener_failure = None
        self.listener_stopping = False
        self.awaiting_request = False
        self.ready = False
        self.work = None
        self.tool_flash = QTimer(self)
        self.tool_flash.setSingleShot(True)
        self.tool_flash.timeout.connect(self.update_activity)
        self.ignore_before = 0
        self.speaker.stateChanged.connect(self.speech_changed)
        self.followup = QTimer(self)
        self.followup.setSingleShot(True)
        self.followup.timeout.connect(self.clear_followup)
        self.request_finished.connect(self.complete)

    def clear_followup(self):
        self.awaiting_request = False
        self.update_activity()

    def speech_changed(self, state):
        # A transcription of our own answer can arrive after speech has finished.
        self.ignore_before = monotonic() + .15
        self.update_activity()

    def update_activity(self):
        if self.tool_flash.isActive():
            state = "tool"
        elif self.busy:
            state = self.work or "thinking"
        elif self.speaker.state() == QTextToSpeech.Speaking:
            state = "speaking"
        elif not self.enabled:
            state = "muted"
        elif self.awaiting_request:
            state = "listening"
        else:
            state = "idle" if self.ready else "starting"
        self.activity.emit(state)

    def enable(self, enabled):
        self.enabled = enabled
        self.ready = False
        self.awaiting_request = False
        if not enabled:
            self.tool_flash.stop()
            if not self.typed_request:
                self.request_id += 1
                self.busy = False
            self.followup.stop()
            self.listener_stopping = self.listener.state() != QProcess.NotRunning
            self.listener.kill()
            self.speaker.stop()
            self.set_mic_state("المايك متوقف")
            self.update_activity()
            return
        root = voice_directory()
        script = Path(__file__).resolve().with_name("locken-listen.py")
        if not script.exists():
            script = script.parent.parent / script.name
        python = root / "Scripts" / "python.exe"
        if not (python.is_file() and (root / "model/model.bin").is_file() and script.is_file()):
            self.set_mic_state("الصوت المحلي يحتاج إعداد")
            self.status.emit("محرك الصوت المحلي غير مثبّت. راجع دليل إعداد الصوت.")
            self.enabled = False
            self.stopped.emit()
            self.update_activity()
            return
        self.listener_failure = None
        self.update_activity()
        self.set_mic_state("جارٍ تشغيل المايك…")
        self.listener.setProgram(str(python))
        self.listener.setArguments([str(script), str(root / "model")])
        if self.listener.state() == QProcess.NotRunning:
            self.listener.start()

    def set_mic_state(self, label):
        self.mic_level.emit(0)
        self.mic_state.emit(label)
        self.status.emit(label)

    def on_error(self, error):
        if error == QProcess.FailedToStart:
            self.set_mic_state("تعذر تشغيل محرك الصوت المحلي")
            self.enabled = False
            self.stopped.emit()
            self.update_activity()

    def on_exit(self, *_):
        was_stopping, self.listener_stopping = self.listener_stopping, False
        if not self.enabled:
            return
        # A rapid off/on toggle may still be waiting for the old worker to exit.
        if was_stopping:
            self.listener.start()
            return
        self.enabled = False
        self.clear_followup()
        self.set_mic_state(self.listener_failure or "توقّف المايك. جرّب تشغيله من جديد.")
        self.stopped.emit()

    def read_transcripts(self):
        while self.listener.canReadLine():
            try:
                event = json.loads(bytes(self.listener.readLine()))
            except (ValueError, UnicodeError):
                continue
            if not self.enabled or self.listener_stopping:
                continue
            if event.get("ready"):
                self.ready = True
                self.update_activity()
                self.set_mic_state("أستمع لنداء يا لوكين")
            if event.get("error"):
                self.listener_failure = "تعذر قراءة المايك: " + event["error"]
            if "level" in event:
                self.mic_level.emit(event["level"])
            text = event.get("text")
            if not text or event.get("started", monotonic()) < self.ignore_before:
                continue
            self.handle_phrase(text)

    def handle_phrase(self, text):
        if not self.enabled or self.busy or self.speaker.state() == QTextToSpeech.Speaking:
            return
        request = wake_request(text)
        if request is None:
            if not self.awaiting_request:
                return
            request = text
        self.awaiting_request = not request
        if request:
            self.followup.stop()
            self.ask(request)
        else:
            self.followup.start(10000)
            self.reply("سمّ، وش تحتاج؟")
        self.update_activity()

    def ask(self, request, *, frame=None, typed=False):
        if self.busy:
            return False
        self.tool_flash.stop()
        self.followup.stop()
        self.awaiting_request = False
        control = getattr(self.parent(), "control", None)
        if not typed and frame is None and control and control.isVisible():
            control.spoken(request)
            return True
        action = intent(request) if frame is None else None
        if not typed and frame is None:
            if self.parent().offer_notepad_request(request):
                return True
            if SCREEN.search(request):
                return self.parent().preview_voice_screen(request)
        image = ocr_image = None
        mode = self.parent().analysis_mode
        translate = bool(TRANSLATION.search(request))
        read_only = bool(READ_TEXT.search(request)) and not translate
        if frame is not None:
            if frame.isNull():
                self.status.emit("تعذر أخذ لقطة للشاشة.")
                return False
            image = encode_frame(frame, 1280 if mode == HYBRID else 768)
            if not image:
                self.status.emit("تعذر تجهيز لقطة الشاشة.")
                return False
            ocr_image = encode_frame(frame, 1920)

        self.busy = True
        self.typed_request = typed
        self.request_id += 1
        request_id = self.request_id
        self.work = "tool" if action else "scanning" if image else "thinking"
        self.update_activity()
        if action and action != "today":
            if action == "read_mail":
                response = "ما عندي وصول مباشر لبريدك. افتح الرسالة وقل يا لوكين اقرأ الشاشة، ثم راجع اللقطة."
            else:
                name = {"mail":"Gmail","spotify":"Spotify","calendar":"Google Calendar"}[action]
                approved = QMessageBox.question(self.parent(), "لوكين · تأكيد الفتح",
                    f"فتح {name} في التطبيق أو المتصفح؟", QMessageBox.Yes|QMessageBox.No, QMessageBox.No)
                response = open_service(action) if approved==QMessageBox.Yes else "ألغيت الفتح."
                self.tool_flash.start(480)
            # Dispatch immediately. Let the form finish updating before returning the result.
            QTimer.singleShot(0, lambda: self.complete(request_id, response))
            return True
        if not typed:
            self.status.emit("أراجع مواعيد اليوم…" if action else "لوكين يجهز الرد…")

        def run(token):
            try:
                if action == "today":
                    answer = today_summary(token) if mode == HYBRID else "قراءة تقويم Google تحتاج وضع التحليل التلقائي."
                else:
                    answer = desktop_answer(request, image, ocr_image, read_only, translate, mode=mode, token=token)
            except requests.Timeout:
                answer = "انتهت مهلة النموذج المحلي. جرّب مرة ثانية."
            except requests.ConnectionError:
                answer = "ما قدرت أتصل بمحرك التحليل المحلي. تأكد أنه شغّال على الكمبيوتر."
            except requests.HTTPError as error:
                answer = f"تعذر إكمال الطلب. المحرك المحلي رجّع خطأ {error.response.status_code}."
            except (requests.RequestException, ValueError, KeyError):
                answer = "تعذر الحصول على رد من المحرك المحلي."
            self.request_finished.emit(request_id, answer)

        started = False
        def start_worker(token=""):
            nonlocal started
            if started or request_id != self.request_id:
                return
            started = True
            threading.Thread(target=run, args=(token,), daemon=True).start()

        if mode == HYBRID and (action or not read_only):
            QTimer.singleShot(10000, start_worker)
            self.parent().get_cloud_token(start_worker)
        elif mode == HYBRID and image:
            # A read-only request stays local, even if OCR cannot recognize it.
            mode = OFFLINE
            start_worker()
        else:
            start_worker()
        return True

    def complete(self, request_id, answer):
        if request_id != self.request_id:
            return
        if self.typed_request:
            self.typed_request = False
            self.busy = False
            self.typed_answered.emit(answer)
        else:
            self.reply(answer)
        self.answered.emit(answer)
        self.update_activity()

    def preview_voice(self):
        if not self.busy:
            self.status.emit("أهلًا، معك لوكين.")
            self.speaker.say("أهلًا، معك لوكين.")

    def reply(self, text):
        self.busy = False
        if self.enabled:
            self.status.emit(text)
            speech = re.sub(r"(?m)^[#>*\-]+\s*", "", text)
            self.speaker.say(speech.replace("**", "").replace("`", ""))
