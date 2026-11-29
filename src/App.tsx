import React, { Suspense, lazy, Component } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider } from './context/AuthContext';
import { Navbar } from './components/Navbar';

// Auto-retry lazy loader to prevent ChunkLoadError blank screens after Vercel deploys
function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await factory();
    } catch (err) {
      const hasReloaded = sessionStorage.getItem('chunk_reload_attempted');
      if (!hasReloaded) {
        sessionStorage.setItem('chunk_reload_attempted', '1');
        window.location.reload();
      }
      throw err;
    }
  });
}

class AppErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected rendering error' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh bg-[#020608] text-[#F0FDF9] flex items-center justify-center p-4">
          <div className="max-w-md w-full p-6 rounded-2xl bg-[#061419] border border-[#00F5B8]/30 text-center space-y-4">
            <h2 className="text-lg font-bold text-[#00F5B8]">Portal Update Available</h2>
            <p className="text-xs text-[#9FB9C1]">
              {this.state.message || 'A new version was deployed or a temporary error occurred.'}
            </p>
            <button
              type="button"
              onClick={() => {
                sessionStorage.removeItem('chunk_reload_attempted');
                window.location.reload();
              }}
              className="px-5 py-2.5 rounded-lg bg-[#00F5B8] text-[#021713] text-xs font-bold"
            >
              Reload Portal
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Lazy-loaded route components
const RegisterPage = lazyWithRetry(() => import('./pages/RegisterPage').then(m => ({ default: m.RegisterPage })));
const ConfirmationPage = lazyWithRetry(() => import('./pages/ConfirmationPage').then(m => ({ default: m.ConfirmationPage })));
const QrScanPage = lazyWithRetry(() => import('./pages/QrScanPage').then(m => ({ default: m.QrScanPage })));

// Admin Pages
const AdminLayout = lazyWithRetry(() => import('./pages/admin/AdminLayout').then(m => ({ default: m.AdminLayout })));
const AdminLoginPage = lazyWithRetry(() => import('./pages/admin/AdminLoginPage').then(m => ({ default: m.AdminLoginPage })));
const AdminDashboardPage = lazyWithRetry(() => import('./pages/admin/AdminDashboardPage').then(m => ({ default: m.AdminDashboardPage })));
const AdminRegistrationsPage = lazyWithRetry(() => import('./pages/admin/AdminRegistrationsPage').then(m => ({ default: m.AdminRegistrationsPage })));
const AdminAnnouncementsPage = lazyWithRetry(() => import('./pages/admin/AdminAnnouncementsPage').then(m => ({ default: m.AdminAnnouncementsPage })));
const AdminUsersPage = lazyWithRetry(() => import('./pages/admin/AdminUsersPage').then(m => ({ default: m.AdminUsersPage })));
const AdminSettingsPage = lazyWithRetry(() => import('./pages/admin/AdminSettingsPage').then(m => ({ default: m.AdminSettingsPage })));
const AdminCheckInOutPage = lazyWithRetry(() => import('./pages/admin/AdminCheckInOutPage').then(m => ({ default: m.AdminCheckInOutPage })));
const AdminMailOutboxPage = lazyWithRetry(() => import('./pages/admin/AdminMailOutboxPage').then(m => ({ default: m.AdminMailOutboxPage })));

const RouteLoadingFallback = () => (
  <div className="min-h-[60vh] flex items-center justify-center p-4">
    <div className="flex flex-col items-center gap-3 text-sm text-[#94A3B8]">
      <div className="w-8 h-8 rounded-full border-2 border-[#00F5B8] border-t-transparent animate-spin" />
      <span>Loading portal...</span>
    </div>
  </div>
);

export const App: React.FC = () => {
  return (
    <AppErrorBoundary>
      <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            {/* Fixed Cosmic Space Horizon & Nebula Background Layer */}
            <div className="fixed inset-0 pointer-events-none z-0 overflow-hidden" aria-hidden="true">
              <div 
                className="w-full h-full bg-cover bg-center bg-no-repeat scale-100 transform-gpu"
                style={{ 
                  backgroundImage: "url('/cosmic-bg.jpg')", 
                  backgroundPosition: "center 25%"
                }}
              />
              <div className="absolute inset-0 bg-gradient-to-b from-[#020608]/75 via-[#03090C]/55 to-[#020608]/90" />
              <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(0,245,184,0.08),transparent_70%)]" />
            </div>

            <div className="relative z-10 min-h-dvh flex flex-col text-[#F0FDF9] font-sans antialiased selection:bg-[#00F5B8]/25 selection:text-[#00F5B8] overflow-x-hidden">
              <Navbar />
              <div className="flex-1">
                <Suspense fallback={<RouteLoadingFallback />}>
                  <Routes>
                    {/* Public Guest Pre-Registration Flow */}
                    <Route path="/" element={<RegisterPage />} />
                    <Route path="/confirmation/:referenceId" element={<ConfirmationPage />} />

                    {/* Backwards compatibility redirects */}
                    <Route path="/checkout/:scanToken" element={<Navigate to="/" replace />} />

                    {/* Staff / Admin QR Scanning Desk */}
                    <Route path="/scan" element={<QrScanPage />} />
                    <Route path="/scan/:scanToken" element={<QrScanPage />} />

                    {/* Staff Authentication */}
                    <Route path="/admin/login" element={<AdminLoginPage />} />

                    {/* Admin Protected Portal */}
                    <Route path="/admin" element={<AdminLayout />}>
                      <Route index element={<AdminDashboardPage />} />
                      <Route path="registrations" element={<AdminRegistrationsPage />} />
                      <Route path="checkin-checkout" element={<AdminCheckInOutPage />} />
                      <Route path="outbox" element={<AdminMailOutboxPage />} />
                      <Route path="announcements" element={<AdminAnnouncementsPage />} />
                      <Route path="users" element={<AdminUsersPage />} />
                      <Route path="settings" element={<AdminSettingsPage />} />
                    </Route>

                    {/* Fallback */}
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </Suspense>
              </div>
            </div>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
    </AppErrorBoundary>
  );
};

export default App;
