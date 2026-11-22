const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { buildTestContainer } = require('./helpers/memoryRepos');

const validRequest = {
  title: 'Internet connection drops',
  description: 'The connection drops every evening between 8 and 10 pm.',
  category: 'technical',
  priority: 'high',
};

describe('RequestService', () => {
  let c;
  let customer;
  let other;
  let employee;
  let employee2;
  let admin;
  let events;

  beforeEach(async () => {
    c = buildTestContainer();
    const mk = (fullName, email, role) => c.repos.userRepo.create({ fullName, email, passwordHash: 'x', role });
    customer = await mk('Cathy Customer', 'cathy@example.com', 'customer');
    other = await mk('Oscar Other', 'oscar@example.com', 'customer');
    employee = await mk('Eve Employee', 'eve@example.com', 'employee');
    employee2 = await mk('Ed Employee', 'ed@example.com', 'employee');
    admin = await mk('Adam Admin', 'adam@example.com', 'admin');
    events = [];
    c.notifier.subscribe((e) => events.push(e));
  });

  test('customer creates a request; history and admin notification are recorded', async () => {
    const r = await c.requestService.create(customer, validRequest);
    assert.equal(r.status, 'pending');
    assert.equal(r.customerId, customer.id);
    assert.equal(c.db.history.length, 1);
    assert.equal(events[0].type, 'request.created');
    assert.deepEqual(events[0].roles, ['admin']);
  });

  test('staff cannot create requests', async () => {
    await assert.rejects(c.requestService.create(admin, validRequest), { status: 403 });
  });

  test('list is scoped by role', async () => {
    await c.requestService.create(customer, validRequest);
    await c.requestService.create(other, validRequest);
    assert.equal((await c.requestService.list(customer, {})).total, 1);
    assert.equal((await c.requestService.list(admin, {})).total, 2);
    assert.equal((await c.requestService.list(employee, {})).total, 0);
  });

  test("other customers get 404 for someone else's request", async () => {
    const r = await c.requestService.create(customer, validRequest);
    await assert.rejects(c.requestService.get(other, r.id), { status: 404 });
  });

  test('full lifecycle: assign -> in progress -> resolved -> closed', async () => {
    const r = await c.requestService.create(customer, validRequest);

    const assigned = await c.requestService.assign(admin, r.id, employee.id);
    assert.equal(assigned.status, 'assigned');
    assert.equal(assigned.assignedTo, employee.id);
    assert.ok(events.some((e) => e.type === 'request.assigned' && e.recipients.includes(employee.id)));

    await assert.rejects(c.requestService.changeStatus(employee2, r.id, { status: 'in_progress' }), { status: 404 });
    await c.requestService.changeStatus(employee, r.id, { status: 'in_progress' });
    const resolved = await c.requestService.changeStatus(employee, r.id, { status: 'resolved', note: 'Replaced router' });
    assert.ok(resolved.resolvedAt);

    const closed = await c.requestService.changeStatus(customer, r.id, { status: 'closed' });
    assert.equal(closed.status, 'closed');
    assert.deepEqual(
      c.db.history.map((h) => h.newStatus),
      ['pending', 'assigned', 'in_progress', 'resolved', 'closed']
    );
  });

  test('invalid transitions are rejected', async () => {
    const r = await c.requestService.create(customer, validRequest);
    await assert.rejects(c.requestService.changeStatus(admin, r.id, { status: 'resolved' }), { status: 400 });
    await assert.rejects(c.requestService.changeStatus(customer, r.id, { status: 'assigned' }), { status: 400 });
  });

  test('cannot assign to a non-employee', async () => {
    const r = await c.requestService.create(customer, validRequest);
    await assert.rejects(c.requestService.assign(admin, r.id, other.id), { status: 400 });
  });

  test('customer can edit only while pending', async () => {
    const r = await c.requestService.create(customer, validRequest);
    const edited = await c.requestService.updateDetails(customer, r.id, { priority: 'urgent' });
    assert.equal(edited.priority, 'urgent');
    await c.requestService.assign(admin, r.id, employee.id);
    await assert.rejects(c.requestService.updateDetails(customer, r.id, { priority: 'low' }), { status: 403 });
  });

  test('internal comments are hidden from customers', async () => {
    const r = await c.requestService.create(customer, validRequest);
    await c.requestService.assign(admin, r.id, employee.id);
    await c.requestService.addComment(employee, r.id, { body: 'Customer line is faulty', isInternal: true });
    await c.requestService.addComment(employee, r.id, { body: 'We are on it!' });
    // a customer trying to post an internal note gets a public one
    const cc = await c.requestService.addComment(customer, r.id, { body: 'Thanks', isInternal: true });
    assert.equal(cc.isInternal, false);

    assert.equal((await c.requestService.listComments(customer, r.id)).length, 2);
    assert.equal((await c.requestService.listComments(employee, r.id)).length, 3);
  });

  test('only admins can delete', async () => {
    const r = await c.requestService.create(customer, validRequest);
    await assert.rejects(c.requestService.remove(customer, r.id), { status: 403 });
    await c.requestService.remove(admin, r.id);
    assert.equal(c.db.requests.length, 0);
  });
});
