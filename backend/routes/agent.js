import { Router } from 'express';
import { agentConfirmationStore, confirmAgentAction, reviewStatus } from '../services/agent/agent-confirmations.js';
import { generateStructured } from '../services/models.js';
import { runPlan } from '../services/agent/agent-plan.js';
import { readCommitmentSummary, fetchLifeData } from '../services/account-context.js';
import { CHAT_PERSONA } from '../services/prompts.js';
import { runAgent } from '../services/agent/agent-runner.js';
import { runAgentTool } from '../services/agent/agent-tools.js';

const validId = id => typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

export function createAgentRouter({ supabase, requireAuth, readCalendar, generate = generateStructured, confirmations = agentConfirmationStore(supabase) }) {
  const router = Router();

  router.post('/agent/run', requireAuth, async (req, res) => {
    const { message, lang, timeZone = 'Asia/Riyadh' } = req.body || {};
    if (typeof message !== 'string' || !message.trim() || message.length > 2000 ||
        typeof timeZone !== 'string' || timeZone.length > 80) return res.sendStatus(400);
    try { new Intl.DateTimeFormat('en', { timeZone }); } catch { return res.sendStatus(400); }
    const controller = new AbortController();
    res.on('close', () => controller.abort());
    res.set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no' });
    const emit = event => { if (!res.destroyed) res.write(JSON.stringify(event) + '\n'); };
    emit({ type: 'planning' });
    try {
      await runPlan({ userId: req.user.id, message: message.trim(), lang, timeZone, generate, emit, signal: controller.signal,
        context: { supabase, confirmations, readCalendar, lang: lang === 'en' ? 'en' : 'ar' } });
    } catch { emit({ type: 'error' }); }
    res.end();
  });

  router.route('/agent/review/:id')
    .all(requireAuth, (req, res, next) => {
      res.set('Cache-Control', 'no-store');
      if (!validId(req.params.id)) return res.sendStatus(400);
      next();
    })
    .get(async (req, res) => {
      try { res.json(await reviewStatus(req.user.id, req.params.id, confirmations)); }
      catch { res.sendStatus(503); }
    })
    .delete(async (req, res) => {
      try {
        const removed = await confirmations.cancel(req.user.id, req.params.id);
        res.status(removed ? 200 : 409).json({ status: removed ? 'cancelled' : 'unavailable' });
      } catch { res.sendStatus(503); }
    });

  router.post('/agent/confirm', requireAuth, async (req, res) => {
    const id = req.body?.id;
    if (!validId(id) ||
        Object.keys(req.body).length !== 1) return res.status(400).json({ error: 'invalid_confirmation' });
    try {
      const outcome = await confirmAgentAction(req.user.id, id, { confirmations, supabase });
      return res.status(outcome.status === 'unavailable' ? 410 : 200).json(outcome);
    } catch {
      return res.status(503).json({ error: 'confirmation_unavailable' });
    }
  });

  router.post('/agent', requireAuth, async (req, res) => {
    const body = req.body || {};
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    const lang = body.lang === 'en' ? 'en' : 'ar';

    if (!message || message.length > 4000) return res.status(400).json({ error: 'Invalid message' });
    const { list, totalHours } = await readCommitmentSummary(supabase, req.user.id);
    const life = await fetchLifeData(supabase, req.user.id);

    const system = CHAT_PERSONA + (lang === 'en' ? '\nRespond in English, address the user as "sir".' : '\nخاطب المستخدم بلقب "سيدي".')
      + `\nCurrent System Data:\n- Commitments: ${JSON.stringify(list)}\n- Total Weekly Hours: ${totalHours}h\n- Life & Finance Data: ${JSON.stringify(life)}`;
    const handleTool = (name, args) => runAgentTool(req.user.id, name, args, { supabase, confirmations, lang, readCalendar });
    const result = await runAgent({ message, lang, system, handleTool });
    return res.status(result.engine === 'emergency' ? 503 : 200).json(result);
  });

  return router;
}
