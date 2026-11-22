/**
 * MySQL connection pool – Singleton pattern.
 *
 * The whole application shares one pool so connections are reused instead of
 * opened per request. All queries elsewhere use `?` placeholders (prepared
 * statements) which prevents SQL injection.
 */
const mysql = require('mysql2/promise');
const config = require('../config');

let pool = null;

function getPool() {
  if (!pool) {
    pool = mysql.createPool({
      host: config.db.host,
      port: config.db.port,
      user: config.db.user,
      password: config.db.password,
      database: config.db.database,
      ssl: config.db.ssl,
      connectionLimit: config.db.connectionLimit,
      waitForConnections: true,
      queueLimit: 0,
      timezone: 'Z', // store and read every DATETIME as UTC
      dateStrings: false,
    });
  }
  return pool;
}

async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

module.exports = { getPool, closePool };
