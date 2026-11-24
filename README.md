# ServiceHub – Service Request Management System

ServiceHub is a full-stack web application that helps a business manage customer
service requests. **Customers** register, log in, submit requests (title, description,
category, priority), follow their status live and chat with the support agent.
**Employees** work through the queue of requests assigned to them and move them
through the workflow (*assigned → in progress → resolved*). **Administrators** see
every request, assign them to employees, edit or delete them, manage user roles and
accounts, view statistics and audit the authentication security log.

The backend is a Node.js/Express REST API (JSON) backed by a MySQL database. It is
served only over **HTTPS**, uses **secure WebSockets (wss://)** for real-time
notifications, and plain **HTTP** only to redirect to HTTPS. Sessions are server-side
and identified by an `HttpOnly; Secure; SameSite=Strict` cookie. Passwords are hashed
with bcrypt and personal data (phone numbers) is encrypted at rest with AES-256-GCM.

## Features

| Area | What it does |
|------|--------------|
| Authentication | Sign up, log in, log out, password policy, account lock-out after 5 failures, session idle timeout (30 min) and absolute expiry (2 h) |
| Profile | View/update name and phone, change password (signs out other devices), light/dark theme stored in a cookie |
| Service requests | Create, list with search / filters / pagination, view, edit while pending, cancel, confirm or re-open a resolution |
| Workflow | State machine `pending → assigned → in_progress → resolved → closed` (+ `cancelled`), role-based transitions, full status history |
| Comments | Conversation per request; staff can add internal notes hidden from customers |
| Admin | Statistics dashboard, assign/unassign/delete requests, change roles, activate/deactivate accounts, authentication log viewer |
| Real time | WebSocket push notifications (new request, assigned, status changed, new comment) |
| Cookies | `sh_sid` session, `sh_recent` recently-viewed tracking, `sh_theme` preference |

## Project structure

```
servicehub/
├── backend/
│   ├── src/
│   │   ├── config/          environment-based configuration
│   │   ├── db/              schema.sql, connection pool (singleton), init script
│   │   ├── repositories/    data-access layer (Repository pattern) + contracts (interfaces)
│   │   ├── domain/          request workflow state machine
│   │   ├── services/        business logic (Auth, User, Request, NotificationHub)
│   │   ├── controllers/     HTTP <-> service translation
│   │   ├── middleware/      authentication, RBAC, security headers, CSRF guard, errors
│   │   ├── routes/          REST route table
│   │   ├── websocket/       wss:// notification server
│   │   ├── utils/           validation, crypto, cookies, errors, logger
│   │   ├── container.js     dependency-injection composition root
│   │   ├── app.js           Express app factory
│   │   └── server.js        HTTPS + HTTP-redirect entry point
│   ├── tests/               unit + integration tests (node:test, in-memory repositories)
│   └── scripts/             development certificate generator
└── frontend/                HTML / CSS / vanilla JavaScript (ES modules)
    ├── *.html               index, login, register, dashboard, request, profile, admin
    ├── css/styles.css
    └── js/                  api client, UI helpers, realtime client, one script per page
```

## Third-party packages

| Package | Purpose |
|---------|---------|
| [express](https://expressjs.com/) | HTTP server and routing |
| [mysql2](https://github.com/sidorares/node-mysql2) | MySQL driver with prepared statements and connection pooling |
| [bcryptjs](https://github.com/dcodeIO/bcrypt.js) | Password hashing |
| [helmet](https://helmetjs.github.io/) | Security headers (CSP, HSTS, X-Frame-Options, …) |
| [express-rate-limit](https://github.com/express-rate-limit/express-rate-limit) | Brute-force / abuse protection |
| [cookie-parser](https://github.com/expressjs/cookie-parser) | Cookie parsing |
| [ws](https://github.com/websockets/ws) | WebSocket server |
| [dotenv](https://github.com/motdotla/dotenv) | Loads configuration from `.env` |
| [selfsigned](https://github.com/jfromaniello/selfsigned) *(dev)* | Generates the local HTTPS certificate |
| [Lucide icons](https://lucide.dev/) | Free (ISC) SVG icons used in the UI |

No frontend framework is used; the UI is plain HTML, CSS and JavaScript.

## Running the project

**Requirements:** Node.js 20+ and MySQL 8 (local, or a cloud MySQL service).

1. Create a MySQL user for the app (in the MySQL shell, as root):
   ```sql
   CREATE USER 'servicehub_app'@'localhost' IDENTIFIED BY 'choose_a_password';
   GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, INDEX, REFERENCES ON servicehub.* TO 'servicehub_app'@'localhost';
   ```
2. Install and configure the backend:
   ```bash
   cd backend
   npm install
   cp .env.example .env        # then edit DB_PASSWORD and DATA_ENCRYPTION_KEY
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # paste into DATA_ENCRYPTION_KEY
   ```
   Wrap any value that contains `#` in double quotes (e.g. `SEED_ADMIN_PASSWORD="Admin#Pass2026"`):
   dotenv treats an unquoted `#` as the start of a comment. `db:init` refuses seed passwords that
   do not meet the password policy, so a truncated password is caught immediately.
3. Create the tables and the seed admin/employee accounts:
   ```bash
   npm run db:init
   ```
4. Create a development HTTPS certificate and start the server:
   ```bash
   npm run cert
   npm start
   ```
5. Open **https://localhost:3443** (accept the self-signed certificate warning once).
   Log in with the seed accounts from `.env` or register a new customer.

## Cloud deployment (Render + managed MySQL)

The repository contains a Render blueprint (`render.yaml`):

1. Create a managed MySQL service (e.g. Aiven free plan) and note host, port, user, password and its CA certificate.
2. In Render choose **New → Blueprint**, select this repository and fill in the secret values it asks for
   (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_CA_CERT`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`).
   `DATA_ENCRYPTION_KEY` is generated by Render automatically.
3. Each build runs `npm run db:init` (idempotent) and starts the server with `TLS_TERMINATED_BY_PROXY=true`:
   Render's load balancer serves HTTPS/WSS with a trusted certificate, the app redirects any plain-HTTP
   request to HTTPS, trusts `X-Forwarded-For` for logging/rate limiting and verifies the database's TLS
   certificate (`DB_SSL=true` + `DB_CA_CERT`).

## Tests

```bash
cd backend
npm test
```

58 unit and integration tests cover validation, encryption, the workflow state machine,
the authentication service (lock-out, idle timeout, session rotation, logging), the
request service (role scoping, lifecycle, internal comments) and the HTTP layer
(cookie flags, security headers, CSRF guard, role guards, HTTPS enforcement behind a proxy). They run against in-memory
repositories that implement the same contracts as the MySQL repositories, so no
database is needed.
