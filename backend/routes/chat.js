async function saveTurn(db, user_id, message, reply) {
  const now = Date.now();
  const { error } = await db.from('chat_messages').insert([
    { user_id, role: 'user', content: message, created_at: new Date(now).toISOString() },
    { user_id, role: 'assistant', content: reply, created_at: new Date(now + 1).toISOString() },
  ]);
  if (error) throw new Error('Could not save conversation');
}

import { Router } from 'express';
import { memoryContext } from '../services/user-memory.js';
import { readCommitmentSummary, fetchLifeData } from '../services/account-context.js';
import { CHAT_PERSONA } from '../services/prompts.js';
import { liveWebSearch } from '../services/agent/agent-tools.js';
import { searchForUser } from '../services/product-search.js';
import { localQwen } from '../services/models.js';
import { routeChat, generateReply } from '../services/chat.js';

export function createChatRouter({ supabase, requireAuth }) {
  const router = Router();

  router.get('/chat', requireAuth, async (req, res) => {
    try {
      const { data, error } = await supabase.from('chat_messages').select('id, role, content, created_at').eq('user_id', req.user.id).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(100);
      if (error) throw error;
      res.json({ messages: (data || []).slice().reverse() });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  });

  router.post('/chat', requireAuth, async (req, res) => {
    try {
      const body = req.body || {};
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      if (!message) return res.status(400).json({ error: 'اكتب رسالتك أولاً' });

      const lang = body.lang === 'en' ? 'en' : 'ar';
      const { data: historyData } = await supabase.from('chat_messages').select('role, content').eq('user_id', req.user.id).order('created_at', { ascending: false }).limit(10);
      const history = (historyData || []).reverse();
      const previousSearch = typeof body.previousSearch === 'string' ? body.previousSearch.slice(0, 300) : '';
      const route = !localQwen && body.smartRouting === true && body.voice_mode !== true
        ? await routeChat(message.slice(0, 4000), history, body.memory, previousSearch)
        : null;
      if (route && route.intent !== 'chat' && (route.intent !== 'remember' || /^(?:please\s+)?(?:remember\b|save my\b|تذكر|احفظ|خزن|سجل تفضيل)/iu.test(message.trim()))) {
        const en = lang === 'en';
        if (route.intent === 'remember') {
          return res.json({ reply: en ? 'Save this preference to memory?' : 'أحفظ هذا التفضيل في الذاكرة؟', memorySuggestion: message.trim() });
        }
        const web = route.intent === 'web';
        const search = await searchForUser(req.user.id, route.text, lang, web).catch(() => null);
        const reply = search?.results?.length
          ? search.reply || (en ? 'Here are the search results.' : 'هذي نتائج البحث.')
          : (en ? 'I couldn’t verify any results for this request right now.' : 'ما قدرت أتحقق من نتائج لهذا الطلب حاليًا.');
        await saveTurn(supabase, req.user.id, message, reply);
        return res.json({ reply, results: search?.results || [], searchQuery: route.text, ...(!web && { productQuery: route.text }) });
      }
      const { list, totalHours } = await readCommitmentSummary(supabase, req.user.id);
      const life = await fetchLifeData(supabase, req.user.id);

       const live = localQwen || route ? null : await liveWebSearch(message, lang);
       const systemPrompt = CHAT_PERSONA + (lang === 'en' ? '\nRespond in English, address the user as "sir".' : '\nخاطب المستخدم بلقب "سيدي".')
       + `\nCurrent Case Data:\n- Commitments: ${JSON.stringify(list)}\n- Total Weekly Hours: ${totalHours}h\n- Life & Finance Summary: ${JSON.stringify(life)}`
        + (live ? `\nLIVE WEB RESULTS (اعتمد عليها إذا كانت ذات صلة واذكر المصادر بالروابط):\n${live}` : '')
        + memoryContext(body.memory)
        + (body.voice_mode === true ? '\nThis is a read-only voice conversation. No tools or external actions have been executed. Do not claim to create, modify, delete, send or run anything. For action requests, explain that the user must review them in the relevant tool. Keep the answer clear for speech.' : '');
      const result = await generateReply(systemPrompt, history, message, lang);
      if (result.error) return res.status(503).json(result);
      const { reply } = result;

      await saveTurn(supabase, req.user.id, message, reply);

      res.json(result);
    } catch (err) {
      console.error('Chat error:', err);
      res.status(500).json({ error: err.message });
    }
  });

  return router;
}
