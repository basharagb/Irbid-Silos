import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { isSessionValid, login as apiLogin, type Session, type User } from '@/services/auth';
import { storage } from '@/lib/storage';
import { IS_DEMO } from '@/config/api';

// --- Auth --------------------------------------------------------------------

interface AuthValue {
  user: User | null;
  login: (username: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => {
    const saved = storage.get<Session | null>('auth', null);
    if (isSessionValid(saved)) return saved;
    storage.remove('auth');
    // Public demo: open straight on the live view, no password needed
    if (IS_DEMO) return { token: '', user: { id: 1, username: 'demo', role: 'admin' }, expiresAt: Date.now() + 24 * 60 * 60 * 1000 };
    return null;
  });

  // Expire the session while the app is open, too.
  useEffect(() => {
    if (!session) return;
    const t = setTimeout(() => setSession(null), Math.max(0, session.expiresAt - Date.now()));
    return () => clearTimeout(t);
  }, [session]);

  const login = useCallback(async (username: string, password: string) => {
    const s = await apiLogin(username, password);
    storage.set('auth', s);
    setSession(s);
  }, []);

  const logout = useCallback(() => {
    storage.remove('auth');
    setSession(null);
  }, []);

  const value = useMemo(() => ({ user: session?.user ?? null, login, logout }), [session, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

// --- Theme -------------------------------------------------------------------

type Theme = 'dark' | 'light';
interface ThemeValue {
  theme: Theme;
  toggle: () => void;
  setTheme: (t: Theme) => void;
}
const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Light is the default; a chosen theme is saved and used again next time
  const [theme, setTheme] = useState<Theme>(() => (storage.get<Theme>('theme', 'light') === 'dark' ? 'dark' : 'light'));
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#080d18' : '#f1f4f8');
    storage.set('theme', theme);
  }, [theme]);
  const value = useMemo(() => ({ theme, setTheme, toggle: () => setTheme(t => (t === 'dark' ? 'light' : 'dark')) }), [theme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
