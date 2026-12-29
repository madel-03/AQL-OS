import { siteOrigin, setting } from '../deployment.js';
import express from 'express';
import cors from 'cors';

export function configureHttp(app) {
  app.disable('x-powered-by');
  const configuredWebOrigins = (setting('WEB_ORIGINS') || '').split(',')
    .map(value => value.trim()).filter(value => /^https?:\/\/[^/?#@\s]+$/.test(value));
  app.use(cors({
    origin: [
      'http://localhost:5173',
      'http://localhost:5174',
      'http://127.0.0.1:5173',
      'http://127.0.0.1:5174',
      siteOrigin,
      ...configuredWebOrigins,
    ],
  }));
  app.use('/api', (_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    next();
  });
  app.use('/api/device', express.json({ limit: '400kb' }));
  app.use('/api/documents/export', express.json({ limit: '1mb' }));
  app.use('/api/lectures/export', express.json({ limit: '1mb' }));
  app.use('/api/desktop/answer', express.json({ limit: '3mb' }));
  app.use(express.json());
  app.use((error, _req, res, next) => {
    const messages = { 400: 'invalid_request_body', 413: 'request_too_large', 415: 'unsupported_request_encoding' };
    if (res.headersSent || !Object.hasOwn(messages, error.status)) return next(error);
    return res.status(error.status).json({ error: messages[error.status] });
  });
}

export function createAuthMiddleware(supabase, usage) {
  return async function requireAuth(req, res, next) {
    try {
      const token = /^Bearer ([^\s,]+)$/i.exec(req.get('Authorization') || '')?.[1];
      if (!token) return res.status(401).json({ error: 'Unauthorized' });
      const { data, error } = await supabase.auth.getUser(token);
      if (error || !data.user) return res.status(401).json({ error: 'Unauthorized' });
      req.user = data.user;
      if (usage) return usage(req, res, next);
      next();
    } catch {
      res.status(401).json({ error: 'Unauthorized' });
    }
  };
}
