import { Router } from 'express';
import { readCommitmentSummary } from '../services/account-context.js';
import { chatProviders, parseBrainJson, geminiGenerate } from '../services/models.js';

export function createDirectiveRouter({ supabase, requireAuth }) {
  const router = Router();

  router.post('/directive', requireAuth, async (req, res) => {
    try {
      const body = req.body || {};
      const lang = body.lang === 'en' ? 'en' : 'ar';
      const { list, totalHours } = await readCommitmentSummary(supabase, req.user.id);
      const prompt = lang === 'en' ? `You are Locken, a concise mind; address the user as "sir". Build today's operational directive. Modules: ${JSON.stringify(list)}. Weekly total: ${totalHours}h. Return JSON only: {"slots":[{"time":"06:00-09:00","task":"...","tag":"deep|meeting|rest|warn"}],"closing":"one concise line"}` : `أنت "لوكين" بأسلوب هادئ وواضح، تخاطب المستخدم بلقب "سيدي". ابنِ توجيه اليوم التشغيلي بناءً على التزاماته: ${JSON.stringify(list)}. الإجمالي الأسبوعي: ${totalHours} ساعة. أرجع JSON فقط بالشكل: {"slots":[{"time":"06:00-09:00","task":"...","tag":"deep|meeting|rest|warn"}],"closing":"جملة ختامية بأسلوب هادئ وواضح"}`;

      let result = null;
      for (const [provider, chat] of chatProviders) {
        try {
          const data = await chat('Return JSON only.', [{ role: 'user', content: prompt }]);
          result = parseBrainJson(data.choices?.[0]?.message?.content);
          if (result) break;
        } catch (error) { console.warn(provider, 'directive failed:', error.message); }
      }
      // 3️⃣ Gemini
      if (!result) {
        try {
          const data = await geminiGenerate({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.8 } });
          result = parseBrainJson(data.candidates?.[0]?.content?.parts?.[0]?.text || '');
        } catch (e) {}
      }

      if (!result) {
        result = {
          slots: [{ time: '06:00-09:00', task: lang === 'en' ? 'Deep work on your top goal' : 'عمل عميق على هدفك الأهم', tag: 'deep' }, { time: '13:00-14:00', task: lang === 'en' ? 'Light meetings & admin' : 'اجتماعات وأمور خفيفة', tag: 'meeting' }, { time: '21:00+', task: lang === 'en' ? 'Screens off — recovery protocol' : 'إيقاف الشاشات — بروتوكول الاستشفاء', tag: 'warn' }],
          closing: lang === 'en' ? 'A balanced day is a weapon, sir.' : 'اليوم المتوازن سلاح يا سيدي.',
        };
      }
      res.json({ directive: result });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
