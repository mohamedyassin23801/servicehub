/**
 * User profile and (admin) user management logic.
 */
const AppError = require('../utils/AppError');
const { validateProfileUpdate, ROLES } = require('../utils/validators');

class UserService {
  constructor({ userRepo, sessionRepo, authService, cipher }) {
    this.users = userRepo;
    this.sessions = sessionRepo;
    this.auth = authService;
    this.cipher = cipher;
  }

  async getProfile(userId) {
    const user = await this.users.findById(userId);
    if (!user) throw AppError.notFound('User not found');
    return this.auth.toPublicUser(user);
  }

  async updateProfile(userId, body) {
    const input = validateProfileUpdate(body);
    const changes = {};
    if (input.fullName !== undefined) changes.fullName = input.fullName;
    if (input.phone !== undefined) changes.phoneEncrypted = this.cipher.encrypt(input.phone);
    const user = await this.users.updateProfile(userId, changes);
    return this.auth.toPublicUser(user);
  }

  // ---------- admin only ----------

  async listUsers({ role } = {}) {
    if (role && !ROLES.includes(role)) throw AppError.badRequest('Unknown role');
    const users = await this.users.list({ role });
    return users.map((u) => this.auth.toPublicUser(u));
  }

  async changeRole(admin, targetId, role) {
    if (!ROLES.includes(role)) throw AppError.badRequest('Some fields are invalid', { role: 'Unknown role' });
    if (admin.id === targetId) throw AppError.badRequest('You cannot change your own role');
    const target = await this.users.findById(targetId);
    if (!target) throw AppError.notFound('User not found');
    const updated = await this.users.setRole(targetId, role);
    // Force re-login so the new privileges are applied cleanly.
    await this.sessions.deleteByUser(targetId);
    return this.auth.toPublicUser(updated);
  }

  async setActive(admin, targetId, isActive) {
    if (typeof isActive !== 'boolean') throw AppError.badRequest('Some fields are invalid', { isActive: 'Must be true or false' });
    if (admin.id === targetId) throw AppError.badRequest('You cannot deactivate your own account');
    const target = await this.users.findById(targetId);
    if (!target) throw AppError.notFound('User not found');
    const updated = await this.users.setActive(targetId, isActive);
    if (!isActive) await this.sessions.deleteByUser(targetId); // kick out immediately
    return this.auth.toPublicUser(updated);
  }
}

module.exports = UserService;
