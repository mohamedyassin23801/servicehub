process.env.NODE_ENV = 'test';
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const v = require('../src/utils/validators');

describe('password policy', () => {
  test('accepts a strong password', () => {
    assert.equal(v.passwordProblems('Str0ng#Pass'), null);
  });

  for (const [pw, why] of [
    ['Sh0rt#', 'too short'],
    ['alllower#1', 'no upper-case'],
    ['ALLUPPER#1', 'no lower-case'],
    ['NoDigits#x', 'no digit'],
    ['NoSymbol12', 'no symbol'],
    [`A1#${'a'.repeat(80)}`, 'over 72 bytes'],
  ]) {
    test(`rejects password with ${why}`, () => assert.ok(v.passwordProblems(pw)));
  }
});

describe('validateRegistration', () => {
  test('normalises email and trims name', () => {
    const out = v.validateRegistration({
      fullName: '  Mohamed Ali ',
      email: ' User@Example.COM ',
      password: 'Str0ng#Pass',
    });
    assert.equal(out.fullName, 'Mohamed Ali');
    assert.equal(out.email, 'user@example.com');
    assert.equal(out.phone, null);
  });

  test('reports every invalid field', () => {
    assert.throws(
      () => v.validateRegistration({ fullName: '<script>', email: 'nope', password: 'x', phone: 'abc' }),
      (err) => {
        assert.equal(err.status, 400);
        assert.deepEqual(Object.keys(err.details).sort(), ['email', 'fullName', 'password', 'phone']);
        return true;
      }
    );
  });
});

describe('validateRequestInput', () => {
  test('applies defaults for category and priority', () => {
    const out = v.validateRequestInput({ title: 'Router broken', description: 'Internet keeps dropping every hour' });
    assert.equal(out.category, 'general');
    assert.equal(out.priority, 'medium');
  });

  test('rejects unknown enum values', () => {
    assert.throws(() =>
      v.validateRequestInput({ title: 'Valid title', description: 'Valid description here', priority: 'critical' })
    );
  });

  test('partial update requires at least one field', () => {
    assert.throws(() => v.validateRequestInput({}, { partial: true }));
    assert.deepEqual(v.validateRequestInput({ priority: 'high' }, { partial: true }), { priority: 'high' });
  });
});

describe('validateRequestQuery', () => {
  test('clamps pagination', () => {
    const q = v.validateRequestQuery({ page: '-3', pageSize: '1000' });
    assert.equal(q.page, 1);
    assert.equal(q.pageSize, 100);
  });
});

describe('parseId', () => {
  test('accepts positive integers only', () => {
    assert.equal(v.parseId('42'), 42);
    for (const bad of ['0', '-1', '1.5', 'abc', '1 OR 1=1']) assert.throws(() => v.parseId(bad));
  });
});
