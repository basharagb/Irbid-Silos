// ============================================================
// 🌾 Irbid Silos — monitoring API
// Every answer is read from the database at request time. Nothing is cached
// and nothing is generated: missing data is returned as missing.
// ============================================================
import express from 'express';
import cors from 'cors';
import { env } from './src/infrastructure/config/env.js';
import { logger } from './src/infrastructure/config/logger.js';
import { pool, checkDatabase } from './src/infrastructure/database/db.js';
import { pool as optimizedPool } from './src/infrastructure/database/optimizedDb.js';
import siloRoutes from './src/presentation/routes/siloRoutes.js';
import readingRoutes from './src/presentation/routes/readingRoutes.js';
import alertRoutes from './src/presentation/routes/alertRoutes.js';
import userRoutes from './src/presentation/routes/userRoutes.js';
import smsRoutes from './src/presentation/routes/smsRoutes.js';
import environmentRoutes from './src/presentation/routes/environmentRoutes.js';
import siloLevelRoutes from './src/presentation/routes/siloLevelRoutes.js';
import warehouseRoutes from './src/presentation/routes/warehouseRoutes.js';
import { responseFormatter } from './src/infrastructure/utils/responseFormatter.js';
import { timeParams } from './src/infrastructure/utils/queryParams.js';
import { UserController } from './src/presentation/controllers/userController.js';
import { startAlertMonitor, stopAlertMonitor } from './src/application/services/AlertService.js';

const app = express();
app.disable('x-powered-by');
app.set('etag', false); // no 304s: every request gets the current data

// ============================================================
// 🧱 Middleware
// ============================================================
app.use(cors({ origin: '*', methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.set('Pragma', 'no-cache');
  next();
});
app.use(timeParams);

// ============================================================
// 🩺 Health
// ============================================================
app.get('/health', async (req, res) => {
  try {
    const [[row]] = await pool.query('SELECT 1 AS ok, DATABASE() AS db');
    res.json(
      responseFormatter.success(
        {
          system: 'Irbid Silos API',
          database: row.db,
          alert_monitor: env.ALERT_MONITOR,
          sms_gateway: Boolean(env.SMS_GATEWAY_URL),
          thresholds: { warn: env.WARN_TEMP, critical: env.CRITICAL_TEMP },
        },
        'System healthy'
      )
    );
  } catch (err) {
    res.status(503).json(responseFormatter.error(`Database error: ${err.message}`, 503));
  }
});

// ============================================================
// 🌾 API Routes (same paths as the original Python API)
// ============================================================
app.use('/api/silos', siloRoutes);
app.use('/readings', readingRoutes);
app.use('/alerts', alertRoutes);
app.use('/sms', smsRoutes);
app.use('/env_temp', environmentRoutes);
app.use('/silos/level-estimate', siloLevelRoutes);
app.use('/api/users', userRoutes);
app.use('/warehouse', warehouseRoutes);

const userController = new UserController();
app.post('/login', userController.login.bind(userController));

app.get('/', (req, res) => {
  res.type('html').send(`<!doctype html><meta charset="utf-8"><title>Irbid Silos API</title>
<style>body{font-family:system-ui,sans-serif;text-align:center;padding-top:60px;color:#223}a{color:#2e8b57}</style>
<h1>🌾 Irbid Silos API</h1><p>Running. Try <a href="/health">/health</a> or
<a href="/readings/avg/latest/by-silo-number?silo_number=1">/readings/avg/latest/by-silo-number?silo_number=1</a></p>`);
});

// ============================================================
// ⚠️ 404 + errors (always JSON)
// ============================================================
app.use((req, res) => {
  res.status(404).json(responseFormatter.error(`Not found: ${req.method} ${req.path}`, 404));
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json(responseFormatter.error('Invalid JSON body', 400));
  }
  logger.error(`Uncaught error on ${req.method} ${req.path}: ${err?.message}`);
  res.status(500).json(responseFormatter.error('Internal Server Error', 500));
});

// ============================================================
// 🌍 Start
// ============================================================
const server = app.listen(env.PORT, env.HOST, async () => {
  logger.success(`Irbid Silos API on http://localhost:${env.PORT} (listening on ${env.HOST})`);
  const ok = await checkDatabase();
  if (ok) startAlertMonitor();
  if (!env.SMS_GATEWAY_URL) logger.warn('SMS_GATEWAY_URL is not set: /sms answers 503 until it is configured');
});

server.on('error', err => {
  if (err.code === 'EADDRINUSE') {
    logger.error(`Port ${env.PORT} is already in use. Stop the other process or set PORT in .env.`);
  } else {
    logger.error(`Server error: ${err.message}`);
  }
  process.exit(1);
});

let closing = false;
async function shutdown(signal) {
  if (closing) return;
  closing = true;
  logger.info(`${signal}: shutting down…`);
  stopAlertMonitor();
  server.close();
  await Promise.allSettled([pool.end(), optimizedPool.end()]);
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
// nodemon restarts with SIGUSR2
process.once('SIGUSR2', async () => {
  stopAlertMonitor();
  server.close();
  await Promise.allSettled([pool.end(), optimizedPool.end()]);
  process.kill(process.pid, 'SIGUSR2');
});

export default app;
