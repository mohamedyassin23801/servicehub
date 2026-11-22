/**
 * Authentication & session management business logic.
 *
 * Responsibilities
 *  - registration with password policy and bcrypt hashing
 *  - login with generic error messages, account lock-out and timing-safe checks
 *  - server-side sessions: random 256-bit token in the cookie, SHA-256 of it in
 *    the DB, absolute expiry + idle timeout, rotation on every login
 *  - logging of every authentication event (success/failure, IP, timestamp)
 */
const bcrypt = require('bcryptjs');
const AppError = require('../utils/AppError');
const { randomToken, sha256 } = require('../utils/crypto');
const { validateRegistration, validateLogin, validatePasswordChange } = require('../utils/validators');

class AuthService {
  /**
   * @param {object} deps
   * @param {object} deps.userRepo     implements UserRepository contract
   * @param {object} deps.sessionRepo  implements SessionRepository contract
   * @param {object} deps.authLogRepo  implements AuthLogRepository contract
   * @param {object} deps.cipher       { encrypt, decrypt }
   * @param {object} deps.settings     security settings from config
   * @param {Function} [deps.now]      clock (injectable for tests)
   */
  constructor({ userRepo, sessionRepo, authLogRepo, cipher, settings, now = () => new Date() }) {
    this.users = userRepo;
    this.sessions = sessionRepo;
    this.authLogs = authLogRepo;
    this.cipher = cipher;
    this.settings = settings;
    this.now = now;
    // Hash used to keep response time constant when the email does not exist,
    // so attackers cannot discover registered emails by timing the response.
    this.dummyHash = bcrypt.hashSync('timing-equaliser-password', 10);
  }

  async register(body, ctx = {}) {
    const input = validateRegistration(body);

    if (await this.users.findByEmail(input.email)) {
      await this.audit({ email: input.email, event: 'register', success: false, reason: 'email_taken', ctx });
      throw AppError.conflict('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(input.password, this.settings.bcryptRounds);
    const user = await this.users.create({
      fullName: input.fullName,
      email: input.email,
      passwordHash,
      phoneEncrypted: this.cipher.encrypt(input.phone),
      role: 'customer', // public sign-up can never create staff accounts
    });

    await this.audit({ userId: user.id, email: user.email, event: 'register', success: true, ctx });
    const token = await this.createSession(user.id, ctx);
    await this.users.recordSuccessfulLogin(user.id);
    return { user: this.toPublicUser(user), token };
  }

  async login(body, ctx = {}) {
    const { email, password } = validateLogin(body);
    const user = await this.users.findByEmail(email);
    const invalid = AppError.unauthorized('Invalid email or password');

    if (!user) {
      await bcrypt.compare(password, this.dummyHash);
      await this.audit({ email, event: 'login', success: false, reason: 'unknown_email', ctx });
      throw invalid;
    }

    if (user.lockedUntil && new Date(user.lockedUntil) > this.now()) {
      await this.audit({ userId: user.id, email, event: 'login', success: false, reason: 'locked', ctx });
      throw AppError.locked('Too many failed attempts. Try again later.');
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      const attempts = (user.failedLoginAttempts || 0) + 1;
      const lock = attempts >= this.settings.maxFailedLogins;
      const lockedUntil = lock ? new Date(this.now().getTime() + this.settings.lockoutMs) : null;
      await this.users.recordFailedLogin(user.id, lockedUntil);
      await this.audit({ userId: user.id, email, event: 'login', success: false, reason: 'bad_password', ctx });
      if (lock) {
        await this.audit({ userId: user.id, email, event: 'account_locked', success: true, reason: `${attempts}_failures`, ctx });
      }
      throw invalid;
    }

    if (!user.isActive) {
      await this.audit({ userId: user.id, email, event: 'login', success: false, reason: 'deactivated', ctx });
      throw AppError.forbidden('This account has been deactivated. Contact support.');
    }

    await this.users.recordSuccessfulLogin(user.id);
    const token = await this.createSession(user.id, ctx); // new token every login = no session fixation
    await this.audit({ userId: user.id, email, event: 'login', success: true, ctx });
    return { user: this.toPublicUser(user), token };
  }

  async logout(token, user, ctx = {}) {
    if (token) await this.sessions.delete(sha256(token));
    if (user) await this.audit({ userId: user.id, email: user.email, event: 'logout', success: true, ctx });
  }

  /**
   * Resolves a cookie token to { user, sessionId } or null.
   * Enforces absolute expiry, idle timeout and deactivated accounts.
   */
  async validateSession(token, ctx = {}) {
    if (!token || typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token)) return null;
    const sessionId = sha256(token);
    const session = await this.sessions.findById(sessionId);
    if (!session) return null;

    const now = this.now();
    const idleExpired = now - new Date(session.lastSeenAt) > this.settings.sessionIdleMs;
    if (new Date(session.expiresAt) <= now || idleExpired) {
      await this.sessions.delete(sessionId);
      await this.audit({ userId: session.userId, event: 'session_expired', success: true, reason: idleExpired ? 'idle' : 'ttl', ctx });
      return null;
    }

    const user = await this.users.findById(session.userId);
    if (!user || !user.isActive) {
      await this.sessions.delete(sessionId);
      return null;
    }

    await this.sessions.touch(sessionId);
    return { user: this.toPublicUser(user), sessionId };
  }

  async changePassword(userId, body, currentSessionId, ctx = {}) {
    const { currentPassword, newPassword } = validatePasswordChange(body);
    const user = await this.users.findById(userId);
    if (!user) throw AppError.notFound('User not found');

    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      await this.audit({ userId, email: user.email, event: 'password_change', success: false, reason: 'bad_current_password', ctx });
      throw AppError.badRequest('Some fields are invalid', { currentPassword: 'Current password is incorrect' });
    }

    await this.users.updatePassword(userId, await bcrypt.hash(newPassword, this.settings.bcryptRounds));
    // Sign out every other device that might be using a stolen password.
    await this.sessions.deleteByUser(userId, currentSessionId);
    await this.audit({ userId, email: user.email, event: 'password_change', success: true, ctx });
  }

  async createSession(userId, ctx) {
    const token = randomToken(32);
    await this.sessions.create({
      id: sha256(token),
      userId,
      ipAddress: ctx.ip || null,
      userAgent: ctx.userAgent ? String(ctx.userAgent).slice(0, 255) : null,
      expiresAt: new Date(this.now().getTime() + this.settings.sessionTtlMs),
    });
    return token;
  }

  async audit({ userId = null, email = null, event, success, reason = null, ctx = {} }) {
    await this.authLogs.log({ userId, email, event, success, reason, ip: ctx.ip, userAgent: ctx.userAgent });
  }

  /** Strips secrets (hash, lock counters) and decrypts PII for the owner. */
  toPublicUser(user) {
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: this.cipher.decrypt(user.phoneEncrypted),
      role: user.role,
      isActive: user.isActive,
      lastLoginAt: user.lastLoginAt || null,
      createdAt: user.createdAt,
    };
  }
}

module.exports = AuthService;
