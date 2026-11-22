-- =====================================================================
-- ServiceHub database schema (MySQL 8.x, InnoDB, utf8mb4)
-- =====================================================================

-- ---------------------------------------------------------------------
-- users: every account (customers, employees and administrators)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id                     INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  full_name              VARCHAR(100)  NOT NULL,
  email                  VARCHAR(255)  NOT NULL,
  password_hash          VARCHAR(255)  NOT NULL,              -- bcrypt hash, never the password
  phone_encrypted        VARCHAR(255)  NULL,                  -- AES-256-GCM ciphertext (PII at rest)
  role                   ENUM('customer','employee','admin') NOT NULL DEFAULT 'customer',
  is_active              TINYINT(1)    NOT NULL DEFAULT 1,
  failed_login_attempts  INT UNSIGNED  NOT NULL DEFAULT 0,
  locked_until           DATETIME      NULL,
  last_login_at          DATETIME      NULL,
  created_at             DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- sessions: server-side session store. The cookie holds a random token;
-- only its SHA-256 hash is stored here, so a DB leak cannot hijack sessions.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sessions (
  id            CHAR(64)      NOT NULL,                       -- SHA-256(token) hex
  user_id       INT UNSIGNED  NOT NULL,
  ip_address    VARCHAR(45)   NULL,
  user_agent    VARCHAR(255)  NULL,
  created_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at    DATETIME      NOT NULL,
  PRIMARY KEY (id),
  KEY idx_sessions_user (user_id),
  KEY idx_sessions_expires (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- service_requests: the core business entity
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS service_requests (
  id            INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  customer_id   INT UNSIGNED  NOT NULL,
  assigned_to   INT UNSIGNED  NULL,
  title         VARCHAR(150)  NOT NULL,
  description   TEXT          NOT NULL,
  category      ENUM('technical','billing','account','installation','general') NOT NULL DEFAULT 'general',
  priority      ENUM('low','medium','high','urgent') NOT NULL DEFAULT 'medium',
  status        ENUM('pending','assigned','in_progress','resolved','closed','cancelled') NOT NULL DEFAULT 'pending',
  created_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  resolved_at   DATETIME      NULL,
  PRIMARY KEY (id),
  KEY idx_requests_customer (customer_id),
  KEY idx_requests_assigned (assigned_to),
  KEY idx_requests_status (status),
  CONSTRAINT fk_requests_customer FOREIGN KEY (customer_id)
    REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_requests_assignee FOREIGN KEY (assigned_to)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- request_comments: conversation on a request (internal = staff only)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS request_comments (
  id           INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  request_id   INT UNSIGNED  NOT NULL,
  user_id      INT UNSIGNED  NOT NULL,
  body         TEXT          NOT NULL,
  is_internal  TINYINT(1)    NOT NULL DEFAULT 0,
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_comments_request (request_id),
  CONSTRAINT fk_comments_request FOREIGN KEY (request_id)
    REFERENCES service_requests (id) ON DELETE CASCADE,
  CONSTRAINT fk_comments_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- request_history: audit trail of every status change / assignment
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS request_history (
  id           INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  request_id   INT UNSIGNED  NOT NULL,
  changed_by   INT UNSIGNED  NULL,
  old_status   VARCHAR(20)   NULL,
  new_status   VARCHAR(20)   NOT NULL,
  note         VARCHAR(255)  NULL,
  created_at   DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_history_request (request_id),
  CONSTRAINT fk_history_request FOREIGN KEY (request_id)
    REFERENCES service_requests (id) ON DELETE CASCADE,
  CONSTRAINT fk_history_user FOREIGN KEY (changed_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ---------------------------------------------------------------------
-- auth_logs: security log of authentication events (success/failure, IP, time)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auth_logs (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id          INT UNSIGNED  NULL,
  email_attempted  VARCHAR(255)  NULL,
  event            ENUM('register','login','logout','password_change','account_locked','session_expired') NOT NULL,
  success          TINYINT(1)    NOT NULL,
  reason           VARCHAR(100)  NULL,
  ip_address       VARCHAR(45)   NULL,
  user_agent       VARCHAR(255)  NULL,
  created_at       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_auth_logs_created (created_at),
  KEY idx_auth_logs_user (user_id),
  CONSTRAINT fk_auth_logs_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
