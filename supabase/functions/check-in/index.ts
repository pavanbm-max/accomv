// =============================================================================
// EDGE FUNCTION: check-in (STAFF / VOLUNTEER / ADMIN)
//
// Invoked by staff at the check-in desk when scanning participant QR tokens.
// Registration MUST have followup_status === 'Paid' or 'Confirmed'.
// =============================================================================

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { handleCors, jsonResponse, errorResponse } from '../_shared/cors.ts';
import { getAdminClient } from '../_shared/supabaseClient.ts';

serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  try {
    if (req.method !== 'POST') {
      return errorResponse('Method not allowed', 405);
    }

    const authHeader = req.headers.get('Authorization') || '';
    const supabase = getAdminClient();

    const token = authHeader.replace('Bearer ', '').trim();
    const { data: { user }, error: userError } = await supabase.auth.getUser(token);

    if (userError || !user) {
      return errorResponse('Unauthorized: Staff login required', 401);
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role, full_name')
      .eq('id', user.id)
      .single();

    if (!profile || !['admin', 'volunteer', 'staff'].includes(profile.role)) {
      return errorResponse('Forbidden: Only authorized staff and admins can perform check-in.', 403);
    }

    const { referenceId, memberIndex = 0 } = await req.json();
    if (!referenceId) {
      return errorResponse('Reference ID is required');
    }

    const cleanRef = referenceId.trim().toUpperCase().replace(/-M\d+$/, '');

    const { data: reg, error: fetchErr } = await supabase
      .from('registrations')
      .select(`
        *,
        meal_requirements (*),
        admin_followups (*)
      `)
      .eq('reference_id', cleanRef)
      .maybeSingle();

    if (fetchErr || !reg) {
      return errorResponse('Registration not found for the provided QR pass.', 404);
    }

    const followup = Array.isArray(reg.admin_followups) ? reg.admin_followups[0] : reg.admin_followups;
    const status = followup?.followup_status || 'Pending Contact';

    if (status !== 'Paid' && status !== 'Confirmed') {
      return errorResponse(
        `Payment not completed. Check-in blocked. Current status: ${status.toUpperCase()}`,
        403
      );
    }

    const memberKey = Number(memberIndex) > 0 ? `member_${memberIndex}` : 'lead';
    let targetName = reg.full_name;
    if (Number(memberIndex) > 0 && Array.isArray(reg.team_members)) {
      const tm = reg.team_members[Number(memberIndex) - 1];
      if (tm?.fullName) targetName = tm.fullName;
    }

    return jsonResponse({
      success: true,
      alreadyCheckedIn: false,
      checkedInAt: new Date().toISOString(),
      checkedInByName: profile.full_name,
      memberKey,
      targetName,
      registration: reg,
      message: `Successfully checked in ${targetName}!`,
    });
  } catch (err: any) {
    console.error('check-in error:', err);
    return errorResponse(err.message || 'Server error', 500);
  }
});
