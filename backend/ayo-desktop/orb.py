"""A small, composited Qt window. No web view, microphone or network in the renderer."""

from math import cos, pi, sin, sqrt, tau
from random import Random
from time import monotonic

from PySide6.QtCore import QPoint, QPointF, QRectF, Qt, QTimer, Signal
from PySide6.QtGui import QColor, QImage, QPainter, QPainterPath, QPen, QRadialGradient
from PySide6.QtWidgets import QApplication, QWidget


STATES = {
    "muted": "المايك متوقف",
    "starting": "أشغّل المايك",
    "idle": "أنتظر نداء يا جارفس",
    "listening": "أسمعك",
    "thinking": "أجهّز الرد",
    "speaking": "جارفس يتكلّم",
    "tool": "أنفّذ طلبك",
    "scanning": "أحلّل اللقطة",
    "approval": "بانتظار موافقتك",
}
SIZE = 152
RADIUS = 43


def glow(painter, x, y, radius, stops):
    brush = QRadialGradient(x, y, radius)
    for offset, color in stops:
        brush.setColorAt(offset, QColor(color))
    painter.setPen(Qt.NoPen)
    painter.setBrush(brush)
    painter.drawEllipse(QPointF(x, y), radius, radius)


def texture(seed, warm, foreground):
    """Project two seeded particle shells and cache their fine strands at 2x."""
    rng = Random(seed)
    image = QImage(SIZE * 2, SIZE * 2, QImage.Format_ARGB32_Premultiplied)
    image.setDevicePixelRatio(2)
    image.fill(Qt.transparent)
    p = QPainter(image)
    p.setRenderHint(QPainter.Antialiasing)
    p.translate(SIZE / 2, SIZE / 2)
    rgb = (255, 189, 76) if warm else (255, 64, 43)
    if not foreground:
        glow(p, 0, 0, 75, [
            (0, "#ff9c3911" if warm else "#ff761514"),
            (.47, "#f899400c" if warm else "#f593110c"),
            (.57, "#e3c15b0f" if warm else "#dfc42018"),
            (.59, "#55fa890e" if warm else "#60ff2717"), (1, "#00ff310e")
        ])
    nodes = []
    for i in range(1250):
        angle = rng.random() * tau
        depth = rng.random()
        r = RADIUS * sqrt(1 - depth ** 2) * rng.uniform(.90, 1.02)
        x, y = r * cos(angle), r * sin(angle)
        if i < 150:
            nodes.append(QPointF(x, y))
        p.setPen(QPen(QColor(*rgb, rng.randint(55, 195)), rng.uniform(.35, 1.15)))
        p.drawPoint(QPointF(x, y))
    # Fragmented, slightly branching paths across the surface.
    for i, node in enumerate(nodes):
        targets = sorted(nodes[i + 1:], key=lambda v: (v - node).manhattanLength())
        for end in targets[:3]:
            delta = end - node
            if delta.manhattanLength() > 21:
                break
            path = QPainterPath(node)
            for k in range(1, 5):
                path.lineTo(node + delta * (k / 5) + QPointF(rng.uniform(-1, 1), rng.uniform(-1, 1)))
            path.lineTo(end)
            p.setPen(QPen(QColor(255, 214 if warm else 130, 76, rng.randint(48, 148)), .45))
            p.drawPath(path)
        if i % 3 == 0:
            glow(p, node.x(), node.y(), 3, [(0, "#effff8c2"), (.22, "#aaff9450"), (1, "#00ff4711")])
        else:
            p.setPen(QPen(QColor(255, 211, 160, 160), .9))
            p.drawPoint(node)
    p.end()
    return image


def orbit(p, degrees, a, b, angle, color):
    p.save()
    p.rotate(degrees)
    p.setBrush(Qt.NoBrush)
    p.setPen(QPen(QColor(color), .85))
    p.drawEllipse(QPointF(), a, b)
    p.setPen(QPen(QColor("#ffebc4"), 1.35))
    p.drawArc(QRectF(-a, -b, a * 2, b * 2), round(angle * 16), 24 * 16)
    glow(p, a * cos(angle * pi / 180), -b * sin(angle * pi / 180), 5,
         [(0, "#ffffffff"), (.21, "#ffffda88"), (1, "#00ff4100")])
    p.restore()


