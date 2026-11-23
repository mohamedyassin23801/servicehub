/**
 * Database bootstrap script:  npm run db:init
 *
 * 1. Creates the database if it does not exist.
 * 2. Applies schema.sql (idempotent – CREATE TABLE IF NOT EXISTS).
 * 3. Seeds one admin and one employee account from the .env file so the
 *    admin-only features can be demonstrated straight away.
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const config = require('../config');
const { passwordProblems } = require('../utils/validators');

async function main() {
  const { database, ...connOptions } = config.db;

  // Connect without a database first so we can create it.
  const conn = await mysql.createConnection({ ...connOptions, multipleStatements: true });
  await conn.query(
    `CREATE DATABASE IF NOT EXISTS \`${database.replace(/`/g, '')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await conn.changeUser({ database });

  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await conn.query(schema);
  console.log(`✔ Schema applied to database "${database}"`);

  for (const [role, account] of Object.entries(config.seed)) {
    if (!account.email || !account.password) {
      console.log(`- Skipping ${role} seed (SEED_${role.toUpperCase()}_EMAIL / _PASSWORD not set)`);
      continue;
    }
    // Seed accounts must meet the same password policy as everyone else.
    // (Tip: wrap values containing "#" in quotes in .env – dotenv treats an unquoted # as a comment.)
    const problem = passwordProblems(account.password);
    if (problem) {
      throw new Error(`SEED_${role.toUpperCase()}_PASSWORD rejected: ${problem}`);
    }
    const [rows] = await conn.execute('SELECT id FROM users WHERE email = ?', [account.email.toLowerCase()]);
    if (rows.length) {
      console.log(`- ${role} ${account.email} already exists`);
      continue;
    }
    const hash = await bcrypt.hash(account.password, config.security.bcryptRounds);
    await conn.execute(
      'INSERT INTO users (full_name, email, password_hash, role) VALUES (?, ?, ?, ?)',
      [account.fullName, account.email.toLowerCase(), hash, role]
    );
    console.log(`✔ Seeded ${role}: ${account.email}`);
  }

  await conn.end();
}

main().catch((err) => {
  console.error('✖ Database initialisation failed:', err.message);
  process.exit(1);
});
