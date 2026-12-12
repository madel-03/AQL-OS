import { createLocalQwen } from './local-qwen.js';
import { createModelChat } from './chat-models.js';
import { setTimeout as delay } from 'node:timers/promises';

const CEREBRAS_API_KEY = process.env.CEREBRAS_API_KEY || '';
const GROQ_API_KEY = process.env.GROQ_API_KEY || '';

const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const MODEL_FALLBACKS = (process.env.GEMINI_MODELS || 'gemini-2.5-flash,gemini-2.5-flash-lite,gemini-3-flash-preview').split(',').map((model) => model.trim()).filter(Boolean);

export function parseBrainJson(text) {
  const cleaned = String(text || '').replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('No JSON in response');
  return JSON.parse(cleaned.slice(start, end + 1));
}

export const modelChat = createModelChat();
export const localQwen = createLocalQwen();
async function cerebrasChat(system, messages, tools = null, preferQwen = false) {
  return modelChat('cerebras', system, messages, tools, preferQwen);
}
async function groqChat(system, messages, tools = null, preferQwen = false) {
  return modelChat('groq', system, messages, tools, preferQwen);
}

// 🌐 3. Gemini Helper (الثالث والأخير)
export async function geminiGenerate(payload, models = MODEL_FALLBACKS, timeoutMs = 45000, signal) {
  let lastError = null;
  for (const model of models) {
    signal?.throwIfAborted();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const timeout = AbortSignal.timeout(timeoutMs);
    try {
      const response = await fetch(url, {
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
        body: JSON.stringify(payload),
      });
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 429) await delay(1200, undefined, { signal });
        throw Object.assign(new Error(`Gemini ${response.status}`), { providerStatus: response.status });
      }
      return await response.json();
    } catch (err) {
      signal?.throwIfAborted();
      lastError = err;
    }
  }
  throw lastError || new Error('All Gemini models failed');
}

export const chatProviders = [
  CEREBRAS_API_KEY && ['cerebras', cerebrasChat],
  GROQ_API_KEY && ['groq', groqChat],
].filter(Boolean);

export async function generateStructured(system, input, preferQwen = false) {
  for (const provider of [cerebrasChat, groqChat]) {
    try {
      const data = await provider(system, [{ role: 'user', content: input }], null, preferQwen);
      const text = data.choices?.[0]?.message?.content || '';
      return JSON.stringify(parseBrainJson(text));
    } catch (error) { console.warn('Research provider failed:', error.message); }
  }
  const data = await geminiGenerate({
    system_instruction: { parts: [{ text: system }] },
    contents: [{ role: 'user', parts: [{ text: input }] }],
    generationConfig: { temperature: 0.2, responseMimeType: 'application/json' },
  });
  const text = (data.candidates?.[0]?.content?.parts || []).map((part) => part.text || '').join('');
  return JSON.stringify(parseBrainJson(text));
}

export const generateActionStructured = (system, input) => generateStructured(system, input, true);
