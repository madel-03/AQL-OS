"""Resolve a direct user request locally. Never treat window text as a launcher."""
import os
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path

from desktop_commands import command_key


@dataclass(frozen=True)
class Request:
    name: str
    text: str | None = None
    goal: str = ""


# Names map to process identities, never shell commands or model-supplied paths.
APPS = {
    "notepad": ("المفكرة", "المفكره", "مفكرة", "مفكره", "نوت باد", "نوتباد", "notepad"),
    "calc": ("الحاسبة", "الحاسبه", "الآلة الحاسبة", "الاله الحاسبه", "حاسبة", "calculator", "calculatorapp"),
    "mspaint": ("الرسام", "paint"),
    "winword": ("وورد", "الوورد", "مايكروسوفت وورد", "word", "microsoft word"),
    "excel": ("إكسل", "اكسل", "الاكسل", "إكسيل", "microsoft excel"),
    "powerpnt": ("بوربوينت", "باوربوينت", "باور بوينت", "powerpoint"),
    "onenote": ("ون نوت", "one note"),
    "spotify": ("سبوتيفاي", "سبوتفاي", "سبوتي فاي"),
    "vlc": ("في ال سي", "في إل سي"),
    "chrome": ("كروم", "جوجل كروم", "قوقل كروم", "google chrome"),
    "brave": ("بريف", "برايف"),
    "msedge": ("إيدج", "ايدج", "edge", "microsoft edge"),
    "firefox": ("فايرفوكس", "فاير فوكس"),
    "telegram": ("تليجرام", "تلجرام", "تيليجرام"),
    "whatsapp": ("الواتس", "واتساب", "واتس اب", "واتس"),
}
ALIASES = {command_key(n): app for app, names in APPS.items() for n in (app, *names)}
OPEN = re.compile(r"^(?:[اأإ]فتح|شغ[ّ]?ل|افتحلي|open|launch|start)\s+(?:لي\s+)?(?:(?:تطبيق|برنامج|the app)\s+)?", re.I)
THEN = re.compile(r"(?:[،,]\s*|\s+)(?:و\s*|ثم\s+|and\s+|then\s+)?(?=(?:[اأإ]?كتب(?:لي)?|type|write|اضغط|اختر|حدد|ابحث|انقر|احسب|مرر|انزل|انشئ|أنشئ|سو|سوي|افتح|click|select|press|search|calculate|scroll|create|open)\b)", re.I)
WRITE = re.compile(r"^(?:[اأإ]?كتب(?:لي)?|type|write)(?:\s+(?:فيه|فيها|لي|النص التالي))*[：:\s،,]+(.+)$", re.I | re.S)


def identity(name):
    key = command_key(name)
    return ALIASES.get(key, key)


def parse_request(text):
    opening = OPEN.match(text.strip())
    if not opening:
        return None
    parts = THEN.split(text.strip()[opening.end():], maxsplit=1)
    name = command_key(parts[0].strip(" ،,"))
    if not re.fullmatch(r"[\w +()-]{1,64}", name) or not name.strip():
        return None
    if len(parts) == 1:
        return Request(name)
    match = WRITE.fullmatch(parts[1])
    return Request(name, match[1].strip() if match else None, parts[1])


def gui_executable(path):
    # Windows PE optional header: IMAGE_SUBSYSTEM_WINDOWS_GUI.
    try:
        with path.open("rb") as source:
            if source.read(2) != b"MZ":
                return False
            source.seek(60)
            source.seek(int.from_bytes(source.read(4), "little"))
            if source.read(4) != b"PE\0\0":
                return False
            source.seek(20 + 68, 1)
            return source.read(2) == b"\x02\x00"
    except OSError:
        return False


def installed(name):
    """Only resolve local installed GUI apps by exact name, without arguments."""
    import winreg
    from PySide6.QtCore import QFileInfo
    key = identity(name)
    system = Path(os.environ['SystemRoot']) / 'System32'
    if key in ('notepad', 'calc', 'mspaint'):
        return system / (key + '.exe')
    if key == 'spotify':
        return 'spotify:'
    roots = [Path(os.environ[k]).resolve() for k in ('ProgramFiles', 'ProgramFiles(x86)') if os.environ.get(k)]
    roots.extend((Path(os.environ['LOCALAPPDATA']) / folder).resolve() for folder in ('Programs','Telegram Desktop'))
    paths = set()

    def consider(value):
        path = Path(value.strip('"'))
        if path.suffix.lower() != '.exe' or not path.is_absolute() or path.drive.startswith('\\\\'):
            return
        path = path.resolve()
        if not any(path.is_relative_to(root) for root in roots) or not path.is_file():
            return
        if re.search(r'uninstall|setup|update|installer|helper|terminal|powershell|pwsh|python|cmd$|script|shell|locken|^code$|^devenv$|password|keepass',path.stem,re.I):
            return
        if gui_executable(path):
            paths.add(path)

    if re.fullmatch(r'[a-z0-9_-]+',key):
        for view in (winreg.KEY_WOW64_64KEY,winreg.KEY_WOW64_32KEY):
            try:
                with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE,
                                    r'SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths'+'\\'+key+'.exe',
                                    0,winreg.KEY_READ | view) as reg:
                    consider(winreg.QueryValueEx(reg, '')[0])
            except OSError:
                pass
    for base in ('ProgramData','APPDATA'):
        menu = Path(os.environ[base]) / 'Microsoft/Windows/Start Menu/Programs'
        for link in menu.rglob('*.lnk'):
            if identity(link.stem) == key or command_key(link.stem)==command_key(name):
                consider(QFileInfo(str(link)).symLinkTarget())
    return next(iter(paths)) if len(paths)==1 else None


def launch(target):
    if target == 'spotify:':
        os.startfile(target)
    else:
        subprocess.Popen([str(target)], cwd=str(target.parent), shell=False)
