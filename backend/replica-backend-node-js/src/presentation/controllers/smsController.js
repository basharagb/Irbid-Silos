// ==============================
// 📱 SMS — forwarded to the site's GSM gateway (SMS_GATEWAY_URL), plus the
// list of people who receive critical-alert SMS.
// ==============================
import { pool } from '../../infrastructure/database/db.js';
import { logger } from '../../infrastructure/config/logger.js';
import { responseFormatter } from '../../infrastructure/utils/responseFormatter.js';
import { PHONE, callGateway, cleanPhone, ensureReceiversTable, listReceivers, sendSms } from '../../application/services/SmsService.js';

const fail = (res, err) => res.status(err.status || 500).json(responseFormatter.error(err.message, err.status || 500));

export class SmsController {
  // 🔹 POST /sms  {to, message}
  async sendMessage(req, res) {
    const to = cleanPhone(req.body?.to);
    const message = String(req.body?.message || '').trim();
    if (!to || !message) return res.status(400).json(responseFormatter.error('رقم الهاتف والرسالة مطلوبان', 400));
    if (!PHONE.test(to)) return res.status(400).json(responseFormatter.error('رقم الهاتف غير صحيح', 400));
    try {
      const gateway = await sendSms(to, message);
      logger.info(`📱 SMS accepted by the gateway for ${to}`);
      res.json(responseFormatter.success({ to, status: 'accepted', gateway }, 'تم إرسال الرسالة إلى بوابة الرسائل'));
    } catch (err) {
      fail(res, err);
    }
  }

  // 🔹 POST /sms/emergency  {to, message}
  async sendEmergencyAlert(req, res) {
    req.body = { ...req.body, message: `🚨 ${String(req.body?.message || '').trim()}` };
    return this.sendMessage(req, res);
  }

  // 🔹 GET /sms/health
  async getGsmHealth(req, res) {
    try {
      const r = await callGateway('/health');
      res.status(r.ok ? 200 : 502).json(responseFormatter.success({ online: r.ok, gateway: r.body }, r.ok ? 'GSM gateway online' : 'GSM gateway error'));
    } catch (err) {
      fail(res, err);
    }
  }

  // 🔹 GET /sms/receivers
  async getReceivers(req, res) {
    try {
      res.json(await listReceivers());
    } catch (err) {
      fail(res, err);
    }
  }

  // 🔹 POST /sms/receivers  {name, phone}
  async addReceiver(req, res) {
    const name = String(req.body?.name || '').trim();
    const phone = cleanPhone(req.body?.phone);
    if (!name || name.length > 100) return res.status(400).json(responseFormatter.error('Name is required (max 100 characters)', 400));
    if (!PHONE.test(phone)) return res.status(400).json(responseFormatter.error('Phone must be 8–15 digits, international format e.g. +962790000000', 400));
    try {
      await ensureReceiversTable();
      const [r] = await pool.query('INSERT INTO sms_receivers (name, phone) VALUES (?, ?)', [name, phone]);
      res.status(201).json({ id: r.insertId, name, phone, active: true });
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') return res.status(409).json(responseFormatter.error('This phone number is already in the list', 409));
      fail(res, err);
    }
  }

  // 🔹 PATCH /sms/receivers/:id  {active}
  async updateReceiver(req, res) {
    try {
      await ensureReceiversTable();
      const [r] = await pool.query('UPDATE sms_receivers SET active = ? WHERE id = ?', [req.body?.active ? 1 : 0, Number(req.params.id)]);
      if (!r.affectedRows) return res.status(404).json(responseFormatter.error('Receiver not found', 404));
      res.json({ id: Number(req.params.id), active: Boolean(req.body?.active) });
    } catch (err) {
      fail(res, err);
    }
  }

  // 🔹 DELETE /sms/receivers/:id
  async deleteReceiver(req, res) {
    try {
      await ensureReceiversTable();
      const [r] = await pool.query('DELETE FROM sms_receivers WHERE id = ?', [Number(req.params.id)]);
      if (!r.affectedRows) return res.status(404).json(responseFormatter.error('Receiver not found', 404));
      res.json({ deleted: Number(req.params.id) });
    } catch (err) {
      fail(res, err);
    }
  }
}
