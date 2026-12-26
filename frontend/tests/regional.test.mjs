import test from 'node:test';
import assert from 'node:assert/strict';
import { currencyFor, localDate } from '../src/lib/regional.js';
test('regional dates and Gulf currencies', () => {
  assert.equal(currencyFor('Asia/Riyadh', 'en-US'), 'SAR');
  assert.equal(currencyFor('Asia/Dubai', 'ar-SA'), 'AED');
  assert.equal(currencyFor('UTC', 'ar-SA'), 'SAR');
  assert.equal(localDate('2026-12-26T00:00:00', true), '26/12/2026');
  assert.match(localDate('2026-12-26T00:00:00', false), /26.*12.*2026/);
});
