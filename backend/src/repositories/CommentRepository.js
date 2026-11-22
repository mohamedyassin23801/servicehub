/**
 * Data access for `request_comments`.
 */
class CommentRepository {
  constructor(db) {
    this.db = db;
  }

  async create({ requestId, userId, body, isInternal = false }) {
    const [result] = await this.db.execute(
      'INSERT INTO request_comments (request_id, user_id, body, is_internal) VALUES (?, ?, ?, ?)',
      [requestId, userId, body, isInternal ? 1 : 0]
    );
    const [rows] = await this.db.execute(
      `SELECT c.*, u.full_name AS author_name, u.role AS author_role
         FROM request_comments c JOIN users u ON u.id = c.user_id
        WHERE c.id = ?`,
      [result.insertId]
    );
    return mapComment(rows[0]);
  }

  async listByRequest(requestId, { includeInternal = false } = {}) {
    const [rows] = await this.db.execute(
      `SELECT c.*, u.full_name AS author_name, u.role AS author_role
         FROM request_comments c JOIN users u ON u.id = c.user_id
        WHERE c.request_id = ? ${includeInternal ? '' : 'AND c.is_internal = 0'}
        ORDER BY c.created_at ASC, c.id ASC`,
      [requestId]
    );
    return rows.map(mapComment);
  }
}

function mapComment(row) {
  return {
    id: row.id,
    requestId: row.request_id,
    userId: row.user_id,
    authorName: row.author_name,
    authorRole: row.author_role,
    body: row.body,
    isInternal: Boolean(row.is_internal),
    createdAt: row.created_at,
  };
}

module.exports = CommentRepository;
