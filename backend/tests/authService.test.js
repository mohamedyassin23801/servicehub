const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestContainer } = require('./helpers/memoryRepos');

const alice = { fullName: 'Alice Customer', email: 'alice@example.com', password: 'Str0ng#Pass', phone: '+20 100 000 0000' };
const ctx = { ip: '127.0.0.1', userAgent: 'node-test' };

describe('AuthService', () => {
  let c;
  let clock;
  beforeEach(() => {
    clock = new Date('2026-11-22T10:00:00Z');
    c = buildTestContainer({ now: () => clock, settings: { maxFailedLogins: 3, lockoutMs: 60_000 } });
  });

  test('register hashes the password, encrypts the phone and opens a session', async () => {
    const { user, token } = await c.authService.register(alice, ctx);
    const stored = c.db.users[0];
    assert.equal(user.role, 'customer');
    assert.equal(user.phone, alice.phone);
    assert.ok(!('passwordHash' in user), 'hash must never leave the service');
    assert.match(stored.passwordHash, /^\$2[aby]\$/);
    assert.notEqual(stored.phoneEncrypted, alice.phone);
    assert.match(token, /^[0-9a-f]{64}$/);
    assert.notEqual(c.db.sessions[0].id, token, 'only the hash of the token is stored');
  });

  test('public registration cannot create an admin', async () => {
    const { user } = await c.authService.register({ ...alice, role: 'admin' }, ctx);
    assert.equal(user.role, 'customer');
  });

  test('duplicate email is rejected with 409', async () => {
    await c.authService.register(alice, ctx);
    await assert.rejects(c.authService.register(alice, ctx), { status: 409 });
  });

  test('login succeeds with correct password and rotates the session token', async () => {
    const first = await c.authService.register(alice, ctx);
    const second = await c.authService.login({ email: 'ALICE@example.com', password: alice.password }, ctx);
    assert.notEqual(first.token, second.token);
    assert.equal(second.user.email, alice.email);
  });

  test('wrong password and unknown email give the same generic error', async () => {
    await c.authService.register(alice, ctx);
    await assert.rejects(c.authService.login({ email: alice.email, password: 'Wr0ng#Pass' }, ctx), {
      status: 401,
      message: 'Invalid email or password',
    });
    await assert.rejects(c.authService.login({ email: 'ghost@example.com', password: 'Wr0ng#Pass' }, ctx), {
      status: 401,
      message: 'Invalid email or password',
    });
  });

  test('account locks after repeated failures and unlocks after the lockout window', async () => {
    await c.authService.register(alice, ctx);
    for (let i = 0; i < 3; i++) {
      await assert.rejects(c.authService.login({ email: alice.email, password: 'Wr0ng#Pass' }, ctx));
    }
    await assert.rejects(c.authService.login({ email: alice.email, password: alice.password }, ctx), { status: 423 });
    clock = new Date(clock.getTime() + 61_000);
    const ok = await c.authService.login({ email: alice.email, password: alice.password }, ctx);
    assert.ok(ok.token);
  });

  test('every authentication event is logged with IP and result', async () => {
    await c.authService.register(alice, ctx);
    await assert.rejects(c.authService.login({ email: alice.email, password: 'Wr0ng#Pass' }, ctx));
    const events = c.db.authLogs.map((l) => `${l.event}:${l.success}`);
    assert.deepEqual(events, ['register:true', 'login:false']);
    assert.ok(c.db.authLogs.every((l) => l.ip === '127.0.0.1' && l.createdAt));
  });

  test('sessions expire after the idle timeout', async () => {
    const { token } = await c.authService.register(alice, ctx);
    assert.ok(await c.authService.validateSession(token));
    clock = new Date(clock.getTime() + 31 * 60 * 1000); // > 30 min idle
    c.db.sessions[0].lastSeenAt = new Date('2026-11-22T10:00:00Z');
    assert.equal(await c.authService.validateSession(token), null);
    assert.equal(c.db.sessions.length, 0);
  });

  test('malformed tokens are rejected without a DB lookup', async () => {
    assert.equal(await c.authService.validateSession("' OR 1=1 --"), null);
    assert.equal(await c.authService.validateSession(undefined), null);
  });

  test('deactivated users cannot log in', async () => {
    await c.authService.register(alice, ctx);
    c.db.users[0].isActive = false;
    await assert.rejects(c.authService.login({ email: alice.email, password: alice.password }, ctx), { status: 403 });
  });

  test('password change signs out other sessions but keeps the current one', async () => {
    const { user, token } = await c.authService.register(alice, ctx);
    await c.authService.login({ email: alice.email, password: alice.password }, ctx); // second device
    assert.equal(c.db.sessions.length, 2);
    const current = await c.authService.validateSession(token);
    await c.authService.changePassword(
      user.id,
      { currentPassword: alice.password, newPassword: 'N3w#Password' },
      current.sessionId,
      ctx
    );
    assert.equal(c.db.sessions.length, 1);
    assert.equal(c.db.sessions[0].id, current.sessionId);
    await assert.rejects(c.authService.login({ email: alice.email, password: alice.password }, ctx), { status: 401 });
  });
});
