import React, { useState, useEffect, Component } from 'react';
import { Outlet, Link, useLocation, Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { LogoPlaceholder } from '../../components/LogoPlaceholder';
import { getPreRegistrations, getDueCheckoutAlerts } from '../../lib/api';
import { 
  LayoutDashboard, 
  Users, 
  UsersRound,
  Calendar,
  BedDouble,
  Megaphone, 
  UserCog, 
  Settings as SettingsIcon, 
  LogOut, 
  Menu, 
  X,
  ArrowLeft,
  QrCode,
  UserCheck,
  Mail,
  BellRing
} from 'lucide-react';

class AdminSectionErrorBoundary extends Component<
  { children: React.ReactNode; resetKey: string },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode; resetKey: string }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Section rendering error' };
  }

  componentDidUpdate(prevProps: { resetKey: string }) {
    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError) {
      this.setState({ hasError: false, message: '' });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="max-w-2xl mx-auto my-8 p-6 rounded-2xl bg-[#061419] border border-red-500/30 text-center space-y-3">
          <h2 className="text-base font-bold text-red-300">Section Temporarily Unavailable</h2>
          <p className="text-xs text-[#9FB9C1]">{this.state.message}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="px-4 py-2 rounded-lg bg-[#00F5B8] text-[#021713] text-xs font-bold"
          >
            Retry Section
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export const AdminLayout: React.FC = () => {
  const location = useLocation();
  const { profile, isAdmin, isStaff, loading, signOut } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dueCheckoutCount, setDueCheckoutCount] = useState(0);

  useEffect(() => {
    if (!isStaff) return;
    let active = true;
    getPreRegistrations()
      .then((regs) => {
        if (!active) return;
        const alerts = getDueCheckoutAlerts(regs);
        setDueCheckoutCount(alerts.length);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isStaff, location.pathname]);

  if (loading) {
    return (
      <div className="min-h-dvh bg-transparent flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3 text-sm text-[#9FB9C1]">
          <div className="w-8 h-8 rounded-full border-2 border-[#00F5B8] border-t-transparent animate-spin" />
          <span>Restoring coordinator session...</span>
        </div>
      </div>
    );
  }

  if (!isStaff) {
    return <Navigate to="/admin/login" replace />;
  }

  const navItems = [
    { label: 'Dashboard', path: '/admin', icon: LayoutDashboard, adminOnly: false, badge: 0 },
    { label: 'Pre-Registrations', path: '/admin/registrations', icon: Users, adminOnly: false, badge: 0 },
    { label: 'All Registrations', path: '/admin/all-registrations', icon: UsersRound, adminOnly: false, badge: 0 },
    { label: 'Date-Wise Arrivals', path: '/admin/arrivals', icon: Calendar, adminOnly: false, badge: 0 },
    { label: 'Daily Occupancy', path: '/admin/occupancy', icon: BedDouble, adminOnly: false, badge: 0 },
    { label: 'Check-In / Out', path: '/admin/checkin-checkout', icon: UserCheck, adminOnly: false, badge: dueCheckoutCount },
    { label: 'Scanning Desk', path: '/scan', icon: QrCode, adminOnly: false, badge: 0 },
    { label: 'Mail Outbox', path: '/admin/outbox', icon: Mail, adminOnly: true, badge: 0 },
    { label: 'Announcements', path: '/admin/announcements', icon: Megaphone, adminOnly: true, badge: 0 },
    { label: 'Staff Users', path: '/admin/users', icon: UserCog, adminOnly: true, badge: 0 },
    { label: 'Tariff Settings', path: '/admin/settings', icon: SettingsIcon, adminOnly: true, badge: 0 },
  ];

  const visibleNavItems = navItems.filter((item) => !item.adminOnly || isAdmin);

  return (
    <div className="min-h-dvh bg-transparent flex flex-col md:flex-row transition-colors text-[#F0FDF9]">
      {/* Mobile top bar */}
      <div className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-[#03090C]/90 backdrop-blur-xl border-b border-[#00F5B8]/15">
        <LogoPlaceholder size="sm" showBadge={true} />
        <div className="flex items-center gap-2">
          {dueCheckoutCount > 0 && (
            <Link
              to="/admin/checkin-checkout?filter=due_checkout"
              className="relative p-2 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300"
              title={`${dueCheckoutCount} participant(s) due for check-out`}
            >
              <BellRing className="w-4 h-4 animate-pulse" />
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-400 text-[#021713] text-[10px] font-bold flex items-center justify-center tabular-nums">
                {dueCheckoutCount}
              </span>
            </Link>
          )}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 rounded-md text-[#9FB9C1] hover:bg-[#061419] hover:text-[#F0FDF9]"
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Backdrop Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-xs md:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Desktop */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#040E12]/85 backdrop-blur-xl border-r border-[#00F5B8]/15 flex flex-col justify-between transition-transform duration-200 md:static md:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="p-6">
          <div className="pb-6 border-b border-[#00F5B8]/15">
            <LogoPlaceholder size="md" showBadge={true} />
            <div className="mt-4 flex items-center gap-2">
              <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-md bg-[#00F5B8]/10 text-[#00F5B8] border border-[#00F5B8]/25">
                {profile?.role === 'admin' ? 'Hostel Admin' : 'Coordinator'}
              </span>
              <span className="text-xs text-[#9FB9C1] truncate">{profile?.full_name}</span>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="mt-6 space-y-1">
            {visibleNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-all ${
                    isActive
                      ? 'bg-gradient-to-r from-[#00F5B8]/20 to-[#00C49F]/10 text-[#00F5B8] border border-[#00F5B8]/30 font-semibold shadow-[0_0_12px_rgba(0,245,184,0.15)]'
                      : 'text-[#9FB9C1] hover:text-[#F0FDF9] hover:bg-[#061419]'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-[#00F5B8]' : 'text-[#5A7E88]'}`} />
                  <span className="flex-1">{item.label}</span>
                  {item.badge > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-[#021713] text-[10px] font-bold tabular-nums">
                      {item.badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Bottom Actions */}
        <div className="p-6 border-t border-[#00F5B8]/15 space-y-2">
          <Link
            to="/"
            className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#9FB9C1] hover:text-[#00F5B8] hover:bg-[#061419] transition-colors"
          >
            <ArrowLeft className="w-4 h-4 text-[#5A7E88]" />
            <span>Public Pre-Registration</span>
          </Link>

          <button
            onClick={signOut}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#F87171] hover:bg-red-500/10 transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 p-3.5 sm:p-6 lg:p-8 overflow-y-auto space-y-4">
        {dueCheckoutCount > 0 && location.pathname !== '/admin/checkin-checkout' && (
          <Link
            to="/admin/checkin-checkout?filter=due_checkout"
            className="max-w-7xl mx-auto flex items-center justify-between gap-3 p-3 sm:p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 hover:bg-amber-500/20 transition-colors"
          >
            <div className="flex items-center gap-2.5 text-xs">
              <BellRing className="w-4 h-4 text-amber-400 flex-shrink-0 animate-pulse" />
              <span>
                <strong className="text-amber-300">Check-Out Reminder:</strong> {dueCheckoutCount} checked-in participant(s) due for check-out today or overdue.
              </span>
            </div>
            <span className="text-[11px] font-bold text-amber-300 whitespace-nowrap">
              Review →
            </span>
          </Link>
        )}
        <AdminSectionErrorBoundary resetKey={location.pathname}>
          <Outlet />
        </AdminSectionErrorBoundary>
      </main>
    </div>
  );
};
