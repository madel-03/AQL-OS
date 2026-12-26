export function ProcessingBadge({ en, local = false }) {
  return <span className="processing-badge" data-skip-i18n="1">
    {local ? (en ? 'Local' : 'محلي على جهازك') : (en ? 'Cloud' : 'تحليل سحابي')}
  </span>;
}

export function PrivacyDetails({ en }) {
  return <details className="privacy-details" data-skip-i18n="1">
    <summary>{en ? 'Privacy details' : 'تفاصيل الخصوصية'}</summary>
    <ProcessingBadge en={en} local />
    <p>{en ? 'Lecture notes stay in this browser. Offline discussion uses Ollama with qwen3:0.6b on this device.' : 'تبقى ملاحظات المحاضرات في هذا المتصفح. تستخدم المناقشة المحلية Ollama بنموذج qwen3:0.6b على جهازك.'}</p>
    <ProcessingBadge en={en} />
    <p>{en ? 'Depending on server settings, chat can use Groq, Gemini or Cerebras. Uploaded images and lecture files use Gemini. Groq processes extracted lecture text and recorded speech.' : 'حسب إعدادات الخادم قد تستخدم المحادثة Groq أو Gemini أو Cerebras. تُحلل الصور وملفات المحاضرات المرفوعة عبر Gemini، ويعالج Groq نص المحاضرة المستخرج والتسجيل الصوتي.'}</p>
  </details>;
}
