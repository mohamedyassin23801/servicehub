/**
 * Entry point.
 *
 *  - HTTPS server (TLS) on HTTPS_PORT serves the REST API, the frontend and
 *    the secure WebSocket endpoint wss://host/ws
 *  - plain HTTP server on HTTP_PORT only answers with 301 redirects to HTTPS
 *  - expired sessions are purged every 15 minutes
 *  - graceful shutdown closes servers and the DB pool on SIGINT/SIGTERM
 */
const fs = require('fs');
const http = require('http');
const https = require('https');
const config = require('./config');
const logger = require('./utils/logger');
const createApp = require('./app');
const { buildMySqlContainer } = require('./container');
const { attachWebSocketServer } = require('./websocket/wsServer');
const { closePool } = require('./db/pool');

function loadTls() {
  try {
    return {
      key: fs.readFileSync(config.server.tlsKeyPath),
      cert: fs.readFileSync(config.server.tlsCertPath),
      minVersion: 'TLSv1.2',
    };
  } catch {
    console.error(
      `✖ TLS certificate not found (${config.server.tlsCertPath}).\n` +
        '  Run "npm run cert" to create a development certificate.'
    );
    process.exit(1);
  }
}

/**
 * Cloud mode (TLS_TERMINATED_BY_PROXY=true): the platform's load balancer holds the
 * real certificate and terminates HTTPS/WSS; it forwards to this process on $PORT.
 * The app redirects any request that reached the proxy over plain HTTP (see enforceHttps).
 */
function startBehindProxy(container, app) {
  const server = http.createServer(app);
  const wss = attachWebSocketServer(server, container);
  const port = config.server.port || config.server.httpPort;
  server.listen(port, () => logger.info(`ServiceHub listening on :${port} behind a TLS-terminating proxy`));
  return { servers: [server], wss };
}

/** Local mode: our own HTTPS server + an HTTP server that only redirects to HTTPS. */
function startStandalone(container, app) {
  const httpsServer = https.createServer(loadTls(), app);
  const wss = attachWebSocketServer(httpsServer, container);
  httpsServer.listen(config.server.httpsPort, () => {
    logger.info(`ServiceHub running on https://localhost:${config.server.httpsPort}`);
  });

  // HTTP -> HTTPS redirect (port 80 equivalent)
  const httpServer = http.createServer((req, res) => {
    const host = (req.headers.host || 'localhost').split(':')[0];
    res.writeHead(301, { Location: `https://${host}:${config.server.httpsPort}${req.url}` });
    res.end();
  });
  httpServer.listen(config.server.httpPort, () => {
    logger.info(`HTTP redirect listening on http://localhost:${config.server.httpPort}`);
  });
  return { servers: [httpsServer, httpServer], wss };
}

function start() {
  const container = buildMySqlContainer();
  const app = createApp(container);
  const { servers, wss } = config.server.behindProxy
    ? startBehindProxy(container, app)
    : startStandalone(container, app);

  const cleanup = setInterval(async () => {
    try {
      const removed = await container.repos.sessionRepo.deleteExpired();
      if (removed) logger.info('Expired sessions purged', { removed });
    } catch (err) {
      logger.error('Session cleanup failed', { error: err.message });
    }
  }, 15 * 60 * 1000);

  const shutdown = async (signal) => {
    logger.info(`${signal} received, shutting down`);
    clearInterval(cleanup);
    wss.close();
    let open = servers.length;
    for (const s of servers) {
      s.close(async () => {
        if (--open === 0) {
          await closePool();
          process.exit(0);
        }
      });
    }
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start();
