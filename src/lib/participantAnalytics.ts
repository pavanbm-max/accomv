// =============================================================================
// APPLICATION-LAYER PARTICIPANT ANALYTICS (READ-ONLY DERIVED DATASETS)
// Zero database modifications. All calculations use Asia/Kolkata timezone.
// =============================================================================

import type { PreRegistration, CoordinatorFollowupStatus } from '../types';

export const EVENT_TIMEZONE = 'Asia/Kolkata';

export type PaymentCategory = 'Completed' | 'Pending' | 'Cancelled';

export interface UnifiedParticipant {
  participantId: string;
  registrationId: string;
  referenceId: string;
  memberKey: string;
  roleLabel: string;
  name: string;
  college: string;
  phone: string;
  email: string;
  gender: string;
  department: string;
  academicYear: string;
  registrationType: 'Individual' | 'Team';
  teamName: string | null;
  arrivalDate: string | null;
  departureDate: string | null;
  durationDays: number | null;
  accommodationRequired: boolean;
  paymentStatus: PaymentCategory;
  followupStatus: CoordinatorFollowupStatus | string;
  createdAt: string;
  hasValidStayDates: boolean;
  dateValidationIssue?: string;
  sourceRegistration: PreRegistration;
}

export interface TeamMemberDiscrepancy {
  registrationId: string;
  referenceId: string;
  teamName: string;
  declaredParticipants: number;
  extractedParticipants: number;
}

export interface DateArrivalSummary {
  dateKey: string;
  displayDate: string;
  shortDate: string;
  totalArriving: number;
  individualArriving: number;
  teamMembersArriving: number;
  paymentCompletedCount: number;
  paymentPendingCount: number;
  cancelledCount: number;
  participants: UnifiedParticipant[];
}

export interface DailyOccupancySummary {
  dateKey: string;
  displayDate: string;
  shortDate: string;
  arrivalsCount: number;
  departuresCount: number;
  overnightCount: number;
  overnightIndividualCount: number;
  overnightTeamCount: number;
  arrivals: UnifiedParticipant[];
  departures: UnifiedParticipant[];
  overnightParticipants: UnifiedParticipant[];
}

export interface DashboardOverviewMetrics {
  todayDateKey: string;
  totalIndividualRegistrations: number;
  totalTeamRegistrations: number;
  totalIndividualParticipants: number;
  totalTeamMembers: number;
  totalParticipants: number;
  totalExpectedArrivals: number;
  todaysArrivals: number;
  todaysDepartures: number;
  todaysOvernightOccupancy: number;
  paymentCompletedRegistrations: number;
  paymentPendingRegistrations: number;
  paymentCompletedParticipants: number;
  paymentPendingParticipants: number;
}

const MONTH_NAMES_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Returns today's YYYY-MM-DD date string in Asia/Kolkata.
 */
