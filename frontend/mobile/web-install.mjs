import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// Only public files and this build's JS/CSS are eligible. Never cache a session,
// a user response, or an auth redirect (including one on the same origin).
export function installableWeb() {
  return {
    name: 'locken-static-shell',
    apply: (_, config) => config.command === 'build' && config.mode === 'production',
    writeBundle({ dir }, bundle) {
      if (!dir || !bundle['index.html']) return
      const files = Object.keys(bundle).filter(key => /^(index\.html|assets\/[\w.-]+\.(js|css))$/.test(key))
      files.push('manifest.webmanifest', 'locken-192.png', 'locken-512.png', 'locken-app-512.png', 'locken-app-180.png')
      for (const file of readdirSync(join(dir,'fonts'))) if (file.endsWith('.ttf')) files.push('fonts/' + file)
      const hash = createHash('sha256')
      for (const name of files.sort()) hash.update(name).update(readFileSync(join(dir, name)))
      const source = readFileSync(new URL('static-worker.js', import.meta.url), 'utf8')
      writeFileSync(join(dir,'sw.js'), source.replace('= __LOCKEN_SHELL__', '= ' + JSON.stringify({
        key:'locken-shell-' + hash.digest('hex').slice(0,16), files:files.map(name => '/' + name)
      })))
    },
  }
}
