import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { motion, useAnimationControls } from 'framer-motion';
import { Eye, EyeOff, Lock, LogIn, User } from 'lucide-react';
import { useAuth } from '@/context/session';
import { IS_DEMO } from '@/config/api';
import { errorMessage } from '@/lib/http';
import { BrandMark, PartnerLogos } from '@/components/layout/Brand';
import { Button } from '@/components/ui/primitives';

// Silhouette of the battery: heights loosely follow the real round silos.
const SKYLINE = [62, 78, 70, 88, 74, 92, 66, 84, 72, 96, 80, 68, 90, 76, 86];

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  // The public demo accepts any name; pre-filled so visitors can just press Sign in
  const [username, setUsername] = useState(IS_DEMO ? 'demo' : '');
  const [password, setPassword] = useState(IS_DEMO ? 'demo' : '');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const shake = useAnimationControls();

  if (user) return <Navigate to="/" replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(username.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      void shake.start({ x: [0, -10, 10, -7, 7, -3, 0], transition: { duration: 0.45 } });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative grid min-h-screen place-items-center overflow-hidden px-4 py-10">
      <div className="app-backdrop pointer-events-none absolute inset-0" />

      {/* Grain dust */}
      {Array.from({ length: 22 }, (_, i) => (
        <motion.span
          key={i}
          className="pointer-events-none absolute h-1 w-1 rounded-full bg-gold/60"
          style={{ left: `${(i * 37) % 100}%`, top: `${(i * 53) % 100}%` }}
          animate={{ y: [0, -40, 0], opacity: [0, 0.9, 0] }}
          transition={{ duration: 6 + (i % 5), repeat: Infinity, delay: i * 0.35, ease: 'easeInOut' }}
        />
      ))}

      {/* Skyline of silos */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex h-64 items-end justify-center gap-2 opacity-60">
        {SKYLINE.map((h, i) => (
          <motion.div
            key={i}
            className="relative w-10 overflow-hidden rounded-t-full border border-b-0 border-line bg-raised/60 sm:w-14"
            initial={{ height: 0 }}
            animate={{ height: `${h}%` }}
            transition={{ duration: 1.1, delay: 0.15 + i * 0.05, ease: [0.22, 1, 0.36, 1] }}
          >
            <motion.div
              className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-gold/50 to-gold/10"
              initial={{ height: 0 }}
              animate={{ height: `${35 + ((i * 17) % 45)}%` }}
              transition={{ duration: 1.8, delay: 0.9 + i * 0.07, ease: 'easeOut' }}
            />
          </motion.div>
        ))}
      </div>

      <motion.div initial={{ opacity: 0, y: 30, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 160, damping: 20 }} className="relative w-full max-w-md">
        <motion.div animate={shake} className="panel bg-surface/90 p-8">
          <div className="flex flex-col items-center text-center">
            <motion.div initial={{ rotate: -12, scale: 0.6 }} animate={{ rotate: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 12, delay: 0.2 }}>
              <BrandMark size={64} />
            </motion.div>
            <h1 className="mt-4 text-2xl font-black tracking-tight">Irbid Silos</h1>
            <p className="mt-0.5 text-sm text-ink-3" dir="rtl" lang="ar">
              صوامع إربد
            </p>
            <span className="mt-2 rounded-full bg-gold/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-gold">Temperature monitoring · New site</span>
          </div>

          <form onSubmit={submit} className="mt-8 space-y-4">
            <label className="block space-y-1.5">
              <span className="label-caps">Username</span>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
                <input className="field h-11 pl-9" autoComplete="username" autoFocus value={username} onChange={e => setUsername(e.target.value)} required />
              </div>
            </label>
            <label className="block space-y-1.5">
              <span className="label-caps">Password</span>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" />
                <input className="field h-11 px-9" type={show ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required />
                <button type="button" onClick={() => setShow(s => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink" aria-label={show ? 'Hide password' : 'Show password'}>
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>
            {error && (
              <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} className="rounded-xl bg-crit/10 px-3 py-2 text-sm text-crit" role="alert">
                {error}
              </motion.p>
            )}
            <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy} icon={<LogIn className="h-4 w-4" />}>
              Sign in
            </Button>
          </form>

          <PartnerLogos className="mt-8 justify-center" />
        </motion.div>
      </motion.div>
    </div>
  );
}
