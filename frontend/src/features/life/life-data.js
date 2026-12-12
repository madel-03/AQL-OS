import { API_URL } from '../../lib/api-config.js';

const records = value => Array.isArray(value) && value.every(row => row && typeof row === 'object');
const validators = {
  finance: data => records(data?.entries) && ['income', 'expense', 'balance'].every(key => Number.isFinite(data?.summary?.[key])),
  study: data => records(data?.sessions) && Number.isFinite(data.total_minutes),
  home: data => records(data?.tasks),
  relationships: data => records(data?.people),
  wellness: data => records(data?.logs),
  'analysis-logs': data => records(data?.logs),
};

// Each section can fail independently. A missing figure must not look like a zero balance.
export async function readLifeData({ headers, signal, withAnalysis = false, fetcher = fetch }) {
  const sections = Object.keys(validators).filter(key => withAnalysis || key !== 'analysis-logs');
  const entries = await Promise.all(sections.map(async key => {
    try {
      const response = await fetcher(API_URL + '/api/' + key, { headers, signal });
      const data = response.ok ? await response.json() : null;
      if (validators[key](data)) return [key, data];
    } catch {
      signal?.throwIfAborted();
    }
    return [key, null];
  }));
  signal?.throwIfAborted();
  return Object.fromEntries(entries);
}
