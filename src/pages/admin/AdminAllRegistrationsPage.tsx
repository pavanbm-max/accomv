import React, { useState, useEffect, useMemo } from 'react';
import { getPreRegistrations } from '../../lib/api';
import {
  expandRegistrationsToParticipants,
  formatDateKeyDisplay,
  formatDateKeyShort,
  type UnifiedParticipant,
  type TeamMemberDiscrepancy,
} from '../../lib/participantAnalytics';
import { exportAllParticipantsXlsx } from '../../lib/excelExport';
import { useToast } from '../../context/ToastContext';
import { Modal } from '../../components/Modal';
import { Skeleton } from '../../components/Skeleton';
import { formatINR } from '../../lib/formatters';
import {
  Users,
  Search,
  FileSpreadsheet,
  RefreshCw,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  AlertTriangle,
  User,
  UsersRound,
  Calendar,
  Phone,
  Mail,
  Building,
  CheckCircle2,
  Clock,
  XCircle,
} from 'lucide-react';

export const AdminAllRegistrationsPage: React.FC = () => {
  const { success: toastSuccess, error: toastError } = useToast();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [participants, setParticipants] = useState<UnifiedParticipant[]>([]);
  const [discrepancies, setDiscrepancies] = useState<TeamMemberDiscrepancy[]>([]);
  const [exporting, setExporting] = useState(false);

  // Filters & sorting
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'Individual' | 'Team'>('all');
  const [arrivalFilter, setArrivalFilter] = useState<string>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'Completed' | 'Pending' | 'Cancelled'>('all');
  const [arrivalSort, setArrivalSort] = useState<'asc' | 'desc' | 'none'>('asc');

  // Pagination
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Detail modal
  const [selectedParticipant, setSelectedParticipant] = useState<UnifiedParticipant | null>(null);

  const loadData = async (forceRefresh = false) => {
    setLoading(true);
    setLoadError(null);
    try {
      const regs = await getPreRegistrations({ forceRefresh });
      const expanded = expandRegistrationsToParticipants(regs);
      setParticipants(expanded.participants);
      setDiscrepancies(expanded.discrepancies);
    } catch (err: any) {
      const msg = err?.message || 'Failed to load participant records.';
      setLoadError(msg);
      toastError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const availableArrivalDates = useMemo(() => {
    const set = new Set<string>();
    for (const p of participants) {
      if (p.arrivalDate) set.add(p.arrivalDate);
    }
    return Array.from(set).sort();
  }, [participants]);

  const filteredParticipants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = participants.filter((p) => {
      if (typeFilter !== 'all' && p.registrationType !== typeFilter) return false;
      if (paymentFilter !== 'all' && p.paymentStatus !== paymentFilter) return false;
      if (arrivalFilter === 'missing') {
        if (p.arrivalDate) return false;
      } else if (arrivalFilter !== 'all') {
        if (p.arrivalDate !== arrivalFilter) return false;
      }
      if (q) {
        const match =
          p.name.toLowerCase().includes(q) ||
          p.phone.toLowerCase().includes(q) ||
          p.college.toLowerCase().includes(q) ||
          (p.teamName && p.teamName.toLowerCase().includes(q)) ||
          p.referenceId.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });

    if (arrivalSort !== 'none') {
      list.sort((a, b) => {
        const da = a.arrivalDate || '9999-12-31';
        const db = b.arrivalDate || '9999-12-31';
        if (da !== db) {
          return arrivalSort === 'asc' ? da.localeCompare(db) : db.localeCompare(da);
        }
        return a.name.localeCompare(b.name);
      });
    }

    return list;
  }, [participants, searchQuery, typeFilter, arrivalFilter, paymentFilter, arrivalSort]);

  // Reset to page 1 when filters change
  useEffect(() => {
    setPage(1);
  }, [searchQuery, typeFilter, arrivalFilter, paymentFilter, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredParticipants.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredParticipants.slice(start, start + pageSize);
  }, [filteredParticipants, safePage, pageSize]);

  const handleExport = async () => {
    if (filteredParticipants.length === 0) {
      toastError('No participants match the current filters to export.');
      return;
    }
    setExporting(true);
    try {
      const count = await exportAllParticipantsXlsx(filteredParticipants);
      toastSuccess(`Exported ${count} participants to IGNITRON_All_Participants.xlsx`);
    } catch (err: any) {
      toastError(err?.message || 'Failed to export Excel file.');
    } finally {
      setExporting(false);
    }
  };

  const individualCount = useMemo(
    () => filteredParticipants.filter((p) => p.registrationType === 'Individual').length,
    [filteredParticipants]
  );
  const teamMemberCount = useMemo(
    () => filteredParticipants.filter((p) => p.registrationType === 'Team').length,
    [filteredParticipants]
  );

  return (
    <div className="space-y-6 max-w-7xl mx-auto text-[#F7FAFC]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#00F5B8]/15">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold font-heading text-[#F0FDF9] text-balance">
            All Registrations — Unified Participants
          </h1>
          <p className="text-xs sm:text-sm text-[#9FB9C1] mt-1 text-pretty">
            Every individual registrant and every team member listed as a separate participant row (read-only derived view).
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting || filteredParticipants.length === 0}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#061419] border border-[#00F5B8]/25 text-[#00F5B8] text-xs font-semibold hover:border-[#00F5B8]/60 hover:bg-[#081F28] transition-all disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>{exporting ? 'Exporting...' : 'Export Excel (.xlsx)'}</span>
          </button>

          <button
            type="button"
            onClick={() => loadData(true)}
            title="Refresh participant list"
            className="p-2 text-[#9FB9C1] hover:text-[#00F5B8] rounded-md hover:bg-[#061419] transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Discrepancy Notice (if any team registration lacks member details in DB) */}
      {discrepancies.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-200 space-y-1">
            <p className="font-semibold text-amber-300">
              Team Member Detail Limitation Detected ({discrepancies.length} team record{discrepancies.length > 1 ? 's' : ''})
            </p>
            <p className="text-amber-200/80">
              Some team registrations declared more accommodation participants than individual member objects stored in{' '}
              <code className="font-mono">team_members</code>. Unavailable member rows are not invented:
              {' '}
              {discrepancies
                .map((d) => `${d.teamName} (${d.referenceId}: ${d.extractedParticipants}/${d.declaredParticipants})`)
                .join(', ')}
            </p>
          </div>
        </div>
      )}

      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-[#061419]/80 backdrop-blur-xl border border-[#00F5B8]/20 flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#9FB9C1] font-semibold">
              Matching Participants
            </div>
            <div className="text-2xl font-bold font-mono text-[#F0FDF9] mt-1 tabular-nums">
              {loading ? <Skeleton className="h-7 w-16 bg-[#0B1E26]" /> : filteredParticipants.length}
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-[#00F5B8]/15 text-[#00F5B8] flex items-center justify-center">
            <Users className="w-4 h-4" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#061419]/80 backdrop-blur-xl border border-[#00F5B8]/20 flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#9FB9C1] font-semibold">
              Individual Participants
            </div>
            <div className="text-2xl font-bold font-mono text-[#38BDF8] mt-1 tabular-nums">
              {loading ? <Skeleton className="h-7 w-16 bg-[#0B1E26]" /> : individualCount}
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-[#38BDF8]/15 text-[#38BDF8] flex items-center justify-center">
            <User className="w-4 h-4" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#061419]/80 backdrop-blur-xl border border-[#00F5B8]/20 flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#9FB9C1] font-semibold">
              Team Members (Incl. Leads)
            </div>
            <div className="text-2xl font-bold font-mono text-[#00F5B8] mt-1 tabular-nums">
              {loading ? <Skeleton className="h-7 w-16 bg-[#0B1E26]" /> : teamMemberCount}
            </div>
          </div>
          <div className="w-9 h-9 rounded-lg bg-[#00F5B8]/15 text-[#00F5B8] flex items-center justify-center">
            <UsersRound className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="p-4 rounded-xl bg-[#061419]/80 backdrop-blur-xl border border-[#00F5B8]/20 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-[#5A7E88] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search name, phone, college, team, or ref ID..."
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#040E12] border border-[#00F5B8]/20 text-xs text-[#F0FDF9] placeholder-[#5A7E88] focus:outline-none focus:border-[#00F5B8]"
            />
          </div>

          <div className="md:col-span-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as any)}
              className="w-full px-3 py-2 rounded-lg bg-[#040E12] border border-[#00F5B8]/20 text-xs text-[#F0FDF9] focus:outline-none focus:border-[#00F5B8]"
              aria-label="Filter by registration type"
            >
              <option value="all">All Types</option>
              <option value="Individual">Individual Only</option>
              <option value="Team">Team Only</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={arrivalFilter}
              onChange={(e) => setArrivalFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#040E12] border border-[#00F5B8]/20 text-xs text-[#F0FDF9] focus:outline-none focus:border-[#00F5B8]"
              aria-label="Filter by arrival date"
            >
              <option value="all">All Arrival Dates</option>
              {availableArrivalDates.map((d) => (
                <option key={d} value={d}>
                  {formatDateKeyDisplay(d)}
                </option>
              ))}
              <option value="missing">Missing Arrival Date</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value as any)}
              className="w-full px-3 py-2 rounded-lg bg-[#040E12] border border-[#00F5B8]/20 text-xs text-[#F0FDF9] focus:outline-none focus:border-[#00F5B8]"
              aria-label="Filter by payment status"
            >
              <option value="all">All Payment Statuses</option>
              <option value="Completed">Payment Completed</option>
              <option value="Pending">Payment Pending</option>
              <option value="Cancelled">Cancelled</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <button
              type="button"
              onClick={() =>
                setArrivalSort((prev) => (prev === 'asc' ? 'desc' : prev === 'desc' ? 'none' : 'asc'))
              }
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#040E12] border border-[#00F5B8]/20 text-xs text-[#9FB9C1] hover:text-[#00F5B8] hover:border-[#00F5B8]/50 transition-colors"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span>
                Arrival: {arrivalSort === 'asc' ? 'Oldest' : arrivalSort === 'desc' ? 'Newest' : 'Default'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Error State */}
      {loadError && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 flex items-center justify-between">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => loadData(true)}
            className="px-3 py-1 rounded bg-red-500/20 hover:bg-red-500/30 text-red-200 font-semibold"
          >
            Retry
          </button>
        </div>
      )}

      {/* Table */}
      <div className="rounded-xl bg-[#061419]/80 backdrop-blur-xl border border-[#00F5B8]/20 shadow-[0_8px_32px_rgba(0,0,0,0.65)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-[11px] font-semibold uppercase tracking-wider text-[#9FB9C1] bg-[#040E12]/70 border-b border-[#00F5B8]/15">
                <th className="py-3 px-4">Participant</th>
                <th className="py-3 px-4">College</th>
                <th className="py-3 px-4">Contact</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Team</th>
                <th className="py-3 px-4">Arrival</th>
                <th className="py-3 px-4">Departure</th>
                <th className="py-3 px-4 text-right">Duration</th>
                <th className="py-3 px-4">Payment</th>
                <th className="py-3 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#00F5B8]/10">
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={10} className="py-3 px-4">
                      <Skeleton className="h-6 w-full bg-[#0B1E26]" />
                    </td>
                  </tr>
                ))
              ) : paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-[#9FB9C1]">
                    No participants match the selected filters.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((p) => (
                  <tr
                    key={p.participantId}
                    className="hover:bg-[#00F5B8]/[0.04] transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#F0FDF9]">{p.name}</div>
                      <div className="text-[10px] text-[#5A7E88] font-mono">
                        {p.referenceId} · {p.roleLabel}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[#9FB9C1]">
                      <div className="max-w-[180px] truncate text-[#F0FDF9]" title={p.college}>
                        {p.college}
                      </div>
                      <div className="text-[10px] text-[#5A7E88]">{p.gender}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono text-[#F0FDF9] tabular-nums">{p.phone}</div>
                      <div className="text-[11px] text-[#9FB9C1] max-w-[160px] truncate" title={p.email}>
                        {p.email}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider border ${
                          p.registrationType === 'Team'
                            ? 'bg-[#00F5B8]/10 text-[#00F5B8] border-[#00F5B8]/25'
                            : 'bg-sky-500/10 text-sky-300 border-sky-500/25'
                        }`}
                      >
                        {p.registrationType}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[#9FB9C1]">
                      {p.teamName ? (
                        <span className="font-medium text-[#F0FDF9]">{p.teamName}</span>
                      ) : (
                        <span className="text-[#5A7E88]">—</span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#F0FDF9] tabular-nums whitespace-nowrap">
                      {p.arrivalDate ? formatDateKeyShort(p.arrivalDate) : <span className="text-amber-400">Unavailable</span>}
                    </td>
                    <td className="py-3 px-4 font-mono text-[#9FB9C1] tabular-nums whitespace-nowrap">
                      {p.departureDate ? formatDateKeyShort(p.departureDate) : <span className="text-amber-400">Unavailable</span>}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-[#F0FDF9]">
                      {p.durationDays !== null ? `${p.durationDays}d` : '—'}
                    </td>
                    <td className="py-3 px-4">
                      {p.paymentStatus === 'Completed' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-semibold">
                          <CheckCircle2 className="w-3 h-3" /> Completed
                        </span>
                      ) : p.paymentStatus === 'Cancelled' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-500/15 text-red-300 border border-red-500/30 text-[10px] font-semibold">
                          <XCircle className="w-3 h-3" /> Cancelled
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-semibold">
                          <Clock className="w-3 h-3" /> Pending
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedParticipant(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#040E12] border border-[#00F5B8]/25 text-[#00F5B8] hover:bg-[#00F5B8]/10 transition-colors text-[11px] font-semibold"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>View</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 bg-[#040E12]/60 border-t border-[#00F5B8]/15 text-xs text-[#9FB9C1]">
          <div className="flex items-center gap-2 tabular-nums">
            <span>
              Showing {filteredParticipants.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
              {Math.min(safePage * pageSize, filteredParticipants.length)} of {filteredParticipants.length} participants
            </span>
            <select
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="px-2 py-1 rounded bg-[#061419] border border-[#00F5B8]/20 text-[#F0FDF9] text-xs"
              aria-label="Rows per page"
            >
              <option value={25}>25 / page</option>
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 tabular-nums">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-md bg-[#061419] border border-[#00F5B8]/20 text-[#F0FDF9] disabled:opacity-40 hover:border-[#00F5B8]/50"
              aria-label="Previous page"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2 font-mono">
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="p-1.5 rounded-md bg-[#061419] border border-[#00F5B8]/20 text-[#F0FDF9] disabled:opacity-40 hover:border-[#00F5B8]/50"
              aria-label="Next page"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Participant Detail Modal */}
      <Modal
        isOpen={Boolean(selectedParticipant)}
        onClose={() => setSelectedParticipant(null)}
        title="Participant Detail"
      >
        {selectedParticipant && (
          <div className="space-y-4 text-xs text-[#9FB9C1]">
            <div className="p-4 rounded-xl bg-[#040E12] border border-[#00F5B8]/20 flex items-start justify-between gap-3">
              <div>
                <h4 className="text-base font-bold text-[#F0FDF9]">{selectedParticipant.name}</h4>
                <p className="text-[11px] text-[#00F5B8] font-mono mt-0.5">
                  {selectedParticipant.referenceId} · {selectedParticipant.roleLabel}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-md bg-[#00F5B8]/10 text-[#00F5B8] border border-[#00F5B8]/25 font-bold uppercase text-[10px]">
                {selectedParticipant.registrationType}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-lg bg-[#040E12] border border-[#00F5B8]/15 space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] uppercase text-[#5A7E88] font-semibold">
                  <Phone className="w-3 h-3" /> Phone
                </div>
                <div className="text-[#F0FDF9] font-mono">{selectedParticipant.phone}</div>
              </div>
              <div className="p-3 rounded-lg bg-[#040E12] border border-[#00F5B8]/15 space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] uppercase text-[#5A7E88] font-semibold">
                  <Mail className="w-3 h-3" /> Email
                </div>
                <div className="text-[#F0FDF9] break-all">{selectedParticipant.email}</div>
              </div>
              <div className="p-3 rounded-lg bg-[#040E12] border border-[#00F5B8]/15 space-y-1 sm:col-span-2">
                <div className="flex items-center gap-1.5 text-[10px] uppercase text-[#5A7E88] font-semibold">
                  <Building className="w-3 h-3" /> College &amp; Department
                </div>
                <div className="text-[#F0FDF9]">{selectedParticipant.college}</div>
                <div className="text-[11px] text-[#9FB9C1]">
                  {selectedParticipant.department} · {selectedParticipant.academicYear} · Gender: {selectedParticipant.gender}
                </div>
              </div>
              {selectedParticipant.teamName && (
                <div className="p-3 rounded-lg bg-[#040E12] border border-[#00F5B8]/15 space-y-1 sm:col-span-2">
                  <div className="text-[10px] uppercase text-[#5A7E88] font-semibold">Team Association</div>
                  <div className="text-[#00F5B8] font-semibold">{selectedParticipant.teamName}</div>
                </div>
              )}
              <div className="p-3 rounded-lg bg-[#040E12] border border-[#00F5B8]/15 space-y-1">
                <div className="flex items-center gap-1.5 text-[10px] uppercase text-[#5A7E88] font-semibold">
                  <Calendar className="w-3 h-3" /> Stay Dates
                </div>
                <div className="text-[#F0FDF9] font-mono">
                  {selectedParticipant.arrivalDate ? formatDateKeyDisplay(selectedParticipant.arrivalDate) : 'Unavailable'} →{' '}
                  {selectedParticipant.departureDate ? formatDateKeyDisplay(selectedParticipant.departureDate) : 'Unavailable'}
                </div>
                <div className="text-[11px]">
                  Duration: {selectedParticipant.durationDays !== null ? `${selectedParticipant.durationDays} night(s)` : 'Unavailable'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#040E12] border border-[#00F5B8]/15 space-y-1">
                <div className="text-[10px] uppercase text-[#5A7E88] font-semibold">
                  Payment &amp; Registration Total
                </div>
                <div className="text-[#F0FDF9] font-semibold">
                  {selectedParticipant.paymentStatus} ({selectedParticipant.followupStatus})
                </div>
                <div className="text-[11px] font-mono text-[#00F5B8]">
                  Est. Registration Total: {formatINR(selectedParticipant.sourceRegistration.total_estimated_amount)}
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
