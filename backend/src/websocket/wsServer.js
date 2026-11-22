/**
 * Real-time notifications over WebSockets (wss:// on the HTTPS server).
 *
 * Handshake security:
 *  - the upgrade request must come from an allowed Origin (prevents
 *    cross-site WebSocket hijacking)
 *  - it must carry a valid HttpOnly session cookie – the same session as the
 *    REST API, so no token is ever exposed to JavaScript
 *
 * The server subscribes to the NotificationHub (Observer) and forwards each
 * event to the sockets of its recipients and/or roles.
 */
const { WebSocketServer } = require('ws');
const config = require('../config');
const logger = require('../utils/logger');

/** The raw upgrade request bypasses Express, so cookies are parsed here. */
function parseCookies(header = '') {
  return Object.fromEntries(
    header
      .split(';')
      .map((part) => part.trim().split('='))
      .filter(([k, v]) => k && v !== undefined)
      .map(([k, ...v]) => [k, decodeURIComponent(v.join('='))])
  );
}

function attachWebSocketServer(server, { authService, notifier }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 });
  /** userId -> Set<{ ws, role }> */
  const clients = new Map();

  server.on('upgrade', async (req, socket, head) => {
    const reject = (code, text) => {
      socket.write(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\n\r\n`);
      socket.destroy();
    };
    try {
      const url = new URL(req.url, 'https://placeholder');
      if (url.pathname !== '/ws') return reject(404, 'Not Found');
      if (!config.server.allowedOrigins.includes(req.headers.origin)) return reject(403, 'Forbidden');

      const token = parseCookies(req.headers.cookie)[config.cookies.sessionName];
      const session = await authService.validateSession(token, {
        ip: req.socket.remoteAddress,
        userAgent: req.headers['user-agent'],
      });
      if (!session) return reject(401, 'Unauthorized');

      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, session.user));
    } catch (err) {
      logger.error('WebSocket upgrade failed', { error: err.message });
      reject(500, 'Internal Server Error');
    }
  });

  wss.on('connection', (ws, user) => {
    const entry = { ws, role: user.role };
    if (!clients.has(user.id)) clients.set(user.id, new Set());
    clients.get(user.id).add(entry);
    ws.isAlive = true;

    ws.on('pong', () => {
      ws.isAlive = true;
    });
    // Clients only listen; ignore anything they send apart from a ping.
    ws.on('message', (raw) => {
      if (String(raw) === 'ping') ws.send(JSON.stringify({ type: 'pong' }));
    });
    ws.on('close', () => {
      const set = clients.get(user.id);
      set?.delete(entry);
      if (set && !set.size) clients.delete(user.id);
    });

    ws.send(JSON.stringify({ type: 'welcome', message: `Connected as ${user.fullName}` }));
  });

  const unsubscribe = notifier.subscribe((event) => {
    const payload = JSON.stringify({ type: 'notification', event });
    for (const [userId, set] of clients) {
      if (userId === event.exclude) continue;
      for (const { ws, role } of set) {
        const targeted = event.recipients.includes(userId) || (event.roles || []).includes(role);
        if (targeted && ws.readyState === ws.OPEN) ws.send(payload);
      }
    }
  });

  // Heartbeat: drop dead connections every 30s.
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.isAlive) {
        ws.terminate();
        continue;
      }
      ws.isAlive = false;
      ws.ping();
    }
  }, 30_000);

  wss.on('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
  });

  return wss;
}

module.exports = { attachWebSocketServer, parseCookies };
