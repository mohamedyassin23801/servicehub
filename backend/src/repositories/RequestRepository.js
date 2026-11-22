/**
 * Data access for `service_requests` and `request_history`.
 */
const SELECT_REQUEST = `
  SELECT r.*,
         c.full_name AS customer_name, c.email AS customer_email,
         a.full_name AS assignee_name
    FROM service_requests r
    JOIN users c      ON c.id = r.customer_id
    LEFT JOIN users a ON a.id = r.assigned_to`;

const mapRequest = (row) =>
  row && {
    id: row.id,
    customerId: row.customer_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    assignedTo: row.assigned_to,
    assigneeName: row.assignee_name || null,
    title: row.title,
    description: row.description,
    category: row.category,
    priority: row.priority,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    resolvedAt: row.resolved_at,
  };

// Whitelist: API field name -> column name. Anything else is ignored,
// so a client can never update e.g. customer_id through a PATCH body.
const UPDATABLE = {
  title: 'title',
  description: 'description',
  category: 'category',
  priority: 'priority',
  status: 'status',
  assignedTo: 'assigned_to',
  resolvedAt: 'resolved_at',
};

class RequestRepository {
  constructor(db) {
    this.db = db;
  }

  async create({ customerId, title, description, category, priority }) {
    const [result] = await this.db.execute(
      `INSERT INTO service_requests (customer_id, title, description, category, priority)
       VALUES (?, ?, ?, ?, ?)`,
      [customerId, title, description, category, priority]
    );
    return this.findById(result.insertId);
  }

  async findById(id) {
    const [rows] = await this.db.execute(`${SELECT_REQUEST} WHERE r.id = ?`, [id]);
    return mapRequest(rows[0]) || null;
  }

  async findByIds(ids) {
    if (!ids.length) return [];
    const placeholders = ids.map(() => '?').join(', ');
    const [rows] = await this.db.execute(`${SELECT_REQUEST} WHERE r.id IN (${placeholders})`, ids);
    const byId = new Map(rows.map((r) => [r.id, mapRequest(r)]));
    return ids.map((id) => byId.get(id)).filter(Boolean); // keep the caller's order
  }

  /**
   * Filtered, paginated list. Returns { items, total }.
   * All filter values are bound parameters – no string concatenation of input.
   */
  async list({ customerId, assignedTo, status, priority, category, search, page = 1, pageSize = 20 } = {}) {
    const where = [];
    const params = [];
    if (customerId) {
      where.push('r.customer_id = ?');
      params.push(customerId);
    }
    if (assignedTo) {
      where.push('r.assigned_to = ?');
      params.push(assignedTo);
    }
    if (status) {
      where.push('r.status = ?');
      params.push(status);
    }
    if (priority) {
      where.push('r.priority = ?');
      params.push(priority);
    }
    if (category) {
      where.push('r.category = ?');
      params.push(category);
    }
    if (search) {
      where.push('(r.title LIKE ? OR r.description LIKE ?)');
      const like = `%${search.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
      params.push(like, like);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [[{ total }]] = await this.db.execute(
      `SELECT COUNT(*) AS total FROM service_requests r ${whereSql}`,
      params
    );
    const offset = (page - 1) * pageSize;
    // LIMIT/OFFSET are passed as strings: mysql2 prepared statements require it.
    const [rows] = await this.db.execute(
      `${SELECT_REQUEST} ${whereSql}
       ORDER BY FIELD(r.priority,'urgent','high','medium','low'), r.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, String(pageSize), String(offset)]
    );
    return { items: rows.map(mapRequest), total: Number(total) };
  }

  async update(id, fields) {
    const sets = [];
    const params = [];
    for (const [key, column] of Object.entries(UPDATABLE)) {
      if (fields[key] !== undefined) {
        sets.push(`${column} = ?`);
        params.push(fields[key]);
      }
    }
    if (sets.length) {
      await this.db.execute(`UPDATE service_requests SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    }
    return this.findById(id);
  }

  async delete(id) {
    const [result] = await this.db.execute('DELETE FROM service_requests WHERE id = ?', [id]);
    return result.affectedRows > 0;
  }

  async addHistory({ requestId, changedBy, oldStatus, newStatus, note = null }) {
    await this.db.execute(
      `INSERT INTO request_history (request_id, changed_by, old_status, new_status, note)
       VALUES (?, ?, ?, ?, ?)`,
      [requestId, changedBy, oldStatus, newStatus, note]
    );
  }

  async getHistory(requestId) {
    const [rows] = await this.db.execute(
      `SELECT h.*, u.full_name AS changed_by_name
         FROM request_history h
         LEFT JOIN users u ON u.id = h.changed_by
        WHERE h.request_id = ?
        ORDER BY h.created_at ASC, h.id ASC`,
      [requestId]
    );
    return rows.map((r) => ({
      id: r.id,
      requestId: r.request_id,
      changedBy: r.changed_by,
      changedByName: r.changed_by_name,
      oldStatus: r.old_status,
      newStatus: r.new_status,
      note: r.note,
      createdAt: r.created_at,
    }));
  }

  async stats() {
    const [byStatus] = await this.db.execute(
      'SELECT status, COUNT(*) AS count FROM service_requests GROUP BY status'
    );
    const [byPriority] = await this.db.execute(
      'SELECT priority, COUNT(*) AS count FROM service_requests GROUP BY priority'
    );
    const [[avg]] = await this.db.execute(
      `SELECT AVG(TIMESTAMPDIFF(MINUTE, created_at, resolved_at)) AS avgMinutes
         FROM service_requests WHERE resolved_at IS NOT NULL`
    );
    const [workload] = await this.db.execute(
      `SELECT u.id, u.full_name AS name, COUNT(r.id) AS open
         FROM users u
         LEFT JOIN service_requests r
                ON r.assigned_to = u.id AND r.status IN ('assigned','in_progress')
        WHERE u.role = 'employee' AND u.is_active = 1
        GROUP BY u.id, u.full_name
        ORDER BY open DESC`
    );
    const toMap = (rows, key) => Object.fromEntries(rows.map((r) => [r[key], Number(r.count)]));
    return {
      byStatus: toMap(byStatus, 'status'),
      byPriority: toMap(byPriority, 'priority'),
      avgResolutionMinutes: avg.avgMinutes === null ? null : Math.round(Number(avg.avgMinutes)),
      employeeWorkload: workload.map((w) => ({ id: w.id, name: w.name, open: Number(w.open) })),
    };
  }
}

module.exports = RequestRepository;
