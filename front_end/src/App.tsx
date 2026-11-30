import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { usePrefs } from '@/store/prefs';
import { lazy, Suspense, type ReactNode } from 'react';
import { AuthProvider, ThemeProvider, useAuth } from '@/context/session';
import { AppShell } from '@/components/layout/AppShell';
import { Toaster } from '@/components/ui/Toaster';
import Login from '@/pages/Login';
import LiveReadings from '@/pages/LiveReadings';
import Alerts from '@/pages/Alerts';
import Maintenance from '@/pages/Maintenance';
import Settings from '@/pages/Settings';
import NotFound from '@/pages/NotFound';

// Charts are heavy: load the reports page only when it is opened.
const Reports = lazy(() => import('@/pages/Reports'));

function RequireAuth({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return user ? <>{children}</> : <Navigate to="/login" replace />;
}

export default function App() {
  const reduceMotion = usePrefs(p => p.reduceMotion);
  return (
    <MotionConfig reducedMotion={reduceMotion ? 'always' : 'user'}>
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '') || undefined} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <Routes>
              <Route path="/login" element={<Login />} />
              <Route
                element={
                  <RequireAuth>
                    <AppShell />
                  </RequireAuth>
                }
              >
                <Route index element={<LiveReadings />} />
                <Route path="alerts" element={<Alerts />} />
                <Route
                  path="reports"
                  element={
                    <Suspense fallback={<div className="panel h-96 animate-pulse" />}>
                      <Reports />
                    </Suspense>
                  }
                />
                <Route path="fast-live-reading" element={<LiveReadings fast />} />
                <Route path="maintenance" element={<Maintenance />} />
                {/* Paths of the original site */}
                <Route path="maintenance-panel" element={<Navigate to="/maintenance" replace />} />
                <Route path="monitoring" element={<Navigate to="/alerts" replace />} />
                <Route path="settings" element={<Settings />} />
                <Route path="*" element={<NotFound />} />
              </Route>
            </Routes>
          </BrowserRouter>
          <Toaster />
        </AuthProvider>
      </ThemeProvider>
    </MotionConfig>
  );
}
