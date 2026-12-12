import { Router } from 'express';
import { searchForUser } from '../services/product-search.js';

export function createProductsRouter({ requireAuth }) {
  const router = Router();

  router.post('/products/search', requireAuth, async (req, res) => {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim() : '';
    if (!query || query.length > 300) return res.status(400).json({ error: 'invalid_query' });
    try {
      const result = await searchForUser(req.user.id, query, req.body.lang);
      return res.set('Cache-Control', 'no-store').json(result);
    } catch (error) {
      if (error.code === 'search_busy') return res.status(429).json({ error: 'busy' });
      return res.status(503).json({ error: 'search_unavailable' });
    }
  });

  return router;
}
