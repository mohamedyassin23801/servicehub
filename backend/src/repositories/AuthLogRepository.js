/**
 * Security event log (`auth_logs`): every login, logout, registration,
 * password change and lock-out is recorded with success flag, IP and time.
 */
const { limitClause } = require('./sql');

class AuthLogRepository {
  constructor(db) {
    this.db = db;
  }

  async log({ userId = null, email = null, event, success, reason = null, ip = null, userAgent = null }) {
    await this.db.execute(
      `INSERT INTO auth_logs (user_id, email_attempted, event, success, reason, ip_address, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [userId, email, event, success ? 1 : 0, reason, ip, userAgent ? String(userAgent).slice(0, 255) : null]
    );
  }

  async list({ success, event, page = 1, pageSize = 50 } = {}) {
    const where = [];
    const params = [];
    if (success !== undefined) {
      where.push('success = ?');
      params.push(success ? 1 : 0);
    }
    if (event) {
      where.push('event = ?');
      params.push(event);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [rows] = await this.db.execute(
      `SELECT * FROM auth_logs ${whereSql} ORDER BY created_at DESC, id DESC ${limitClause(page, pageSize)}`,
      params
    );
    return rows.map((r) => ({
      id: Number(r.id),
      userId: r.user_id,
      email: r.email_attempted,
      event: r.event,
      success: Boolean(r.success),
      reason: r.reason,
      ip: r.ip_address,
      userAgent: r.user_agent,
      createdAt: r.created_at,
    }));
  }
}

module.exports = AuthLogRepository;
