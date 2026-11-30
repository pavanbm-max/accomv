// =============================================================================
// API CLIENT LAYER: Pre-Registration & Participant Data Collection Portal
// =============================================================================

import { supabase, isSupabaseConfigured } from './supabase';
import { SERVICE_PRICING } from '../types';
import type {
  PreRegistration,
  PreRegistrationPayload,
  PreRegistrationStats,
  CoordinatorFollowupStatus,
  Announcement,
  Profile,
  SystemSettings,
  PaymentProof,
  CheckInRecord,
  EmailOutboxItem,
} from '../types';
import type { CompressedImageResult } from './imageCompressor';

export const PAYMENT_PROOF_MARKER = '---PAYMENT_PROOF_DATA---';
export const CHECKIN_MARKER = '---CHECKIN_DATA---';
export const EMAIL_OUTBOX_MARKER = '---EMAIL_OUTBOX_DATA---';

export function parsePaymentProofFromNotes(rawNotes: string | null | undefined): {
  userNotes: string;
  paymentProof?: PaymentProof;
  paymentProofs?: PaymentProof[];
  checkIns?: Record<string, CheckInRecord>;
  emailLogs?: EmailOutboxItem[];
} {
  if (!rawNotes) return { userNotes: '' };

  let remaining = rawNotes;
  let emailLogs: EmailOutboxItem[] | undefined;
  let checkIns: Record<string, CheckInRecord> | undefined;
  let paymentProof: PaymentProof | undefined;
  let paymentProofs: PaymentProof[] | undefined;

  if (remaining.includes(EMAIL_OUTBOX_MARKER)) {
    const parts = remaining.split(EMAIL_OUTBOX_MARKER);
    remaining = (parts[0] || '').trim();
    try {
      const parsed = JSON.parse(parts[1].trim());
      if (Array.isArray(parsed)) emailLogs = parsed;
    } catch {}
  }

  if (remaining.includes(CHECKIN_MARKER)) {
    const parts = remaining.split(CHECKIN_MARKER);
    remaining = (parts[0] || '').trim();
    try {
      checkIns = JSON.parse(parts[1].trim()) as Record<string, CheckInRecord>;
    } catch {
      // ignore malformed checkin json
    }
  }

  if (remaining.includes(PAYMENT_PROOF_MARKER)) {
    const parts = remaining.split(PAYMENT_PROOF_MARKER);
    remaining = (parts[0] || '').trim();
    try {
      const parsed = JSON.parse(parts[1].trim());
      if (Array.isArray(parsed)) {
        paymentProofs = parsed.filter(Boolean);
        paymentProof = paymentProofs[0];
      } else if (parsed && typeof parsed === 'object') {
        paymentProof = parsed as PaymentProof;
        paymentProofs = [paymentProof];
      }
    } catch {
      // ignore malformed proof json
    }
  }

  return { userNotes: remaining.trim(), paymentProof, paymentProofs, checkIns, emailLogs };
}

export function serializePaymentProofNotes(
  userNotes: string,
  proofOrProofs?: PaymentProof | PaymentProof[] | null,
  checkIns?: Record<string, CheckInRecord> | null,
  emailLogs?: EmailOutboxItem[] | null
): string {
  let result = (userNotes || '').trim();
  if (Array.isArray(proofOrProofs)) {
    if (proofOrProofs.length > 0) {
      result = `${result}\n\n${PAYMENT_PROOF_MARKER}\n${JSON.stringify(proofOrProofs)}`;
    }
  } else if (proofOrProofs) {
    result = `${result}\n\n${PAYMENT_PROOF_MARKER}\n${JSON.stringify([proofOrProofs])}`;
  }
  if (checkIns && Object.keys(checkIns).length > 0) {
    result = `${result}\n\n${CHECKIN_MARKER}\n${JSON.stringify(checkIns)}`;
  }
  if (emailLogs && emailLogs.length > 0) {
    result = `${result}\n\n${EMAIL_OUTBOX_MARKER}\n${JSON.stringify(emailLogs)}`;
  }
  return result.trim();
}

// In-memory/localStorage key for local persistence when running in demo/offline mode
const LOCAL_STORAGE_KEY = 'portal_pre_registrations';

// Short-lived in-memory cache & inflight deduplication for instant UI responsiveness
let cachedRegistrations: PreRegistration[] | null = null;
let cachedRegistrationsAt = 0;
let inflightRegistrationsPromise: Promise<PreRegistration[]> | null = null;
let hasSyncedLocalCache = false;
const CACHE_TTL_MS = 12000;

export function invalidateRegistrationsCache() {
  cachedRegistrations = null;
  cachedRegistrationsAt = 0;
}

function getLocalRegistrations(): PreRegistration[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLocalRegistrations(regs: PreRegistration[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(regs));
  } catch {}
}

/**
 * Calculates cost breakdown based on user selections
 */
export function calculateEstimatedCharges(payload: {
  accommodationRequired: boolean;
  accommodationParticipants: number;
  accommodationDays: number;
  breakfastRequired: boolean;
  breakfastDays: number;
  lunchRequired: boolean;
  lunchDays: number;
  dinnerRequired: boolean;
  dinnerDays: number;
}): {
  accommodationAmount: number;
  breakfastAmount: number;
  lunchAmount: number;
  dinnerAmount: number;
  mealEstimatedAmount: number;
  totalEstimatedAmount: number;
} {
  const participants = Math.max(1, payload.accommodationParticipants || 1);
  const stayDays = Math.max(0, payload.accommodationDays || 0);

  const accommodationAmount = payload.accommodationRequired
    ? participants * stayDays * SERVICE_PRICING.accommodationPerPersonPerDay
    : 0;

  const breakfastAmount = payload.breakfastRequired
    ? participants * Math.max(0, payload.breakfastDays) * SERVICE_PRICING.breakfastPerMeal
    : 0;

  const lunchAmount = payload.lunchRequired
    ? participants * Math.max(0, payload.lunchDays) * SERVICE_PRICING.lunchPerMeal
    : 0;

  const dinnerAmount = payload.dinnerRequired
    ? participants * Math.max(0, payload.dinnerDays) * SERVICE_PRICING.dinnerPerMeal
    : 0;

  const mealEstimatedAmount = breakfastAmount + lunchAmount + dinnerAmount;
  const totalEstimatedAmount = accommodationAmount + mealEstimatedAmount;

  return {
    accommodationAmount,
    breakfastAmount,
    lunchAmount,
    dinnerAmount,
    mealEstimatedAmount,
    totalEstimatedAmount,
  };
}

/**
 * Check if a pre-registration already exists with the given mobile or email
 */
export async function checkDuplicateRegistration(
  mobile: string,
  email: string
): Promise<{
  isDuplicate: boolean;
  existingReferenceId?: string;
  existingName?: string;
}> {
  const trimmedPhone = mobile.trim();
  const trimmedEmail = email.trim().toLowerCase();

  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabase.rpc('check_duplicate_registration', {
        p_mobile: trimmedPhone,
        p_email: trimmedEmail,
      });

      if (!error && data && data.length > 0 && data[0].exists_duplicate) {
        return {
          isDuplicate: true,
          existingReferenceId: data[0].existing_reference_id,
          existingName: data[0].existing_full_name,
        };
      }
    } catch (e) {
      console.warn('Supabase duplicate check fallback:', e);
    }
  }

  // Local fallback
  const locals = getLocalRegistrations();
  const match = locals.find(
    (r) => r.mobile === trimmedPhone || r.email.toLowerCase() === trimmedEmail
  );
  if (match) {
    return {
      isDuplicate: true,
      existingReferenceId: match.reference_id,
      existingName: match.full_name,
    };
  }

  return { isDuplicate: false };
}

