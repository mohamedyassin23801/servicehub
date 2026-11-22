/**
 * REST API routes (all under /api, all JSON).
 *
 * Each route declares its own guards, so reading this file shows exactly who
 * can do what (least privilege):
 *   authenticate      -> must be logged in
 *   authorize(roles)  -> must have one of the roles
 */
const express = require('express');
const { authenticate, authorize } = require('../middleware/auth');
const { authLimiter } = require('../middleware/security');

/** Wraps async handlers so rejected promises reach the error middleware. */
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function buildRouter({ authService, controllers }) {
  const { auth, users, requests, admin } = controllers;
  const router = express.Router();
  const requireAuth = authenticate(authService);
  const adminOnly = authorize('admin');

  // ---------- health ----------
  router.get('/health', (req, res) => res.json({ data: { status: 'ok', time: new Date().toISOString() } }));

  // ---------- authentication ----------
  router.post('/auth/register', authLimiter, wrap(auth.register));
  router.post('/auth/login', authLimiter, wrap(auth.login));
  router.post('/auth/logout', requireAuth, wrap(auth.logout));
  router.get('/auth/me', requireAuth, wrap(auth.me));

  // ---------- current user ----------
  router.get('/users/me', requireAuth, wrap(users.getMe));
  router.patch('/users/me', requireAuth, wrap(users.updateMe));
  router.put('/users/me/password', requireAuth, authLimiter, wrap(users.changePassword));
  router.put('/users/me/preferences', requireAuth, wrap(users.setPreferences));

  // ---------- user management (admin) ----------
  router.get('/users', requireAuth, adminOnly, wrap(users.list));
  router.patch('/users/:id/role', requireAuth, adminOnly, wrap(users.changeRole));
  router.patch('/users/:id/status', requireAuth, adminOnly, wrap(users.setStatus));

  // ---------- service requests ----------
  router.get('/requests', requireAuth, wrap(requests.list));
  router.post('/requests', requireAuth, authorize('customer'), wrap(requests.create));
  router.get('/requests/recent', requireAuth, wrap(requests.recent));
  router.get('/requests/:id', requireAuth, wrap(requests.get));
  router.patch('/requests/:id', requireAuth, authorize('customer', 'admin'), wrap(requests.update));
  router.delete('/requests/:id', requireAuth, adminOnly, wrap(requests.remove));
  router.patch('/requests/:id/status', requireAuth, wrap(requests.changeStatus));
  router.patch('/requests/:id/assign', requireAuth, adminOnly, wrap(requests.assign));
  router.get('/requests/:id/comments', requireAuth, wrap(requests.listComments));
  router.post('/requests/:id/comments', requireAuth, wrap(requests.addComment));
  router.get('/requests/:id/history', requireAuth, wrap(requests.history));

  // ---------- admin dashboard ----------
  router.get('/admin/stats', requireAuth, adminOnly, wrap(admin.stats));
  router.get('/admin/auth-logs', requireAuth, adminOnly, wrap(admin.authLogs));

  return router;
}

module.exports = buildRouter;
