import { once } from 'node:events';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../app.js';

async function serve(t, from) {
  const auth = { async getUser(token) {
    return { data: { user: token === 'valid' ? { id: 'test-user' } : null } };
  } };
  const server = createApp({ supabase: { auth, from } }).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api/';
  return (path, options) => fetch(base + path, options);
}

test('health, CORS, and request limits apply to the mounted API', async t => {
  const request = await serve(t);
  const origin = 'http://localhost:5173';
  const health = await request('health', { headers: { origin } });
  assert.equal(health.headers.get('access-control-allow-origin'), origin);
  assert.equal(health.headers.get('cache-control'), 'no-store');
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(health.headers.get('x-powered-by'), null);
  assert.ok(health.headers.get('x-locken-instance'));
  assert.equal((await request('health')).headers.get('x-locken-instance'), health.headers.get('x-locken-instance'));
  assert.deepEqual(await health.json(), { status: 'ok', service: 'Locken backend' });
  for (const [body, status, error] of [
    ['{', 400, 'invalid_request_body'],
    [JSON.stringify({ message: 'x'.repeat(110000) }), 413, 'request_too_large'],
  ]) {
    const res = await request('chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
    assert.equal(res.status, status);
    assert.deepEqual(await res.json(), { error });
  }
});

test('each migrated private route rejects unauthenticated requests', async t => {
  const request = await serve(t);
  const routes = {
    GET: ['commitments', 'goals', 'analysis-logs', 'chat', 'finance', 'study', 'home', 'relationships', 'wellness'],
    POST: ['commitments', 'goals', 'simulate', 'chat', 'directive', 'tts', 'agent', 'agent/confirm', 'products/search',
      'finance', 'study', 'home', 'relationships', 'wellness'],
    PATCH: ['commitments/1', 'goals/1', 'home/1'],
    DELETE: ['commitments/1', 'goals/1'],
  };
  for (const [method, paths] of Object.entries(routes)) {
    for (const path of paths) {
      const res = await request(path, { method });
      assert.equal(res.status, 401, method + ' ' + path);
      assert.deepEqual(await res.json(), { error: 'Unauthorized' });
    }
  }
  const res = await request('commitments', { headers: { Authorization: 'Bearer expired' } });
  assert.equal(res.status, 401);
});

test('commitments are scoped to the authenticated user and normalized for the client', async t => {
  const filters = [];
  const request = await serve(t, table => {
    assert.equal(table, 'commitments');
    return {
      select() { return this; },
      eq(...args) { filters.push(args); return this; },
      order() { return { data: [{ id: 42, time_slot: 'morning', hours_per_week: '1.27', flexible: true }] }; },
    };
  });
  const res = await request('commitments?user_id=other', { headers: { Authorization: 'Bearer valid' } });
  assert.equal(res.status, 200);
  assert.deepEqual(filters, [['user_id', 'test-user'], ['status', 'active']]);
  assert.deepEqual(await res.json(), {
    commitments: [{ id: 42, timeSlot: 'morning', hours_per_week: 1.3, flexible: true, goal_id: null }],
  });
});

test('invalid inputs fail before database or AI calls', async t => {
  const request = await serve(t);
  const headers = { Authorization: 'Bearer valid', 'Content-Type': 'application/json' };
  for (const path of ['chat', 'agent', 'agent/confirm', 'products/search', 'tts']) {
    const res = await request(path, { method: 'POST', headers, body: '{"message":42}' });
    assert.equal(res.status, 400, path);
  }
});
