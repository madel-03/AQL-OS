import test from 'node:test';
import assert from 'node:assert/strict';
import { executeToolCalls } from '../services/agent/agent-execution.js';
import { agentToolCatalog, runAgentTool, validateAgentTool } from '../services/agent/agent-tools.js';
import { confirmAgentAction } from '../services/agent/agent-confirmations.js';

test('executes all calls sequentially with matching responses', async () => {
  const actions = [], seen = [];
  const calls = [1, 2].map(n => ({ id: String(n), function: { name: 'write', arguments: JSON.stringify({ n }) } }));
  const results = await executeToolCalls(calls, async (name, args) => { seen.push(args.n); return `saved ${args.n}`; }, actions);
  assert.deepEqual(seen, [1, 2]);
  assert.deepEqual(results.map(r => r.call.id), ['1', '2']);
  assert.deepEqual(actions.map(a => a.status), ['completed', 'completed']);
});
test('malformed arguments never reach a write tool', async () => {
  let invoked = false;
  const results = await executeToolCalls([{ function: { name: 'write', arguments: '{broken' } }], () => { invoked = true; }, []);
  assert.equal(invoked, false);
  assert.match(results[0].result, /no operation/);
});
test('records uncertain attempts before a remote response fails', async () => {
  const actions = [];
  await executeToolCalls([{ name: 'write', args: {} }], async () => {
    assert.equal(actions[0].status, 'running');
    throw new Error('connection lost');
  }, actions);
  assert.equal(actions[0].status, 'uncertain');
  assert.equal(actions.length, 1);
});
test('tool failures are not marked completed and Gemini calls are supported', async () => {
  const actions = [];
  await executeToolCalls([{ name: 'write', args: { title: 'task' } }], async () => 'tool write failed: offline', actions);
  assert.equal(actions[0].status, 'failed');
});
test('missing required fields cannot create default database records', async () => {
  const result = await runAgentTool('user', 'add_expense', {}, { supabase: { from() { throw new Error('database touched'); } } });
  assert.match(result, /missing required argument amount/);
});

test('catalog assigns a risk and executable validation to each listed tool', () => {
  assert.equal(new Set(agentToolCatalog.map(tool => tool.name)).size, agentToolCatalog.length);
  for (const tool of agentToolCatalog) {
    assert.ok(['read', 'write'].includes(tool.risk));
    assert.ok(tool.parameters.properties);
  }
  assert.equal(validateAgentTool('web_search', { query: 'Steam' }).risk, 'read');
  assert.equal(validateAgentTool('add_home_task', { title: 'مراجعة' }).risk, 'write');
});

test('invalid types, ranges, extra arguments and wildcard writes never reach the database', async () => {
  let touched = false;
  const context = { supabase: { from() { touched = true; throw new Error('database touched'); } } };
  for (const [name, args] of [
    ['add_expense', { amount: '100' }],
    ['add_expense', { amount: -1 }],
    ['add_commitment', { title: 'study', hours_per_week: 169 }],
    ['add_home_task', { title: 'task', priority: 'unknown' }],
    ['archive_commitment', { title: '%' }],
    ['create_goal', { title: 'goal', unexpected: true }],
  ]) {
    assert.match(await runAgentTool('user', name, args, context), /no operation was performed/);
  }
  assert.equal(touched, false);
  assert.match((await runAgentTool('user', 'not_a_tool', {}, context)), /unknown tool/);
});

function confirmationFixture() {
  let now = 0;
  let row;
  const writes = [];
  const confirmations = {
    async propose(userId, tool, args) {
      row = { id: 'proposal', userId, tool, args: structuredClone(args), status: 'pending', expires_at: now + 300000 };
      return row;
    },
    async claim(userId, id) {
      if (row?.userId !== userId || row.id !== id || row.status !== 'pending' || row.expires_at <= now) return null;
      row.status = 'executing';
      return row;
    },
    async lookup(userId, id) { return row?.userId === userId && row.id === id ? row : null; },
    async finish(userId, id, status, result) { Object.assign(row, { status, result }); },
  };
  const supabase = { from(table) {
    assert.equal(table, 'goals');
    return { insert(data) {
      writes.push(data);
      return { select: () => ({ single: async () => ({ data }) }) };
    } };
  } };
  return { context: { confirmations, supabase }, writes, advance: ms => { now += ms; } };
}

test('writes only after owner confirmation using stored arguments, including concurrent retries', async () => {
  const { context, writes } = confirmationFixture();
  const actions = [];
  const args = { title: 'Practice Arabic' };
  await executeToolCalls([{ name: 'create_goal', args }], (name, input) => runAgentTool('owner', name, input, context), actions);
  assert.equal(actions[0].status, 'pending');
  const { id } = actions[0].proposal;
  args.title = 'changed';
  assert.equal((await confirmAgentAction('other', id, context)).status, 'unavailable');
  assert.deepEqual(writes, []);
  await Promise.all([confirmAgentAction('owner', id, context), confirmAgentAction('owner', id, context)]);
  assert.equal((await confirmAgentAction('owner', id, context)).status, 'completed');
  assert.deepEqual(writes, [{ user_id: 'owner', title: 'Practice Arabic' }]);
});

test('expiration and proposal storage failure both prevent writes', async () => {
  const { context, advance, writes } = confirmationFixture();
  const { proposal } = await runAgentTool('owner', 'create_goal', { title: 'Practice' }, context);
  advance(300000);
  assert.equal((await confirmAgentAction('owner', proposal.id, context)).status, 'unavailable');
  context.confirmations.propose = async () => { throw new Error('storage unavailable'); };
  assert.match(await runAgentTool('owner', 'create_goal', { title: 'Practice' }, context), /no operation was performed/);
  assert.equal(writes.length, 0);
});

test('lost downstream response leaves the approved action consumed', async () => {
  const { context } = confirmationFixture();
  const { proposal } = await runAgentTool('owner', 'create_goal', { title: 'Practice' }, context);
  let attempts = 0;
  context.supabase.from = () => { attempts++; throw new Error('Connection lost'); };
  for (let i = 0; i < 2; i++) assert.equal((await confirmAgentAction('owner', proposal.id, context)).status, 'uncertain');
  assert.equal(attempts, 1);
});
