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
    lookup: (userId, id) => checked(table().select('id,tool,args,status,result,expires_at').eq('id', id).eq('user_id', userId).maybeSingle()),
    cancel: (userId, id) => checked(table().delete().eq('user_id', userId).eq('id', id)
      .eq('tool', 'agent_sequence').eq('status', 'pending').select('id').maybeSingle()),
    finish: (userId, id, status, result) => checked(table().update({ status, result })
      .eq('id', id).eq('user_id', userId).eq('status', 'executing').select('id').single()),
  };
}

// A sequence is internal to the server, never an executable model tool. Only
// the head receives an approval ID. Each subsequent change needs a fresh claim.
export async function queueChanges(userId, steps, confirmations) {
  if (!steps.length || steps.length > 6 || steps.some(({ tool, args }) => validateAgentTool(tool, args).risk !== 'write')) {
    throw new Error('Invalid sequence');
  }
  const { id, expires_at } = await confirmations.propose(userId, 'agent_sequence', { steps });
  return { id, expires_at, steps };
}

export async function reviewStatus(userId, id, confirmations) {
  const row = await confirmations.lookup(userId, id);
  if (!row || row.tool !== 'agent_sequence') return { status: 'unavailable' };
  if (row.status === 'pending') {
    if (Date.parse(row.expires_at) <= Date.now()) return { status: 'unavailable' };
    return { status: 'pending', next: { id, expires_at: row.expires_at, steps: row.args.steps } };
  }
  if (row.status === 'executing' && Date.parse(row.expires_at) <= Date.now()) return { status: 'uncertain' };
  return { status: row.status, ...JSON.parse(row.result || '{}') };
}

export async function confirmAgentAction(userId, id, { confirmations, supabase }) {
  const row = await confirmations.claim(userId, id);
  if (!row) {
    const previous = await confirmations.lookup(userId, id);
    if (!previous || previous.status === 'pending') return { status: 'unavailable' };
    if (previous.tool === 'agent_sequence') return reviewStatus(userId, id, confirmations);
    if (previous.status === 'executing' && Date.parse(previous.expires_at) <= Date.now()) return { status: 'uncertain' };
    return { status: previous.status, result: previous.result };
  }
  const sequence = row.tool === 'agent_sequence';
  const [head, ...remaining] = sequence ? row.args.steps : [row];
  const { tool, risk } = validateAgentTool(head.tool, head.args);
  let status = 'failed';
  let result = '';
  if (risk === 'write') {
    try {
      const outcome = await tool.execute(userId, head.args, { supabase });
      status = typeof outcome === 'string' ? 'completed' : outcome.status;
      result = typeof outcome === 'string' ? outcome : outcome.result;
    } catch {
      // A transport failure may happen after the database committed.
      status = 'uncertain';
    }
  }
  if (sequence) {
    const receipt = { result };
    if (status === 'completed' && remaining.length) {
      try { receipt.next = await queueChanges(userId, remaining, confirmations); }
      catch { receipt.interrupted = true; }
    }
    await confirmations.finish(userId, id, status, JSON.stringify(receipt));
    return { status, ...receipt };
  }
  await confirmations.finish(userId, id, status, result);
  return { status, result };
}
