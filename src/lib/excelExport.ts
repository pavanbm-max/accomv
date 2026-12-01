// =============================================================================
// EXCEL (.XLSX) EXPORT UTILITIES (CLIENT-SIDE, ZERO DATABASE MUTATIONS)
// Uses dynamic import('xlsx') so initial page bundle remains fast.
// =============================================================================

import type { PreRegistration } from '../types';
import {
  formatDateKeyDisplay,
  formatDateKeyFilename,
  getPaymentCategory,
  normalizeDateKey,
  type UnifiedParticipant,
  type DateArrivalSummary,
  type DailyOccupancySummary,
} from './participantAnalytics';
import { formatDateTime } from './formatters';

function autoFitColumns(rows: Record<string, unknown>[]): { wch: number }[] {
  if (rows.length === 0) return [];
  const keys = Object.keys(rows[0]);
  return keys.map((key) => {
    let maxLen = key.length;
    for (const row of rows) {
      const val = row[key];
      const len = val === null || val === undefined ? 0 : String(val).length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(Math.max(maxLen + 3, 12), 45) };
  });
}

async function downloadWorkbook(
  sheets: { name: string; rows: Record<string, unknown>[] }[],
  filename: string
): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  for (const sheet of sheets) {
    const safeRows = sheet.rows.length > 0 ? sheet.rows : [{ Info: 'No records matched the current criteria.' }];
    const ws = XLSX.utils.json_to_sheet(safeRows);
    ws['!cols'] = autoFitColumns(safeRows);
    const safeName = sheet.name.slice(0, 31).replace(/[\\/?*[\]:]/g, '_');
    XLSX.utils.book_append_sheet(wb, ws, safeName);
  }

  XLSX.writeFile(wb, filename);
}

function mapRegistrationToRow(r: PreRegistration) {
  const arrival = normalizeDateKey(r.check_in_date);
  const departure = normalizeDateKey(r.check_out_date);
  const memberNames =
    r.is_team && Array.isArray(r.team_members)
      ? r.team_members.map((m) => m.fullName || 'Unavailable').join(', ')
      : '';

  return {
    'Reference ID': r.reference_id,
    'Registration Type': r.is_team ? 'Team' : 'Individual',
    'Team Name': r.is_team ? r.team_name || 'Unnamed Team' : '—',
    'Participant / Team Leader': r.full_name || 'Unavailable',
    'Team Members': r.is_team ? memberNames || 'None listed' : '—',
    'Total Participants': r.is_team ? 1 + (r.team_members?.length || 0) : 1,
    'College Name': r.college || 'Unavailable',
    'Phone Number': r.mobile || 'Unavailable',
    Email: r.email || 'Unavailable',
    Gender: r.gender || 'Unspecified',
    Department: r.department || '—',
    'Accommodation Required': r.accommodation_required ? 'Yes' : 'No',
    'Arrival Date': arrival ? formatDateKeyDisplay(arrival) : 'Unavailable',
    'Departure Date': departure ? formatDateKeyDisplay(departure) : 'Unavailable',
    'Duration (Nights)': r.accommodation_days || 0,
    'Est. Total (INR)': r.total_estimated_amount || 0,
    'Payment Category': getPaymentCategory(r),
    'Follow-up Status': r.admin_followup?.followup_status || 'Pending Contact',
    'Submitted At': formatDateTime(r.created_at),
  };
}

function mapParticipantToRow(p: UnifiedParticipant, extra?: Record<string, unknown>) {
  return {
    'Participant Name': p.name,
    'Role': p.roleLabel,
    'Registration Type': p.registrationType,
    'Team Name': p.teamName || '—',
    'Reference ID': p.referenceId,
    'College Name': p.college,
    'Phone Number': p.phone,
    Email: p.email,
    Gender: p.gender,
    'Arrival Date': p.arrivalDate ? formatDateKeyDisplay(p.arrivalDate) : 'Unavailable',
    'Departure Date': p.departureDate ? formatDateKeyDisplay(p.departureDate) : 'Unavailable',
    'Duration (Nights)': p.durationDays !== null ? p.durationDays : 'Unavailable',
    'Accommodation Required': p.accommodationRequired ? 'Yes' : 'No',
    'Payment Status': p.paymentStatus,
    'Follow-up Status': p.followupStatus,
    ...extra,
  };
}

export async function exportIndividualRegistrationsXlsx(registrations: PreRegistration[]): Promise<number> {
  const filtered = registrations.filter((r) => !r.is_team);
  await downloadWorkbook(
    [{ name: 'Individual Registrations', rows: filtered.map(mapRegistrationToRow) }],
    'IGNITRON_Individual_Registrations.xlsx'
  );
  return filtered.length;
}

