import rateLimit from 'express-rate-limit';
import env from '../config/env.js';

function buildRateLimitResponse(windowMs, scope) {
  return (req, res, next, options) => {
    const resetTime = req.rateLimit?.resetTime;
    const retryAfterSeconds = resetTime
      ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
      : Math.ceil(windowMs / 1000);

    res.set('Retry-After', String(retryAfterSeconds));
    res.status(options.statusCode || 429).json({
      success: false,
      error: {
        code: 'RATE_LIMIT_EXCEEDED',
        message:
          scope === 'transaction'
            ? `Too many wallet transactions. Please retry after ${retryAfterSeconds} seconds.`
            : `Too many requests. Please retry after ${retryAfterSeconds} seconds.`,
        details: {
          scope,
          retryAfterSeconds,
          limit: options.max,
        },
      },
    });
  };
}

/**
 * General API rate limiter (IP-keyed).
 */
const generalLimiter = rateLimit({
  windowMs: env.rateLimit.generalWindowMs,
  max: env.rateLimit.generalMax,
  standardHeaders: true,
  legacyHeaders: false,
  handler: buildRateLimitResponse(env.rateLimit.generalWindowMs, 'general'),
});


/**
 * Strict transaction rate limiter (per-user key when authenticated, IP fallback).
 * Mount AFTER `authenticate` middleware so req.user.id is populated.
 */
const txLimiter = rateLimit({
  windowMs: env.rateLimit.txWindowMs,
  max: env.rateLimit.txMax,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    if (req.user && req.user.id) {
      return `user:${req.user.id}`;
    }
    return `ip:${req.ip || 'unknown'}`;
  },
  handler: buildRateLimitResponse(env.rateLimit.txWindowMs, 'transaction'),
});

export { generalLimiter, txLimiter };
