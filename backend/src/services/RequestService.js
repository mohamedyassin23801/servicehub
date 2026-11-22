/**
 * Service-request business logic: create, list, view, edit, workflow
 * (status changes / assignment), comments, history and statistics.
 * Every method receives the acting user and enforces authorisation itself,
 * so the rules hold no matter which controller or transport calls it.
 */
const AppError = require('../utils/AppError');
const {
  validateRequestInput,
  validateStatusChange,
  validateComment,
  validateRequestQuery,
} = require('../utils/validators');
const workflow = require('../domain/requestWorkflow');

const STATUS_LABEL = {
  pending: 'Pending',
  assigned: 'Assigned',
  in_progress: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
  cancelled: 'Cancelled',
};

class RequestService {
  constructor({ requestRepo, commentRepo, userRepo, notifier, now = () => new Date() }) {
    this.requests = requestRepo;
    this.comments = commentRepo;
    this.users = userRepo;
    this.notifier = notifier;
    this.now = now;
  }

  async create(user, body) {
    if (user.role !== 'customer') throw AppError.forbidden('Only customers can submit service requests');
    const input = validateRequestInput(body);
    const request = await this.requests.create({ customerId: user.id, ...input });
    await this.requests.addHistory({
      requestId: request.id,
      changedBy: user.id,
      oldStatus: null,
      newStatus: 'pending',
      note: 'Request submitted',
    });
    this.notify('request.created', request, {
      roles: ['admin'],
      message: `New ${request.priority} request #${request.id}: ${request.title}`,
    });
    return request;
  }

  /** Customers see their own, employees their assigned ones, admins everything. */
  async list(user, query) {
    const filters = validateRequestQuery(query);
    if (user.role === 'customer') filters.customerId = user.id;
    if (user.role === 'employee') filters.assignedTo = user.id;
    const { items, total } = await this.requests.list(filters);
    return { items, page: filters.page, pageSize: filters.pageSize, total };
  }

  async get(user, id) {
    const request = await this.requests.findById(id);
    // 404 (not 403) for other people's requests so ids cannot be probed.
    if (!request || !workflow.canView(user, request)) throw AppError.notFound('Request not found');
    return request;
  }

  async getMany(user, ids) {
    const list = await this.requests.findByIds(ids);
    return list.filter((r) => workflow.canView(user, r));
  }

  async updateDetails(user, id, body) {
    const request = await this.get(user, id);
    if (!workflow.canEditDetails(user, request)) {
      throw AppError.forbidden('This request can no longer be edited');
    }
    const input = validateRequestInput(body, { partial: true });
    return this.requests.update(id, input);
  }

  async changeStatus(user, id, body) {
    const { status, note } = validateStatusChange(body);
    const request = await this.get(user, id);

    if (status === 'assigned' && request.status === 'pending') {
      throw AppError.badRequest('Use the assign action to assign a request to an employee');
    }
    if (!workflow.isValidTransition(request.status, status)) {
      throw AppError.badRequest(`Cannot move a request from "${request.status}" to "${status}"`);
    }
    if (!workflow.canTransition(user.role, request.status, status)) {
      throw AppError.forbidden(`Your role cannot move a request from "${request.status}" to "${status}"`);
    }

    const changes = { status };
    if (status === 'resolved') changes.resolvedAt = this.now();
    if (status === 'in_progress' && request.status === 'resolved') changes.resolvedAt = null;
    if (status === 'pending') changes.assignedTo = null; // un-assign

    const updated = await this.requests.update(id, changes);
    await this.requests.addHistory({ requestId: id, changedBy: user.id, oldStatus: request.status, newStatus: status, note });

    this.notify('request.status_changed', updated, {
      recipients: [updated.customerId, updated.assignedTo, request.assignedTo],
      roles: ['admin'],
      exclude: user.id,
      message: `Request #${id} is now ${STATUS_LABEL[status]}`,
    });
    return updated;
  }

  async assign(admin, id, employeeId) {
    if (admin.role !== 'admin') throw AppError.forbidden();
    const employeeIdNum = Number(employeeId);
    if (!Number.isInteger(employeeIdNum) || employeeIdNum <= 0) {
      throw AppError.badRequest('Some fields are invalid', { employeeId: 'Choose an employee' });
    }
    const request = await this.get(admin, id);
    if (['resolved', 'closed', 'cancelled'].includes(request.status)) {
      throw AppError.badRequest(`A ${request.status} request cannot be assigned`);
    }
    const employee = await this.users.findById(employeeIdNum);
    if (!employee || employee.role !== 'employee' || !employee.isActive) {
      throw AppError.badRequest('Some fields are invalid', { employeeId: 'Choose an active employee' });
    }

    const newStatus = request.status === 'pending' ? 'assigned' : request.status;
    const updated = await this.requests.update(id, { assignedTo: employee.id, status: newStatus });
    await this.requests.addHistory({
      requestId: id,
      changedBy: admin.id,
      oldStatus: request.status,
      newStatus,
      note: `Assigned to ${employee.fullName}`,
    });

    this.notify('request.assigned', updated, {
      recipients: [employee.id],
      message: `Request #${id} has been assigned to you`,
    });
    this.notify('request.status_changed', updated, {
      recipients: [updated.customerId],
      message: `Request #${id} was assigned to a support agent`,
    });
    return updated;
  }

  async remove(admin, id) {
    if (admin.role !== 'admin') throw AppError.forbidden();
    const request = await this.requests.findById(id);
    if (!request) throw AppError.notFound('Request not found');
    await this.requests.delete(id);
    this.notify('request.deleted', request, {
      recipients: [request.customerId, request.assignedTo],
      message: `Request #${id} was removed by an administrator`,
    });
  }

  async addComment(user, id, body) {
    const request = await this.get(user, id);
    const input = validateComment(body);
    if (input.isInternal && !workflow.isStaff(user)) input.isInternal = false;
    if (['closed', 'cancelled'].includes(request.status)) {
      throw AppError.badRequest('Comments are closed for this request');
    }
    const comment = await this.comments.create({ requestId: id, userId: user.id, ...input });

    const recipients = input.isInternal
      ? [request.assignedTo]
      : [request.customerId, request.assignedTo];
    this.notify('request.commented', request, {
      recipients,
      roles: input.isInternal ? ['admin'] : [],
      exclude: user.id,
      message: `New comment on request #${id}`,
    });
    return comment;
  }

  async listComments(user, id) {
    await this.get(user, id);
    return this.comments.listByRequest(id, { includeInternal: workflow.isStaff(user) });
  }

  async history(user, id) {
    await this.get(user, id);
    return this.requests.getHistory(id);
  }

  async stats() {
    return this.requests.stats();
  }

  notify(type, request, { recipients = [], roles = [], exclude = null, message }) {
    if (!this.notifier) return;
    const ids = [...new Set(recipients.filter((r) => r && r !== exclude))];
    this.notifier.publish(type, {
      recipients: ids,
      roles,
      exclude,
      message,
      requestId: request.id,
      status: request.status,
    });
  }
}

module.exports = RequestService;