/**
 * Submit a new Pre-Registration
 */
export async function createPreRegistration(
  payload: PreRegistrationPayload
): Promise<{
  success: boolean;
  referenceId: string;
  id: string;
  totalEstimatedAmount: number;
  error?: string;
}> {
  // Validate mobile number (10 digits)
  const phoneClean = payload.mobile.replace(/\D/g, '');
  if (phoneClean.length < 10) {
    throw new Error('Please enter a valid 10-digit mobile number.');
  }

  // Check duplicate
  const dupCheck = await checkDuplicateRegistration(payload.mobile, payload.email);
  if (dupCheck.isDuplicate) {
    throw new Error(
      `A pre-registration already exists for this phone or email with Reference ID ${dupCheck.existingReferenceId} (${dupCheck.existingName}).`
    );
  }

  // Calculate pricing breakdown
  const costs = calculateEstimatedCharges({
    accommodationRequired: payload.accommodationRequired,
    accommodationParticipants: payload.accommodationParticipants,
    accommodationDays: payload.accommodationDays,
    breakfastRequired: payload.meals.breakfast,
    breakfastDays: payload.meals.breakfastDays,
    lunchRequired: payload.meals.lunch,
    lunchDays: payload.meals.lunchDays,
    dinnerRequired: payload.meals.dinner,
    dinnerDays: payload.meals.dinnerDays,
  });

  const generatedRefId = `PRE-${new Date().getFullYear()}-${Math.floor(100000 + Math.random() * 900000)}`;

  let registrationRecordId = crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 11);

  // Pre-calculate meal counts
  const mealParticipants = Math.max(1, payload.accommodationParticipants || (payload.teamMembers?.length ? payload.teamMembers.length + 1 : 1));
  const breakfastQty = payload.meals.breakfast ? mealParticipants * payload.meals.breakfastDays : 0;
  const lunchQty = payload.meals.lunch ? mealParticipants * payload.meals.lunchDays : 0;
  const dinnerQty = payload.meals.dinner ? mealParticipants * payload.meals.dinnerDays : 0;

  if (isSupabaseConfigured()) {
    try {
      // 1. Insert into registrations
      const normalizedPhone = phoneClean.length >= 10 ? phoneClean.slice(-10) : payload.mobile.trim();
      const { error: regError } = await supabase
        .from('registrations')
        .insert({
          id: registrationRecordId,
          reference_id: generatedRefId,
          full_name: payload.fullName.trim(),
          mobile: normalizedPhone,
          email: payload.email.trim().toLowerCase(),
          gender: payload.gender || 'Male',
          college: payload.college.trim(),
          department: payload.department.trim(),
          academic_year: payload.academicYear.trim(),
          event_category: payload.eventCategory.trim(),
          emergency_contact: payload.emergencyContact.trim(),
          accommodation_required: payload.accommodationRequired,
          accommodation_days: payload.accommodationRequired ? payload.accommodationDays : 0,
          accommodation_participants: payload.accommodationRequired ? payload.accommodationParticipants : 1,
          check_in_date: payload.accommodationRequired ? payload.checkInDate : null,
          check_out_date: payload.accommodationRequired ? payload.checkOutDate : null,
          accommodation_estimated_amount: costs.accommodationAmount,
          meal_estimated_amount: costs.mealEstimatedAmount,
          total_estimated_amount: costs.totalEstimatedAmount,
          registration_status: 'pre_registered',
          is_team: payload.isTeam || false,
          team_name: payload.teamName?.trim() || null,
          team_members: payload.teamMembers || [],
        });

      if (regError) {
        throw new Error(regError.message);
      }

      // 2. Insert into meal_requirements if meals are required
      if (breakfastQty > 0 || lunchQty > 0 || dinnerQty > 0) {
        const { error: mealInsertErr } = await supabase.from('meal_requirements').insert({
          registration_id: registrationRecordId,
          breakfast_quantity: breakfastQty,
          lunch_quantity: lunchQty,
          dinner_quantity: dinnerQty,
          breakfast_amount: costs.breakfastAmount,
          lunch_amount: costs.lunchAmount,
          dinner_amount: costs.dinnerAmount,
        });

        if (mealInsertErr) {
          console.warn('Meal requirements insertion warning:', mealInsertErr);
        }
      }

      // 3. Admin followup record is automatically generated by PostgreSQL trigger tr_after_insert_registration
    } catch (dbErr: any) {
      console.error('Supabase database submission error:', dbErr);
      throw new Error(dbErr.message || 'Database submission failed. Please try again.');
    }
  }

  // Always keep a local copy for client confirmation and offline demo support
  const newRegistration: PreRegistration = {
    id: registrationRecordId,
    reference_id: generatedRefId,
    full_name: payload.fullName.trim(),
    mobile: payload.mobile.trim(),
    email: payload.email.trim().toLowerCase(),
    gender: payload.gender || 'Male',
    college: payload.college.trim(),
    department: payload.department.trim(),
    academic_year: payload.academicYear.trim(),
    event_category: payload.eventCategory.trim(),
    emergency_contact: payload.emergencyContact.trim(),
    accommodation_required: payload.accommodationRequired,
    accommodation_days: payload.accommodationRequired ? payload.accommodationDays : 0,
    accommodation_participants: payload.accommodationRequired ? payload.accommodationParticipants : 1,
    check_in_date: payload.accommodationRequired ? payload.checkInDate : null,
    check_out_date: payload.accommodationRequired ? payload.checkOutDate : null,
    accommodation_estimated_amount: costs.accommodationAmount,
    meal_estimated_amount: costs.mealEstimatedAmount,
    total_estimated_amount: costs.totalEstimatedAmount,
    registration_status: 'pre_registered',
    is_team: payload.isTeam || false,
    team_name: payload.teamName?.trim() || null,
    team_members: payload.teamMembers || [],
    created_at: new Date().toISOString(),
    meal_requirements: {
      breakfast_quantity: breakfastQty,
      lunch_quantity: lunchQty,
      dinner_quantity: dinnerQty,
      breakfast_amount: costs.breakfastAmount,
      lunch_amount: costs.lunchAmount,
      dinner_amount: costs.dinnerAmount,
    },
    admin_followup: {
      followup_status: 'Pending Contact',
      coordinator_notes: null,
      updated_at: new Date().toISOString(),
    },
  };

  const currentLocals = getLocalRegistrations();
  saveLocalRegistrations([newRegistration, ...currentLocals]);

  return {
    success: true,
    referenceId: generatedRefId,
    id: registrationRecordId,
    totalEstimatedAmount: costs.totalEstimatedAmount,
  };
}

