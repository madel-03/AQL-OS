import assert from 'node:assert/strict';
import test from 'node:test';
import { runAgent } from '../services/agent/agent-runner.js';

const input = { message: 'test', lang: 'en', system: 'test' };
const toolCall = { id: 'one', function: { name: 'example', arguments: '{}' } };
const call = { choices: [{ message: { tool_calls: [toolCall] } }] };

test('pending proposal stops the model loop and returns confirmation details', async () => {
  let requests = 0;
  const result = await runAgent({
    ...input, providers: [['mock', async () => { requests++; return call; }]],
    handleTool: async () => ({ status: 'pending', proposal: { id: 'proposal' }, result: 'review' }),
  });
  assert.equal(requests, 1);
  assert.equal(result.engine, 'mock');
  assert.equal(result.actions[0].proposal.id, 'proposal');
  assert.match(result.reply, /confirm/);
});

test('provider failure after an action never replays it on a fallback provider', async () => {
  let attempts = 0;
  const result = await runAgent({
    ...input, providers: [['first', async () => {
      if (attempts > 0) throw new Error('offline');
      return call;
    }], ['second', async () => call]],
    handleTool: async () => { attempts++; return 'done'; },
  });
  assert.equal(attempts, 1);
  assert.equal(result.partial, true);
  assert.equal(result.engine, 'first');
  assert.equal(result.reply, 'done');
});

test('Gemini tool responses retain the action and respect the step cap', async () => {
  const result = await runAgent({
    ...input, providers: [], handleTool: async () => 'done',
    gemini: async () => ({ candidates: [{ content: { parts: [{ functionCall: { name: 'example', args: {} } }] } }] }),
  });
  assert.equal(result.engine, 'gemini');
  assert.equal(result.actions.length, 6);
});
