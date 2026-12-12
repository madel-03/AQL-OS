import test from 'node:test';
import assert from 'node:assert/strict';
import { readLifeData } from '../src/features/life/life-data.js';

const json = data => ({ ok: true, json: async () => data });

test('missing finance data cannot turn into a balance or break other sections', async () => {
  const result = await readLifeData({
    fetcher: async url => {
      if (url.endsWith('/finance')) return json({ entries: [] });
      if (url.endsWith('/home')) return json({ tasks: [{ status: 'done' }] });
      if (url.endsWith('/study')) return json({ sessions: [null], total_minutes: 0 });
      if (url.endsWith('/relationships')) return { ok: false };
      throw new Error('offline');
    },
  });
  assert.equal(result.finance, null);
  assert.equal(result.study, null);
  assert.equal(result.relationships, null);
  assert.equal(result.wellness, null);
  assert.equal(result.home.tasks[0].status, 'done');
  assert.equal('analysis-logs' in result, false);
});

test('a real zero, empty lists, and optional analysis history are retained', async () => {
  const result = await readLifeData({ withAnalysis: true, fetcher: async () => json({
    entries: [], summary: { income: 0, expense: 0, balance: 0 },
    logs: [], people: [], tasks: [], sessions: [], total_minutes: 0,
  }) });
  assert.equal(result.finance.summary.balance, 0);
  assert.deepEqual(result['analysis-logs'].logs, []);
  assert.equal(Object.values(result).every(Boolean), true);
});

test('a discarded page cannot receive a late snapshot', async () => {
  const controller = new AbortController();
  const pending = readLifeData({ signal: controller.signal, fetcher: async () => json({ tasks: [] }) });
  controller.abort();
  await assert.rejects(pending, { name: 'AbortError' });
});