/**
 * Fetch a single Pre-Registration by its Reference ID (e.g. PRE-2026-100200)
 */
export async function getPreRegistration(referenceId: string): Promise<PreRegistration> {
  // Strip any member suffix like -M2, -M3 when looking up base registration
  const cleanRef = referenceId.trim().toUpperCase().replace(/-M\d+$/, '');

  if (isSupabaseConfigured()) {
    try {
      // 1. Try public secure RPC lookup first (works for public participants & avoids leaking table)
      const { data: rpcData, error: rpcError } = await supabase.rpc('get_pre_registration_public', {
        p_reference_id: cleanRef,
      });

      if (!rpcError && rpcData && rpcData.registration) {
        const rawFollowup = rpcData.followup;
        const { userNotes, paymentProof, paymentProofs, checkIns, emailLogs } = parsePaymentProofFromNotes(rawFollowup?.coordinator_notes);
        const mappedStatus = rpcData.registration.registration_status === 'paid' ? 'Paid' : rawFollowup?.followup_status;
        return {
          ...rpcData.registration,
          meal_requirements: rpcData.meals || undefined,
          admin_followup: rawFollowup
            ? {
                ...rawFollowup,
                followup_status: mappedStatus,
                coordinator_notes: userNotes,
                payment_proof: paymentProof,
                payment_proofs: paymentProofs,
                check_ins: checkIns,
                email_logs: emailLogs,
              }
            : undefined,
          payment_proof: paymentProof,
          payment_proofs: paymentProofs,
        };
      }

      // 2. Direct query with joins (for authenticated staff)
      const { data, error } = await supabase
        .from('registrations')
        .select(`
          *,
          meal_requirements (*),
          admin_followups (*)
        `)
        .eq('reference_id', cleanRef)
        .maybeSingle();

      if (!error && data) {
        const rawFollowup = Array.isArray(data.admin_followups) && data.admin_followups.length > 0
          ? data.admin_followups[0]
          : data.admin_followups;
        const { userNotes, paymentProof, paymentProofs, checkIns, emailLogs } = parsePaymentProofFromNotes(rawFollowup?.coordinator_notes);
        const mappedStatus = data.registration_status === 'paid' ? 'Paid' : rawFollowup?.followup_status;

        return {
          ...data,
          meal_requirements: Array.isArray(data.meal_requirements) && data.meal_requirements.length > 0
            ? data.meal_requirements[0]
            : data.meal_requirements,
          admin_followup: rawFollowup
            ? {
                ...rawFollowup,
                followup_status: mappedStatus,
                coordinator_notes: userNotes,
                payment_proof: paymentProof,
                payment_proofs: paymentProofs,
                check_ins: checkIns,
                email_logs: emailLogs,
              }
            : undefined,
          payment_proof: paymentProof,
          payment_proofs: paymentProofs,
        };
      }
    } catch (e) {
      console.warn('Supabase fetch failed, trying local storage:', e);
    }
  }

  // Local fallback lookup
  const locals = getLocalRegistrations();
  const match = locals.find((r) => r.reference_id.toUpperCase() === cleanRef || r.id === referenceId);
  if (match) {
    return match;
  }

  throw new Error(`Pre-registration with Reference ID "${referenceId}" was not found.`);
}

/**
 * Auto-syncs any local-only registrations to Supabase if they exist in client localStorage
 */
export async function syncLocalRegistrationsToDatabase(): Promise<void> {
  if (!isSupabaseConfigured() || typeof window === 'undefined') return;

  const locals = getLocalRegistrations();
  if (locals.length === 0) return;

  for (const reg of locals) {
    try {
      // Check if already in Supabase
      const { data: exists } = await supabase
        .from('registrations')
        .select('id')
        .eq('reference_id', reg.reference_id)
        .maybeSingle();

      if (!exists) {
        const phoneClean = reg.mobile.replace(/\D/g, '');
        const normalizedPhone = phoneClean.length >= 10 ? phoneClean.slice(-10) : reg.mobile.trim();

        const { error: insErr } = await supabase.from('registrations').insert({
          id: reg.id,
          reference_id: reg.reference_id,
          full_name: reg.full_name,
          mobile: normalizedPhone,
          email: reg.email,
          gender: reg.gender || 'Male',
          college: reg.college,
          department: reg.department || '',
          academic_year: reg.academic_year || '',
          event_category: reg.event_category || '',
          emergency_contact: reg.emergency_contact || '',
          accommodation_required: reg.accommodation_required,
          accommodation_days: reg.accommodation_days,
          accommodation_participants: reg.accommodation_participants,
          check_in_date: reg.check_in_date,
          check_out_date: reg.check_out_date,
          accommodation_estimated_amount: reg.accommodation_estimated_amount,
          meal_estimated_amount: reg.meal_estimated_amount,
          total_estimated_amount: reg.total_estimated_amount,
          registration_status: reg.registration_status || 'pre_registered',
          is_team: reg.is_team || false,
          team_name: reg.team_name,
          team_members: reg.team_members || [],
          created_at: reg.created_at,
        });

        if (!insErr && reg.meal_requirements) {
          await supabase.from('meal_requirements').insert({
            registration_id: reg.id,
            breakfast_quantity: reg.meal_requirements.breakfast_quantity || 0,
            lunch_quantity: reg.meal_requirements.lunch_quantity || 0,
            dinner_quantity: reg.meal_requirements.dinner_quantity || 0,
            breakfast_amount: reg.meal_requirements.breakfast_amount || 0,
            lunch_amount: reg.meal_requirements.lunch_amount || 0,
            dinner_amount: reg.meal_requirements.dinner_amount || 0,
          });
        }
      }
    } catch (e) {
      console.warn('Sync local registration to Supabase error:', reg.reference_id, e);
    }
  }
}

/**
 * Internal cached + deduplicated fetcher for all registrations
 */
async function fetchAllRegistrationsCached(forceRefresh = false): Promise<PreRegistration[]> {
  if (!hasSyncedLocalCache) {
    hasSyncedLocalCache = true;
    syncLocalRegistrationsToDatabase().catch(() => {});
  }

  const now = Date.now();
  if (!forceRefresh && cachedRegistrations && now - cachedRegistrationsAt < CACHE_TTL_MS) {
    return cachedRegistrations;
  }

  if (!forceRefresh && inflightRegistrationsPromise) {
    return inflightRegistrationsPromise;
  }

  const promise = (async () => {
    let records: PreRegistration[] = [];

    if (isSupabaseConfigured()) {
      try {
        const { data, error } = await supabase
          .from('registrations')
          .select(`
            *,
            meal_requirements (*),
            admin_followups (*)
          `)
          .order('created_at', { ascending: false });

        if (!error && data) {
          records = data.map((d: any) => {
            const rawFollowup = Array.isArray(d.admin_followups) && d.admin_followups.length > 0
              ? d.admin_followups[0]
              : d.admin_followups;
            const { userNotes, paymentProof, paymentProofs, checkIns, emailLogs } = parsePaymentProofFromNotes(rawFollowup?.coordinator_notes);
            const mappedStatus = d.registration_status === 'paid' ? 'Paid' : rawFollowup?.followup_status;

            const followup = rawFollowup
              ? {
                  ...rawFollowup,
                  followup_status: mappedStatus,
                  coordinator_notes: userNotes,
                  payment_proof: paymentProof,
                  payment_proofs: paymentProofs,
                  check_ins: checkIns,
                  email_logs: emailLogs,
                }
              : undefined;

            return {
              ...d,
              meal_requirements: Array.isArray(d.meal_requirements) && d.meal_requirements.length > 0
                ? d.meal_requirements[0]
                : d.meal_requirements,
              admin_followup: followup,
              payment_proof: paymentProof,
              payment_proofs: paymentProofs,
            };
          });
        }
      } catch (e) {
        console.warn('Failed to query Supabase registrations, falling back to local storage:', e);
      }
    }

    if (records.length === 0) {
      records = getLocalRegistrations();
    }

    cachedRegistrations = records;
    cachedRegistrationsAt = Date.now();
    return records;
  })();

  inflightRegistrationsPromise = promise;
  try {
    return await promise;
  } finally {
    if (inflightRegistrationsPromise === promise) {
      inflightRegistrationsPromise = null;
    }
  }
}

