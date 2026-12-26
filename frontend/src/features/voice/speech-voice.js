export function speechLanguage(text, fallback) {
  const letters = text.match(/\p{Letter}+/gu)?.join('') ?? '';
  const arabic = letters.match(/\p{Script=Arabic}/gu)?.length ?? 0;
  const latin = letters.match(/\p{Script=Latin}/gu)?.length ?? 0;
  if (arabic === latin) return fallback;
  return arabic > latin ? 'ar' : 'en';
}

export function speechVoice(lang, explicit, storage = globalThis.localStorage) {
  const prefix = lang === 'ar' ? 'ar-' : 'en-';
  if (explicit?.startsWith(prefix)) return explicit;
  try {
    const saved = storage?.getItem(`locken-voice-${lang === 'ar' ? 'ar' : 'en'}`);
    if (saved?.startsWith(prefix)) return saved;
    const legacy = storage?.getItem('locken-voice');
    // Old automatic Hamed selection moves to Zariyah; explicit new selections remain respected.
    if (legacy?.startsWith(prefix) && legacy !== 'ar-SA-HamedNeural') return legacy;
  } catch { /* optional preference */ }
  return lang === 'ar' ? 'ar-SA-ZariyahNeural' : 'en-GB-RyanNeural';
}
