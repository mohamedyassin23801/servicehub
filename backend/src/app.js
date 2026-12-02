/**
 * Express application factory.
 *
 * createApp(container) returns a configured app without starting a server,
 * so the same app runs under HTTPS in production and under a throw-away HTTP
 * listener in the integration tests.
 *
 * Middleware order matters:
 *   security headers -> rate limit -> body/cookie parsing -> CSRF guard
 *   -> API routes -> static frontend -> 404 -> error handler
 */
const express = require('express');
const cookieParser = require('cookie-parser');
const config = require('./config');
const buildRouter = require('./routes');
const { securityHeaders, csrfGuard, enforceHttps, apiLimiter } = require('./middleware/security');
const { notFound, errorHandler } = require('./middleware/errors');

function createApp(container, { serveFrontend = true } = {}) {
  const app = express();

  app.disable('x-powered-by'); // do not advertise the framework
  // Behind a cloud load balancer: trust its X-Forwarded-* headers (real client IP for
  // logs and rate limiting) and force HTTPS.
  const trustProxy = config.server.trustProxy || (config.server.behindProxy ? 1 : 0);
  if (trustProxy) app.set('trust proxy', trustProxy);
  if (config.server.behindProxy) app.use(enforceHttps());

  app.use(securityHeaders());
  app.use('/api', apiLimiter);
  app.use(express.json({ limit: '20kb' })); // small limit = no huge-payload DoS
  app.use(cookieParser());
  app.use('/api', csrfGuard(config.server.allowedOrigins));

  // API responses carry personal data – never cache them.
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.use('/api', buildRouter(container));

  if (serveFrontend) {
    app.use(express.static(config.server.frontendDir, { extensions: ['html'], index: 'index.html' }));
  }

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = createApp;
