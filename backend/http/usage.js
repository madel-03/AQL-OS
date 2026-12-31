// Count authenticated API attempts once, independently of provider selection or retries.
const metered = /^\/api\/(chat|directive|agent|simulate|lectures|attachments|desktop|research|products|tts|speech|device\/(?:plan|screens|companion\/task)|calendar\/plan|tasks\/plan)(?:\/|$)/i;
export function dailyUsage(db, limit = process.env.LOCKEN_DAILY_REQUESTS || 100) {
  const ceiling = Number(limit);
  if (!Number.isSafeInteger(ceiling) || ceiling < 1 || ceiling > 2147483647) throw new Error('Invalid LOCKEN_DAILY_REQUESTS');
  return async (req, res, next) => {
    if (req.method !== 'POST' || !metered.test(req.originalUrl.split('?')[0])) return next();
    // Resolving an existing approval never calls a model or starts a new plan.
    if (/^\/api\/agent\/confirm\/?$/i.test(req.originalUrl.split('?')[0])) return next();
    try {
      const {data, error} = await db.rpc('reserve_locken_request', {account:req.user.id, ceiling});
      if (error || typeof data !== 'boolean') throw new Error();
      if (!data) {
        res.set('Retry-After', String(Math.ceil((86400000 - Date.now() % 86400000) / 1000)));
        return res.status(429).json({error:'Daily request limit reached',code:'daily_limit'});
      }
    } catch {
      return res.status(503).json({error:'Usage check unavailable',code:'usage_unavailable'});
    }
    return next();
  };
}
