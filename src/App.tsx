import React, { Component } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider } from './context/AuthContext';
import { Navbar } from './components/Navbar';

// Direct imports for instant zero-spinner page transitions
import { RegisterPage } from './pages/RegisterPage';
import { ConfirmationPage } from './pages/ConfirmationPage';
import { QrScanPage } from './pages/QrScanPage';
import { AdminLayout } from './pages/admin/AdminLayout';
import { AdminLoginPage } from './pages/admin/AdminLoginPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import { AdminRegistrationsPage } from './pages/admin/AdminRegistrationsPage';
import { AdminAllRegistrationsPage } from './pages/admin/AdminAllRegistrationsPage';
import { AdminDateWiseArrivalsPage } from './pages/admin/AdminDateWiseArrivalsPage';
import { AdminDailyOccupancyPage } from './pages/admin/AdminDailyOccupancyPage';
import { AdminAnnouncementsPage } from './pages/admin/AdminAnnouncementsPage';
import { AdminUsersPage } from './pages/admin/AdminUsersPage';
import { AdminSettingsPage } from './pages/admin/AdminSettingsPage';
import { AdminCheckInOutPage } from './pages/admin/AdminCheckInOutPage';
import { AdminMailOutboxPage } from './pages/admin/AdminMailOutboxPage';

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
              onClick={() => window.location.reload()}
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
                    <Route path="all-registrations" element={<AdminAllRegistrationsPage />} />
                    <Route path="arrivals" element={<AdminDateWiseArrivalsPage />} />
                    <Route path="occupancy" element={<AdminDailyOccupancyPage />} />
                    <Route path="checkin-checkout" element={<AdminCheckInOutPage />} />
                    <Route path="outbox" element={<AdminMailOutboxPage />} />
                    <Route path="announcements" element={<AdminAnnouncementsPage />} />
                    <Route path="users" element={<AdminUsersPage />} />
                    <Route path="settings" element={<AdminSettingsPage />} />
                  </Route>

                  {/* Fallback */}
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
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
