import { readFileSync } from 'node:fs';

// Keep the published domains until the externally managed origins are renamed.
const deployment = JSON.parse(readFileSync(new URL('./ayo-desktop/assets/locken-deployment.json', import.meta.url), 'utf8'));
export const siteOrigin = new URL(deployment.site).origin;
export const apiOrigin = new URL(deployment.api).origin;

export function setting(key, env = process.env) {
  return env['LOCKEN_' + key] ?? env['AQL_' + key];
}
