import { API_BASE, ENDPOINTS } from '@/config/api';
import { postJson, HttpError } from '@/lib/http';

export type Role = 'admin' | 'technician' | 'operator';

export interface User {
  id: number;
  username: string;
  role: Role;
}

export interface Session {
  token: string;
  user: User;
  expiresAt: number;
}

interface ApiUser {
  id: number;
  username: string;
  role: string;
}

/** Irbid API: {message, user, token}; also accepts {data: {user, token}} and the original {message, user}. */
interface LoginResponse {
  message?: string;
  error?: string;
  user?: ApiUser;
  token?: string;
  data?: { user?: ApiUser; token?: string };
}

export const ROLE_LABEL: Record<Role, string> = { admin: 'Administrator', technician: 'Technician', operator: 'Operator' };

const toRole = (r: string): Role => (r === 'admin' || r === 'technician' || r === 'operator' ? r : 'operator');

const encode = (value: unknown) => btoa(unescape(encodeURIComponent(JSON.stringify(value))));

/** POST /login. The API returns the user; the app keeps a 24 h session (as before). */
export async function login(username: string, password: string): Promise<Session> {
  let res: { status: number; data: LoginResponse | null };
  try {
    res = await postJson<LoginResponse>(`${API_BASE}${ENDPOINTS.login}`, { username, password });
  } catch (err) {
    if (err instanceof HttpError && (err.status === 401 || err.status === 400 || err.status === 403)) {
      throw new Error('Incorrect username or password');
    }
    throw err instanceof Error ? err : new Error('Login failed');
  }
  const body = res.data;
  const u = body?.user ?? body?.data?.user;
  if (!u) throw new Error(body?.message || body?.error || 'Login failed');
  const user: User = { id: u.id, username: u.username, role: toRole(u.role) };
  const expiresAt = Date.now() + 24 * 60 * 60 * 1000;
  const apiToken = body?.token ?? body?.data?.token;
  return { token: apiToken || encode({ id: user.id, username: user.username, role: user.role, exp: Math.floor(expiresAt / 1000) }), user, expiresAt };
}

export const isSessionValid = (s: Session | null | undefined): s is Session => Boolean(s && s.user && s.expiresAt > Date.now());
