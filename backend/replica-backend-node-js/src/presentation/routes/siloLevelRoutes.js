// ==============================
// 📦 Imports
// ==============================
import express from 'express';
import { SiloLevelController } from '../controllers/siloLevelController.js';

const router = express.Router();
const controller = new SiloLevelController();

// ==============================
// 📊 Silo Level Routes - مسارات مستوى الصوامع (same as the original Python API)
// ==============================

// 🔹 تقدير مستوى الملء حسب معرف الصومعة: ?silo_id=1&silo_id=2 (default: all)
router.get('/', controller.getLevelEstimate.bind(controller));
router.get('/by-ids', controller.getLevelEstimate.bind(controller));

// 🔹 تقدير مستوى الملء حسب رقم الصومعة: ?silo_number=12&silo_number=13 (default: all)
router.get('/by-number', controller.getLevelEstimateByNumber.bind(controller));

export default router;
