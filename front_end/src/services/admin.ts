import { API_BASE } from '@/config/api';
import { getJson, sendJson } from '@/lib/http';

export interface ApiHealthInfo {
  system: string;
  database: string;
  alert_monitor: boolean;
  sms_gateway: boolean;
  thresholds: { warn: number; critical: number };
}

/** GET /health with the round-trip time. */
export async function checkHealth(): Promise<{ info: ApiHealthInfo; ms: number }> {
  const t0 = performance.now();
  const body = await getJson<{ data: ApiHealthInfo }>('/health', {}, 10_000);
  return { info: body.data, ms: Math.round(performance.now() - t0) };
}

export interface SmsReceiver {
  id: number;
  name: string;
  phone: string;
  active: boolean;
}

export const listReceivers = () => getJson<SmsReceiver[]>('/sms/receivers', {}, 10_000);
export const addReceiver = (name: string, phone: string) => sendJson<SmsReceiver>('POST', `${API_BASE}/sms/receivers`, { name, phone });
export const setReceiverActive = (id: number, active: boolean) => sendJson('PATCH', `${API_BASE}/sms/receivers/${id}`, { active });
export const deleteReceiver = (id: number) => sendJson('DELETE', `${API_BASE}/sms/receivers/${id}`);

export const changeOwnPassword = (current: string, next: string) =>
  sendJson('POST', `${API_BASE}/api/users/me/password`, { current_password: current, new_password: next });
