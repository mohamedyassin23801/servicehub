/**
 * Composition root – Dependency Injection / Factory.
 *
 * The only place where concrete classes are wired together. Repositories are
 * checked against their contracts, then injected into services, which are
 * injected into controllers. Tests call buildServices() with in-memory
 * repositories instead of MySQL ones.
 */
const config = require('./config');
const { assertImplements } = require('./repositories/contracts');
const { createCipherSuite } = require('./utils/crypto');
const AuthService = require('./services/AuthService');
const UserService = require('./services/UserService');
const RequestService = require('./services/RequestService');
const NotificationHub = require('./services/NotificationHub');
const authController = require('./controllers/authController');
const userController = require('./controllers/userController');
const requestController = require('./controllers/requestController');
const adminController = require('./controllers/adminController');

function buildServices(repos, options = {}) {
  const userRepo = assertImplements('UserRepository', repos.userRepo);
  const sessionRepo = assertImplements('SessionRepository', repos.sessionRepo);
  const requestRepo = assertImplements('RequestRepository', repos.requestRepo);
  const commentRepo = assertImplements('CommentRepository', repos.commentRepo);
  const authLogRepo = assertImplements('AuthLogRepository', repos.authLogRepo);

  const cipher = options.cipher || createCipherSuite(options.encryptionKey || config.security.encryptionKey);
  const settings = { ...config.security, ...(options.settings || {}) };
  const notifier = options.notifier || new NotificationHub();
  const now = options.now;

  const authService = new AuthService({ userRepo, sessionRepo, authLogRepo, cipher, settings, now });
  const userService = new UserService({ userRepo, sessionRepo, authService, cipher });
  const requestService = new RequestService({ requestRepo, commentRepo, userRepo, notifier, now });

  return {
    repos: { userRepo, sessionRepo, requestRepo, commentRepo, authLogRepo },
    notifier,
    authService,
    userService,
    requestService,
    controllers: {
      auth: authController(authService),
      users: userController({ userService, authService }),
      requests: requestController(requestService),
      admin: adminController({ requestService, authLogRepo }),
    },
  };
}

/** Production wiring: MySQL repositories sharing the singleton pool. */
function buildMySqlContainer() {
  const { getPool } = require('./db/pool');
  const UserRepository = require('./repositories/UserRepository');
  const SessionRepository = require('./repositories/SessionRepository');
  const RequestRepository = require('./repositories/RequestRepository');
  const CommentRepository = require('./repositories/CommentRepository');
  const AuthLogRepository = require('./repositories/AuthLogRepository');
  const db = getPool();
  return buildServices({
    userRepo: new UserRepository(db),
    sessionRepo: new SessionRepository(db),
    requestRepo: new RequestRepository(db),
    commentRepo: new CommentRepository(db),
    authLogRepo: new AuthLogRepository(db),
  });
}

module.exports = { buildServices, buildMySqlContainer };
