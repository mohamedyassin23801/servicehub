/**
 * Authentication & authorisation middleware (Chain of Responsibility:
 * each middleware either handles the request or passes it to `next`).
 */
const AppError = require('../utils/AppError');
const config = require('../config');
const { clearSessionCookie } = require('../utils/cookies');

/** Builds a request context used for security logging. */
function requestContext(req) {
  return { ip: req.ip, userAgent: req.get('user-agent') || null };
}

/** Requires a valid session cookie; attaches req.user and req.sessionId. */
function authenticate(authService) {
  return async (req, res, next) => {
    try {
      const token = req.cookies?.[config.cookies.sessionName];
      const result = await authService.validateSession(token, requestContext(req));
      if (!result) {
        if (token) clearSessionCookie(res);
        throw AppError.unauthorized('Your session has expired. Please log in again.');
      }
      req.user = result.user;
      req.sessionId = result.sessionId;
      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Role-based access control. Usage: authorize('admin') or authorize('admin','employee').
 * Implements the principle of least privilege: routes list exactly who may call them.
 */
function authorize(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(AppError.unauthorized());
    if (!roles.includes(req.user.role)) return next(AppError.forbidden());
    next();
  };
}

module.exports = { authenticate, authorize, requestContext };