/**
 * Get all Pre-Registrations with filtering, searching, and pagination
 */
export async function getPreRegistrations(params?: {
  search?: string;
  eventCategory?: string;
  accommodationRequired?: string;
  accommodationDays?: string;
  followupStatus?: string;
  forceRefresh?: boolean;
}): Promise<PreRegistration[]> {
  let records = await fetchAllRegistrationsCached(Boolean(params?.forceRefresh));

  if (params?.eventCategory && params.eventCategory !== 'all') {
    records = records.filter((r) => r.event_category === params.eventCategory);
  }

  if (params?.accommodationRequired && params.accommodationRequired !== 'all') {
    const reqBool = params.accommodationRequired === 'yes';
    records = records.filter((r) => Boolean(r.accommodation_required) === reqBool);
  }

  if (params?.accommodationDays && params.accommodationDays !== 'all') {
    if (params.accommodationDays === '3+') {
      records = records.filter((r) => (r.accommodation_days || 0) >= 3);
    } else {
      const targetDays = parseInt(params.accommodationDays, 10);
      records = records.filter((r) => (r.accommodation_days || 0) === targetDays);
    }
  }

  // In-memory search filtering (Name, Mobile, Email, College)
  if (params?.search && params.search.trim()) {
    const q = params.search.trim().toLowerCase();
    records = records.filter(
      (r) =>
        r.full_name.toLowerCase().includes(q) ||
        r.mobile.includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.college.toLowerCase().includes(q) ||
        r.reference_id.toLowerCase().includes(q)
    );
  }

  // Filter by follow-up status
  if (params?.followupStatus && params.followupStatus !== 'all') {
    records = records.filter(
      (r) => r.admin_followup?.followup_status === params.followupStatus
    );
  }

  return records;
}

/**
 * Update Coordinator Follow-up Status and Notes for a registration
 */
export async function updateCoordinatorFollowup(
  registrationId: string,
  followupStatus: CoordinatorFollowupStatus,
  coordinatorNotes?: string | null,
  paymentProofOrProofs?: PaymentProof | PaymentProof[] | null,
  checkIns?: Record<string, CheckInRecord> | null,
  emailLogs?: EmailOutboxItem[] | null
): Promise<{ success: boolean; updatedStatus: CoordinatorFollowupStatus; paymentProof?: PaymentProof; paymentProofs?: PaymentProof[] }> {
  // Preserve existing paymentProofs, checkIns & emailLogs if not explicitly passed
  let proofsToSave: PaymentProof[] | null | undefined =
    paymentProofOrProofs === undefined
      ? undefined
      : paymentProofOrProofs === null
        ? null
        : Array.isArray(paymentProofOrProofs)
          ? paymentProofOrProofs
          : [paymentProofOrProofs];
  let checkInsToSave: Record<string, CheckInRecord> | null | undefined = checkIns;
  let emailLogsToSave: EmailOutboxItem[] | null | undefined = emailLogs;

  if (isSupabaseConfigured() && (proofsToSave === undefined || checkInsToSave === undefined || emailLogsToSave === undefined)) {
    try {
      const { data: existingRow } = await supabase
        .from('admin_followups')
        .select('coordinator_notes')
        .eq('registration_id', registrationId)
        .maybeSingle();

      if (existingRow?.coordinator_notes) {
        const parsed = parsePaymentProofFromNotes(existingRow.coordinator_notes);
        if (proofsToSave === undefined) proofsToSave = parsed.paymentProofs || null;
        if (checkInsToSave === undefined) checkInsToSave = parsed.checkIns || null;
        if (emailLogsToSave === undefined) emailLogsToSave = parsed.emailLogs || null;
      }
    } catch {}
  }

  if (proofsToSave === undefined || checkInsToSave === undefined || emailLogsToSave === undefined) {
    const locals = getLocalRegistrations();
    const existing = locals.find((r) => r.id === registrationId);
    if (proofsToSave === undefined) {
      proofsToSave =
        existing?.admin_followup?.payment_proofs ||
        existing?.payment_proofs ||
        (existing?.admin_followup?.payment_proof ? [existing.admin_followup.payment_proof] : null);
    }
    if (checkInsToSave === undefined) checkInsToSave = existing?.admin_followup?.check_ins || null;
    if (emailLogsToSave === undefined) emailLogsToSave = existing?.admin_followup?.email_logs || null;
  }

  const serializedNotes = serializePaymentProofNotes(coordinatorNotes || '', proofsToSave, checkInsToSave, emailLogsToSave);
  // Map 'Paid' -> 'Confirmed' for DB CHECK constraint while setting registration_status = 'paid'
  const dbFollowupStatus = followupStatus === 'Paid' ? 'Confirmed' : followupStatus;
  const dbRegStatus = followupStatus === 'Paid' ? 'paid' : 'pre_registered';

  if (isSupabaseConfigured()) {
    try {
      await supabase
        .from('registrations')
        .update({ registration_status: dbRegStatus })
        .eq('id', registrationId);

      const { data: existingFollowup } = await supabase
        .from('admin_followups')
        .select('id')
        .eq('registration_id', registrationId)
        .maybeSingle();

      if (existingFollowup) {
        const { error } = await supabase
          .from('admin_followups')
          .update({
            followup_status: dbFollowupStatus,
            coordinator_notes: serializedNotes,
            updated_at: new Date().toISOString(),
          })
          .eq('registration_id', registrationId);

        if (error) {
          console.warn('Supabase follow-up update error:', error);
        }
      } else {
        const { error } = await supabase
          .from('admin_followups')
          .insert({
            registration_id: registrationId,
            followup_status: dbFollowupStatus,
            coordinator_notes: serializedNotes,
            updated_at: new Date().toISOString(),
          });

        if (error) {
          console.warn('Supabase follow-up insert error:', error);
        }
      }
    } catch (e) {
      console.warn('Supabase follow-up update exception:', e);
    }
  }

  // Update local storage
  const locals = getLocalRegistrations();
  const index = locals.findIndex((r) => r.id === registrationId);
  if (index !== -1) {
    locals[index].registration_status = dbRegStatus;
    locals[index].admin_followup = {
      ...locals[index].admin_followup,
      registration_id: registrationId,
      followup_status: followupStatus,
      coordinator_notes: coordinatorNotes || null,
      payment_proof: proofsToSave?.[0] || undefined,
      payment_proofs: proofsToSave || undefined,
      check_ins: checkInsToSave || undefined,
      email_logs: emailLogsToSave || undefined,
      updated_at: new Date().toISOString(),
    };
    locals[index].payment_proof = proofsToSave?.[0] || undefined;
    locals[index].payment_proofs = proofsToSave || undefined;
    saveLocalRegistrations(locals);
  }

  invalidateRegistrationsCache();

  return {
    success: true,
    updatedStatus: followupStatus,
    paymentProof: proofsToSave?.[0] || undefined,
    paymentProofs: proofsToSave || undefined,
  };
}

