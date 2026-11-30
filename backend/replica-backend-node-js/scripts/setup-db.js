#!/usr/bin/env node
// ==============================
// 🗄️ npm run setup — prepares the Irbid database for this API (safe to run again)
//
// The poller already owns silo_groups / silos / cables / sensors / slaves /
// readings / readings_raw. This script only adds what the API itself needs:
//   - users         (login)                — default accounts only if the table is empty
//   - alerts        (same columns as the original Python model)
//   - env_readings  (environment sensors on slaves 21 = inside, 22 = outside)
// It never deletes or changes readings.
// ==============================
import bcrypt from 'bcrypt';
import crypto from 'node:crypto';
import { pool } from '../src/infrastructure/database/db.js';
import { env } from '../src/infrastructure/config/env.js';
import { ensureReceiversTable } from '../src/application/services/SmsService.js';

// Same accounts as the original site. Passwords are never stored in the code:
// SEED_PASSWORD_<USERNAME> or SEED_PASSWORD from .env, otherwise a random one that is printed once.
const seedPassword = username =>
  process.env[`SEED_PASSWORD_${username.toUpperCase()}`] || process.env.SEED_PASSWORD || crypto.randomBytes(9).toString('base64url');
const DEFAULT_USERS = [
  { username: 'ahmed', role: 'admin' },
  { username: 'hussein', role: 'technician' },
  { username: 'bashar', role: 'operator' },
].map(u => ({ ...u, password: seedPassword(u.username) }));

async function tableExists(name) {
  const [rows] = await pool.query(
    'SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?',
    [name]
  );
  return rows[0].n > 0;
}

async function columns(name) {
  const [rows] = await pool.query(
    'SELECT column_name AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ?',
    [name]
  );
  return new Set(rows.map(r => String(r.c || r.COLUMN_NAME).toLowerCase()));
}

async function ensureColumns(table, wanted) {
  const have = await columns(table);
  for (const [col, ddl] of wanted) {
    if (!have.has(col)) {
      await pool.query(`ALTER TABLE ${table} ADD COLUMN ${col} ${ddl}`);
      console.log(`   + ${table}.${col}`);
    }
  }
}

async function main() {
  console.log(`🗄️  Database: ${env.DB_USER}@${env.DB_HOST}:${env.DB_PORT}/${env.DB_NAME}`);

  const required = ['silo_groups', 'silos', 'cables', 'sensors', 'readings'];
  const missing = [];
  for (const t of required) if (!(await tableExists(t))) missing.push(t);
  if (missing.length) {
    console.error(`❌ The poller tables are missing: ${missing.join(', ')}. Is DB_NAME right?`);
    process.exitCode = 1;
    return;
  }
  const [[{ n: siloCount }]] = await pool.query('SELECT COUNT(*) AS n FROM silos');
  console.log(`✅ Poller tables found (${siloCount} silos)`);

  // ---------- users ----------
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      username VARCHAR(100) NOT NULL UNIQUE,
      email VARCHAR(150) NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      role VARCHAR(50) NOT NULL DEFAULT 'operator',
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      last_login_at TIMESTAMP NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  await ensureColumns('users', [
    ['email', 'VARCHAR(150) NULL'],
    ['is_active', 'TINYINT(1) NOT NULL DEFAULT 1'],
    ['created_at', 'TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP'],
    ['updated_at', 'TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'],
    ['last_login_at', 'TIMESTAMP NULL'],
  ]);
  const [[{ n: userCount }]] = await pool.query('SELECT COUNT(*) AS n FROM users');
  if (userCount === 0) {
    for (const u of DEFAULT_USERS) {
      const hash = await bcrypt.hash(u.password, 12);
      await pool.query('INSERT INTO users (username, email, password_hash, role) VALUES (?, ?, ?, ?)', [
        u.username,
        `${u.username}@irbid-silos.local`,
        hash,
        u.role,
      ]);
    }
    console.log(`✅ users: created ${DEFAULT_USERS.map(u => `${u.username} (${u.role})`).join(', ')}`);
    for (const u of DEFAULT_USERS) console.log(`   ${u.username}: ${u.password}`);
    console.log('   ⚠️  Note these passwords now. Change them any time: npm run user -- <username> <new-password>');
  } else {
    console.log(`✅ users: ${userCount} account(s) already there, left as they are`);
  }

  // ---------- alerts ----------
  await pool.query(`
    CREATE TABLE IF NOT EXISTS alerts (
      id INT AUTO_INCREMENT PRIMARY KEY,
      sensor_id INT NULL,
      silo_id INT NOT NULL,
      level_index INT NULL,
      level_mask BIGINT NULL,
      limit_type ENUM('warn','critical','disconnect') NULL,
      threshold_c DECIMAL(6,2) NULL,
      n_consecutive INT NULL,
      m_consecutive INT NULL,
      first_seen_at DATETIME NULL,
      last_seen_at DATETIME NULL,
      last_value_c DECIMAL(6,2) NULL,
      cleared_at DATETIME NULL,
      ok_count INT NULL,
      value_c DECIMAL(6,2) NULL,
      status ENUM('active','cleared') NULL,
      KEY ix_alerts_status (status),
      KEY ix_alerts_silo_type (silo_id, limit_type, status),
      CONSTRAINT fk_alerts_silo FOREIGN KEY (silo_id) REFERENCES silos (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  const [[{ n: activeAlerts }]] = await pool.query("SELECT COUNT(*) AS n FROM alerts WHERE status = 'active'");
  console.log(`✅ alerts: ready (${activeAlerts} active)`);

  // ---------- env_readings ----------
  await pool.query(`
    CREATE TABLE IF NOT EXISTS env_readings (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      slave_id INT NOT NULL,
      temperature_c DECIMAL(6,2) NULL,
      polled_at DATETIME(6) NOT NULL,
      KEY ix_env_slave_time (slave_id, polled_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  const [[{ n: envRows }]] = await pool.query('SELECT COUNT(*) AS n FROM env_readings');
  console.log(`✅ env_readings: ready (${envRows} row(s); the poller writes slave 21 = inside, 22 = outside)`);

  // ---------- sms_receivers ----------
  await ensureReceiversTable();
  const [[{ n: receivers }]] = await pool.query('SELECT COUNT(*) AS n FROM sms_receivers');
  console.log(`✅ sms_receivers: ready (${receivers} receiver(s))`);

  // ---------- data check ----------
  const [[hourly]] = await pool.query('SELECT COUNT(*) AS n, MAX(sample_at) AS last FROM readings');
  if (await tableExists('readings_raw')) {
    const [[raw]] = await pool.query('SELECT COUNT(*) AS n, MAX(polled_at) AS last FROM readings_raw');
    console.log(`ℹ️  readings_raw: ${raw.n} row(s), latest ${raw.last ? new Date(raw.last).toISOString() : '—'}`);
    if (!raw.n) console.log('   (empty: live views use the hourly readings table until the poller writes raw readings)');
  } else {
    console.log('ℹ️  readings_raw: not in this database — live views use the hourly readings table');
  }
  console.log(`ℹ️  readings:     ${hourly.n} row(s), latest ${hourly.last ? new Date(hourly.last).toISOString() : '—'}`);
  console.log('🎉 Setup done. Start the API with: npm run dev');
}

main()
  .catch(err => {
    console.error(`❌ Setup failed: ${err.message}`);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
