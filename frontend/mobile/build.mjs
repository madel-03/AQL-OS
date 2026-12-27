// Package the Android preview or installable website. iOS uses prepare-ios.mjs.
import { build, loadEnv } from 'vite'
import { execFileSync, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
process.chdir(root)
const json = name => JSON.parse(readFileSync('../backend/ayo-desktop/assets/' + name + '.json', 'utf8'))
const settings = json('locken-deployment')
const brand = json('locken')
const web = process.argv.includes('--web')
const env = loadEnv('production', root, 'VITE_')
const api = env.VITE_API_URL || settings.api
const challenge = env.VITE_TURNSTILE_SITE_KEY || settings.turnstileSiteKey
const site = new URL(process.env.LOCKEN_SITE || settings.site)
if (![site.href, api, env.VITE_SUPABASE_URL].every(url => url && new URL(url).protocol === 'https:')
    || !env.VITE_SUPABASE_ANON_KEY || !challenge) throw Error('Configure production HTTPS endpoints and public keys first.')
const assets = resolve(web ? 'dist' : '.mobile/bundle/assets')
await build({
  mode: web ? 'production' : 'android',
  define: {
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(env.VITE_SUPABASE_URL),
    'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify(env.VITE_SUPABASE_ANON_KEY),
    'import.meta.env.VITE_API_URL': JSON.stringify(api),
    'import.meta.env.VITE_TURNSTILE_SITE_KEY': JSON.stringify(challenge),
    'import.meta.env.LOCKEN_NATIVE': JSON.stringify(!web),
    'import.meta.env.LOCKEN_ANDROID': JSON.stringify(!web),
  },
  build: { outDir: assets, emptyOutDir: true },
})
if (web) process.exit(0)

const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT
const cache = resolve('node_modules/.cache/locken-android-sdk')
const tools = sdk ? join(sdk, 'build-tools/36.0.0') : join(cache, 'build-tools_r36_windows/android-16')
const platform = sdk ? join(sdk, 'platforms/android-36/android.jar') : join(cache, 'platform-36_r02/android-36/android.jar')
// Some Windows installations put only java and javac shims on PATH.
const jdk = process.env.JAVA_HOME || spawnSync('java', ['-XshowSettings:properties', '-version'],
  {encoding:'utf8', windowsHide:true}).stderr?.match(/java\.home = (.+)/)?.[1].trim()
const javaBin = name => jdk ? join(jdk, 'bin', name) : name
const run = (file, ...args) => execFileSync(file, args, { stdio:'inherit', windowsHide:true })
const aapt = join(tools, 'aapt2')
const sign = (...args) => run(javaBin('java'), '-jar', join(tools, 'lib/apksigner.jar'), ...args)
if (!existsSync(platform) || !existsSync(join(tools,'lib/d8.jar'))) throw Error('Set ANDROID_HOME with platform 36 and build-tools 36.0.0')
const stage = resolve('.mobile/android')
const at = name => join(stage, name)
for (const dir of ['res/values-ar', 'gen', 'classes', 'dex']) mkdirSync(at(dir), {recursive:true})
cpSync('mobile/android/res', at('res'), {recursive:true})
writeFileSync(at('res/values/config.xml'), `<resources>
    <string name="app_name">${brand.name}</string>
    <string name="origin" translatable="false">${site.origin}</string>
    <color name="slate">${brand.background}</color>
    <color name="brass">${brand.brass}</color>
</resources>`)
writeFileSync(at('res/values-ar/strings.xml'), `<resources><string name="app_name">${brand.arabic}</string></resources>`)
writeFileSync(at('res/drawable/arch.xml'), `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <group android:translateX="32" android:translateY="27">
        <path android:fillColor="@color/brass" android:fillType="evenOdd" android:pathData="${brand.arch}"/>
    </group>
</vector>`)
const unsigned = at('unsigned.apk'), aligned = at('aligned.apk')
run(aapt, 'compile', '--dir', at('res'), '-o', at('resources.zip'))
run(aapt, 'link', '-o', unsigned, '-I', platform, '--manifest', 'mobile/android/AndroidManifest.xml',
  '--java', at('gen'), '--min-sdk-version', '26', '--target-sdk-version', '36',
  '--version-code', '1', '--version-name', '0.1.0', at('resources.zip'))
run(javaBin('javac'), '-encoding', 'UTF-8', '--release', '11', '-classpath', platform, '-d', at('classes'),
  at('gen/app/locken/mobile/R.java'), 'mobile/android/MainActivity.java')
run(javaBin('jar'), 'cf', at('classes.jar'), '-C', at('classes'), '.')
run(javaBin('java'), '-cp', join(tools, 'lib/d8.jar'), 'com.android.tools.r8.D8', '--lib', platform,
  '--min-api', '26', '--output', at('dex'), at('classes.jar'))
// On Windows aapt2 -A can write backslashes into nested asset names. jar uses
// ZIP paths with forward slashes so AssetManager can load JS chunks and fonts.
run(javaBin('jar'), 'uf', unsigned, '-C', at('dex'), 'classes.dex', '-C', resolve('.mobile/bundle'), 'assets')
run(join(tools,'zipalign'), '-f', '4', unsigned, aligned)

// Stable, local preview key. No password or signing material goes into the bundle.
const store = resolve('.mobile/preview.p12'), password = resolve('.mobile/preview.pass')
if (!existsSync(store)) {
  if (!existsSync(password)) writeFileSync(password, randomBytes(24).toString('hex'), {mode:0o600, flag:'wx'})
  run(javaBin('keytool'), '-genkeypair', '-alias', 'locken', '-keyalg', 'RSA', '-keysize', '3072',
    '-keystore', store, '-storetype', 'PKCS12', '-storepass:file', password, '-validity', '9000',
    '-dname', 'CN=Locken Preview', '-noprompt')
}
mkdirSync('releases', {recursive:true})
const apk = resolve('releases/Locken-preview.apk')
sign('sign', '--ks', store, '--ks-key-alias', 'locken', '--ks-pass', 'file:' + password, '--out', apk, aligned)
sign('verify', '--verbose', apk)
const entries = new Set(execFileSync(javaBin('jar'), ['tf',apk], {encoding:'utf8', windowsHide:true}).split(/\r?\n/))
for (const file of readdirSync(assets, {recursive:true, withFileTypes:true})) {
  if (!file.isFile()) continue
  const name = join(file.parentPath, file.name).slice(assets.length).replaceAll('\\','/')
  if (!entries.has('assets'+name)) throw Error('Missing packaged asset ' + name)
}
console.log('Verified', apk)
