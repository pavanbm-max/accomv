import React, { useState, useEffect, useMemo } from 'react';
import { getPreRegistrations } from '../../lib/api';
import {
  expandRegistrationsToParticipants,
  computeDailyOccupancy,
  formatDateKeyShort,
  type DailyOccupancySummary,
  type UnifiedParticipant,
} from '../../lib/participantAnalytics';
import {
  exportDailyOccupancyDateXlsx,
  exportDailyOccupancyOverviewXlsx,
} from '../../lib/excelExport';
import { useToast } from '../../context/ToastContext';
import { Skeleton } from '../../components/Skeleton';
import {
  BedDouble,
  ArrowLeft,
  ArrowDownToLine,
  ArrowUpFromLine,
  FileSpreadsheet,
  RefreshCw,
  AlertTriangle,
  User,
  UsersRound,
  ChevronRight,
  Calendar,
} from 'lucide-react';

export const AdminDailyOccupancyPage: React.FC = () => {
  const { success: toastSuccess, error: toastError } = useToast();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [days, setDays] = useState<DailyOccupancySummary[]>([]);
  const [flaggedParticipants, setFlaggedParticipants] = useState<UnifiedParticipant[]>([]);
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'overnight' | 'arrivals' | 'departures'>('overnight');
  const [exporting, setExporting] = useState(false);

  const loadData = async (forceRefresh = false) => {
    setLoading(true);
    setLoadError(null);
    try {
      const regs = await getPreRegistrations({ forceRefresh });
      const { participants } = expandRegistrationsToParticipants(regs);
      const { days: occDays, flaggedParticipants: flagged } = computeDailyOccupancy(participants);
      setDays(occDays);
      setFlaggedParticipants(flagged);
    } catch (err: any) {
      const msg = err?.message || 'Failed to compute daily occupancy.';
      setLoadError(msg);
      toastError(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const selectedDay = useMemo(
    () => days.find((d) => d.dateKey === selectedDateKey) || null,
    [days, selectedDateKey]
  );

  const peakOvernight = useMemo(() => {
    if (days.length === 0) return null;
    return days.reduce((best, cur) => (cur.overnightCount > best.overnightCount ? cur : best), days[0]);
  }, [days]);

  const handleExportOverview = async () => {
    if (days.length === 0) {
      toastError('No occupancy data available to export.');
      return;
    }
    setExporting(true);
    try {
      const count = await exportDailyOccupancyOverviewXlsx(days);
      toastSuccess(`Exported ${count} days to IGNITRON_Daily_Occupancy.xlsx`);
    } catch (err: any) {
      toastError(err?.message || 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleExportSelectedDay = async () => {
    if (!selectedDay) return;
    setExporting(true);
    try {
      const count = await exportDailyOccupancyDateXlsx(selectedDay);
      toastSuccess(`Exported ${count} occupancy records for ${selectedDay.displayDate}`);
    } catch (err: any) {
      toastError(err?.message || 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const activeList: UnifiedParticipant[] = useMemo(() => {
    if (!selectedDay) return [];
    if (activeTab === 'arrivals') return selectedDay.arrivals;
    if (activeTab === 'departures') return selectedDay.departures;
    return selectedDay.overnightParticipants;
  }, [selectedDay, activeTab]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto text-[#F7FAFC]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#00F5B8]/15">
        <div className="flex items-center gap-3">
          {selectedDay && (
            <button
              type="button"
              onClick={() => setSelectedDateKey(null)}
              className="p-2 rounded-lg bg-[#061419] border border-[#00F5B8]/25 text-[#00F5B8] hover:bg-[#081F28] transition-colors"
              aria-label="Back to occupancy overview"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold font-heading text-[#F0FDF9] text-balance">
              {selectedDay
                ? `Daily Occupancy — ${selectedDay.displayDate}`
                : 'Daily Accommodation Occupancy'}
            </h1>
            <p className="text-xs sm:text-sm text-[#9FB9C1] mt-1 text-pretty">
              Overnight headcount follows <code className="text-[#00F5B8]">Arrival &le; Date &lt; Departure</code> (checkout dates are excluded from overnight beds).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {selectedDay ? (
            <button
              type="button"
              onClick={handleExportSelectedDay}
              disabled={exporting}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#061419] border border-[#00F5B8]/25 text-[#00F5B8] text-xs font-semibold hover:border-[#00F5B8]/60 hover:bg-[#081F28] transition-all disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>{exporting ? 'Exporting...' : 'Export Date Excel (.xlsx)'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleExportOverview}
              disabled={exporting || days.length === 0}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#061419] border border-[#00F5B8]/25 text-[#00F5B8] text-xs font-semibold hover:border-[#00F5B8]/60 hover:bg-[#081F28] transition-all disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>{exporting ? 'Exporting...' : 'Export Overview (.xlsx)'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => loadData(true)}
            title="Refresh occupancy"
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

      {/* Flagged Invalid/Missing Date Records */}
      {flaggedParticipants.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              {flaggedParticipants.length} accommodation participant(s) excluded due to missing or invalid stay dates
            </span>
          </div>
          <div className="text-[11px] text-amber-200/80 flex flex-wrap gap-2">
            {flaggedParticipants.slice(0, 8).map((p) => (
              <span
                key={p.participantId}
                className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/25 font-mono"
              >
                {p.name} ({p.referenceId}): {p.dateValidationIssue}
              </span>
            ))}
            {flaggedParticipants.length > 8 && (
              <span className="text-amber-300">+{flaggedParticipants.length - 8} more</span>
            )}
          </div>
        </div>
      )}

      {!selectedDay ? (
        <>
          {/* Peak Occupancy Highlight */}
          {peakOvernight && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20">
                <div className="text-[11px] uppercase tracking-wider text-[#9FB9C1]">Active Event Span</div>
                <div className="text-xl font-bold font-mono text-[#F0FDF9] tabular-nums mt-1">
                  {days.length} Days
                </div>
                <div className="text-[11px] text-[#5A7E88] mt-0.5">
                  {days[0]?.shortDate} → {days[days.length - 1]?.shortDate}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20">
                <div className="text-[11px] uppercase tracking-wider text-[#9FB9C1]">Peak Overnight Beds</div>
                <div className="text-2xl font-bold font-mono text-[#00F5B8] tabular-nums mt-1">
                  {peakOvernight.overnightCount}
                </div>
                <div className="text-[11px] text-[#9FB9C1] mt-0.5">
                  On {peakOvernight.displayDate}
                </div>
              </div>
              <div className="p-4 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20">
                <div className="text-[11px] uppercase tracking-wider text-[#9FB9C1]">Peak Indiv / Team Split</div>
                <div className="text-xl font-bold font-mono text-[#38BDF8] tabular-nums mt-1">
                  {peakOvernight.overnightIndividualCount} Indiv · {peakOvernight.overnightTeamCount} Team
                </div>
                <div className="text-[11px] text-[#5A7E88] mt-0.5">Overnight headcount split</div>
              </div>
            </div>
          )}

          {/* Occupancy Table */}
          <div className="rounded-xl bg-[#061419]/80 backdrop-blur-xl border border-[#00F5B8]/20 shadow-[0_8px_32px_rgba(0,0,0,0.65)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wider text-[#9FB9C1] bg-[#040E12]/70 border-b border-[#00F5B8]/15">
                    <th className="py-3.5 px-4">Date</th>
                    <th className="py-3.5 px-4 text-right">Daily Arrivals</th>
                    <th className="py-3.5 px-4 text-right">Daily Departures</th>
                    <th className="py-3.5 px-4 text-right">Overnight Occupancy</th>
                    <th className="py-3.5 px-4 text-right">Indiv (Overnight)</th>
                    <th className="py-3.5 px-4 text-right">Team (Overnight)</th>
                    <th className="py-3.5 px-4 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#00F5B8]/10">
                  {loading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i}>
                        <td colSpan={7} className="py-3 px-4">
                          <Skeleton className="h-6 w-full bg-[#0B1E26]" />
                        </td>
                      </tr>
                    ))
                  ) : days.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-[#9FB9C1]">
                        No valid accommodation stay dates found.
                      </td>
                    </tr>
                  ) : (
                    days.map((d) => (
                      <tr
                        key={d.dateKey}
                        onClick={() => {
                          setSelectedDateKey(d.dateKey);
                          setActiveTab('overnight');
                        }}
                        className="hover:bg-[#00F5B8]/[0.06] transition-colors cursor-pointer"
                      >
                        <td className="py-3.5 px-4 font-semibold text-[#F0FDF9] whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <Calendar className="w-3.5 h-3.5 text-[#00F5B8]" />
                            <span>{d.displayDate}</span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-emerald-300 font-semibold">
                          +{d.arrivalsCount}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-amber-300 font-semibold">
                          -{d.departuresCount}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#00F5B8] text-sm font-bold">
                          {d.overnightCount}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-sky-300">
                          {d.overnightIndividualCount}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums text-[#9FB9C1]">
                          {d.overnightTeamCount}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <span className="inline-flex items-center gap-1 text-[#00F5B8] font-semibold">
                            View <ChevronRight className="w-3.5 h-3.5" />
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        /* Selected Date Occupancy Drilldown */
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-4 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20">
              <div className="flex items-center gap-1.5 text-[11px] text-[#9FB9C1]">
                <BedDouble className="w-3.5 h-3.5 text-[#00F5B8]" /> Overnight Beds
              </div>
              <div className="text-2xl font-bold font-mono text-[#00F5B8] tabular-nums mt-1">
                {selectedDay.overnightCount}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20">
              <div className="flex items-center gap-1.5 text-[11px] text-[#9FB9C1]">
                <ArrowDownToLine className="w-3.5 h-3.5 text-emerald-300" /> Checking In
              </div>
              <div className="text-2xl font-bold font-mono text-emerald-300 tabular-nums mt-1">
                {selectedDay.arrivalsCount}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20">
              <div className="flex items-center gap-1.5 text-[11px] text-[#9FB9C1]">
                <ArrowUpFromLine className="w-3.5 h-3.5 text-amber-300" /> Checking Out
              </div>
              <div className="text-2xl font-bold font-mono text-amber-300 tabular-nums mt-1">
                {selectedDay.departuresCount}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20">
              <div className="text-[11px] text-[#9FB9C1]">Overnight Split</div>
              <div className="text-lg font-bold font-mono text-[#F0FDF9] tabular-nums mt-1 flex items-center gap-3">
                <span className="text-sky-300 inline-flex items-center gap-1">
                  <User className="w-3.5 h-3.5" /> {selectedDay.overnightIndividualCount}
                </span>
                <span className="text-[#00F5B8] inline-flex items-center gap-1">
                  <UsersRound className="w-3.5 h-3.5" /> {selectedDay.overnightTeamCount}
                </span>
              </div>
            </div>
          </div>

          {/* Segment Tabs */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('overnight')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors tabular-nums ${
                activeTab === 'overnight'
                  ? 'bg-[#00F5B8] text-[#021713]'
                  : 'bg-[#061419] border border-[#00F5B8]/20 text-[#9FB9C1] hover:text-[#F0FDF9]'
              }`}
            >
              Overnight Occupancy ({selectedDay.overnightCount})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('arrivals')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors tabular-nums ${
                activeTab === 'arrivals'
                  ? 'bg-emerald-400 text-[#021713]'
                  : 'bg-[#061419] border border-[#00F5B8]/20 text-[#9FB9C1] hover:text-[#F0FDF9]'
              }`}
            >
              Arrivals Today ({selectedDay.arrivalsCount})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('departures')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors tabular-nums ${
                activeTab === 'departures'
                  ? 'bg-amber-400 text-[#021713]'
                  : 'bg-[#061419] border border-[#00F5B8]/20 text-[#9FB9C1] hover:text-[#F0FDF9]'
              }`}
            >
              Departures Today ({selectedDay.departuresCount})
            </button>
          </div>

          {/* Participant List */}
          <div className="rounded-xl bg-[#061419]/80 border border-[#00F5B8]/20 overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="text-[11px] font-semibold uppercase tracking-wider text-[#9FB9C1] bg-[#040E12]/70 border-b border-[#00F5B8]/15">
                    <th className="py-3 px-4">Participant</th>
                    <th className="py-3 px-4">College</th>
                    <th className="py-3 px-4">Phone</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Team</th>
                    <th className="py-3 px-4">Arrival</th>
                    <th className="py-3 px-4">Departure</th>
                    <th className="py-3 px-4">Payment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#00F5B8]/10">
                  {activeList.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-[#9FB9C1]">
                        No participants in this category for {selectedDay.displayDate}.
                      </td>
                    </tr>
                  ) : (
                    activeList.map((p) => (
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
                          {formatDateKeyShort(p.departureDate)}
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
