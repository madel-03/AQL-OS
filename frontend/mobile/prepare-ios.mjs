// Prepare a SwiftUI project. Only public connection settings go in the app bundle.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'
import { join, resolve } from 'node:path'
process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const settings = JSON.parse(readFileSync('../backend/ayo-desktop/assets/locken-deployment.json','utf8'))
const env = loadEnv('production', process.cwd(), 'VITE_')
function origin(value) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash)
    throw Error('iOS requires an HTTPS origin')
  return url.origin
}
const config = {
  api:origin(env.VITE_API_URL || settings.api),
  auth:origin(env.VITE_SUPABASE_URL),
  publicKey:env.VITE_SUPABASE_ANON_KEY,
  verification:origin(process.env.LOCKEN_SITE || settings.site) + '/locken-check.html',
  siteKey:env.VITE_TURNSTILE_SITE_KEY || settings.turnstileSiteKey,
}
const role = JSON.parse(Buffer.from(config.publicKey?.split('.')[1] || 'e30','base64url').toString()).role
if (!config.siteKey || !(config.publicKey?.startsWith('sb_publishable_') || role === 'anon'))
  throw Error('Expected public iOS configuration and a publishable or anon key')
const project = resolve('releases/iOS')
mkdirSync(project,{recursive:true})
cpSync('mobile/ios',project,{recursive:true})
writeFileSync(join(project,'Locken/Config.json'),JSON.stringify(config,null,2)+'\n')
console.log('Prepared native SwiftUI project:',join(project,'Locken.xcodeproj'))
