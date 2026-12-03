import { validateAgentTool } from './agent-tools.js';

export function agentConfirmationStore(db) {
  const table = () => db.from('agent_confirmations');
  async function checked(query) {
    const { data, error } = await query;
    if (error) throw error;
    return data;
  }
  return {
    propose: (userId, tool, args) => checked(table().insert({ user_id: userId, tool, args })
      .select('id,tool,args,expires_at').single()),
    claim: (userId, id) => checked(db.rpc('claim_agent_confirmation', { action_id: id, owner_id: userId }).maybeSingle()),
    lookup: (userId, id) => checked(table().select('status,result,expires_at').eq('id', id).eq('user_id', userId).maybeSingle()),
    finish: (userId, id, status, result) => checked(table().update({ status, result })
      .eq('id', id).eq('user_id', userId).eq('status', 'executing').select('id').single()),
  };
}

export async function confirmAgentAction(userId, id, { confirmations, supabase }) {
  const row = await confirmations.claim(userId, id);
  if (!row) {
    const previous = await confirmations.lookup(userId, id);
    if (!previous || previous.status === 'pending') return { status: 'unavailable' };
    if (previous.status === 'executing' && Date.parse(previous.expires_at) <= Date.now()) return { status: 'uncertain' };
    return { status: previous.status, result: previous.result };
  }
  const { tool, risk } = validateAgentTool(row.tool, row.args);
  let status = 'failed';
  let result = '';
  if (risk === 'write') {
    try {
      const outcome = await tool.execute(userId, row.args, { supabase });
      status = typeof outcome === 'string' ? 'completed' : outcome.status;
      result = typeof outcome === 'string' ? outcome : outcome.result;
    } catch {
      // A transport failure may happen after the database committed.
      status = 'uncertain';
    }
  }
  await confirmations.finish(userId, id, status, result);
  return { status, result };
}
