import test from 'node:test';
import assert from 'node:assert/strict';
import { exportPdf } from '../services/report-export.js';

test('hosted PDF export embeds Arabic and English reports without a browser', async () => {
  process.env.RENDER = 'true';
  delete process.env.PUPPETEER_EXECUTABLE_PATH;
  for (const [lang, title] of [['en', 'Solar energy'], ['ar', 'الطاقة الشمسية']]) {
    const file = await exportPdf({
      lang, report: '# ' + title + '\n| A | B |\n| --- | --- |\n| 1 | 2 |\n' + ('- ' + title + ' [1]\n').repeat(55),
      sources: [{ id: 1, url: 'https://example.org/' }],
    });
    assert.equal(file.subarray(0, 5).toString(), '%PDF-');
    assert.match(file.toString('latin1'), /\/Count [2-9]/);
    assert.ok(file.includes('https://example.org/'));
    assert.ok(file.includes('%%EOF'));
  }
});