/**
 * Triggers SMTP email dispatch of QR Passes to participant (and all team members)
 * and persists delivery status into the Mail Outbox logs.
 */
export async function sendQrPassEmails(
  registrationId: string,
  referenceId: string
): Promise<{
  success: boolean;
  smtpDelivered: boolean;
  totalSent: number;
  totalRecipients: number;
  results?: Array<{ name: string; to: string; success: boolean; error?: string; role: string }>;
  message: string;
}> {
  const now = new Date().toISOString();
  let regSnapshot: PreRegistration | null = null;
  try {
    regSnapshot = await getPreRegistration(referenceId);
  } catch {}

  const persistOutboxLogs = async (
    items: Array<{ name: string; to: string; success: boolean; error?: string; role: string }>
  ) => {
    if (!regSnapshot) return;
    const existingLogs = regSnapshot.admin_followup?.email_logs || [];
    const newLogs: EmailOutboxItem[] = items.map((item, idx) => ({
      id: `${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      registration_id: registrationId,
      reference_id: referenceId,
      participant_name: item.name,
      role: item.role,
      to_email: item.to,
      subject: `[Ignitron 2K26] Accommodation QR Pass - Ref: ${referenceId}`,
      status: item.success ? 'sent' : 'failed',
      error: item.error,
      sent_at: now,
    }));

    const mergedLogs = [...newLogs, ...existingLogs].slice(0, 25);
    await updateCoordinatorFollowup(
      registrationId,
      regSnapshot.admin_followup?.followup_status || 'Paid',
      regSnapshot.admin_followup?.coordinator_notes || '',
      undefined,
      undefined,
      mergedLogs
    );
  };

  try {
    const headers = await getFreshAuthHeaders();
    const { data, error } = await supabase.functions.invoke('send-confirmation', {
      body: { registrationId, referenceId, sendToTeam: true },
      headers,
    });

    if (error) {
      if (regSnapshot) {
        await persistOutboxLogs([
          {
            name: regSnapshot.full_name,
            to: regSnapshot.email,
            success: false,
            error: error.message || 'Edge Function invocation failed',
            role: regSnapshot.is_team ? 'Team Lead' : 'Participant',
          },
        ]);
      }
      return {
        success: false,
        smtpDelivered: false,
        totalSent: 0,
        totalRecipients: 1,
        message: error.message || 'SMTP edge function unavailable. QR Pass is still active online.',
      };
    }

    const results: Array<{ name: string; to: string; success: boolean; error?: string; role: string }> =
      Array.isArray(data?.results) ? data.results : [];
    if (results.length > 0) {
      await persistOutboxLogs(results);
    }

    return {
      success: Boolean(data?.success),
      smtpDelivered: Boolean(data?.smtpDelivered),
      totalSent: Number(data?.totalSent || 0),
      totalRecipients: Number(data?.totalRecipients || 1),
      results,
      message: data?.message || 'QR Pass dispatch completed.',
    };
  } catch (err: any) {
    if (regSnapshot) {
      await persistOutboxLogs([
        {
          name: regSnapshot.full_name,
          to: regSnapshot.email,
          success: false,
          error: err?.message || 'Unable to reach SMTP service',
          role: regSnapshot.is_team ? 'Team Lead' : 'Participant',
        },
      ]);
    }
    return {
      success: false,
      smtpDelivered: false,
      totalSent: 0,
      totalRecipients: 1,
      message: err?.message || 'Unable to reach SMTP service.',
    };
  }
}

/**
 * Staff/Admin check-in verification for QR passes (supports individual & team member passes)
 */
export async function performStaffCheckIn(
  referenceId: string,
  memberIndex: number,
  staffUserId: string,
  staffName: string
): Promise<{
  success: boolean;
  alreadyCheckedIn: boolean;
  checkedInAt: string;
  checkedInByName: string;
  memberKey: string;
  targetName: string;
  registration: PreRegistration;
  message: string;
}> {
  const reg = await getPreRegistration(referenceId);
  const status = reg.admin_followup?.followup_status || 'Pending Contact';

  if (status !== 'Paid' && status !== 'Confirmed') {
    throw new Error(`Payment not completed (Current status: ${status}). Check-in is blocked until marked Paid.`);
  }

  const memberKey = memberIndex > 0 ? `member_${memberIndex}` : 'lead';
  let targetName = reg.full_name;
  if (memberIndex > 0 && Array.isArray(reg.team_members)) {
    const tm = reg.team_members[memberIndex - 1];
    if (tm?.fullName) {
      targetName = tm.fullName;
    }
  }

  const existingCheckIns = reg.admin_followup?.check_ins || {};
  if (existingCheckIns[memberKey]) {
    const prev = existingCheckIns[memberKey];
    return {
      success: false,
      alreadyCheckedIn: true,
      checkedInAt: prev.checked_in_at,
      checkedInByName: prev.checked_in_by_name || 'Staff Member',
      memberKey,
      targetName,
      registration: reg,
      message: `${targetName} is already checked in at ${new Date(prev.checked_in_at).toLocaleString('en-IN')} by ${prev.checked_in_by_name || 'Staff'}.`,
    };
  }

  const now = new Date().toISOString();
  const updatedCheckIns: Record<string, CheckInRecord> = {
    ...existingCheckIns,
    [memberKey]: {
      member_key: memberKey,
      member_name: targetName,
      checked_in_at: now,
      checked_in_by: staffUserId,
      checked_in_by_name: staffName,
    },
  };

  await updateCoordinatorFollowup(
    reg.id,
    status,
    reg.admin_followup?.coordinator_notes || '',
    reg.admin_followup?.payment_proofs || reg.payment_proofs || reg.admin_followup?.payment_proof || reg.payment_proof || null,
    updatedCheckIns
  );

  const updatedReg: PreRegistration = {
    ...reg,
    admin_followup: {
      ...reg.admin_followup,
      registration_id: reg.id,
      followup_status: status,
      check_ins: updatedCheckIns,
    },
  };

  return {
    success: true,
    alreadyCheckedIn: false,
    checkedInAt: now,
    checkedInByName: staffName,
    memberKey,
    targetName,
    registration: updatedReg,
    message: `Successfully checked in ${targetName}!`,
  };
}

/**
 * Staff/Admin check-out for a checked-in participant (individual or team member)
 */
export async function performStaffCheckOut(
  referenceId: string,
  memberIndex: number,
  staffUserId: string,
  staffName: string
): Promise<{
  success: boolean;
  checkedOutAt: string;
  targetName: string;
  registration: PreRegistration;
  message: string;
}> {
  const reg = await getPreRegistration(referenceId);
  const status = reg.admin_followup?.followup_status || 'Pending Contact';

  const memberKey = memberIndex > 0 ? `member_${memberIndex}` : 'lead';
  let targetName = reg.full_name;
  if (memberIndex > 0 && Array.isArray(reg.team_members)) {
    const tm = reg.team_members[memberIndex - 1];
    if (tm?.fullName) targetName = tm.fullName;
  }

  const existingCheckIns = reg.admin_followup?.check_ins || {};
  const existingRecord = existingCheckIns[memberKey];

  if (!existingRecord) {
    throw new Error(`${targetName} has not checked in yet.`);
  }
  if (existingRecord.checked_out_at) {
    throw new Error(`${targetName} already checked out at ${new Date(existingRecord.checked_out_at).toLocaleString('en-IN')}.`);
  }

  const now = new Date().toISOString();
  const updatedCheckIns: Record<string, CheckInRecord> = {
    ...existingCheckIns,
    [memberKey]: {
      ...existingRecord,
      checked_out_at: now,
      checked_out_by: staffUserId,
      checked_out_by_name: staffName,
    },
  };

  await updateCoordinatorFollowup(
    reg.id,
    status,
    reg.admin_followup?.coordinator_notes || '',
    undefined,
    updatedCheckIns
  );

  const updatedReg: PreRegistration = {
    ...reg,
    admin_followup: {
      ...reg.admin_followup,
      registration_id: reg.id,
      followup_status: status,
      check_ins: updatedCheckIns,
    },
  };

  return {
    success: true,
    checkedOutAt: now,
    targetName,
    registration: updatedReg,
    message: `Successfully checked out ${targetName}!`,
  };
}

export interface DueCheckoutAlert {
  registrationId: string;
  referenceId: string;
  memberIndex: number;
  memberKey: string;
  participantName: string;
  mobile: string;
  college: string;
  checkOutDate: string;
  isOverdue: boolean;
  checkedInAt: string;
}

/**
 * Returns checked-in participants whose check-out date is today or overdue
 */
export function getDueCheckoutAlerts(registrations: PreRegistration[]): DueCheckoutAlert[] {
  const todayStr = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
  const alerts: DueCheckoutAlert[] = [];

  for (const reg of registrations) {
    const checkIns = reg.admin_followup?.check_ins;
    if (!checkIns) continue;

    const checkOutDate = reg.check_out_date || '';
    if (!checkOutDate || checkOutDate > todayStr) continue;

    const isOverdue = checkOutDate < todayStr;

    Object.entries(checkIns).forEach(([memberKey, rec]) => {
      if (rec && rec.checked_in_at && !rec.checked_out_at) {
        const memberIndex = memberKey === 'lead' ? 0 : parseInt(memberKey.replace('member_', ''), 10) || 0;
        const tm = memberIndex > 0 && reg.team_members ? reg.team_members[memberIndex - 1] : null;
        alerts.push({
          registrationId: reg.id,
          referenceId: reg.reference_id,
          memberIndex,
          memberKey,
          participantName: rec.member_name || (tm ? tm.fullName : reg.full_name),
          mobile: tm ? tm.mobile : reg.mobile,
          college: reg.college,
          checkOutDate,
          isOverdue,
          checkedInAt: rec.checked_in_at,
        });
      }
    });
  }

  return alerts.sort((a, b) => a.checkOutDate.localeCompare(b.checkOutDate));
}

/**
 * Aggregates all email outbox logs across all registrations, newest first.
 * Also includes Paid/Confirmed registrations that have not been dispatched yet as 'pending'.
 */
export async function getMailOutboxItems(forceRefresh = false): Promise<EmailOutboxItem[]> {
  const regs = await getPreRegistrations({ forceRefresh });
  const items: EmailOutboxItem[] = [];

  for (const reg of regs) {
    const logs = reg.admin_followup?.email_logs;
    if (Array.isArray(logs) && logs.length > 0) {
      items.push(...logs);
    } else {
      const status = reg.admin_followup?.followup_status || 'Pending Contact';
      if (status === 'Paid' || status === 'Confirmed' || reg.registration_status === 'paid') {
        items.push({
          id: `pending_${reg.id}`,
          registration_id: reg.id,
          reference_id: reg.reference_id,
          participant_name: reg.full_name,
          role: reg.is_team ? 'Team Lead (Team Pass)' : 'Participant',
          to_email: reg.email,
          subject: `[Ignitron 2K26] Accommodation QR Pass - Ref: ${reg.reference_id}`,
          status: 'pending',
          error: 'Marked Paid — click Send to dispatch QR Pass email',
          sent_at: reg.admin_followup?.updated_at || reg.created_at,
        });
      }
    }
  }

  return items.sort((a, b) => new Date(b.sent_at).getTime() - new Date(a.sent_at).getTime());
}

/**
 * Uploads one or more compressed payment proof images and appends them to a registration
 */
export async function uploadPaymentProofs(
  registrationId: string,
  compressedList: CompressedImageResult[],
  notes?: string
): Promise<PaymentProof[]> {
  const newProofs: PaymentProof[] = [];

  for (let i = 0; i < compressedList.length; i++) {
    const compressed = compressedList[i];
    let proofUrl = compressed.dataUrl;

    if (isSupabaseConfigured()) {
      try {
        const ext = compressed.mimeType === 'image/webp' ? 'webp' : 'jpg';
        const storagePath = `proofs/${registrationId}-${Date.now()}-${i}.${ext}`;

        const { data: uploadData, error: uploadErr } = await supabase.storage
          .from('payment_proofs')
          .upload(storagePath, compressed.file, {
            contentType: compressed.mimeType,
            upsert: true,
          });

        if (!uploadErr && uploadData?.path) {
          const { data: pubData } = supabase.storage
            .from('payment_proofs')
            .getPublicUrl(uploadData.path);

          if (pubData?.publicUrl) {
            proofUrl = pubData.publicUrl;
          }
        }
      } catch (err) {
        console.info('Storage upload skipped, using optimized dataUrl:', err);
      }
    }

    newProofs.push({
      id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}_${i}`,
      url: proofUrl,
      uploaded_at: new Date().toISOString(),
      original_size: compressed.originalSize,
      compressed_size: compressed.compressedSize,
      reduction_percentage: compressed.reductionPercentage,
      file_name: compressed.fileName,
      notes: notes || undefined,
    });
  }

  // Fetch existing followup status, notes, and existing proofs from Supabase / local
  let existingStatus: CoordinatorFollowupStatus = 'Awaiting Payment';
  let existingNotes = notes || '';
  let existingProofs: PaymentProof[] = [];

  if (isSupabaseConfigured()) {
    try {
      const { data: regRow } = await supabase
        .from('registrations')
        .select('registration_status, admin_followups (*)')
        .eq('id', registrationId)
        .maybeSingle();

      if (regRow) {
        const rawFollowup = Array.isArray(regRow.admin_followups) ? regRow.admin_followups[0] : regRow.admin_followups;
        if (rawFollowup) {
          existingStatus = regRow.registration_status === 'paid' ? 'Paid' : rawFollowup.followup_status;
          const parsed = parsePaymentProofFromNotes(rawFollowup.coordinator_notes);
          if (parsed.userNotes) existingNotes = parsed.userNotes;
          if (parsed.paymentProofs) existingProofs = parsed.paymentProofs;
        }
      }
    } catch {}
  }

  if (existingProofs.length === 0) {
    const locals = getLocalRegistrations();
    const localMatch = locals.find((r) => r.id === registrationId);
    if (localMatch?.admin_followup) {
      existingStatus = localMatch.admin_followup.followup_status || existingStatus;
      if (!existingNotes && localMatch.admin_followup.coordinator_notes) {
        existingNotes = localMatch.admin_followup.coordinator_notes;
      }
      existingProofs =
        localMatch.admin_followup.payment_proofs ||
        localMatch.payment_proofs ||
        (localMatch.admin_followup.payment_proof ? [localMatch.admin_followup.payment_proof] : []);
    }
  }

  const combinedProofs = [...existingProofs, ...newProofs];
  await updateCoordinatorFollowup(registrationId, existingStatus, existingNotes, combinedProofs);
  return combinedProofs;
}

/**
 * Single-file wrapper for backward compatibility
 */
export async function uploadPaymentProof(
  registrationId: string,
  compressed: CompressedImageResult,
  notes?: string
): Promise<PaymentProof> {
  const all = await uploadPaymentProofs(registrationId, [compressed], notes);
  return all[all.length - 1];
}

/**
 * Removes a specific payment proof by index, or all payment proofs if index is omitted
 */
export async function removePaymentProof(
  registrationId: string,
  proofIndex?: number
): Promise<PaymentProof[]> {
  let existingStatus: CoordinatorFollowupStatus = 'Pending Contact';
  let existingNotes = '';
  let existingProofs: PaymentProof[] = [];

  if (isSupabaseConfigured()) {
    try {
      const { data: regRow } = await supabase
        .from('registrations')
        .select('registration_status, admin_followups (*)')
        .eq('id', registrationId)
        .maybeSingle();

      if (regRow) {
        const rawFollowup = Array.isArray(regRow.admin_followups) ? regRow.admin_followups[0] : regRow.admin_followups;
        if (rawFollowup) {
          existingStatus = regRow.registration_status === 'paid' ? 'Paid' : rawFollowup.followup_status;
          const parsed = parsePaymentProofFromNotes(rawFollowup.coordinator_notes);
          existingNotes = parsed.userNotes || '';
          existingProofs = parsed.paymentProofs || [];
        }
      }
    } catch {}
  }

  if (existingProofs.length === 0) {
    const locals = getLocalRegistrations();
    const localMatch = locals.find((r) => r.id === registrationId);
    if (localMatch?.admin_followup) {
      existingStatus = localMatch.admin_followup.followup_status;
      existingNotes = localMatch.admin_followup.coordinator_notes || '';
      existingProofs =
        localMatch.admin_followup.payment_proofs ||
        localMatch.payment_proofs ||
        (localMatch.admin_followup.payment_proof ? [localMatch.admin_followup.payment_proof] : []);
    }
  }

  const remainingProofs =
    typeof proofIndex === 'number'
      ? existingProofs.filter((_, idx) => idx !== proofIndex)
      : [];

  await updateCoordinatorFollowup(
    registrationId,
    existingStatus,
    existingNotes,
    remainingProofs.length > 0 ? remainingProofs : null
  );

  return remainingProofs;
}

/**
 * Get aggregate dashboard metrics
 */
export async function getDashboardStats(): Promise<PreRegistrationStats> {
  const registrations = await getPreRegistrations();

  const totalRegistrations = registrations.length;
  let totalAccommodationParticipants = 0;
  let totalRequestedAccommodationDays = 0;
  let breakfastDemand = 0;
  let lunchDemand = 0;
  let dinnerDemand = 0;
  let estimatedAccommodationCharges = 0;
  let estimatedMealCharges = 0;
  let totalEstimatedCharges = 0;

  const followupCounts = {
    pending_contact: 0,
    contacted: 0,
    awaiting_payment: 0,
    confirmed: 0,
    cancelled: 0,
  };

  const genderCounts = { male: 0, female: 0, other: 0 };
  const accommodationGenderCounts = { male: 0, female: 0, other: 0 };

  const addGender = (target: typeof genderCounts, g?: string) => {
    const norm = (g || 'Male').trim().toLowerCase();
    if (norm === 'female') target.female++;
    else if (norm === 'male') target.male++;
    else target.other++;
  };

  registrations.forEach((r) => {
    // Gender count for Lead + any Team Members
    addGender(genderCounts, r.gender);
    if (r.is_team && Array.isArray(r.team_members)) {
      r.team_members.forEach((tm) => addGender(genderCounts, tm.gender || r.gender));
    }

    if (r.accommodation_required) {
      const count = r.accommodation_participants || 1;
      const days = r.accommodation_days || 0;
      totalAccommodationParticipants += count;
      totalRequestedAccommodationDays += count * days;

      addGender(accommodationGenderCounts, r.gender);
      if (r.is_team && Array.isArray(r.team_members)) {
        r.team_members.forEach((tm) => addGender(accommodationGenderCounts, tm.gender || r.gender));
      }
    }

    if (r.meal_requirements) {
      breakfastDemand += r.meal_requirements.breakfast_quantity || 0;
      lunchDemand += r.meal_requirements.lunch_quantity || 0;
      dinnerDemand += r.meal_requirements.dinner_quantity || 0;
    }

    estimatedAccommodationCharges += Number(r.accommodation_estimated_amount || 0);
    estimatedMealCharges += Number(r.meal_estimated_amount || 0);
    totalEstimatedCharges += Number(r.total_estimated_amount || 0);

    const status = r.admin_followup?.followup_status || 'Pending Contact';
    if (status === 'Pending Contact') followupCounts.pending_contact++;
    else if (status === 'Contacted') followupCounts.contacted++;
    else if (status === 'Awaiting Payment') followupCounts.awaiting_payment++;
    else if (status === 'Confirmed' || status === 'Paid') followupCounts.confirmed++;
    else if (status === 'Cancelled') followupCounts.cancelled++;
  });

  return {
    total_registrations: totalRegistrations,
    total_accommodation_participants: totalAccommodationParticipants,
    total_requested_accommodation_days: totalRequestedAccommodationDays,
    breakfast_demand: breakfastDemand,
    lunch_demand: lunchDemand,
    dinner_demand: dinnerDemand,
    estimated_accommodation_charges: estimatedAccommodationCharges,
    estimated_meal_charges: estimatedMealCharges,
    total_estimated_charges: totalEstimatedCharges,
    followup_counts: followupCounts,
    gender_counts: genderCounts,
    accommodation_gender_counts: accommodationGenderCounts,
  };
}

/**
 * Delete a registration (Admin only)
 */
export async function deleteRegistration(id: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    try {
      const { error } = await supabase.from('registrations').delete().eq('id', id);
      if (error) throw error;
    } catch (e: any) {
      console.warn('Supabase delete error:', e);
    }
  }

  const locals = getLocalRegistrations();
  saveLocalRegistrations(locals.filter((r) => r.id !== id));
  return true;
}

