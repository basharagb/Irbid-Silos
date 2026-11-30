// ==============================
// 🧩 Imports
// ==============================
import mysql from 'mysql2/promise';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

// ==============================
// 🏗️ إنشاء Pool Connection
// ==============================
export const pool = mysql.createPool({
  host: env.DB_HOST,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  port: env.DB_PORT,
  waitForConnections: true,
  connectionLimit: 10,       // عدد الاتصالات القصوى
  queueLimit: 0,             // لا حدود للطوابير
  connectTimeout: 10000,     // مهلة الاتصال 10 ثواني
  timezone: env.DB_TIMEZONE, // UTC by default
  decimalNumbers: true,      // للحفاظ على دقة القيم العشرية
});

// NOW()/CURRENT_TIMESTAMP and TIMESTAMP columns in the same zone the app reads (UTC)
pool.on('connection', conn => {
  conn.query('SET time_zone = ?', [env.DB_TIMEZONE]);
});

/** Checks the connection once; returns false (with a hint) instead of exiting. */
export async function checkDatabase() {
  try {
    await pool.query('SELECT 1 AS test');
    logger.success(`Database connected (${env.DB_USER}@${env.DB_HOST}:${env.DB_PORT}/${env.DB_NAME})`);
    const [[{ n }]] = await pool.query(
      "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN ('silos','cables','sensors','readings')"
    );
    if (n < 4) {
      const [others] = await pool.query(
        "SELECT table_schema AS db FROM information_schema.tables WHERE table_name = 'silos' AND table_schema <> DATABASE() GROUP BY table_schema"
      );
      logger.error(`Database "${env.DB_NAME}" has no silo tables (silos, cables, sensors, readings).`);
      if (others.length) logger.error(`Databases that have them: ${others.map(o => o.db).join(', ')} — set DB_NAME in .env.`);
      return false;
    }
    return true;
  } catch (error) {
    logger.error(`Database connection failed: ${error.message}`);
    logger.error(
      `Check that MySQL/MariaDB is running on ${env.DB_HOST}:${env.DB_PORT}, that database "${env.DB_NAME}" exists ` +
        'and that DB_USER / DB_PASS in .env are right. Then run "npm run setup".'
    );
    return false;
  }
}