export function getTodayKolkataDateKey(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: EVENT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/**
 * Normalizes a date string or ISO timestamp into YYYY-MM-DD (Asia/Kolkata),
 * or returns null if missing or invalid.
 */
export function normalizeDateKey(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  // Exact YYYY-MM-DD date string
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (
      dt.getUTCFullYear() === y &&
      dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d
    ) {
      return trimmed;
    }
    return null;
  }

  const parsed = new Date(trimmed);
  if (isNaN(parsed.getTime())) return null;

  return new Intl.DateTimeFormat('en-CA', {
    timeZone: EVENT_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(parsed);
}

/**
 * Formats YYYY-MM-DD as "03 Dec 2026".
 */
export function formatDateKeyDisplay(dateKey?: string | null): string {
  if (!dateKey) return 'Unavailable';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return dateKey;
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = m[3];
  const month = MONTH_NAMES_SHORT[monthIdx] || m[2];
  return `${day} ${month} ${year}`;
}

/**
 * Formats YYYY-MM-DD as "Dec 3".
 */
export function formatDateKeyShort(dateKey?: string | null): string {
  if (!dateKey) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return dateKey;
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  const month = MONTH_NAMES_SHORT[monthIdx] || m[2];
  return `${month} ${day}`;
}

/**
 * Formats YYYY-MM-DD as "03_Dec_2026" for filenames.
 */
export function formatDateKeyFilename(dateKey: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return dateKey.replace(/[^a-zA-Z0-9_-]/g, '_');
  const monthIdx = Number(m[2]) - 1;
  const month = MONTH_NAMES_SHORT[monthIdx] || m[2];
  return `${m[3]}_${month}_${m[1]}`;
}

/**
 * Adds N calendar days to a YYYY-MM-DD key using UTC arithmetic.
 */
export function addDaysToDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/**
 * Computes nights between two YYYY-MM-DD keys. Returns null if invalid or negative.
 */
export function computeDurationNights(arrivalKey: string | null, departureKey: string | null): number | null {
  if (!arrivalKey || !departureKey) return null;
  const [ay, am, ad] = arrivalKey.split('-').map(Number);
  const [dy, dm, dd] = departureKey.split('-').map(Number);
  const aMs = Date.UTC(ay, am - 1, ad);
  const dMs = Date.UTC(dy, dm - 1, dd);
  const diffDays = Math.round((dMs - aMs) / 86400000);
  if (isNaN(diffDays) || diffDays < 0) return null;
  return diffDays;
}

export function isPaymentCompleted(reg: PreRegistration): boolean {
  const status = reg.admin_followup?.followup_status;
  return reg.registration_status === 'paid' || status === 'Paid' || status === 'Confirmed';
}

export function getPaymentCategory(reg: PreRegistration): PaymentCategory {
  const status = reg.admin_followup?.followup_status;
  if (status === 'Cancelled') return 'Cancelled';
  if (isPaymentCompleted(reg)) return 'Completed';
  return 'Pending';
}

/**
 * Expands registrations into one UnifiedParticipant row per person.
 * Never invents missing participant details.
 */
export function expandRegistrationsToParticipants(registrations: PreRegistration[]): {
  participants: UnifiedParticipant[];
  discrepancies: TeamMemberDiscrepancy[];
} {
  const participants: UnifiedParticipant[] = [];
  const discrepancies: TeamMemberDiscrepancy[] = [];

  for (const reg of registrations) {
    const isTeam = Boolean(reg.is_team);
    const registrationType: 'Individual' | 'Team' = isTeam ? 'Team' : 'Individual';
    const teamName = isTeam ? (reg.team_name?.trim() || 'Unnamed Team') : null;
    const arrivalDate = normalizeDateKey(reg.check_in_date);
    const departureDate = normalizeDateKey(reg.check_out_date);
    const computedNights = computeDurationNights(arrivalDate, departureDate);
    const accommodationRequired = Boolean(reg.accommodation_required);

    let dateValidationIssue: string | undefined;
    let hasValidStayDates = false;

    if (accommodationRequired) {
      if (!arrivalDate && !departureDate) {
        dateValidationIssue = 'Missing arrival & departure dates';
      } else if (!arrivalDate) {
        dateValidationIssue = 'Missing arrival date';
      } else if (!departureDate) {
        dateValidationIssue = 'Missing departure date';
      } else if (departureDate < arrivalDate) {
        dateValidationIssue = 'Departure date is before arrival date';
      } else {
        hasValidStayDates = true;
      }
    }

    const durationDays =
      computedNights !== null
        ? computedNights
        : accommodationRequired && reg.accommodation_days > 0
          ? reg.accommodation_days
          : accommodationRequired
            ? null
            : 0;

    const paymentStatus = getPaymentCategory(reg);
    const followupStatus = reg.admin_followup?.followup_status || 'Pending Contact';

    // 1. Primary / Lead participant
    participants.push({
      participantId: `${reg.id}::lead`,
      registrationId: reg.id,
      referenceId: reg.reference_id,
      memberKey: 'lead',
      roleLabel: isTeam ? 'Team Leader' : 'Individual',
      name: reg.full_name?.trim() || 'Unavailable',
      college: reg.college?.trim() || 'Unavailable',
      phone: reg.mobile?.trim() || 'Unavailable',
      email: reg.email?.trim() || 'Unavailable',
      gender: reg.gender?.trim() || 'Unspecified',
      department: reg.department?.trim() || '—',
      academicYear: reg.academic_year?.trim() || '—',
      registrationType,
      teamName,
      arrivalDate,
      departureDate,
      durationDays,
      accommodationRequired,
      paymentStatus,
      followupStatus,
      createdAt: reg.created_at,
      hasValidStayDates,
      dateValidationIssue,
      sourceRegistration: reg,
    });

    // 2. Additional team members
    const members = Array.isArray(reg.team_members) ? reg.team_members : [];
    members.forEach((tm, idx) => {
      participants.push({
        participantId: `${reg.id}::member_${idx + 1}`,
        registrationId: reg.id,
        referenceId: reg.reference_id,
        memberKey: `member_${idx + 1}`,
        roleLabel: `Team Member ${idx + 1}`,
        name: tm.fullName?.trim() || 'Unavailable',
        college: reg.college?.trim() || 'Unavailable',
        phone: tm.mobile?.trim() || 'Unavailable',
        email: tm.email?.trim() || 'Unavailable',
        gender: tm.gender?.trim() || 'Unspecified',
        department: tm.department?.trim() || reg.department?.trim() || '—',
        academicYear: tm.academicYear?.trim() || reg.academic_year?.trim() || '—',
        registrationType: 'Team',
        teamName,
        arrivalDate,
        departureDate,
        durationDays,
        accommodationRequired,
        paymentStatus,
        followupStatus,
        createdAt: reg.created_at,
        hasValidStayDates,
        dateValidationIssue,
        sourceRegistration: reg,
      });
    });

    if (isTeam && accommodationRequired && (reg.accommodation_participants || 0) > 1 + members.length) {
      discrepancies.push({
        registrationId: reg.id,
        referenceId: reg.reference_id,
        teamName: teamName || 'Unnamed Team',
        declaredParticipants: reg.accommodation_participants,
        extractedParticipants: 1 + members.length,
      });
    }
  }

  return { participants, discrepancies };
}

/**
 * Groups participants by arrival date, sorted chronologically.
 */
export function computeDateWiseArrivals(participants: UnifiedParticipant[]): {
  dates: DateArrivalSummary[];
  missingArrivalParticipants: UnifiedParticipant[];
} {
  const byDate = new Map<string, UnifiedParticipant[]>();
  const missingArrivalParticipants: UnifiedParticipant[] = [];

  for (const p of participants) {
    if (!p.arrivalDate) {
      if (p.accommodationRequired) {
        missingArrivalParticipants.push(p);
      }
      continue;
    }
    const list = byDate.get(p.arrivalDate);
    if (list) list.push(p);
    else byDate.set(p.arrivalDate, [p]);
  }

  const sortedKeys = Array.from(byDate.keys()).sort();
  const dates: DateArrivalSummary[] = sortedKeys.map((dateKey) => {
    const list = byDate.get(dateKey) || [];
    let individualArriving = 0;
    let teamMembersArriving = 0;
    let paymentCompletedCount = 0;
    let paymentPendingCount = 0;
    let cancelledCount = 0;

    for (const p of list) {
      if (p.registrationType === 'Individual') individualArriving++;
      else teamMembersArriving++;

      if (p.paymentStatus === 'Completed') paymentCompletedCount++;
      else if (p.paymentStatus === 'Pending') paymentPendingCount++;
      else cancelledCount++;
    }

    return {
      dateKey,
      displayDate: formatDateKeyDisplay(dateKey),
      shortDate: formatDateKeyShort(dateKey),
      totalArriving: list.length,
      individualArriving,
      teamMembersArriving,
      paymentCompletedCount,
      paymentPendingCount,
      cancelledCount,
      participants: list,
    };
  });

  return { dates, missingArrivalParticipants };
}

/**
 * Computes daily arrivals, departures, and overnight occupancy:
 * Overnight rule: arrivalDate <= selectedDate < departureDate
 * (Departure date is checkout date and excluded from overnight occupancy).
 */
export function computeDailyOccupancy(participants: UnifiedParticipant[]): {
  days: DailyOccupancySummary[];
  flaggedParticipants: UnifiedParticipant[];
} {
  const validAccom: UnifiedParticipant[] = [];
  const flaggedParticipants: UnifiedParticipant[] = [];

  for (const p of participants) {
    if (!p.accommodationRequired) continue;
    if (p.hasValidStayDates && p.arrivalDate && p.departureDate) {
      validAccom.push(p);
    } else {
      flaggedParticipants.push(p);
    }
  }

  if (validAccom.length === 0) {
    return { days: [], flaggedParticipants };
  }

  let minDate = validAccom[0].arrivalDate!;
  let maxDate = validAccom[0].departureDate!;
  for (const p of validAccom) {
    if (p.arrivalDate! < minDate) minDate = p.arrivalDate!;
    if (p.departureDate! > maxDate) maxDate = p.departureDate!;
  }

  const days: DailyOccupancySummary[] = [];
  let cursor = minDate;
  let guard = 0;
  while (cursor <= maxDate && guard < 365) {
    guard++;
    const arrivals: UnifiedParticipant[] = [];
    const departures: UnifiedParticipant[] = [];
    const overnightParticipants: UnifiedParticipant[] = [];
    let overnightIndividualCount = 0;
    let overnightTeamCount = 0;

    for (const p of validAccom) {
      if (p.arrivalDate === cursor) arrivals.push(p);
      if (p.departureDate === cursor) departures.push(p);
      if (p.arrivalDate! <= cursor && cursor < p.departureDate!) {
        overnightParticipants.push(p);
        if (p.registrationType === 'Individual') overnightIndividualCount++;
        else overnightTeamCount++;
      }
    }

    days.push({
      dateKey: cursor,
      displayDate: formatDateKeyDisplay(cursor),
      shortDate: formatDateKeyShort(cursor),
      arrivalsCount: arrivals.length,
      departuresCount: departures.length,
      overnightCount: overnightParticipants.length,
      overnightIndividualCount,
      overnightTeamCount,
      arrivals,
      departures,
      overnightParticipants,
    });

    cursor = addDaysToDateKey(cursor, 1);
  }

  return { days, flaggedParticipants };
}

/**
 * Computes the 11 overview metrics required on the Admin Dashboard.
 */
export function computeDashboardOverviewMetrics(
  registrations: PreRegistration[],
  participants: UnifiedParticipant[],
  occupancyDays: DailyOccupancySummary[]
): DashboardOverviewMetrics {
  const todayDateKey = getTodayKolkataDateKey();

  const totalIndividualRegistrations = registrations.filter((r) => !r.is_team).length;
  const totalTeamRegistrations = registrations.filter((r) => Boolean(r.is_team)).length;

  const totalIndividualParticipants = participants.filter((p) => p.registrationType === 'Individual').length;
  const totalTeamMembers = participants.filter((p) => p.registrationType === 'Team').length;
  const totalParticipants = participants.length;

  const totalExpectedArrivals = participants.filter(
    (p) => Boolean(p.arrivalDate) && p.paymentStatus !== 'Cancelled'
  ).length;

  const todayOccupancy = occupancyDays.find((d) => d.dateKey === todayDateKey);
  const todaysArrivals =
    todayOccupancy?.arrivalsCount ??
    participants.filter((p) => p.arrivalDate === todayDateKey).length;
  const todaysDepartures =
    todayOccupancy?.departuresCount ??
    participants.filter((p) => p.departureDate === todayDateKey).length;
  const todaysOvernightOccupancy = todayOccupancy?.overnightCount ?? 0;

  const paymentCompletedRegistrations = registrations.filter((r) => getPaymentCategory(r) === 'Completed').length;
  const paymentPendingRegistrations = registrations.filter((r) => getPaymentCategory(r) === 'Pending').length;
  const paymentCompletedParticipants = participants.filter((p) => p.paymentStatus === 'Completed').length;
  const paymentPendingParticipants = participants.filter((p) => p.paymentStatus === 'Pending').length;

  return {
    todayDateKey,
    totalIndividualRegistrations,
    totalTeamRegistrations,
    totalIndividualParticipants,
    totalTeamMembers,
    totalParticipants,
    totalExpectedArrivals,
    todaysArrivals,
    todaysDepartures,
    todaysOvernightOccupancy,
    paymentCompletedRegistrations,
    paymentPendingRegistrations,
    paymentCompletedParticipants,
    paymentPendingParticipants,
  };
}