export async function exportTeamRegistrationsXlsx(registrations: PreRegistration[]): Promise<number> {
  const filtered = registrations.filter((r) => Boolean(r.is_team));
  await downloadWorkbook(
    [{ name: 'Team Registrations', rows: filtered.map(mapRegistrationToRow) }],
    'IGNITRON_Team_Registrations.xlsx'
  );
  return filtered.length;
}

export async function exportAllParticipantsXlsx(
  participants: UnifiedParticipant[],
  filename = 'IGNITRON_All_Participants.xlsx'
): Promise<number> {
  // Deduplicate by participantId just in case
  const seen = new Set<string>();
  const unique = participants.filter((p) => {
    if (seen.has(p.participantId)) return false;
    seen.add(p.participantId);
    return true;
  });

  await downloadWorkbook(
    [{ name: 'All Participants', rows: unique.map((p) => mapParticipantToRow(p)) }],
    filename
  );
  return unique.length;
}

export async function exportPaymentFilteredXlsx(
  registrations: PreRegistration[],
  category: 'Completed' | 'Pending'
): Promise<number> {
  const filtered = registrations.filter((r) => getPaymentCategory(r) === category);
  const filename =
    category === 'Completed' ? 'IGNITRON_Payment_Completed.xlsx' : 'IGNITRON_Payment_Pending.xlsx';
  await downloadWorkbook(
    [{ name: `Payment ${category}`, rows: filtered.map(mapRegistrationToRow) }],
    filename
  );
  return filtered.length;
}

export async function exportDateArrivalsXlsx(
  dateKey: string,
  participants: UnifiedParticipant[]
): Promise<number> {
  const seen = new Set<string>();
  const unique = participants.filter((p) => {
    if (seen.has(p.participantId)) return false;
    seen.add(p.participantId);
    return true;
  });
  const filename = `IGNITRON_Arrivals_${formatDateKeyFilename(dateKey)}.xlsx`;
  await downloadWorkbook(
    [{ name: `Arrivals ${formatDateKeyDisplay(dateKey)}`, rows: unique.map((p) => mapParticipantToRow(p)) }],
    filename
  );
  return unique.length;
}

export async function exportDateWiseArrivalsOverviewXlsx(
  dates: DateArrivalSummary[]
): Promise<number> {
  const rows = dates.map((d) => ({
    'Arrival Date': d.displayDate,
    'Total Arriving': d.totalArriving,
    'Individual Participants': d.individualArriving,
    'Team Members': d.teamMembersArriving,
    'Payment Completed': d.paymentCompletedCount,
    'Payment Pending': d.paymentPendingCount,
    Cancelled: d.cancelledCount,
  }));
  await downloadWorkbook(
    [{ name: 'Date-Wise Arrivals', rows }],
    'IGNITRON_Date_Wise_Arrivals.xlsx'
  );
  return rows.length;
}

export async function exportDailyOccupancyDateXlsx(
  day: DailyOccupancySummary
): Promise<number> {
  const seen = new Set<string>();
  const combined: Record<string, unknown>[] = [];

  for (const p of day.overnightParticipants) {
    if (seen.has(p.participantId)) continue;
    seen.add(p.participantId);
    const statusLabel = p.arrivalDate === day.dateKey ? 'Arriving & Staying Overnight' : 'Staying Overnight';
    combined.push(mapParticipantToRow(p, { 'Occupancy Status': statusLabel }));
  }

  for (const p of day.departures) {
    if (seen.has(p.participantId)) continue;
    seen.add(p.participantId);
    combined.push(mapParticipantToRow(p, { 'Occupancy Status': 'Checking Out (Excluded from Overnight)' }));
  }

  const filename = `IGNITRON_Occupancy_${formatDateKeyFilename(day.dateKey)}.xlsx`;
  await downloadWorkbook(
    [{ name: `Occupancy ${day.shortDate}`, rows: combined }],
    filename
  );
  return combined.length;
}

export async function exportDailyOccupancyOverviewXlsx(
  days: DailyOccupancySummary[]
): Promise<number> {
  const rows = days.map((d) => ({
    Date: d.displayDate,
    'Daily Arrivals': d.arrivalsCount,
    'Daily Departures': d.departuresCount,
    'Overnight Occupancy': d.overnightCount,
    'Overnight Individual': d.overnightIndividualCount,
    'Overnight Team': d.overnightTeamCount,
  }));
  await downloadWorkbook(
    [{ name: 'Daily Occupancy Summary', rows }],
    'IGNITRON_Daily_Occupancy.xlsx'
  );
  return rows.length;
}
