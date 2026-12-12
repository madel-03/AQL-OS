import { findProducts } from './products.js';

const activeProductSearches = new Set();
export async function searchForUser(userId, query, lang, web = false) {
  if (activeProductSearches.has(userId) || activeProductSearches.size >= 8) {
    throw Object.assign(new Error('Search busy'), { code: 'search_busy' });
  }
  activeProductSearches.add(userId);
  try {
    return await findProducts(query, lang, { apiKey: process.env.GROQ_API_KEY || '', web });
  } finally {
    activeProductSearches.delete(userId);
  }
}
