import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import { textAnswer } from '../services/device-models.js';
import { createDesktopAnalysisRouter } from '../routes/desktop-analysis.js';

const providers = [['cerebras'], ['groq']];
const fail = status => { throw Object.assign(new Error('private provider detail'), { status }); };

test('desktop planning still prefers a usable fallback over a rate limit', async () => {
  const calls = [];
  const chat = async name => {
    calls.push(name);
    if (name === 'groq') fail(429);
    return { choices: [{ message: { content: 'ok' } }] };
  };
  const result = await textAnswer('test', [], { providers, chat });
  assert.deepEqual(result, { reply: 'ok', provider: 'cerebras' });
  assert.deepEqual(calls, ['groq', 'cerebras']);
});

test('desktop returns a retryable limit without provider details and releases the session', async t => {
  const app = express();
  app.use(express.json());
  let status = 429;
  const chat = async provider => {
    if (provider === 'groq' && !status) return { choices: [{ message: { content: 'ok' } }] };
    fail(provider === 'groq' ? status : 402);
  };
  app.use(createDesktopAnalysisRouter({
    requireAuth(req, res, next) { req.user = { id: 'fixture' }; next(); },
    textAnswer: (system, messages) => textAnswer(system, messages, { providers, chat }),
  }));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const request = () => fetch('http://127.0.0.1:' + server.address().port, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'plan', text: 'fixture' }),
  });
  const limited = await request();
  assert.equal(limited.status, 429);
  assert.deepEqual(await limited.json(), { error: 'provider_limited' });
  status = 500;
  const failed = await request();
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { error: 'no_answer' });
  status = 0;
  const resumed = await request();
  assert.equal(resumed.status, 200);
  assert.equal((await resumed.json()).reply, 'ok');
});