/**
 * Fetch published announcements
 */
export async function getPublishedAnnouncements(): Promise<Announcement[]> {
  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabase
        .from('announcements')
        .select('*')
        .eq('is_published', true)
        .order('created_at', { ascending: false });

      if (!error && data) {
        return data;
      }
    } catch (e) {
      console.warn('Supabase announcements query failed:', e);
    }
  }

  return [
    {
      id: 'ann-1',
      title: 'Hostel Pre-Registration Open',
      body: 'Pre-registration for GM University Ignitron 2K26 accommodation is active. No payment required online.',
      is_published: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
  ];
}

export async function getAnnouncements(): Promise<Announcement[]> {
  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabase
        .from('announcements')
        .select('*')
        .order('created_at', { ascending: false });
      if (!error && data) return data;
    } catch {}
  }
  return getPublishedAnnouncements();
}

export async function saveAnnouncement(announcement: Partial<Announcement>): Promise<Announcement> {
  const item: Announcement = {
    id: announcement.id || (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 9)),
    title: announcement.title || '',
    body: announcement.body || '',
    is_published: announcement.is_published ?? true,
    created_at: announcement.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabase
        .from('announcements')
        .upsert(item)
        .select()
        .single();
      if (!error && data) return data;
    } catch {}
  }

  return item;
}

