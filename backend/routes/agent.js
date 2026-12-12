import { Router } from 'express';
import { agentConfirmationStore, confirmAgentAction } from '../services/agent/agent-confirmations.js';
import { readCommitmentSummary, fetchLifeData } from '../services/account-context.js';
import { CHAT_PERSONA } from '../services/prompts.js';
import { runAgent } from '../services/agent/agent-runner.js';
import { runAgentTool } from '../services/agent/agent-tools.js';

export function createAgentRouter({ supabase, requireAuth }) {
  const router = Router();

  const confirmations = agentConfirmationStore(supabase);

  router.post('/agent/confirm', requireAuth, async (req, res) => {
    const id = req.body?.id;
    if (typeof id !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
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

    if (!message) return res.status(400).json({ error: 'No message' });
    const { list, totalHours } = await readCommitmentSummary(supabase, req.user.id);
    const life = await fetchLifeData(supabase, req.user.id);

    const system = CHAT_PERSONA + (lang === 'en' ? '\nRespond in English, address the user as "sir".' : '\nخاطب المستخدم بلقب "سيدي".')
      + `\nCurrent System Data:\n- Commitments: ${JSON.stringify(list)}\n- Total Weekly Hours: ${totalHours}h\n- Life & Finance Data: ${JSON.stringify(life)}`;
    const handleTool = (name, args) => runAgentTool(req.user.id, name, args, { supabase, confirmations, lang });
    const result = await runAgent({ message, lang, system, handleTool });
    return res.status(result.engine === 'emergency' ? 503 : 200).json(result);
  });

  return router;
}
