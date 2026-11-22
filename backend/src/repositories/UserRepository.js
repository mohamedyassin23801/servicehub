/**
 * Data access for the `users` table (Repository pattern).
 * Only this class knows SQL for users; services work with plain objects.
 */
const mapUser = (row) =>
  row && {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    passwordHash: row.password_hash,
    phoneEncrypted: row.phone_encrypted,
    role: row.role,
    isActive: Boolean(row.is_active),
    failedLoginAttempts: row.failed_login_attempts,
    lockedUntil: row.locked_until,
    lastLoginAt: row.last_login_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };

class UserRepository {
  constructor(db) {
    this.db = db;
  }

  async create({ fullName, email, passwordHash, phoneEncrypted = null, role = 'customer' }) {
    const [result] = await this.db.execute(
      'INSERT INTO users (full_name, email, password_hash, phone_encrypted, role) VALUES (?, ?, ?, ?, ?)',
      [fullName, email, passwordHash, phoneEncrypted, role]
    );
    return this.findById(result.insertId);
  }

  async findById(id) {
    const [rows] = await this.db.execute('SELECT * FROM users WHERE id = ?', [id]);
    return mapUser(rows[0]) || null;
  }

  async findByEmail(email) {
    const [rows] = await this.db.execute('SELECT * FROM users WHERE email = ?', [email]);
    return mapUser(rows[0]) || null;
  }

  async list({ role } = {}) {
    const where = role ? 'WHERE role = ?' : '';
    const [rows] = await this.db.execute(
      `SELECT * FROM users ${where} ORDER BY created_at DESC`,
      role ? [role] : []
    );
    return rows.map(mapUser);
  }

  async updateProfile(id, { fullName, phoneEncrypted }) {
    const sets = [];
    const params = [];
    if (fullName !== undefined) {
      sets.push('full_name = ?');
      params.push(fullName);
    }
    if (phoneEncrypted !== undefined) {
      sets.push('phone_encrypted = ?');
      params.push(phoneEncrypted);
    }
    if (sets.length) {
      await this.db.execute(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    }
    return this.findById(id);
  }

  async updatePassword(id, passwordHash) {
    await this.db.execute('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, id]);
  }

  async recordFailedLogin(id, lockedUntil) {
    await this.db.execute(
      'UPDATE users SET failed_login_attempts = failed_login_attempts + 1, locked_until = ? WHERE id = ?',
      [lockedUntil, id]
    );
  }

  async recordSuccessfulLogin(id) {
    await this.db.execute(
      'UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = UTC_TIMESTAMP() WHERE id = ?',
      [id]
    );
  }

  async setRole(id, role) {
    await this.db.execute('UPDATE users SET role = ? WHERE id = ?', [role, id]);
    return this.findById(id);
  }

  async setActive(id, isActive) {
    await this.db.execute('UPDATE users SET is_active = ? WHERE id = ?', [isActive ? 1 : 0, id]);
    return this.findById(id);
  }
}

module.exports = UserRepository;
