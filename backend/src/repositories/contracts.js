/**
 * Repository "interfaces".
 *
 * JavaScript has no `interface` keyword, so each contract lists the methods a
 * repository must provide. The dependency container checks every injected
 * repository against its contract at start-up (fail fast). The MySQL
 * repositories and the in-memory fakes used by the unit tests both implement
 * the same contracts, which is what lets the services be tested without a
 * database (Dependency Inversion Principle).
 */
const contracts = {
  UserRepository: [
    'create',
    'findById',
    'findByEmail',
    'list',
    'updateProfile',
    'updatePassword',
    'recordFailedLogin',
    'recordSuccessfulLogin',
    'setRole',
    'setActive',
  ],
  SessionRepository: ['create', 'findById', 'touch', 'delete', 'deleteByUser', 'deleteExpired'],
  RequestRepository: [
    'create',
    'findById',
    'list',
    'update',
    'delete',
    'addHistory',
    'getHistory',
    'findByIds',
    'stats',
  ],
  CommentRepository: ['create', 'listByRequest'],
  AuthLogRepository: ['log', 'list'],
};

function assertImplements(name, impl) {
  const missing = (contracts[name] || []).filter((m) => typeof impl?.[m] !== 'function');
  if (missing.length) {
    throw new Error(`${name} implementation is missing: ${missing.join(', ')}`);
  }
  return impl;
}

module.exports = { contracts, assertImplements };
