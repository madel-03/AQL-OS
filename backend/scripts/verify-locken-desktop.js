// Run after npm run build:desktop. All requests stay in a disposable browser context.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import puppeteer from 'puppeteer';

const web = new URL('../ayo-desktop/build/web/', import.meta.url);
const html = await readFile(new URL('index.html', web), 'utf8');
const js = await readFile(new URL('locken.js', web), 'utf8');
const project = js.match(/https:\/\/([\w-]+)\.supabase\.co/)?.[1];
assert.ok(project);
assert.ok(!js.includes('http://localhost:5000'));
const browser = await puppeteer.launch({ headless: 'shell', pipe: true, args: ['--disable-background-networking'] });
try {
  for (const language of ['en', 'ar']) {
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setRequestInterception(true);
    page.on('request', request => {
      if (request.url() === 'https://locken.example/') return request.respond({contentType:'text/html', body:html});
      if (request.url().startsWith('data:')) return request.continue();
      return request.abort();
    });
    await page.setViewport({width:language === 'en' ? 1360 : 400, height:875});
    await page.goto('https://locken.example/');
    await page.evaluate(async (lang, projectId) => {
      const id = '11111111-1111-4111-8111-111111111111';
      const exp = Math.floor(Date.now()/1000) + 3600;
      const user = { id, email:'qa@example.com', role:'authenticated', aud:'authenticated', user_metadata:{full_name:'Noura'} };
      localStorage.setItem('sb-' + projectId + '-auth-token', JSON.stringify({
        user, expires_at:exp, expires_in:3600, refresh_token:'test',
        access_token:btoa('{}')+'.'+btoa(JSON.stringify({sub:id,exp}))+'.test'
      }));
      localStorage.setItem('tawazun-lang', lang);
      localStorage.setItem('aql-wake-name:'+id, 'جارفس');
      await new Promise((resolve, reject) => {
        const open = indexedDB.open('aql-study', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('lectures', {keyPath:['owner','id']});
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('lectures', 'readwrite');
          tx.objectStore('lectures').put({owner:id,id:'fixture',name:lang === 'en' ? 'Solar energy' : 'الطاقة الشمسية',time:Date.now()});
          tx.oncomplete = () => { open.result.close(); resolve(); };
          tx.onabort = () => reject(tx.error);
        };
      });
    }, language, project);
    for (let i=0; i<2; i++) {
      if (i) await page.reload();
      await page.evaluate(() => {
        window.fetch = async input => {
          const url = new URL(input.url || input, location.href);
          const result = url.pathname.endsWith('/tasks') ? {tasks:[]} : [];
          return new Response(JSON.stringify(result), {headers:{'Content-Type':'application/json'}});
        };
      });
      await page.addScriptTag({type:'module', content:js});
      await page.waitForSelector('.home-mobile-dock, .atlas-directory', {timeout:9000});
      await page.waitForFunction(() => document.documentElement.lang === localStorage.getItem('locken-lang'));
      await page.evaluate(() => document.fonts.ready);
      const ui = await page.evaluate(() => ({
        title:document.title, text:document.body.innerText,
        oldKeys:Object.keys(localStorage).filter(k=>k.startsWith('aql-')),
        direction:document.documentElement.dir,
        overflow:document.body.scrollWidth > innerWidth,
      }));
      assert.match(ui.title,/Locken/);
      assert.doesNotMatch(ui.text,/عقل|جار[فڤ]ي?س|jarvis|\baql\b/i);
      assert.match(ui.text,language === 'en' ? /Hey Locken/ : /لوكين/);
      assert.equal(ui.direction, language === 'en' ? 'ltr' : 'rtl');
      assert.deepEqual(ui.oldKeys, []);
      assert.equal(ui.overflow,false);
      // Opening the database and committing the import are separate events.
      await page.waitForFunction(async () => {
        if (!(await indexedDB.databases()).some(db => db.name === 'locken-study')) return false;
        return new Promise((resolve, reject) => {
          const open = indexedDB.open('locken-study');
          open.onsuccess = () => {
            const tx = open.result.transaction('migration');
            const flag = tx.objectStore('migration').get('done');
            tx.oncomplete = () => { open.result.close(); resolve(flag.result); };
            tx.onabort = () => reject(tx.error);
          };
          open.onerror = () => reject(open.error);
        });
      }, {timeout:15000});
      if (!i) await page.waitForFunction(() => document.body.innerText.includes('Solar energy') || document.body.innerText.includes('الطاقة الشمسية'), {timeout:10000});
      const imported = await page.evaluate(() => new Promise((resolve, reject) => {
        const open = indexedDB.open('locken-study');
        open.onsuccess = () => {
          const tx = open.result.transaction('lectures','readwrite');
          const store = tx.objectStore('lectures');
          const rows = store.getAll();
          store.clear();
          tx.oncomplete = () => { open.result.close(); resolve(rows.result.map(row=>row.id)); };
          tx.onabort = () => reject(tx.error);
        };
      }));
      assert.deepEqual(imported,i === 0 ? ['fixture'] : []);
      if (process.env.LOCKEN_PREVIEW && !i) {
        await page.screenshot({path:process.env.LOCKEN_PREVIEW + '/Locken-' + language + '.png'});
      }
    }
    assert.deepEqual(errors,[]);
    console.log(language, 'PASS: desktop bundle, migrated library, wake label, reload and layout');
    await context.close();
  }
} finally { await browser.close(); }
