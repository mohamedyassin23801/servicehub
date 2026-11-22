/**
 * Admin-only dashboard endpoints: statistics and the security log.
 */
module.exports = ({ requestService, authLogRepo }) => ({
  async stats(req, res) {
    res.json({ data: await requestService.stats() });
  },

  async authLogs(req, res) {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const success = req.query.success === undefined ? undefined : req.query.success === 'true';
    const events = ['register', 'login', 'logout', 'password_change', 'account_locked', 'session_expired'];
    const event = events.includes(req.query.event) ? req.query.event : undefined;
    res.json({ data: { logs: await authLogRepo.list({ page, success, event }), page } });
  },
});
