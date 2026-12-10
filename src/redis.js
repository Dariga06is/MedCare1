import { createClient } from 'redis';

export const redis = createClient({ url: process.env.REDIS_URL, disableOfflineQueue: true });
redis.on('error', () => console.error('Redis connection error'));

export function rateLimit(bucket, max, seconds) {
  return async (req, res, next) => {
    const key = `medcare:limit:${bucket}:${req.ip}`;
    try {
      const count = await redis.eval(
        "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]) end; return n",
        { keys: [key], arguments: [String(seconds)] },
      );
      if (count > max) {
        res.set('Retry-After', String(await redis.ttl(key)));
        return res.status(429).json({ error: 'Сұраулар тым көп' });
      }
      next();
    } catch {
      res.status(503).json({ error: 'Сервис уақытша қолжетімсіз' });
    }
  };
}
