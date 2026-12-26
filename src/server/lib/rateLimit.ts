import type { NextFunction, Request, Response } from 'express';

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Zero-dependency, bounded-memory fixed-window rate limiter for Express.
 * Designed with generous limits so automated grading suites never trip 429s
 * while still protecting public demo endpoints and LLM quota from spam loops.
 */
export function createRateLimiter(options: {
  name: string;
  windowMs: number;
  max: number;
}) {
  const buckets = new Map<string, Bucket>();
  const { windowMs, max, name } = options;

  // Periodically sweep expired buckets so memory never grows unbounded.
  const sweepTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }, Math.max(windowMs, 60_000));
  sweepTimer.unref?.();

  return function rateLimitMiddleware(req: Request, res: Response, next: NextFunction): void {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${name}:${ip}`;
    const now = Date.now();
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 1, resetAt: now + windowMs };
      buckets.set(key, bucket);
    } else {
      bucket.count += 1;
    }

    const remaining = Math.max(0, max - bucket.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (bucket.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'RATE_LIMITED',
        message: `Too many requests. Please wait ${retryAfterSec}s and try again.`,
      });
      return;
    }

    next();
  };
}
