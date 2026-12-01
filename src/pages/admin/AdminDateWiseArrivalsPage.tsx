import React, { useState, useEffect, useMemo } from 'react';
import { getPreRegistrations } from '../../lib/api';
import {
  expandRegistrationsToParticipants,
  computeDateWiseArrivals,
  formatDateKeyDisplay,
  formatDateKeyShort,
  type DateArrivalSummary,
  type UnifiedParticipant,
} from '../../lib/participantAnalytics';
import {
  exportDateArrivalsXlsx,
  exportDateWiseArrivalsOverviewXlsx,
} from '../../lib/excelExport';
import { useToast } from '../../context/ToastContext';
import { Skeleton } from '../../components/Skeleton';
import {
  Calendar,
  ArrowLeft,
  Search,
  FileSpreadsheet,
  RefreshCw,
  Users,
  User,
  UsersRound,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ArrowUpDown,
  ChevronRight,
} from 'lucide-react';

export const AdminDateWiseArrivalsPage: React.FC = () => {
  const { success: toastSuccess, error: toastError } = useToast();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dateSummaries, setDateSummaries] = useState<DateArrivalSummary[]>([]);
  const [missingArrivalParticipants, setMissingArrivalParticipants] = useState<UnifiedParticipant[]>([]);
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // Selected date filters
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'Individual' | 'Team'>('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'Completed' | 'Pending' | 'Cancelled'>('all');
  const [sortAsc, setSortAsc] = useState(true);

  const loadData = async (forceRefresh = false) => {
    setLoading(true);
    setLoadError(null);
    try {
      const regs = await getPreRegistrations({ forceRefresh });
      const { participants } = expandRegistrationsToParticipants(regs);
      const { dates, missingArrivalParticipants: missing } = computeDateWiseArrivals(participants);
      setDateSummaries(dates);
      setMissingArrivalParticipants(missing);
    } catch (err: any) {
      const msg = err?.message || 'Failed to load arrival dates.';
      setLoadError(msg);
      toastError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const selectedDateSummary = useMemo(
    () => dateSummaries.find((d) => d.dateKey === selectedDateKey) || null,
    [dateSummaries, selectedDateKey]
  );

  const filteredSelectedParticipants = useMemo(() => {
    if (!selectedDateSummary) return [];
    const q = searchQuery.trim().toLowerCase();
    const list = selectedDateSummary.participants.filter((p) => {
      if (typeFilter !== 'all' && p.registrationType !== typeFilter) return false;
      if (paymentFilter !== 'all' && p.paymentStatus !== paymentFilter) return false;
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

    list.sort((a, b) =>
      sortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name)
    );
    return list;
  }, [selectedDateSummary, searchQuery, typeFilter, paymentFilter, sortAsc]);

  const handleSelectDate = (dateKey: string) => {
    setSelectedDateKey(dateKey);
    setSearchQuery('');
    setTypeFilter('all');
    setPaymentFilter('all');
    setSortAsc(true);
  };

  const handleExportOverview = async () => {
    if (dateSummaries.length === 0) {
      toastError('No arrival dates available to export.');
      return;
    }
    setExporting(true);
    try {
      const count = await exportDateWiseArrivalsOverviewXlsx(dateSummaries);
      toastSuccess(`Exported ${count} arrival date summaries to IGNITRON_Date_Wise_Arrivals.xlsx`);
    } catch (err: any) {
      toastError(err?.message || 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleExportSelectedDate = async () => {
    if (!selectedDateSummary || filteredSelectedParticipants.length === 0) {
      toastError('No participants to export for this date.');
      return;
    }
    setExporting(true);
    try {
      const count = await exportDateArrivalsXlsx(
        selectedDateSummary.dateKey,
        filteredSelectedParticipants
      );
      toastSuccess(`Exported ${count} arriving participants for ${selectedDateSummary.displayDate}`);
    } catch (err: any) {
      toastError(err?.message || 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto text-[#F7FAFC]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#00F5B8]/15">
        <div className="flex items-center gap-3">
          {selectedDateSummary && (
            <button
              type="button"
              onClick={() => setSelectedDateKey(null)}
              className="p-2 rounded-lg bg-[#061419] border border-[#00F5B8]/25 text-[#00F5B8] hover:bg-[#081F28] transition-colors"
              aria-label="Back to date overview"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold font-heading text-[#F0FDF9] text-balance">
              {selectedDateSummary
                ? `Arrivals on ${selectedDateSummary.displayDate}`
                : 'Date-Wise Arrivals'}
            </h1>
            <p className="text-xs sm:text-sm text-[#9FB9C1] mt-1 text-pretty">
              {selectedDateSummary
                ? 'Individual registrants and all team members checking in on this date.'
                : 'Dynamically grouped arrival dates across all individual and team accommodation registrations.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {selectedDateSummary ? (
            <button
              type="button"
              onClick={handleExportSelectedDate}
              disabled={exporting || filteredSelectedParticipants.length === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#061419] border border-[#00F5B8]/25 text-[#00F5B8] text-xs font-semibold hover:border-[#00F5B8]/60 hover:bg-[#081F28] transition-all disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>{exporting ? 'Exporting...' : 'Export Date Excel (.xlsx)'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleExportOverview}
              disabled={exporting || dateSummaries.length === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#061419] border border-[#00F5B8]/25 text-[#00F5B8] text-xs font-semibold hover:border-[#00F5B8]/60 hover:bg-[#081F28] transition-all disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>{exporting ? 'Exporting...' : 'Export Overview (.xlsx)'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => loadData(true)}
            title="Refresh arrivals"
            className="p-2 text-[#9FB9C1] hover:text-[#00F5B8] rounded-md hover:bg-[#061419] transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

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

      {!selectedDateSummary ? (
        <>
          {missingArrivalParticipants.length > 0 && (
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong>{missingArrivalParticipants.length}</strong> accommodation participant(s) have missing or invalid arrival dates and are excluded from date-wise cards.
              </span>
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-44 w-full rounded-xl bg-[#0B1E26]" />
              ))}
            </div>
          ) : dateSummaries.length === 0 ? (
            <div className="p-12 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20 text-center text-sm text-[#9FB9C1]">
              No arrival dates found in existing registrations.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {dateSummaries.map((d) => (
                <button
                  key={d.dateKey}
                  type="button"
                  onClick={() => handleSelectDate(d.dateKey)}
                  className="text-left p-5 rounded-xl bg-[#061419]/80 backdrop-blur-xl border border-[#00F5B8]/20 shadow-[0_8px_32px_rgba(0,0,0,0.65)] hover:-translate-y-0.5 hover:border-[#00F5B8]/50 transition-all duration-200 group"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-[#00F5B8]">
                      <Calendar className="w-4 h-4" />
                      <span className="text-sm font-bold text-[#F0FDF9]">{d.displayDate}</span>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#5A7E88] group-hover:text-[#00F5B8] group-hover:translate-x-0.5 transition-all" />
                  </div>

                  <div className="mt-4 flex items-baseline justify-between">
                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-[#9FB9C1]">
                        Total Arriving
                      </div>
                      <div className="text-3xl font-bold font-mono text-[#F0FDF9] tabular-nums mt-0.5">
                        {d.totalArriving}
                      </div>
                    </div>
                    <div className="text-right text-xs space-y-1 tabular-nums">
                      <div className="text-sky-300 flex items-center justify-end gap-1">
                        <User className="w-3 h-3" /> {d.individualArriving} Indiv
                      </div>
                      <div className="text-[#00F5B8] flex items-center justify-end gap-1">
                        <UsersRound className="w-3 h-3" /> {d.teamMembersArriving} Team
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-[#00F5B8]/15 flex items-center justify-between text-[11px] tabular-nums">
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Paid/Confirmed: <strong>{d.paymentCompletedCount}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <Clock className="w-3.5 h-3.5" />
                      Pending: <strong>{d.paymentPendingCount}</strong>
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      ) : (
        /* Selected Date Drilldown */
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20">
              <div className="text-[11px] text-[#9FB9C1]">Total Arriving</div>
              <div className="text-2xl font-bold font-mono text-[#F0FDF9] tabular-nums mt-1">
                {selectedDateSummary.totalArriving}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20">
              <div className="text-[11px] text-[#9FB9C1]">Individual / Team</div>
              <div className="text-xl font-bold font-mono text-[#00F5B8] tabular-nums mt-1">
                {selectedDateSummary.individualArriving} / {selectedDateSummary.teamMembersArriving}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20">
              <div className="text-[11px] text-[#9FB9C1]">Payment Completed</div>
              <div className="text-2xl font-bold font-mono text-emerald-300 tabular-nums mt-1">
                {selectedDateSummary.paymentCompletedCount}
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20">
              <div className="text-[11px] text-[#9FB9C1]">Payment Pending</div>
              <div className="text-2xl font-bold font-mono text-amber-300 tabular-nums mt-1">
                {selectedDateSummary.paymentPendingCount}
              </div>
            </div>
          </div>

          {/* Drilldown Filters */}
          <div className="p-4 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20 grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5 relative">
              <Search className="w-4 h-4 text-[#5A7E88] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search participant, phone, college, team..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#040E12] border border-[#00F5B8]/20 text-xs text-[#F0FDF9] placeholder-[#5A7E88] focus:outline-none focus:border-[#00F5B8]"
              />
            </div>

            <div className="md:col-span-2">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg bg-[#040E12] border border-[#00F5B8]/20 text-xs text-[#F0FDF9]"
              >
                <option value="all">All Types</option>
                <option value="Individual">Individual</option>
                <option value="Team">Team</option>
              </select>
            </div>

            <div className="md:col-span-3">
              <select
                value={paymentFilter}
                onChange={(e) => setPaymentFilter(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg bg-[#040E12] border border-[#00F5B8]/20 text-xs text-[#F0FDF9]"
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
                onClick={() => setSortAsc((s) => !s)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#040E12] border border-[#00F5B8]/20 text-xs text-[#9FB9C1] hover:text-[#00F5B8]"
              >
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span>Name: {sortAsc ? 'A–Z' : 'Z–A'}</span>
              </button>
            </div>
          </div>

          {/* Selected Date Table */}
          <div className="rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wider text-[#9FB9C1] bg-[#040E12]/70 border-b border-[#00F5B8]/15">
                    <th className="py-3 px-4">Participant</th>
                    <th className="py-3 px-4">College</th>
                    <th className="py-3 px-4">Phone</th>
                    <th className="py-3 px-4">Email</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Team</th>
                    <th className="py-3 px-4">Arrival</th>
                    <th className="py-3 px-4">Departure</th>
                    <th className="py-3 px-4 text-right">Duration</th>
                    <th className="py-3 px-4">Payment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#00F5B8]/10">
                  {filteredSelectedParticipants.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-[#9FB9C1]">
                        No participants match the current filters for {selectedDateSummary.displayDate}.
                      </td>
                    </tr>
                  ) : (
                    filteredSelectedParticipants.map((p) => (
                      <tr key={p.participantId} className="hover:bg-[#00F5B8]/[0.04] transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-[#F0FDF9]">{p.name}</div>
                          <div className="text-[10px] text-[#5A7E88] font-mono">
                            {p.referenceId} · {p.roleLabel}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-[#9FB9C1] max-w-[160px] truncate" title={p.college}>
                          {p.college}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-[#F0FDF9]">{p.phone}</td>
                        <td className="py-3 px-4 text-[#9FB9C1] max-w-[160px] truncate" title={p.email}>
                          {p.email}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              p.registrationType === 'Team'
                                ? 'bg-[#00F5B8]/10 text-[#00F5B8]'
                                : 'bg-sky-500/10 text-sky-300'
                            }`}
                          >
                            {p.registrationType}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-[#F0FDF9]">{p.teamName || '—'}</td>
                        <td className="py-3 px-4 font-mono tabular-nums text-[#F0FDF9]">
                          {formatDateKeyShort(p.arrivalDate)}
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-[#9FB9C1]">
                          {p.departureDate ? formatDateKeyShort(p.departureDate) : 'Unavailable'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {p.durationDays !== null ? `${p.durationDays}d` : '—'}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold ${
                              p.paymentStatus === 'Completed'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : p.paymentStatus === 'Cancelled'
                                  ? 'bg-red-500/15 text-red-300'
                                  : 'bg-amber-500/15 text-amber-300'
                            }`}
                          >
                            {p.paymentStatus}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
