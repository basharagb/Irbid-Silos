// ==============================
// 📦 Imports
// ==============================
import express from 'express';
import { SmsController } from '../controllers/smsController.js';
import { requireRole } from '../middleware/auth.js';

const router = express.Router();
const controller = new SmsController();

// ==============================
// 📱 SMS Routes - مسارات الرسائل النصية (forwarded to the GSM gateway)
// ==============================
router.post('/', controller.sendMessage.bind(controller));
router.post('/send', controller.sendMessage.bind(controller));
router.post('/emergency', controller.sendEmergencyAlert.bind(controller));
router.get('/health', controller.getGsmHealth.bind(controller));

// 🔹 SMS receivers (who gets critical-alert SMS). Login required; admins/technicians edit.
router.get('/receivers', requireRole(), controller.getReceivers.bind(controller));
router.post('/receivers', requireRole('admin', 'technician'), controller.addReceiver.bind(controller));
router.patch('/receivers/:id', requireRole('admin', 'technician'), controller.updateReceiver.bind(controller));
router.delete('/receivers/:id', requireRole('admin', 'technician'), controller.deleteReceiver.bind(controller));

export default router;
