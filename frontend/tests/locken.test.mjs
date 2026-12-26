import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { brand } from '../src/lib/brand.js';
import { migratePreferences } from '../src/lib/legacy-storage.js';
import { wakeMatch } from '../src/features/voice/wake-listener.js';

test('both translations accept the Locken wake phrase at the start only', () => {
  for (const language of ['لوكين', 'Locken']) {
    assert.equal(wakeMatch('Hey Locken, open my notes', language), 'open my notes');
    assert.equal(wakeMatch('يا لوكين افتح المفكرة', language), 'افتح المفكرة');
    for (const input of ['Hey Jarvis', 'يا جارفس', 'يا عقل', 'Hey AQL', 'I said hey Locken']) {
      assert.equal(wakeMatch(input, language), null);
    }
  }
});

test('preferences move once, respect newer values, and stay recoverable when storage is full', () => {
  const entries = new Map([
    ['aql-wake-name:user','جارفس'], ['locken-wake-name:stale','Jarvis'],
    ['aql-studio-v1:user', '{"notes":[1]}'], ['aql-voice-ar', 'old'], ['locken-voice-ar', 'new'],
    ['tawazun-lang', 'ar'], ['aql-wake-name:user:speech-language', 'ar-SA'], ['sb-session', 'unchanged'],
  ]);
  const storage = {
    get length() { return entries.size; }, key: i => [...entries.keys()][i],
    getItem: key => entries.get(key) ?? null, setItem: (k,v) => entries.set(k,v),
    removeItem: k => entries.delete(k),
  };
  migratePreferences(storage);
  migratePreferences(storage);
  assert.equal(entries.get('locken-studio-v1:user'), '{"notes":[1]}');
  assert.equal(entries.get('locken-wake-name:user:speech-language'), 'ar-SA');
  assert.equal(entries.get('locken-voice-ar'), 'new');
  assert.equal(entries.get('locken-lang'), 'ar');
  assert.equal(entries.get('sb-session'), 'unchanged');
  assert.equal(entries.has('locken-wake-name:user'), false);
  assert.equal(entries.has('locken-wake-name:stale'), false);
  assert.equal(entries.size, 5);
  entries.set('aql-reminders:second', 'pending');
  storage.setItem = () => { throw Error('quota'); };
  assert.throws(() => migratePreferences(storage), /quota/);
  assert.equal(entries.get('aql-reminders:second'), 'pending');
});

test('web, install metadata and Windows share the same brand assets', () => {
  const read = file => readFileSync(new URL(file, import.meta.url), 'utf8');
  const tokens = JSON.parse(read('../../backend/ayo-desktop/assets/locken.json'));
  for (const [key, value] of Object.entries(tokens)) assert.equal(brand[key], value);
  const manifest = JSON.parse(read('../public/manifest.webmanifest'));
  assert.equal(manifest.short_name, brand.name);
  assert.equal(manifest.theme_color, brand.background);
  assert.equal(manifest.background_color, brand.background);
  const css = read('../src/styles/tokens.css');
  for (const id of ['background', 'surface', 'brass', 'ink', 'muted', 'signal']) {
    assert.ok(css.includes('--lk-' + id + ': ' + brand[id]));
  }
  assert.ok(read('../public/locken.svg').includes(brand.arch));
  for (const asset of manifest.icons) assert.ok(read('../public' + asset.src).length > 256);
});
