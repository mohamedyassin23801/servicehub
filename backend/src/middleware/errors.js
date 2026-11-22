/**
 * 404 + central error handler. Every error leaves the API in one JSON shape:
 *   { "error": { "code": "...", "message": "...", "details": {...} } }
 * Unexpected errors are logged server-side and the client only gets a generic
 * message, so stack traces / SQL never leak (information disclosure).
 */
const AppError = require('../utils/AppError');
const logger = require('../utils/logger');

function notFound(req, res, next) {
  next(AppError.notFound(`Route ${req.method} ${req.path} not found`));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err.type === 'entity.parse.failed') {
    err = AppError.badRequest('Malformed JSON body');
  } else if (err.type === 'entity.too.large') {
    err = new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
  }

  if (!(err instanceof AppError)) {
    logger.error('Unhandled error', { path: req.path, method: req.method, error: err.message, stack: err.stack });
    err = new AppError(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again later.');
  }

  const body = { error: { code: err.code, message: err.message } };
  if (err.details) body.error.details = err.details;
  res.status(err.status).json(body);
}

module.exports = { notFound, errorHandler };
