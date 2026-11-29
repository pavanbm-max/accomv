import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  getPreRegistrations,
  performStaffCheckIn,
  performStaffCheckOut,
  getDueCheckoutAlerts,
} from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/formatters';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import type { PreRegistration, CheckInRecord } from '../../types';
import {
  UserCheck,
  LogOut,
  BellRing,
  Search,
  RefreshCw,
  Clock,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Building,
  Phone,
} from 'lucide-react';

interface ParticipantStayRow {
  registration: PreRegistration;
  memberIndex: number;
  memberKey: string;
  passRefId: string;
  name: string;
  mobile: string;
  gender: string;
  role: string;
  checkInRecord?: CheckInRecord;
  state: 'awaiting_checkin' | 'checked_in' | 'checked_out';
  isDueCheckout: boolean;
  isOverdueCheckout: boolean;
}

export const AdminCheckInOutPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, profile } = useAuth();
  const { success: toastSuccess, error: toastError } = useToast();

  const initialTab = (searchParams.get('filter') as any) || 'due_checkout';
  const [activeTab, setActiveTab] = useState<'due_checkout' | 'checked_in' | 'awaiting_checkin' | 'checked_out'>(
    ['due_checkout', 'checked_in', 'awaiting_checkin', 'checked_out'].includes(initialTab)
      ? initialTab
      : 'due_checkout'
  );
  const [registrations, setRegistrations] = useState<PreRegistration[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [processingKey, setProcessingKey] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await getPreRegistrations();
      setRegistrations(data);
    } catch (err: any) {
      toastError(err?.message || 'Failed to load check-in / check-out data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const todayStr = new Date().toISOString().slice(0, 10);

  // Flatten paid/confirmed registrations into per-participant stay rows
  const stayRows: ParticipantStayRow[] = [];
  for (const reg of registrations) {
    const status = reg.admin_followup?.followup_status || 'Pending Contact';
    const isPaid = status === 'Paid' || status === 'Confirmed';
    if (!isPaid) continue;

    const checkIns = reg.admin_followup?.check_ins || {};
    const checkOutDate = reg.check_out_date || '';
    const isDueDate = Boolean(checkOutDate && checkOutDate <= todayStr);
    const isOverdue = Boolean(checkOutDate && checkOutDate < todayStr);

    const buildRow = (
      memberIndex: number,
      memberKey: string,
      name: string,
      mobile: string,
      gender: string,
      role: string
    ) => {
      const rec = checkIns[memberKey];
      const state: ParticipantStayRow['state'] = rec?.checked_out_at
        ? 'checked_out'
        : rec?.checked_in_at
          ? 'checked_in'
          : 'awaiting_checkin';

      stayRows.push({
        registration: reg,
        memberIndex,
        memberKey,
        passRefId: memberIndex > 0 ? `${reg.reference_id}-M${memberIndex + 1}` : reg.reference_id,
        name,
        mobile,
        gender,
        role,
        checkInRecord: rec,
        state,
        isDueCheckout: state === 'checked_in' && isDueDate,
        isOverdueCheckout: state === 'checked_in' && isOverdue,
      });
    };

    buildRow(
      0,
      'lead',
      reg.full_name,
      reg.mobile,
      reg.gender || 'Male',
      reg.is_team ? 'Team Lead' : 'Participant'
    );

    if (reg.is_team && Array.isArray(reg.team_members)) {
      reg.team_members.forEach((tm, idx) => {
        buildRow(
          idx + 1,
          `member_${idx + 1}`,
          tm.fullName,
          tm.mobile,
          tm.gender || reg.gender || 'Male',
          `Team Member #${idx + 2}`
        );
      });
    }
  }

  const dueAlerts = getDueCheckoutAlerts(registrations);

  const handleCheckIn = async (row: ParticipantStayRow) => {
    if (!user) return;
    const opKey = `${row.registration.id}_${row.memberKey}`;
    setProcessingKey(opKey);
    try {
      const res = await performStaffCheckIn(
        row.registration.reference_id,
        row.memberIndex,
        user.id,
        profile?.full_name || user.email || 'Admin'
      );
      toastSuccess(res.message);
      await loadData();
    } catch (err: any) {
      toastError(err?.message || 'Check-in failed.');
    } finally {
      setProcessingKey(null);
    }
  };

  const handleCheckOut = async (row: ParticipantStayRow) => {
    if (!user) return;
    const opKey = `${row.registration.id}_${row.memberKey}`;
    setProcessingKey(opKey);
    try {
      const res = await performStaffCheckOut(
        row.registration.reference_id,
        row.memberIndex,
        user.id,
        profile?.full_name || user.email || 'Admin'
      );
      toastSuccess(res.message);
      await loadData();
    } catch (err: any) {
      toastError(err?.message || 'Check-out failed.');
    } finally {
      setProcessingKey(null);
    }
  };

  const counts = {
    due_checkout: stayRows.filter((r) => r.isDueCheckout).length,
    checked_in: stayRows.filter((r) => r.state === 'checked_in').length,
    awaiting_checkin: stayRows.filter((r) => r.state === 'awaiting_checkin').length,
    checked_out: stayRows.filter((r) => r.state === 'checked_out').length,
  };

  const filteredRows = stayRows.filter((r) => {
    if (activeTab === 'due_checkout' && !r.isDueCheckout) return false;
    if (activeTab === 'checked_in' && r.state !== 'checked_in') return false;
    if (activeTab === 'awaiting_checkin' && r.state !== 'awaiting_checkin') return false;
    if (activeTab === 'checked_out' && r.state !== 'checked_out') return false;

    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return (
        r.passRefId.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.mobile.includes(q) ||
        r.registration.college.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const switchTab = (tab: typeof activeTab) => {
    setActiveTab(tab);
    setSearchParams({ filter: tab });
  };

  return (
    <div className="space-y-5 max-w-7xl mx-auto text-[#F7FAFC]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#00F5B8]/15">
        <div>
          <h1 className="text-xl sm:text-3xl font-bold font-heading text-[#F0FDF9] flex items-center gap-2.5">
            <UserCheck className="w-6 h-6 text-[#00F5B8]" />
            <span>Check-In &amp; Check-Out Desk</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#9FB9C1] mt-1">
            Manage participant hostel check-ins, check-outs, and view due check-out reminders.
          </p>
        </div>

        <button
          onClick={loadData}
          className="self-start sm:self-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#061419] border border-[#00F5B8]/25 text-[#00F5B8] text-xs font-semibold hover:bg-[#081F28] transition-colors"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Check-Out Reminder Banner */}
      {dueAlerts.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-500/15 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <BellRing className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5 animate-pulse" />
            <div className="text-xs">
              <div className="font-bold text-amber-300 text-sm">
                Check-Out Reminder: {dueAlerts.length} Participant(s) Due for Check-Out
              </div>
              <p className="text-amber-100/90 mt-0.5">
                {dueAlerts.slice(0, 3).map((a) => `${a.participantName} (${a.referenceId})`).join(', ')}
                {dueAlerts.length > 3 ? ` +${dueAlerts.length - 3} more` : ''} — check-out date is today or overdue.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => switchTab('due_checkout')}
            className="self-start sm:self-auto px-3.5 py-2 rounded-lg bg-amber-400 text-[#021713] text-xs font-bold hover:bg-amber-300 transition-colors flex-shrink-0"
          >
            View Due Check-Outs ({dueAlerts.length})
          </button>
        </div>
      )}

      {/* Tabs (Responsive Grid on Mobile) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <button
          type="button"
          onClick={() => switchTab('due_checkout')}
          className={`p-3 rounded-xl border text-left transition-all ${
            activeTab === 'due_checkout'
              ? 'bg-amber-500/20 border-amber-400 text-amber-200'
              : 'bg-[#061419]/80 border-[#00F5B8]/15 text-[#9FB9C1] hover:border-amber-500/40'
          }`}
        >
          <div className="text-[11px] font-semibold flex items-center justify-between">
            <span>Due Check-Out</span>
            <BellRing className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="text-xl font-bold font-mono mt-1 tabular-nums">{counts.due_checkout}</div>
        </button>

        <button
          type="button"
          onClick={() => switchTab('checked_in')}
          className={`p-3 rounded-xl border text-left transition-all ${
            activeTab === 'checked_in'
              ? 'bg-[#00F5B8]/20 border-[#00F5B8] text-[#F0FDF9]'
              : 'bg-[#061419]/80 border-[#00F5B8]/15 text-[#9FB9C1] hover:border-[#00F5B8]/40'
          }`}
        >
          <div className="text-[11px] font-semibold flex items-center justify-between">
            <span>Checked In</span>
            <Clock className="w-3.5 h-3.5 text-[#00F5B8]" />
          </div>
          <div className="text-xl font-bold font-mono mt-1 tabular-nums">{counts.checked_in}</div>
        </button>

        <button
          type="button"
          onClick={() => switchTab('awaiting_checkin')}
          className={`p-3 rounded-xl border text-left transition-all ${
            activeTab === 'awaiting_checkin'
              ? 'bg-sky-500/20 border-sky-400 text-sky-200'
              : 'bg-[#061419]/80 border-[#00F5B8]/15 text-[#9FB9C1] hover:border-sky-500/40'
          }`}
        >
          <div className="text-[11px] font-semibold flex items-center justify-between">
            <span>Ready (Paid)</span>
            <UserCheck className="w-3.5 h-3.5 text-sky-400" />
          </div>
          <div className="text-xl font-bold font-mono mt-1 tabular-nums">{counts.awaiting_checkin}</div>
        </button>

        <button
          type="button"
          onClick={() => switchTab('checked_out')}
          className={`p-3 rounded-xl border text-left transition-all ${
            activeTab === 'checked_out'
              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
              : 'bg-[#061419]/80 border-[#00F5B8]/15 text-[#9FB9C1] hover:border-emerald-500/40'
          }`}
        >
          <div className="text-[11px] font-semibold flex items-center justify-between">
            <span>Checked Out</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="text-xl font-bold font-mono mt-1 tabular-nums">{counts.checked_out}</div>
        </button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-[#5A7E88] absolute left-3.5 top-3 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search participant by name, Reference ID, mobile, or college..."
          className="w-full h-10 pl-10 pr-4 rounded-xl border border-[#00F5B8]/20 bg-[#061419]/90 text-xs text-[#F0FDF9] placeholder:text-[#5A7E88] focus:border-[#00F5B8] focus:outline-none"
        />
      </div>

      {/* List: Mobile Cards (< md) + Desktop Table (md+) */}
      {loading ? (
        <div className="p-10 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20 text-center text-xs text-[#9FB9C1]">
          Loading participant stay records...
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="p-10 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20 text-center text-xs text-[#9FB9C1]">
          No participants in this category.
        </div>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="space-y-3 md:hidden">
            {filteredRows.map((row) => {
              const opKey = `${row.registration.id}_${row.memberKey}`;
              return (
                <div
                  key={opKey}
                  className={`p-4 rounded-xl bg-[#061419]/90 border space-y-3 text-xs ${
                    row.isOverdueCheckout
                      ? 'border-red-500/50'
                      : row.isDueCheckout
                        ? 'border-amber-500/45'
                        : 'border-[#00F5B8]/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-[#00F5B8]">{row.passRefId}</span>
                    <span className="px-2 py-0.5 rounded bg-[#040E12] border border-[#00F5B8]/20 text-[10px] font-semibold text-[#9FB9C1]">
                      {row.role}
                    </span>
                  </div>

                  <div>
                    <div className="font-bold text-sm text-[#F0FDF9]">{row.name}</div>
                    <div className="text-[11px] text-[#9FB9C1] flex items-center gap-1.5 mt-0.5">
                      <Building className="w-3 h-3 text-[#5A7E88]" />
                      <span className="truncate">{row.registration.college}</span>
                    </div>
                    <div className="text-[11px] text-[#9FB9C1] font-mono flex items-center gap-1.5 mt-0.5">
                      <Phone className="w-3 h-3 text-[#5A7E88]" />
                      <span>+91 {row.mobile}</span>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-[#040E12] border border-[#00F5B8]/15 grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <span className="text-[#5A7E88]">Check-In:</span>
                      <div className="font-semibold text-[#F0FDF9]">
                        {row.registration.check_in_date ? formatDate(row.registration.check_in_date) : '—'}
                      </div>
                    </div>
                    <div>
                      <span className="text-[#5A7E88]">Check-Out:</span>
                      <div className={`font-semibold ${row.isDueCheckout ? 'text-amber-300' : 'text-[#F0FDF9]'}`}>
                        {row.registration.check_out_date ? formatDate(row.registration.check_out_date) : '—'}
                        {row.isOverdueCheckout && ' (OVERDUE)'}
                      </div>
                    </div>
                  </div>

                  {row.checkInRecord?.checked_in_at && (
                    <div className="text-[11px] text-[#9FB9C1]">
                      Checked In: <strong className="text-[#00F5B8]">{formatDateTime(row.checkInRecord.checked_in_at)}</strong>
                    </div>
                  )}
                  {row.checkInRecord?.checked_out_at && (
                    <div className="text-[11px] text-emerald-300">
                      Checked Out: <strong>{formatDateTime(row.checkInRecord.checked_out_at)}</strong>
                    </div>
                  )}

                  {row.state === 'awaiting_checkin' && (
                    <button
                      type="button"
                      onClick={() => handleCheckIn(row)}
                      disabled={processingKey === opKey}
                      className="btn-primary w-full py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <UserCheck className="w-4 h-4" />
                      <span>{processingKey === opKey ? 'Checking In...' : 'Check In Now'}</span>
                    </button>
                  )}

                  {row.state === 'checked_in' && (
                    <button
                      type="button"
                      onClick={() => handleCheckOut(row)}
                      disabled={processingKey === opKey}
                      className="w-full py-2.5 rounded-lg bg-amber-400 text-[#021713] hover:bg-amber-300 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>{processingKey === opKey ? 'Checking Out...' : 'Check Out Participant'}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#040E12] text-[#9FB9C1] uppercase tracking-wider font-semibold border-b border-[#00F5B8]/15">
                    <th className="py-3 px-4">Pass ID</th>
                    <th className="py-3 px-4">Participant</th>
                    <th className="py-3 px-4">Stay Dates</th>
                    <th className="py-3 px-4">Check-In / Out Log</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#00F5B8]/10">
                  {filteredRows.map((row) => {
                    const opKey = `${row.registration.id}_${row.memberKey}`;
                    return (
                      <tr key={opKey} className="hover:bg-[#00F5B8]/[0.04]">
                        <td className="py-3.5 px-4 font-mono font-bold text-[#00F5B8]">
                          {row.passRefId}
                          <div className="text-[10px] text-[#5A7E88] font-sans font-normal mt-0.5">{row.role}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#F0FDF9]">{row.name}</div>
                          <div className="text-[11px] text-[#9FB9C1]">{row.registration.college} • +91 {row.mobile}</div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-1 text-[#9FB9C1]">
                            <Calendar className="w-3.5 h-3.5 text-[#00F5B8]" />
                            <span>
                              {row.registration.check_in_date ? formatDate(row.registration.check_in_date) : '—'} ➔{' '}
                              <strong className={row.isDueCheckout ? 'text-amber-300' : 'text-[#F0FDF9]'}>
                                {row.registration.check_out_date ? formatDate(row.registration.check_out_date) : '—'}
                              </strong>
                            </span>
                          </div>
                          {row.isOverdueCheckout && (
                            <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded bg-red-500/20 text-red-300 text-[10px] font-bold">
                              <AlertTriangle className="w-3 h-3" /> Overdue Check-Out
                            </span>
                          )}
                          {!row.isOverdueCheckout && row.isDueCheckout && (
                            <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                              <BellRing className="w-3 h-3" /> Due Today
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-[11px] text-[#9FB9C1]">
                          {row.checkInRecord?.checked_in_at ? (
                            <div>In: <span className="text-[#00F5B8]">{formatDateTime(row.checkInRecord.checked_in_at)}</span></div>
                          ) : (
                            <span className="italic text-[#5A7E88]">Not checked in</span>
                          )}
                          {row.checkInRecord?.checked_out_at && (
                            <div>Out: <span className="text-emerald-300">{formatDateTime(row.checkInRecord.checked_out_at)}</span></div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {row.state === 'awaiting_checkin' && (
                            <button
                              type="button"
                              onClick={() => handleCheckIn(row)}
                              disabled={processingKey === opKey}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00F5B8] text-[#021713] text-xs font-bold hover:bg-[#5EE5BC] transition-colors"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>{processingKey === opKey ? '...' : 'Check In'}</span>
                            </button>
                          )}
                          {row.state === 'checked_in' && (
                            <button
                              type="button"
                              onClick={() => handleCheckOut(row)}
                              disabled={processingKey === opKey}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-400 text-[#021713] text-xs font-bold hover:bg-amber-300 transition-colors"
                            >
                              <LogOut className="w-3.5 h-3.5" />
                              <span>{processingKey === opKey ? '...' : 'Check Out'}</span>
                            </button>
                          )}
                          {row.state === 'checked_out' && (
                            <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Completed
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
