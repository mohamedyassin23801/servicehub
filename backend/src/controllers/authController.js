/**
 * Auth controller – translates HTTP <-> AuthService. No business logic here.
 */
const { setSessionCookie, clearSessionCookie, clearRecent } = require('../utils/cookies');
const { requestContext } = require('../middleware/auth');
const config = require('../config');

module.exports = (authService) => ({
  async register(req, res) {
    const { user, token } = await authService.register(req.body, requestContext(req));
    setSessionCookie(res, token);
    res.status(201).json({ data: { user } });
  },

  async login(req, res) {
    const { user, token } = await authService.login(req.body, requestContext(req));
    setSessionCookie(res, token);
    res.json({ data: { user } });
  },

  async logout(req, res) {
    const token = req.cookies?.[config.cookies.sessionName];
    await authService.logout(token, req.user, requestContext(req));
    clearSessionCookie(res);
    clearRecent(res);
    res.status(204).end();
  },

  async me(req, res) {
    res.json({ data: { user: req.user } });
  },
});
