import { BASEER_PERSONA } from './prompts.js';
import { chatProviders, geminiGenerate, parseBrainJson } from './models.js';

export async function askBaseerBrain(evidence, lang = 'ar') {
  const langNote = lang === 'en' ? '\nIMPORTANT: Respond FULLY in English, in a calm tone, address the user as "sir". Keep the same JSON keys.' : '\nأسلوب الكلام: خاطب المستخدم بلقب "سيدي"، بأسلوب هادئ وواضح.';
  const systemPrompt = BASEER_PERSONA + langNote;
  const userMsg = JSON.stringify(evidence, null, 2);
  for (const [provider, chat] of chatProviders) {
    try {
      const data = await chat(systemPrompt, [{ role: 'user', content: userMsg }]);
      return parseBrainJson(data.choices?.[0]?.message?.content);
    } catch (error) {
      console.warn(provider, 'analysis failed:', error.message);
    }
  }

  // 3️⃣ Gemini
  try {
    const data = await geminiGenerate({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userMsg }] }],
      generationConfig: { temperature: 0.9 },
    });
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    console.log('🧠 لوكين فكر عبر Gemini');
    return parseBrainJson(text);
  } catch (err) {
    console.log('🧠 Gemini brain failed:', err.message);
  }

  throw new Error('All brains failed');
}
