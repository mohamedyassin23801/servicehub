/**
 * In-memory repositories implementing the same contracts as the MySQL ones
 * (see src/repositories/contracts.js). They let the unit/integration tests
 * exercise the real services, controllers and middleware without a database.
 */
process.env.NODE_ENV = 'test';

const clone = (o) => (o ? structuredClone(o) : o);

function createMemoryRepos() {
  const db = { users: [], sessions: [], requests: [], comments: [], history: [], authLogs: [] };
  const seq = { users: 0, requests: 0, comments: 0, history: 0, authLogs: 0 };
  const now = () => new Date();
  const userName = (id) => db.users.find((u) => u.id === id)?.fullName ?? null;

  const withNames = (r) =>
    r && {
      ...clone(r),
      customerName: userName(r.customerId),
      assigneeName: r.assignedTo ? userName(r.assignedTo) : null,
    };

  const userRepo = {
    async create({ fullName, email, passwordHash, phoneEncrypted = null, role = 'customer' }) {
      const user = {
        id: ++seq.users,
        fullName,
        email,
        passwordHash,
        phoneEncrypted,
        role,
        isActive: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: null,
        createdAt: now(),
      };
      db.users.push(user);
      return clone(user);
    },
    async findById(id) {
      return clone(db.users.find((u) => u.id === id)) || null;
    },
    async findByEmail(email) {
      return clone(db.users.find((u) => u.email === email)) || null;
    },
    async list({ role } = {}) {
      return db.users.filter((u) => !role || u.role === role).map(clone);
    },
    async updateProfile(id, { fullName, phoneEncrypted }) {
      const u = db.users.find((x) => x.id === id);
      if (fullName !== undefined) u.fullName = fullName;
      if (phoneEncrypted !== undefined) u.phoneEncrypted = phoneEncrypted;
      return clone(u);
    },
    async updatePassword(id, hash) {
      db.users.find((x) => x.id === id).passwordHash = hash;
    },
    async recordFailedLogin(id, lockedUntil) {
      const u = db.users.find((x) => x.id === id);
      u.failedLoginAttempts += 1;
      u.lockedUntil = lockedUntil;
    },
    async recordSuccessfulLogin(id) {
      const u = db.users.find((x) => x.id === id);
      u.failedLoginAttempts = 0;
      u.lockedUntil = null;
      u.lastLoginAt = now();
    },
    async setRole(id, role) {
      const u = db.users.find((x) => x.id === id);
      u.role = role;
      return clone(u);
    },
    async setActive(id, isActive) {
      const u = db.users.find((x) => x.id === id);
      u.isActive = isActive;
      return clone(u);
    },
  };

  const sessionRepo = {
    async create(s) {
      db.sessions.push({ ...s, createdAt: now(), lastSeenAt: now() });
    },
    async findById(id) {
      return clone(db.sessions.find((s) => s.id === id)) || null;
    },
    async touch(id) {
      const s = db.sessions.find((x) => x.id === id);
      if (s) s.lastSeenAt = now();
    },
    async delete(id) {
      db.sessions = db.sessions.filter((s) => s.id !== id);
    },
    async deleteByUser(userId, exceptId = null) {
      db.sessions = db.sessions.filter((s) => s.userId !== userId || s.id === exceptId);
    },
    async deleteExpired() {
      const before = db.sessions.length;
      db.sessions = db.sessions.filter((s) => s.expiresAt > now());
      return before - db.sessions.length;
    },
  };

  const requestRepo = {
    async create({ customerId, title, description, category, priority }) {
      const r = {
        id: ++seq.requests,
        customerId,
        assignedTo: null,
        title,
        description,
        category,
        priority,
        status: 'pending',
        createdAt: now(),
        updatedAt: now(),
        resolvedAt: null,
      };
      db.requests.push(r);
      return withNames(r);
    },
    async findById(id) {
      return withNames(db.requests.find((r) => r.id === id)) || null;
    },
    async findByIds(ids) {
      return ids.map((id) => db.requests.find((r) => r.id === id)).filter(Boolean).map(withNames);
    },
    async list({ customerId, assignedTo, status, priority, category, search, page = 1, pageSize = 20 } = {}) {
      const rows = db.requests.filter(
        (r) =>
          (!customerId || r.customerId === customerId) &&
          (!assignedTo || r.assignedTo === assignedTo) &&
          (!status || r.status === status) &&
          (!priority || r.priority === priority) &&
          (!category || r.category === category) &&
          (!search || `${r.title} ${r.description}`.toLowerCase().includes(search.toLowerCase()))
      );
      const start = (page - 1) * pageSize;
      return { items: rows.slice(start, start + pageSize).map(withNames), total: rows.length };
    },
    async update(id, fields) {
      const r = db.requests.find((x) => x.id === id);
      for (const k of ['title', 'description', 'category', 'priority', 'status', 'assignedTo', 'resolvedAt']) {
        if (fields[k] !== undefined) r[k] = fields[k];
      }
      r.updatedAt = now();
      return withNames(r);
    },
    async delete(id) {
      const before = db.requests.length;
      db.requests = db.requests.filter((r) => r.id !== id);
      return db.requests.length < before;
    },
    async addHistory(h) {
      db.history.push({ id: ++seq.history, ...h, createdAt: now() });
    },
    async getHistory(requestId) {
      return db.history
        .filter((h) => h.requestId === requestId)
        .map((h) => ({ ...clone(h), changedByName: h.changedBy ? userName(h.changedBy) : null }));
    },
    async stats() {
      const count = (key) =>
        db.requests.reduce((acc, r) => ({ ...acc, [r[key]]: (acc[r[key]] || 0) + 1 }), {});
      const resolved = db.requests.filter((r) => r.resolvedAt);
      const avg = resolved.length
        ? Math.round(resolved.reduce((sum, r) => sum + (r.resolvedAt - r.createdAt), 0) / resolved.length / 60000)
        : null;
      const employeeWorkload = db.users
        .filter((u) => u.role === 'employee' && u.isActive)
        .map((u) => ({
          id: u.id,
          name: u.fullName,
          open: db.requests.filter((r) => r.assignedTo === u.id && ['assigned', 'in_progress'].includes(r.status)).length,
        }))
        .sort((a, b) => b.open - a.open);
      return { byStatus: count('status'), byPriority: count('priority'), avgResolutionMinutes: avg, employeeWorkload };
    },
  };

  const commentRepo = {
    async create({ requestId, userId, body, isInternal = false }) {
      const c = { id: ++seq.comments, requestId, userId, body, isInternal, createdAt: now() };
      db.comments.push(c);
      return { ...clone(c), authorName: userName(userId) };
    },
    async listByRequest(requestId, { includeInternal = false } = {}) {
      return db.comments
        .filter((c) => c.requestId === requestId && (includeInternal || !c.isInternal))
        .map((c) => ({ ...clone(c), authorName: userName(c.userId) }));
    },
  };

  const authLogRepo = {
    async log(entry) {
      db.authLogs.push({ id: ++seq.authLogs, ...entry, createdAt: now() });
    },
    async list() {
      return [...db.authLogs].reverse().map(clone);
    },
  };

  return { db, userRepo, sessionRepo, requestRepo, commentRepo, authLogRepo };
}

const TEST_KEY = 'a'.repeat(64);

/** Builds the real service layer on top of memory repositories. */
function buildTestContainer(overrides = {}) {
  const { buildServices } = require('../../src/container');
  const repos = createMemoryRepos();
  const container = buildServices(repos, {
    encryptionKey: TEST_KEY,
    settings: { bcryptRounds: 4, ...(overrides.settings || {}) },
    now: overrides.now,
  });
  return { ...container, db: repos.db };
}

module.exports = { createMemoryRepos, buildTestContainer, TEST_KEY };
