/**
 * Cloud mode: behind a TLS-terminating load balancer (TLS_TERMINATED_BY_PROXY=true).
 * Runs in its own process (node --test isolates files), so the env vars below
 * are in place before the config module is loaded.
 */
process.env.TLS_TERMINATED_BY_PROXY = 'true';
process.env.ALLOWED_ORIGINS = 'https://servicehub.example.com';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestContainer } = require('./helpers/memoryRepos');
const createApp = require('../src/app');

let server;
let base;
let container;

before(async () => {
  container = buildTestContainer();
  server = createApp(container, { serveFrontend: false }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

test('request that reached the proxy over plain HTTP is redirected to HTTPS', async () => {
  const res = await fetch(`${base}/api/health?x=1`, {
    redirect: 'manual',
    headers: { 'x-forwarded-proto': 'http' },
  });
  assert.equal(res.status, 301);
  // same host and path, but https:// (fetch does not allow overriding the Host header)
  assert.equal(res.headers.get('location'), `${base.replace('http://', 'https://')}/api/health?x=1`);
});

test('request forwarded as HTTPS is served normally', async () => {
  const res = await fetch(`${base}/api/health`, { headers: { 'x-forwarded-proto': 'https' } });
  assert.equal(res.status, 200);
});

test('client IP from X-Forwarded-For is used in the security log', async () => {
  await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-forwarded-proto': 'https',
      'x-forwarded-for': '203.0.113.9',
      origin: 'https://servicehub.example.com',
    },
    body: JSON.stringify({ email: 'nobody@example.com', password: 'Wrong#Pass1' }),
  });
  assert.equal(container.db.authLogs.at(-1).ip, '203.0.113.9');
});
