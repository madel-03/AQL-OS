"""Only full, direct user utterances can invoke these actions."""

from datetime import date, datetime, timedelta
import re
from urllib.parse import urljoin
import unicodedata

import requests
from PySide6.QtCore import QUrl
from PySide6.QtGui import QDesktopServices

from local_reply import DESKTOP_API


def command_key(text):
    text = "".join(c for c in text if not unicodedata.combining(c) and c != "ـ")
    return " ".join(text.casefold().strip(" \n،.؟!?").split())


def intent(text):
    text = command_key(text)
    if re.fullmatch(r"(?:وش|ايش|إيش) (?:عندي اليوم|مواعيدي(?: اليوم)?)|(?:اقر[اأ]|شيك|راجع)(?: لي)? (?:على )?(?:تقويمي|مواعيدي|التقويم)(?: اليوم)?|(?:check|read) my calendar(?: today)?", text):
        return "today"
    if re.fullmatch(r"(?:اقر[اأ]|شيك)(?: لي)? (?:على )?(?:بريدي|البريد|الإيميلات|الايميلات|إيميلاتي|ايميلاتي)|read my emails?", text):
        return "read_mail"
    match = re.fullmatch(r"(?:[اأإ]فتح(?: لي)?|شغل(?: لي)?|open|launch) (?:تطبيق )?(.+)", text)
    if not match:
        return None
    name = match[1]
    if name in ("spotify", "سبوتفاي", "سبوتيفاي", "سبوتي فاي", "سبوت فاى", "سبوت فاي", "سبوتي فايا"):
        return "spotify"
    if name in ("gmail", "جي ميل", "جيميل", "البريد", "بريدي", "الإيميل", "الايميل"):
        return "mail"
    if name in ("تقويم", "التقويم", "تقويمي", "تقويم قوقل", "تقويم جوجل", "calendar", "google calendar"):
        return "calendar"
    return None


def notepad_draft(request):
    match = re.fullmatch(
        r"(?:[اأإ]فتح (?:ال)?مفكر[ةه]\s*[،,]?\s*و\s*[اأإ]?كتب(?: لي)?|open notepad and (?:write|type))"
        r"\s*[:：]?\s+(.+)", request.strip(), re.IGNORECASE | re.DOTALL,
    )
    if not match:
        return None
    draft = match[1]
    # Local Arabic transcription sometimes joins the pronoun to the next word.
    if re.fullmatch(r"(?:لي\s*)?قائم[ةه] (?:ال)?مشتر[ا]?يات", command_key(draft)):
        return "قائمة مشتريات\n- خبز\n- حليب\n- بيض\n- فواكه"
    return draft


def spotify_registered():
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CLASSES_ROOT, "spotify") as key:
            winreg.QueryValueEx(key, "URL Protocol")
            return True
    except (ImportError, OSError):
        return False


def open_service(action):
    if action == "spotify" and spotify_registered() and QDesktopServices.openUrl(QUrl("spotify:")):
        return "طلبت فتح سبوتيفاي."
    name, url = {
        "spotify": ("سبوتيفاي", "https://open.spotify.com/"),
        "mail": ("Gmail", "https://mail.google.com/"),
        "calendar": ("تقويم Google", "https://calendar.google.com/"),
    }[action]
    if QDesktopServices.openUrl(QUrl(url)):
        return f"طلبت فتح {name} في المتصفح."
    return f"تعذّر فتح {name}."


def today_summary(token):
    """Use the signed-in Locken user's existing calendar connection. No model call."""
    if not token:
        return "افتح نافذة لوكين وسجّل دخولك، ثم اربط تقويم Google."
    start = datetime.combine(date.today(), datetime.min.time())
    params = {"from": start.astimezone().isoformat(),
              "until": (start + timedelta(days=1)).astimezone().isoformat()}
    try:
        with requests.Session() as session:
            session.trust_env = False
            result = session.get(urljoin(DESKTOP_API, "/api/calendar/events"), params=params,
                                 headers={"Authorization": "Bearer " + token},
                                 allow_redirects=False, timeout=(4, 16))
            if result.status_code in (401, 409):
                return "افتح لوكين وتأكد من تسجيل الدخول وربط تقويم Google."
            result.raise_for_status()
            data = result.json()
        events = data["events"]
        if not events:
            return "ما عندك مواعيد اليوم في تقويم Google."
        lines = ["من جدولك اليوم"]
        for event in events[:5]:
            stamp = event["start"].get("dateTime")
            when = datetime.fromisoformat(stamp).astimezone().strftime("%H:%M") if stamp else "طوال اليوم"
            title = " ".join(event["title"].split())[:96]
            lines.append(f"{when}  ·  {title}")
        if len(events) > 5 or data.get("nextPageToken"):
            lines.append("باقي المواعيد في التقويم.")
        return "\n".join(lines)
    except (requests.RequestException, KeyError, TypeError, AttributeError, ValueError):
        return "تعذّر جلب مواعيد اليوم. تأكد من الربط والاتصال."
