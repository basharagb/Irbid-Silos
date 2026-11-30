#!/usr/bin/env node
// ==============================
// 👤 npm run user -- <username> <password> [admin|technician|operator]
// Creates the account, or changes its password (and role, if given).
// ==============================
import bcrypt from 'bcrypt';
import { pool } from '../src/infrastructure/database/db.js';

const ROLES = ['admin', 'technician', 'operator'];
const [username, password, role] = process.argv.slice(2);

async function main() {
  if (!username || !password) {
    console.log('Usage: npm run user -- <username> <password> [admin|technician|operator]');
    process.exitCode = 1;
    return;
  }
  if (role && !ROLES.includes(role)) {
    console.error(`❌ Role must be one of: ${ROLES.join(', ')}`);
    process.exitCode = 1;
    return;
  }
  if (password.length < 4) {
    console.error('❌ Password must have at least 4 characters');
    process.exitCode = 1;
    return;
  }
  const hash = await bcrypt.hash(password, 12);
  const [rows] = await pool.query('SELECT id FROM users WHERE username = ?', [username]);
  if (rows.length) {
    await pool.query(`UPDATE users SET password_hash = ?${role ? ', role = ?' : ''}, is_active = 1 WHERE id = ?`, role ? [hash, role, rows[0].id] : [hash, rows[0].id]);
    console.log(`✅ Updated ${username}${role ? ` (${role})` : ''}`);
  } else {
    await pool.query('INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, ?)', [
      username,
      `${username}@irbid-silos.local`,
      hash,
      role || 'operator',
    ]);
    console.log(`✅ Created ${username} (${role || 'operator'})`);
  }
}

main()
  .catch(err => {
    console.error(`❌ ${err.message}${err.code === 'ER_NO_SUCH_TABLE' ? ' — run "npm run setup" first' : ''}`);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