export async function deleteAnnouncement(id: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    try {
      await supabase.from('announcements').delete().eq('id', id);
    } catch {}
  }
  return true;
}

/**
 * Settings
 */
export async function getSystemSettings(): Promise<SystemSettings> {
  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabase
        .from('settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();

      if (!error && data) {
        return data;
      }
    } catch {}
  }

  return {
    id: 1,
    per_night_fee: 200,
    breakfast_fee: 50,
    lunch_fee: 60,
    dinner_fee: 60,
    updated_at: new Date().toISOString(),
  };
}

export async function updateSystemSettings(updates: Partial<SystemSettings>): Promise<SystemSettings> {
  if (isSupabaseConfigured()) {
    try {
      const { data, error } = await supabase
        .from('settings')
        .update({
          ...updates,
          updated_at: new Date().toISOString(),
        })
        .eq('id', 1)
        .select()
        .single();

      if (!error && data) {
        return data;
      }
    } catch {}
  }

  return {
    id: 1,
    per_night_fee: updates.per_night_fee ?? 200,
    breakfast_fee: updates.breakfast_fee ?? 50,
    lunch_fee: updates.lunch_fee ?? 60,
    dinner_fee: updates.dinner_fee ?? 60,
    updated_at: new Date().toISOString(),
  };
}

