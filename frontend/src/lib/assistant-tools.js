import { requestDocument } from '../features/documents/assistant-documents.js';
import { normalizeVoice, wakeMatch } from '../features/voice/wake-listener.js';
import { companionCommand } from '../features/device/companion';
import { screenIntent } from '../features/device/screen-intent.js';
import { hasLocalDevice, localDeviceAction, localFolderIntent } from '../features/device/local-device.js';

export function requestAssistantTool(text, en, signal) {
  const local = text.trim().match(/^(?:(?:يا لوكين|hey locken)[،,]?\s+)?(?:اسأل|اسال|ask)\s+(?:ollama|[أا]و\s?ل[اأ]م[اةه])[\s:،,]+(.+)$/isu);
  if (local) {
    return companionCommand(local[1].trim(), signal, false, undefined, true).then(reply =>
      reply ?? (en ? 'Enable computer mode in Device services.' : 'فعّل «وجّه المحادثة للكمبيوتر» من خدمات الجهاز.'));
  }
  const command = normalizeVoice(wakeMatch(text, 'لوكين') ?? text);
  const folder = hasLocalDevice() && localFolderIntent(command);
  if (folder) {
    return localDeviceAction({ action: 'open_folder', folder }, signal).then(
      () => en ? 'I opened the folder on this computer.' : 'فتحت المجلد على هذا الكمبيوتر.',
      () => en ? 'Could not open the folder. Check the local connection.' : 'تعذّر فتح المجلد. تحقّق من الربط المحلي.',
    );
  }
  const visual = screenIntent(text) || screenIntent(command);
  if (visual?.action && sessionStorage.getItem('locken-companion-mode')) {
    return companionCommand(visual.action, signal, true, visual.steamView);
  }
  if (visual?.action) return en ? 'Enable computer mode in Device services first.' : 'فعّل «وجّه المحادثة للكمبيوتر» من خدمات الجهاز أولًا.';
  const capture = /^(?:(?:يا لوكين|لوكين|ممكن|لو سمحت|طيب|please|can you|could you) )*(?:صور(?:لي)?|خذ(?:لي)?|خد(?:لي)?|التقط|لقط|ارسل|اعرض|وريني|ورني|ابي|ابغي|ابغا|جيب|take|capture|send|show|get|screenshot)(?: |$)/u;
  if (visual?.standalone || (capture.test(command) && /(?:شاش[ةه]|سكرين شوت|\bscreen(?:shot)?\b)/u.test(command))) {
    if (signal?.aborted) return null;
    window.dispatchEvent(new CustomEvent('locken-screen-compose', { detail: 'خذ لقطة من شاشة الكمبيوتر' }));
    return hasLocalDevice()
      ? (en ? 'Taking a screenshot on this computer.' : 'ألتقط لقطة على هذا الكمبيوتر.')
      : (en ? 'Requesting a screenshot from your computer.' : 'أطلب لك لقطة من الكمبيوتر.');
  }
  return sessionStorage.getItem('locken-companion-mode')
    ? companionCommand(text, signal).then(reply => reply ?? requestDocument(text, en, signal))
    : requestDocument(text, en, signal);
}
