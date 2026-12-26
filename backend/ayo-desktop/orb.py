"""A small, composited Qt window. No web view, microphone or network in the renderer."""

from math import cos, sin, tau
from locken_theme import T
from time import monotonic

from PySide6.QtCore import QPoint, QPointF, Qt, QTimer, Signal
from PySide6.QtGui import QColor, QPainter, QPainterPath, QPen, QRadialGradient
from PySide6.QtWidgets import QApplication, QWidget


STATES = {
    "draft": "مسودة",
    "paused": "متوقف مؤقتًا",
    "muted": "المايك متوقف",
    "starting": "أشغّل المايك",
    "idle": "أنتظر نداء يا لوكين",
    "listening": "أسمعك",
    "thinking": "أجهّز الرد",
    "speaking": "لوكين يتكلّم",
    "tool": "أنفّذ طلبك",
    "scanning": "أحلّل اللقطة",
    "approval": "بانتظار موافقتك",
}
SIZE = 152


class DesktopOrb(QWidget):
    clicked = Signal()
    menu_requested = Signal(QPoint)
    moved = Signal(QPoint)

    def __init__(self):
        super().__init__(None, Qt.Tool | Qt.FramelessWindowHint |
                         Qt.WindowStaysOnTopHint | Qt.WindowDoesNotAcceptFocus)
        self.setAttribute(Qt.WA_TranslucentBackground)
        self.setAttribute(Qt.WA_ShowWithoutActivating)
        self.setFixedSize(SIZE, SIZE)
        self.setCursor(Qt.PointingHandCursor)
        self.setWindowTitle("الكرة العائمة · لوكين")
        self._press = None
        self._dragging = False
        self._hover = False
        self._level = 0
        self._peak_at = 0
        self._since = monotonic()
        self.timer = QTimer(self)
        self.timer.timeout.connect(self.update)
        self.set_state("muted")

    def set_state(self, state):
        self.state = state
        self.setAccessibleName("الكرة العائمة · " + STATES[state])
        self.setToolTip(STATES[state] + "\nاضغط للسؤال · اسحب للتحريك · زر اليمين للخيارات")
        self.timer.setInterval({"muted": 125, "idle": 83}.get(state, 33))
        self.update()

    def set_level(self, level):
        self._level = min(1, max(0, level / 100))
        self._peak_at = monotonic()
        if self.state in ("idle", "listening"):
            self.update()

    def showEvent(self, event):
        self.timer.start()

    def hideEvent(self, event):
        self.timer.stop()
        self._press = None

    def enterEvent(self, event):
        self._hover = True
        self.update()

    def leaveEvent(self, event):
        self._hover = False
        self.update()

    def place(self, point=None):
        screen = QApplication.screenAt(point + self.rect().center()) if point is not None else None
        if not screen:
            screen = QApplication.primaryScreen()
            area = screen.availableGeometry()
            point = QPoint(area.right() - SIZE - 18, area.top() + 18)
        area = screen.availableGeometry()
        self.move(max(area.left(), min(point.x(), area.right() - SIZE + 1)),
                  max(area.top(), min(point.y(), area.bottom() - SIZE + 1)))

    def beside(self, widget):
        area = self.screen().availableGeometry()
        center = self.geometry().center()
        x = min(area.right() - widget.width() - 12, center.x() - widget.width() // 2)
        y = center.y() + 70
        if y + widget.height() > area.bottom() - 12:
            y = center.y() - 70 - widget.height()
        return QPoint(max(area.left() + 12, x), max(area.top() + 12, y))

    def mousePressEvent(self, event):
        if event.button() == Qt.LeftButton:
            self._press = event.globalPosition().toPoint()
            self._origin = self.pos()
            self._dragging = False
        elif event.button() == Qt.RightButton:
            self.menu_requested.emit(event.globalPosition().toPoint())

    def mouseMoveEvent(self, event):
        if self._press is None:
            return
        delta = event.globalPosition().toPoint() - self._press
        if self._dragging or delta.manhattanLength() >= QApplication.startDragDistance():
            self._dragging = True
            self.setCursor(Qt.ClosedHandCursor)
            self.place(self._origin + delta)

    def mouseReleaseEvent(self, event):
        if event.button() == Qt.LeftButton and self._press is not None:
            self._press = None
            self.setCursor(Qt.PointingHandCursor)
            if self._dragging:
                self.moved.emit(self.pos())
            else:
                self.clicked.emit()

    def paintEvent(self, event):
        now = monotonic()
        level = self._level * max(0, 1 - (now - self._peak_at) * 2)
        painter = QPainter(self)
        try:
            self.render_orb(painter, now - self._since, level)
        finally:
            painter.end()

    def render_orb(self, p, t, level=0):
        p.setRenderHint(QPainter.Antialiasing)
        p.translate(SIZE / 2, SIZE / 2)
        p.scale(1.4, 1.4)
        state = self.state
        still = state in {"muted", "paused"}
        alert = state in {"scanning", "approval"}
        speech = state in {"listening", "speaking"}
        phase = 0 if still else t * (.95 if speech else .3)
        amplitude = T["ringAmplitude"] + (level * 3 if speech else 0)
        # Opaque centre keeps fine strokes legible over the active desktop.
        glow = QRadialGradient(0, 0, 53)
        halo = QColor(T["brass"])
        halo.setAlpha(52 if not still else 25)
        glow.setColorAt(.48, QColor(T["background"]))
        glow.setColorAt(.72, halo)
        glow.setColorAt(1, Qt.transparent)
        p.setBrush(glow)
        p.setPen(Qt.NoPen)
        p.drawEllipse(QPointF(), 53, 53)
        p.setBrush(Qt.NoBrush)
        wire = QColor(T["brass"])
        wire.setAlpha(105 if still else 210 if self._hover or speech else 172)
        p.setPen(QPen(wire, .45))
        count = T["ringCount"]
        for strand in range(count):
            shift = tau * strand / count
            path = QPainterPath()
            for i in range(121):
                a = i * tau / 120
                r = T["ringRadius"] + amplitude * sin(shift) + 2.8*cos(5*a + 2*shift + phase) + 1.3*sin(3*a - 3*shift - phase)
                point = QPointF(r*cos(a), r*sin(a))
                if i:
                    path.lineTo(point)
                else:
                    path.moveTo(point)
            p.drawPath(path)
        dot = "signal" if alert else "muted" if still else "ink" if speech else "brass"
        p.setPen(QPen(QColor(T["background"]), 1))
        p.setBrush(QColor(T[dot]) if state != "idle" else QColor(T["surface"]))
        p.drawEllipse(QPointF(32, -32), 3.4 if not still else 2.6, 3.4 if not still else 2.6)
