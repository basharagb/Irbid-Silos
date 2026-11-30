import { SMS_URL } from '@/config/api';
import { postJson, errorMessage } from '@/lib/http';

export async function sendSms(to: string, message: string): Promise<{ ok: boolean; error?: string }> {
  try {
    await postJson(SMS_URL, { to, message });
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorMessage(err) };
  }
}
