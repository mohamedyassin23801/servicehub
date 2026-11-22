/**
 * User controller – profile (self) and user management (admin).
 */
const AppError = require('../utils/AppError');
const { parseId } = require('../utils/validators');
const { setThemeCookie } = require('../utils/cookies');
const { requestContext } = require('../middleware/auth');

module.exports = ({ userService, authService }) => ({
  async getMe(req, res) {
    res.json({ data: { user: await userService.getProfile(req.user.id) } });
  },

  async updateMe(req, res) {
    res.json({ data: { user: await userService.updateProfile(req.user.id, req.body) } });
  },

  async changePassword(req, res) {
    await authService.changePassword(req.user.id, req.body, req.sessionId, requestContext(req));
    res.json({ data: { message: 'Password updated. Other devices have been signed out.' } });
  },

  /** Stores a UI preference in a cookie (cookie-based preference storage). */
  async setPreferences(req, res) {
    const theme = req.body?.theme;
    if (!['light', 'dark'].includes(theme)) {
      throw AppError.badRequest('Some fields are invalid', { theme: 'Theme must be light or dark' });
    }
    setThemeCookie(res, theme);
    res.json({ data: { theme } });
  },

  // ----- admin -----

  async list(req, res) {
    res.json({ data: { users: await userService.listUsers({ role: req.query.role }) } });
  },

  async changeRole(req, res) {
    const user = await userService.changeRole(req.user, parseId(req.params.id), req.body?.role);
    res.json({ data: { user } });
  },

  async setStatus(req, res) {
    const user = await userService.setActive(req.user, parseId(req.params.id), req.body?.isActive);
    res.json({ data: { user } });
  },
});