def draw_eye(p, t):
    glow(p, 0, 0, 28, [(0, "#ff180904"), (.68, "#ff2f0a07"), (1, "#00150705")])
    p.setBrush(Qt.NoBrush)
    p.setPen(QPen(QColor("#ffb883"), 1.4))
    p.drawEllipse(QPointF(), 17, 17)
    p.translate(3 * sin(t * 2.1), 1.4 * cos(t * 3))
    glow(p, 0, 0, 13, [(0, "#ff180709"), (.54, "#ff140808"), (.6, "#ff9d4117"),
                        (.87, "#fffe9251"), (1, "#ffffe6cc")])
    p.setBrush(Qt.white)
    p.drawEllipse(QPointF(-3, -3), 2.3, 2.3)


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
        self.setWindowTitle("عقل · جارفس")
        self._layers = {}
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
        self.setAccessibleName("عقل · " + STATES[state])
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
        p.setRenderHints(QPainter.Antialiasing | QPainter.SmoothPixmapTransform)
        p.translate(SIZE / 2, SIZE / 2)
        mode = self.state
        warm = mode in ("listening", "approval")
        if warm not in self._layers:
            self._layers[warm] = texture(82, warm, False), texture(77, warm, True)
        speaking = mode == "speaking"
        energy = (.56 + .28 * sin(16 * t) + .16 * cos(27 * t)) if speaking else (
            level if mode in ("listening", "idle") else .15 + .12 * sin(t * 2.8))
        scale = 1 + .072 * energy + (.045 if self._hover else 0)
        speed = 3 if mode in ("muted", "idle") else 10
        p.save()
        p.scale(scale, scale)
        for i, layer in enumerate(self._layers[warm]):
            p.save()
            p.rotate((1 if i else -.64) * t * speed)
            if i:
                p.setOpacity(.69 + .31 * energy)
            p.drawImage(QPointF(-SIZE / 2, -SIZE / 2), layer)
            p.restore()
        glow(p, -6 + 2 * sin(t), -4 + 3 * cos(t), 22 + 12 * energy, [
            (0, "#ffffeab5"), (.07, "#ffffc582"), (.32, "#acff8936"), (1, "#00ff260a")
        ])
        for j in range(15):
            a = j * 2.4 + .22 * t
            r = 35 * sin(j * 7 + t * .35)
            glow(p, r * cos(a), r * sin(a), 1.7 + .75 * sin(3 * t + j),
                 [(0, "#fffff1d1"), (1, "#00ffb046")])
        p.restore()
        if warm or mode == "starting":
            for j in range(3):
                phase = (t * .52 + j / 3) % 1
                p.setBrush(Qt.NoBrush)
                p.setPen(QPen(QColor(255, 197, 110, round(230 * (1 - phase))), .95))
                radius = 47 + 24 * phase
                p.drawEllipse(QPointF(), radius, radius)
        if mode in ("thinking", "tool"):
            orbit(p, 24 + t * 29, 65, 23, t * 136, "#cfffaf67")
            orbit(p, 108 - t * 24, 61, 19, -t * 180, "#dbff7747")
        if mode == "scanning":
            draw_eye(p, t)
        if speaking:
            for j in range(-11, 12):
                half = 1 + (2 + 4 * energy) * (1 - abs(j) / 13) * (.5 + .5 * sin(13 * t + 1.9 * j))
                p.setPen(QPen(QColor("#ff9c80"), 1.7, Qt.SolidLine, Qt.RoundCap))
                p.drawLine(QPointF(j * 3.5, 59 - half), QPointF(j * 3.5, 59 + half))
        if mode == "muted":
            p.translate(29, 30)
            p.setBrush(QColor("#231616"))
            p.setPen(QPen(QColor("#fb866e"), 1))
            p.drawEllipse(QPointF(), 11, 11)
            p.setBrush(Qt.NoBrush)
            p.setPen(QPen(QColor("#ffe8df"), 1.3, Qt.SolidLine, Qt.RoundCap))
            p.drawRoundedRect(QRectF(-1.8, -6.2, 3.6, 7), 1.8, 1.8)
            p.drawArc(QRectF(-4, -4, 8, 8), 180 * 16, 180 * 16)
            p.drawLine(0, 4, 0, 6)
            p.drawLine(-5, -5, 5, 5)
