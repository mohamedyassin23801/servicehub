/**
 * Minimal structured logger (JSON lines on stdout/stderr) so cloud platforms
 * can collect and search logs. Never log passwords, tokens or cookies.
 */
const config = require('../config');

function write(level, message, meta = {}) {
  if (config.isTest) return;
  const line = JSON.stringify({ time: new Date().toISOString(), level, message, ...meta });
  if (level === 'error' || level === 'warn') console.error(line);
  else console.log(line);
}

module.exports = {
  info: (msg, meta) => write('info', msg, meta),
  warn: (msg, meta) => write('warn', msg, meta),
  error: (msg, meta) => write('error', msg, meta),
};
