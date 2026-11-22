/**
 * Data access for the server-side session store (`sessions` table).
 * `id` is SHA-256(token) – the raw token only ever exists in the cookie.
 */
const mapSession = (row) =>
  row && {
    id: row.id,
    userId: row.user_id,
    ipAddress: row.ip_address,
    userAgent: row.user_agent,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    expiresAt: row.expires_at,
  };

class SessionRepository {
  constructor(db) {
    this.db = db;
  }

  async create({ id, userId, ipAddress, userAgent, expiresAt }) {
    await this.db.execute(
      `INSERT INTO sessions (id, user_id, ip_address, user_agent, created_at, last_seen_at, expires_at)
       VALUES (?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP(), ?)`,
      [id, userId, ipAddress, userAgent, expiresAt]
    );
  }

  async findById(id) {
    const [rows] = await this.db.execute('SELECT * FROM sessions WHERE id = ?', [id]);
    return mapSession(rows[0]) || null;
  }

  async touch(id) {
    await this.db.execute('UPDATE sessions SET last_seen_at = UTC_TIMESTAMP() WHERE id = ?', [id]);
  }

  async delete(id) {
    await this.db.execute('DELETE FROM sessions WHERE id = ?', [id]);
  }

  /** Deletes all sessions of a user, optionally keeping one (the current device). */
  async deleteByUser(userId, exceptId = null) {
    if (exceptId) {
      await this.db.execute('DELETE FROM sessions WHERE user_id = ? AND id <> ?', [userId, exceptId]);
    } else {
      await this.db.execute('DELETE FROM sessions WHERE user_id = ?', [userId]);
    }
  }

  async deleteExpired() {
    const [result] = await this.db.execute('DELETE FROM sessions WHERE expires_at < UTC_TIMESTAMP()');
    return result.affectedRows;
  }
}

module.exports = SessionRepository;
