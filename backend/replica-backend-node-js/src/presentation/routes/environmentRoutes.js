// ==============================
// 📦 Imports
// ==============================
import express from 'express';
import { EnvironmentController } from '../controllers/environmentController.js';

const router = express.Router();
const controller = new EnvironmentController();

// ==============================
// 🌡️ Environment Routes - مسارات البيئة
// ==============================

// 🔹 أحدث درجة حرارة لكل حساس بيئي (21 = داخل، 22 = خارج)
router.get('/', controller.getLatest.bind(controller));
router.get('/latest', controller.getLatest.bind(controller));
router.get('/temperature', controller.getLatest.bind(controller));

// 🔹 سجل درجات الحرارة البيئية
router.get('/history', controller.getHistory.bind(controller));
router.get('/temperature/history', controller.getHistory.bind(controller));

export default router;
