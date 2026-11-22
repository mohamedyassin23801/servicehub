/**
 * HTTP-level security middleware.
 */
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const AppError = require('../utils/AppError');

/**
 * Security headers via Helmet:
 *  - Content-Security-Policy: scripts/styles only from our own origin (blocks injected scripts / XSS)
 *  - Strict-Transport-Security: browsers must use HTTPS for a year
 *  - X-Frame-Options / frame-ancestors: no clickjacking
 *  - X-Content-Type-Options: nosniff, Referrer-Policy, etc.
 */
function securityHeaders() {
  return helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        'default-src': ["'self'"],
        'script-src': ["'self'"],
        'style-src': ["'self'"],
        'img-src': ["'self'", 'data:'],
        'connect-src': ["'self'", 'wss:'],
        'frame-ancestors': ["'none'"],
        'form-action': ["'self'"],
      },
    },
    strictTransportSecurity: { maxAge: 31536000, includeSubDomains: true },
    referrerPolicy: { policy: 'same-origin' },
  });
}

/**
 * CSRF defence in depth (on top of SameSite=Strict cookies):
 *  - state-changing requests must come from an allowed Origin
 *  - and must be JSON (HTML forms cannot send application/json cross-site
 *    without a CORS pre-flight, which we never approve).
 */
function csrfGuard(allowedOrigins) {
  const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);
  return (req, res, next) => {
    if (SAFE.has(req.method)) return next();
    const origin = req.get('origin');
    if (origin && !allowedOrigins.includes(origin)) {
      return next(AppError.forbidden('Cross-site request blocked'));
    }
    const hasBody = Number(req.get('content-length') || 0) > 0;
    if (hasBody && !req.is('application/json')) {
      return next(new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Requests must be sent as JSON'));
    }
    next();
  };
}

/** Brute-force protection for login/register (per IP). */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res, next) =>
    next(new AppError(429, 'TOO_MANY_REQUESTS', 'Too many attempts, please try again in 15 minutes')),
});

/** General API limiter to soften abuse / DoS. */
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res, next) => next(new AppError(429, 'TOO_MANY_REQUESTS', 'Slow down')),
});

module.exports = { securityHeaders, csrfGuard, authLimiter, apiLimiter };
