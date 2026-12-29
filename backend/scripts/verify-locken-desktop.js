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
const wakeModule = js.match(/data:text\/javascript;base64,[A-Za-z0-9+/=]+/)?.[0];
assert.ok(wakeModule, 'The desktop renderer must carry its own wake processor');
const browser = await puppeteer.launch({ headless: 'shell', pipe: true, args: ['--disable-background-networking'] });
try {
  for (const [language, width] of [['en',1360],['ar',400],['ar',1360],['en',400]]) {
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
    await page.setViewport({width, height:875});
    await page.goto('https://locken.example/');
    await page.evaluate(async url => {
      // Load the actual bundled processor without requesting the user's microphone.
      const audio = new AudioContext();
      try {
        await audio.audioWorklet.addModule(url);
        const input = new AudioWorkletNode(audio, 'locken-input');
        input.port.close();
        input.disconnect();
      } finally { await audio.close(); }
    }, wakeModule);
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
          const result = ['/api/tasks', '/api/research'].includes(url.pathname) ? {tasks:[]} : [];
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
        await page.screenshot({path:process.env.LOCKEN_PREVIEW + '/Locken-' + language + '-' + width + '.png'});
      }
    }
    const workspace = ['tasks','calendar','projects','desk','device','focus','ideas','memory','ambience'];
    const destinations = ['chat','studio','research','investigate','commitments','history','goals',
      'reports','achievements','profile','lifeos', ...workspace, 'dashboard'];
    for (const id of destinations) {
      const route = workspace.includes(id) ? 'studio' : id;
      await page.evaluate(id => window.dispatchEvent(new CustomEvent('locken-navigate', { detail:{ id } })), id);
      await page.waitForFunction(route => {
        const panel = document.querySelector('[data-page="'+route+'"]');
        return panel && panel.children.length && !panel.querySelector(':scope > p[role="status"]');
      }, {timeout:5000}, route);
      if (workspace.includes(id)) await page.waitForSelector('#studio-panel-'+id, {visible:true, timeout:4000});
      await new Promise(resolve=>setTimeout(resolve,160));
      const state = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - innerWidth,
        failed: !!document.querySelector('.page-content > .workspace-error button'),
        length: document.querySelector('.page-content').innerText.length,
      }));
      if (state.overflow > 1 || state.failed || !state.length || errors.length)
        console.log(language, id, state, errors.slice(0,2));
      assert.ok(state.overflow <= 1 && !state.failed && state.length > 0, 'Failed to render '+id);
      assert.deepEqual(errors,[]);
    }
    console.log(language,width,'Main routes and workspace tabs rendered without overflow or uncaught errors');
    console.log(language, 'PASS: desktop bundle, embedded audio worklet, migrated library, wake label, reload and layout');
    await context.close();
  }
} finally { await browser.close(); }
