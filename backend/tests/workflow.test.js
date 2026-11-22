process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const wf = require('../src/domain/requestWorkflow');

test('terminal states have no exits', () => {
  assert.deepEqual(wf.TRANSITIONS.closed, []);
  assert.deepEqual(wf.TRANSITIONS.cancelled, []);
});

test('customer may cancel early but not resolve', () => {
  assert.ok(wf.canTransition('customer', 'pending', 'cancelled'));
  assert.ok(!wf.canTransition('customer', 'in_progress', 'resolved'));
  assert.ok(!wf.canTransition('customer', 'in_progress', 'cancelled'));
});

test('employee moves work forward only', () => {
  assert.ok(wf.canTransition('employee', 'assigned', 'in_progress'));
  assert.ok(wf.canTransition('employee', 'in_progress', 'resolved'));
  assert.ok(!wf.canTransition('employee', 'resolved', 'closed'));
  assert.ok(!wf.canTransition('employee', 'pending', 'cancelled'));
});

test('admin can do any valid transition but not invalid ones', () => {
  assert.ok(wf.canTransition('admin', 'resolved', 'closed'));
  assert.ok(!wf.canTransition('admin', 'closed', 'pending'));
  assert.ok(!wf.canTransition('admin', 'pending', 'resolved'));
});

test('visibility rules', () => {
  const req = { customerId: 1, assignedTo: 2 };
  assert.ok(wf.canView({ id: 1, role: 'customer' }, req));
  assert.ok(!wf.canView({ id: 3, role: 'customer' }, req));
  assert.ok(wf.canView({ id: 2, role: 'employee' }, req));
  assert.ok(!wf.canView({ id: 4, role: 'employee' }, req));
  assert.ok(wf.canView({ id: 9, role: 'admin' }, req));
});
