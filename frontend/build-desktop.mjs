// Package the same React entry as the web build. No development server or public
// web deployment is required. Only publishable settings belong in the renderer.
import { build, loadEnv } from 'vite';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const desktop = new URL('../backend/ayo-desktop/', import.meta.url);
const target = new URL('build/web/', desktop);
const settings = JSON.parse(await readFile(new URL('assets/locken-deployment.json', desktop), 'utf8'));
const env = loadEnv('production', fileURLToPath(new URL('.', import.meta.url)), 'VITE_');
const api = env.VITE_API_URL || settings.api;
const challenge = env.VITE_TURNSTILE_SITE_KEY || settings.turnstileSiteKey;
if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_ANON_KEY || !challenge || new URL(api).protocol !== 'https:') {
  throw Error('Missing production desktop settings');
}
const result = await build({
  // The desktop shell only injects locken.js. A separate worklet URL would
  // resolve against the deployment, which may be a different release.
  resolve: {
    alias: [{ find: './wake-pcm.js?url&no-inline', replacement: './wake-pcm.js?url&inline' }],
  },
  define: {
    'import.meta.env.LOCKEN_DESKTOP': 'true',
    'import.meta.env.VITE_API_URL': JSON.stringify(api),
    'import.meta.env.VITE_TURNSTILE_SITE_KEY': JSON.stringify(challenge),
  },
  build: {
    write: false, copyPublicDir: false, cssCodeSplit: false, modulePreload: false,
    rolldownOptions: { input: 'src/main.jsx', output: { format: 'es', codeSplitting: false } },
  },
});
const output = (Array.isArray(result) ? result : [result]).flatMap(bundle => bundle.output);
const js = output.filter(file => file.type === 'chunk');
const styles = output.filter(file => file.fileName.endsWith('.css'));
if (js.length !== 1 || styles.length !== 1 || output.length !== 2) throw Error(`Unexpected desktop assets: ${output.map(file => file.fileName).join(', ')}`);
let css = styles[0].source;
for (const [, asset] of css.matchAll(/url\(["']?\/(fonts\/[\w.-]+\.ttf|backgrounds\/[\w.-]+\.webp)["']?\)/g)) {
  const bytes = await readFile(new URL('./public/' + asset, import.meta.url));
  const mime = asset.endsWith('.ttf') ? 'font/ttf' : 'image/webp';
  css = css.replaceAll('/' + asset, 'data:' + mime + ';base64,' + bytes.toString('base64'));
}
const shell = (await readFile(new URL('index.html', import.meta.url), 'utf8'))
  .replace(/<link [^>]+>|<script [^>]+><\/script>/g, '')
  .replace('<div id="root"', '<div data-locken-desktop id="root"');
const code = 'const sheet = document.createElement("style");sheet.textContent=' + JSON.stringify(css)
  + ';document.head.appendChild(sheet);\n' + js[0].code;
if (!code.includes(api) || !code.includes(challenge)) throw Error('Desktop connection settings missing');
await mkdir(target, { recursive: true });
await writeFile(new URL('index.html', target), shell);
await writeFile(new URL('locken.js', target), code);
