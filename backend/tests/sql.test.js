process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { limitClause } = require('../src/repositories/sql');

test('builds LIMIT/OFFSET from page numbers', () => {
  assert.equal(limitClause(1, 20), 'LIMIT 20 OFFSET 0');
  assert.equal(limitClause(3, 10), 'LIMIT 10 OFFSET 20');
});

test('clamps out-of-range values', () => {
  assert.equal(limitClause(0, 0), 'LIMIT 1 OFFSET 0');
  assert.equal(limitClause(-5, 1000), 'LIMIT 100 OFFSET 0');
});

test('never lets text reach the SQL (injection-safe)', () => {
  assert.equal(limitClause('2; DROP TABLE users', '5 OR 1=1'), 'LIMIT 5 OFFSET 5');
  assert.equal(limitClause('abc', 'xyz'), 'LIMIT 1 OFFSET 0');
});
