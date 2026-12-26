// Send the previous transport headers only to older deployed servers. Remove the
// fallback once the production attachments route accepts the new names.
import { API_URL } from './api-config.js';
export function attachmentHeaders(file, question) {
  const prefix = API_URL === 'https://aql-os.onrender.com' ? 'X-Aql-' : 'X-Locken-';
  return {
    [prefix + 'File']: encodeURIComponent(file),
    [prefix + 'Question']: encodeURIComponent(question),
  };
}
