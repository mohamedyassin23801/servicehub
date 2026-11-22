/**
 * Input validation (server side – the client is never trusted).
 *
 * Each validator receives the raw request body and returns the cleaned value
 * object. If anything is invalid it throws AppError 400 with a per-field list
 * of problems, which the frontend shows next to the inputs.
 */
const AppError = require('./AppError');

const ROLES = ['customer', 'employee', 'admin'];
const CATEGORIES = ['technical', 'billing', 'account', 'installation', 'general'];
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const STATUSES = ['pending', 'assigned', 'in_progress', 'resolved', 'closed', 'cancelled'];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const NAME_RE = /^[\p{L}][\p{L} .'-]{1,99}$/u;
const PHONE_RE = /^\+?[0-9][0-9 -]{6,19}$/;

const str = (v) => (typeof v === 'string' ? v.trim() : '');

class Checker {
  constructor() {
    this.errors = {};
  }

  add(field, message) {
    if (!this.errors[field]) this.errors[field] = message;
  }

  done(value) {
    if (Object.keys(this.errors).length) {
      throw AppError.badRequest('Some fields are invalid', this.errors);
    }
    return value;
  }
}

/**
 * Password policy: 8–72 chars (bcrypt only uses the first 72 bytes),
 * at least one upper-case, one lower-case, one digit and one symbol.
 */
function passwordProblems(password) {
  if (typeof password !== 'string' || password.length < 8) return 'Password must be at least 8 characters';
  if (Buffer.byteLength(password, 'utf8') > 72) return 'Password must be at most 72 bytes';
  if (!/[a-z]/.test(password)) return 'Password needs a lower-case letter';
  if (!/[A-Z]/.test(password)) return 'Password needs an upper-case letter';
  if (!/[0-9]/.test(password)) return 'Password needs a number';
  if (!/[^A-Za-z0-9]/.test(password)) return 'Password needs a symbol';
  return null;
}

function validateRegistration(body = {}) {
  const c = new Checker();
  const fullName = str(body.fullName);
  const email = str(body.email).toLowerCase();
  const phone = str(body.phone);

  if (!NAME_RE.test(fullName)) c.add('fullName', 'Enter your full name (letters only, 2–100 characters)');
  if (!EMAIL_RE.test(email) || email.length > 255) c.add('email', 'Enter a valid email address');
  if (phone && !PHONE_RE.test(phone)) c.add('phone', 'Enter a valid phone number');
  const pw = passwordProblems(body.password);
  if (pw) c.add('password', pw);

  return c.done({ fullName, email, phone: phone || null, password: body.password });
}

function validateLogin(body = {}) {
  const c = new Checker();
  const email = str(body.email).toLowerCase();
  if (!EMAIL_RE.test(email)) c.add('email', 'Enter a valid email address');
  if (typeof body.password !== 'string' || !body.password) c.add('password', 'Password is required');
  return c.done({ email, password: body.password });
}

function validateProfileUpdate(body = {}) {
  const c = new Checker();
  const out = {};
  if (body.fullName !== undefined) {
    out.fullName = str(body.fullName);
    if (!NAME_RE.test(out.fullName)) c.add('fullName', 'Enter your full name (letters only, 2–100 characters)');
  }
  if (body.phone !== undefined) {
    out.phone = str(body.phone) || null;
    if (out.phone && !PHONE_RE.test(out.phone)) c.add('phone', 'Enter a valid phone number');
  }
  if (!Object.keys(out).length) c.add('body', 'Nothing to update');
  return c.done(out);
}

function validatePasswordChange(body = {}) {
  const c = new Checker();
  if (typeof body.currentPassword !== 'string' || !body.currentPassword) {
    c.add('currentPassword', 'Current password is required');
  }
  const pw = passwordProblems(body.newPassword);
  if (pw) c.add('newPassword', pw);
  if (body.newPassword && body.newPassword === body.currentPassword) {
    c.add('newPassword', 'New password must be different from the current one');
  }
  return c.done({ currentPassword: body.currentPassword, newPassword: body.newPassword });
}

function validateRequestInput(body = {}, { partial = false } = {}) {
  const c = new Checker();
  const out = {};

  if (!partial || body.title !== undefined) {
    out.title = str(body.title);
    if (out.title.length < 5 || out.title.length > 150) c.add('title', 'Title must be 5–150 characters');
  }
  if (!partial || body.description !== undefined) {
    out.description = str(body.description);
    if (out.description.length < 10 || out.description.length > 5000) {
      c.add('description', 'Description must be 10–5000 characters');
    }
  }
  if (!partial || body.category !== undefined) {
    out.category = str(body.category) || 'general';
    if (!CATEGORIES.includes(out.category)) c.add('category', `Category must be one of: ${CATEGORIES.join(', ')}`);
  }
  if (!partial || body.priority !== undefined) {
    out.priority = str(body.priority) || 'medium';
    if (!PRIORITIES.includes(out.priority)) c.add('priority', `Priority must be one of: ${PRIORITIES.join(', ')}`);
  }
  if (partial && !Object.keys(out).length) c.add('body', 'Nothing to update');
  return c.done(out);
}

function validateStatusChange(body = {}) {
  const c = new Checker();
  const status = str(body.status);
  const note = str(body.note).slice(0, 255) || null;
  if (!STATUSES.includes(status)) c.add('status', `Status must be one of: ${STATUSES.join(', ')}`);
  return c.done({ status, note });
}

function validateComment(body = {}) {
  const c = new Checker();
  const text = str(body.body);
  if (text.length < 1 || text.length > 2000) c.add('body', 'Comment must be 1–2000 characters');
  return c.done({ body: text, isInternal: body.isInternal === true });
}

function validateRequestQuery(query = {}) {
  const c = new Checker();
  const out = {};
  if (query.status) {
    if (!STATUSES.includes(query.status)) c.add('status', 'Unknown status');
    else out.status = query.status;
  }
  if (query.priority) {
    if (!PRIORITIES.includes(query.priority)) c.add('priority', 'Unknown priority');
    else out.priority = query.priority;
  }
  if (query.category) {
    if (!CATEGORIES.includes(query.category)) c.add('category', 'Unknown category');
    else out.category = query.category;
  }
  if (query.search) out.search = String(query.search).trim().slice(0, 100);
  out.page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  out.pageSize = Math.min(100, Math.max(1, Number.parseInt(query.pageSize, 10) || 20));
  return c.done(out);
}

function parseId(raw, name = 'id') {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw AppError.badRequest(`Invalid ${name}`);
  return id;
}

module.exports = {
  ROLES,
  CATEGORIES,
  PRIORITIES,
  STATUSES,
  passwordProblems,
  validateRegistration,
  validateLogin,
  validateProfileUpdate,
  validatePasswordChange,
  validateRequestInput,
  validateStatusChange,
  validateComment,
  validateRequestQuery,
  parseId,
};
