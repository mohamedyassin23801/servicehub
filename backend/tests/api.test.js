/**
 * Integration tests: the real Express app (middleware, routes, controllers,
 * services) over HTTP, with in-memory repositories instead of MySQL.
 */
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestContainer } = require('./helpers/memoryRepos');
const createApp = require('../src/app');

const ORIGIN = 'https://localhost:3443';

describe('REST API', () => {
  let server;
  let base;
  let container;

  before(async () => {
    container = buildTestContainer();
    server = createApp(container, { serveFrontend: false }).listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}/api`;
  });

  after(() => server.close());

  const call = (method, path, { body, cookie, origin = ORIGIN } = {}) =>
    fetch(base + path, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {}),
        ...(origin ? { origin } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

  const sessionCookieOf = (res) =>
    res.headers.getSetCookie().find((c) => c.startsWith('sh_sid='));

  const register = async (email) => {
    const res = await call('POST', '/auth/register', {
      body: { fullName: 'Test User', email, password: 'Str0ng#Pass' },
    });
    assert.equal(res.status, 201);
    return sessionCookieOf(res).split(';')[0];
  };

  test('session cookie has HttpOnly, Secure, SameSite=Strict and an expiry', async () => {
    const res = await call('POST', '/auth/register', {
      body: { fullName: 'Cookie Check', email: 'cookie@example.com', password: 'Str0ng#Pass' },
    });
    const cookie = sessionCookieOf(res);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /Secure/i);
    assert.match(cookie, /SameSite=Strict/i);
    assert.match(cookie, /Max-Age=\d+/i);
    const body = await res.json();
    assert.ok(!JSON.stringify(body).includes('password'), 'no password data in response');
  });

  test('security headers are present', async () => {
    const res = await call('GET', '/health');
    assert.ok(res.headers.get('content-security-policy'));
    assert.ok(res.headers.get('strict-transport-security'));
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('x-powered-by'), null);
    assert.equal(res.headers.get('cache-control'), 'no-store');
  });

  test('protected routes need a session', async () => {
    const res = await call('GET', '/requests');
    assert.equal(res.status, 401);
    assert.equal((await res.json()).error.code, 'UNAUTHORIZED');
  });

  test('cross-site POST is blocked by the CSRF guard', async () => {
    const cookie = await register('csrf@example.com');
    const res = await call('POST', '/requests', {
      cookie,
      origin: 'https://evil.example',
      body: { title: 'Evil request', description: 'Created from another site' },
    });
    assert.equal(res.status, 403);
  });

  test('non-JSON bodies are refused', async () => {
    const res = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: ORIGIN },
      body: 'email=a@b.com&password=x',
    });
    assert.equal(res.status, 415);
  });

  test('customer flow: create, read, recent-cookie, and forbidden admin routes', async () => {
    const cookie = await register('flow@example.com');

    const created = await call('POST', '/requests', {
      cookie,
      body: { title: 'Printer offline', description: 'Office printer is not reachable on the network', priority: 'low' },
    });
    assert.equal(created.status, 201);
    const { request } = (await created.json()).data;
    assert.equal(created.headers.get('location'), `/api/requests/${request.id}`);

    const read = await call('GET', `/requests/${request.id}`, { cookie });
    assert.equal(read.status, 200);
    const recentCookie = read.headers.getSetCookie().find((c) => c.startsWith('sh_recent='));
    assert.match(recentCookie, /HttpOnly/i);

    const recent = await call('GET', '/requests/recent', { cookie: `${cookie}; ${recentCookie.split(';')[0]}` });
    assert.equal((await recent.json()).data.items[0].id, request.id);

    assert.equal((await call('GET', '/admin/stats', { cookie })).status, 403);
    assert.equal((await call('DELETE', `/requests/${request.id}`, { cookie })).status, 403);
  });

  test('validation errors return field details', async () => {
    const res = await call('POST', '/auth/register', { body: { fullName: '', email: 'bad', password: '123' } });
    assert.equal(res.status, 400);
    const { error } = await res.json();
    assert.equal(error.code, 'VALIDATION_ERROR');
    assert.ok(error.details.email && error.details.password && error.details.fullName);
  });

  test('logout destroys the server-side session', async () => {
    const cookie = await register('logout@example.com');
    assert.equal((await call('POST', '/auth/logout', { cookie })).status, 204);
    assert.equal((await call('GET', '/auth/me', { cookie })).status, 401);
  });

  test('admin can see stats and auth logs', async () => {
    const bcrypt = require('bcryptjs');
    await container.repos.userRepo.create({
      fullName: 'Root Admin',
      email: 'root@example.com',
      passwordHash: bcrypt.hashSync('Adm1n#Pass', 4),
      role: 'admin',
    });
    const login = await call('POST', '/auth/login', { body: { email: 'root@example.com', password: 'Adm1n#Pass' } });
    assert.equal(login.status, 200);
    const cookie = sessionCookieOf(login).split(';')[0];
    assert.equal((await call('GET', '/admin/stats', { cookie })).status, 200);
    const logs = await (await call('GET', '/admin/auth-logs', { cookie })).json();
    assert.ok(logs.data.logs.length > 0);
  });
});