/**
 * Staff Accounts (Admin access)
 */
/**
 * Ensures a fresh, valid JWT access token before invoking protected Edge Functions
 */
async function getFreshAuthHeaders(): Promise<Record<string, string> | undefined> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return undefined;

    const expiresAtMs = (session.expires_at || 0) * 1000;
    if (!expiresAtMs || expiresAtMs - Date.now() < 60000) {
      const { data: refreshed } = await supabase.auth.refreshSession();
      if (refreshed.session?.access_token) {
        return { Authorization: `Bearer ${refreshed.session.access_token}` };
      }
    }

    return { Authorization: `Bearer ${session.access_token}` };
  } catch {
    return undefined;
  }
}

/**
 * Invokes manage-staff Edge Function with automatic token refresh & 401 retry
 */
async function invokeManageStaff(body: Record<string, unknown>): Promise<{ data: any; errorMsg?: string }> {
  let headers = await getFreshAuthHeaders();
  let { data: fnData, error: fnErr } = await supabase.functions.invoke('manage-staff', {
    body,
    headers,
  });

  if (fnErr) {
    let status = (fnErr as any)?.context?.status;
    let detailedMsg = fnErr.message || 'Failed to invoke staff management service.';
    try {
      if ((fnErr as any).context && typeof (fnErr as any).context.json === 'function') {
        const errBody = await (fnErr as any).context.json();
        if (errBody?.error) detailedMsg = errBody.error;
      }
    } catch {}

    // If 401 Unauthorized, force refreshSession and retry once
    if (status === 401 || detailedMsg.toLowerCase().includes('unauthorized') || detailedMsg.toLowerCase().includes('session token')) {
      try {
        const { data: refreshed } = await supabase.auth.refreshSession();
        if (refreshed.session?.access_token) {
          headers = { Authorization: `Bearer ${refreshed.session.access_token}` };
          const retry = await supabase.functions.invoke('manage-staff', { body, headers });
          if (!retry.error) {
            return { data: retry.data };
          }
          if ((retry.error as any).context && typeof (retry.error as any).context.json === 'function') {
            try {
              const retryBody = await (retry.error as any).context.json();
              if (retryBody?.error) detailedMsg = retryBody.error;
            } catch {}
          }
        }
      } catch {}
      return {
        data: null,
        errorMsg: 'Your admin session expired. Please sign out and sign back in, then try again.',
      };
    }

    return { data: null, errorMsg: detailedMsg };
  }

  if (fnData?.error) {
    return { data: null, errorMsg: fnData.error };
  }

  return { data: fnData };
}

export async function getProfiles(): Promise<Profile[]> {
  if (isSupabaseConfigured()) {
    try {
      const { data: fnData } = await invokeManageStaff({ action: 'list' });
      if (fnData?.success && Array.isArray(fnData.profiles)) {
        return fnData.profiles;
      }

      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data) {
        return data;
      }
    } catch {}
  }

  return [
    {
      id: 'mock-admin',
      full_name: 'Coordinator Admin',
      role: 'admin',
      email: 'admin@gmu.ac.in',
      created_at: new Date().toISOString(),
    },
  ];
}

export async function createStaffAccount(account: {
  fullName: string;
  email: string;
  password?: string;
  role: 'admin' | 'volunteer';
}): Promise<{ success: boolean; message?: string; profile?: Profile }> {
  if (isSupabaseConfigured()) {
    try {
      const { data: fnData, errorMsg } = await invokeManageStaff({
        action: 'create',
        fullName: account.fullName,
        email: account.email,
        password: account.password || 'TemporaryPassword123!',
        role: account.role,
      });

      if (errorMsg) {
        return { success: false, message: errorMsg };
      }

      if (fnData?.success && fnData?.profile) {
        return {
          success: true,
          message: fnData.message || 'Staff account created successfully.',
          profile: fnData.profile,
        };
      }
    } catch (e: any) {
      return { success: false, message: e.message || 'Failed to create staff account.' };
    }
  }

  return {
    success: false,
    message: 'Supabase is not configured.',
  };
}

export async function deleteStaffAccount(id: string): Promise<boolean> {
  if (isSupabaseConfigured()) {
    try {
      const { data: fnData } = await invokeManageStaff({ action: 'delete', userId: id });
      if (fnData?.success) {
        return true;
      }
      await supabase.from('profiles').delete().eq('id', id);
    } catch {}
  }
  return true;
}
