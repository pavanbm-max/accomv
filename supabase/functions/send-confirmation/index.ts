// =============================================================================
// EDGE FUNCTION: send-confirmation (WITH GMAIL SMTP & TEAM QR PASS DISPATCH)
//
// Triggered when coordinator changes status from Awaiting Payment -> Paid
// Sends personalized QR accommodation pass to Team Lead and every Team Member.
// If a teammate's email is missing, dispatches that teammate's pass to Team Lead.
// =============================================================================

import { serve } from 'https://deno.land/std@0.177.0/http/server.ts';
import { handleCors, jsonResponse, errorResponse } from '../_shared/cors.ts';
import { getAdminClient } from '../_shared/supabaseClient.ts';
import { sendEmailViaSmtp } from '../_shared/smtp.ts';
import { buildConfirmationEmailHtml, buildConfirmationEmailText } from '../_shared/emailTemplate.ts';

serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;

  try {
    if (req.method !== 'POST') {
      return errorResponse('Method not allowed', 405);
    }

    const { referenceId, scanToken, registrationId, sendToTeam = true } = await req.json();
    const lookupKey = (referenceId || scanToken || '').trim();
    if (!lookupKey && !registrationId) {
      return errorResponse('referenceId or registrationId is required.');
    }

    const supabase = getAdminClient();

    // Require authenticated staff/admin token
    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace('Bearer ', '').trim();
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    if (!token) {
      return errorResponse('Unauthorized: Staff authentication required.', 401);
    }
    if (token !== serviceKey) {
      const { data: { user }, error: userErr } = await supabase.auth.getUser(token);
      if (userErr || !user) {
        return errorResponse('Unauthorized: Valid staff token required.', 401);
      }
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single();
      if (!profile || !['admin', 'volunteer', 'staff'].includes(profile.role)) {
        return errorResponse('Forbidden: Staff privilege required.', 403);
      }
    }

    // Fetch registration with meals and followup
    let query = supabase
      .from('registrations')
      .select(`
        *,
        meal_requirements (*),
        admin_followups (*)
      `);

    if (registrationId) {
      query = query.eq('id', registrationId);
    } else {
      query = query.eq('reference_id', lookupKey.toUpperCase());
    }

    const { data: reg, error: regErr } = await query.maybeSingle();

    if (regErr || !reg) {
      return errorResponse('Registration not found', 404);
    }

    const followup = Array.isArray(reg.admin_followups) ? reg.admin_followups[0] : reg.admin_followups;
    const status = followup?.followup_status || 'Pending Contact';

    // GOLDEN RULE: Only dispatch QR passes when Paid or Confirmed
    if (status !== 'Paid' && status !== 'Confirmed') {
      return errorResponse(
        `QR Pass email blocked: Registration status must be Paid (Current status: ${status}).`,
        400
      );
    }

    const origin = Deno.env.get('PUBLIC_APP_URL') || Deno.env.get('SITE_URL') || req.headers.get('origin') || 'https://accomv.vercel.app';
    const smtpFrom = Deno.env.get('SMTP_FROM') || Deno.env.get('SMTP_USER') || 'pavan.b.m1598@gmail.com';
    const paidDate = new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

    const basePayload = {
      hostelName: 'Ignitron Hostel Accommodation Desk',
      checkInDate: reg.check_in_date || '2026-03-12',
      checkOutDate: reg.check_out_date || '2026-03-14',
      nights: Number(reg.accommodation_days || 1),
      ratePerNight: 200,
      flatFee: Number(reg.meal_estimated_amount || 0),
      amountPaid: Number(reg.total_estimated_amount || 0),
      transactionId: reg.reference_id,
      paidDate,
      paymentMethod: 'Paid to Coordinator',
      refundPolicyText: 'Please present this QR Pass at the GM University Hostel Reception Desk upon arrival. Check-in starts from 10:00 AM.',
      supportEmail: 'pavan.b.m1598@gmail.com',
      supportPhone: '+91 99807 45913',
    };

    const results: Array<{ name: string; to: string; success: boolean; error?: string; role: string }> = [];

    // 1. Send QR Pass to Team Lead / Primary Participant
    const leadScanUrl = `${origin}/scan/${reg.reference_id}?member=0`;
    const leadPayload = {
      ...basePayload,
      fullName: reg.full_name,
      firstName: (reg.full_name || '').split(' ')[0],
      referenceId: reg.reference_id,
      scanUrl: leadScanUrl,
    };

    const leadHtml = buildConfirmationEmailHtml(leadPayload);
    const leadPlain = buildConfirmationEmailText(leadPayload);
    const leadSubject = `[Ignitron 2K26] Accommodation QR Pass - Ref: ${reg.reference_id}`;

    const leadSmtp = await sendEmailViaSmtp({
      to: reg.email,
      subject: leadSubject,
      html: leadHtml,
      plainText: leadPlain,
      from: smtpFrom,
      fromName: 'Ignitron Accommodation Desk',
    });

    results.push({
      name: reg.full_name,
      to: reg.email,
      success: leadSmtp.success,
      error: leadSmtp.error,
      role: reg.is_team ? 'Team Lead' : 'Participant',
    });

    // 2. If Team Registration, generate and send individual QR Pass for each teammate
    if (sendToTeam && reg.is_team && Array.isArray(reg.team_members) && reg.team_members.length > 0) {
      for (let i = 0; i < reg.team_members.length; i++) {
        const tm = reg.team_members[i];
        const memberNum = i + 2;
        const memberRefId = `${reg.reference_id}-M${memberNum}`;
        const memberScanUrl = `${origin}/scan/${reg.reference_id}?member=${i + 1}`;
        const hasValidEmail = Boolean(tm.email && typeof tm.email === 'string' && tm.email.includes('@'));
        const targetEmail = hasValidEmail ? tm.email.trim() : reg.email;

        const tmPayload = {
          ...basePayload,
          fullName: `${tm.fullName}${reg.team_name ? ` (Team: ${reg.team_name})` : ''}`,
          firstName: (tm.fullName || '').split(' ')[0],
          referenceId: memberRefId,
          scanUrl: memberScanUrl,
        };

        const tmHtml = buildConfirmationEmailHtml(tmPayload);
        const tmPlain = buildConfirmationEmailText(tmPayload);
        const tmSubject = hasValidEmail
          ? `[Ignitron 2K26] Accommodation QR Pass - Ref: ${memberRefId}`
          : `[Ignitron 2K26] Team Member Pass for ${tm.fullName} - Ref: ${memberRefId}`;

        // 600ms pause to respect Gmail SMTP limits
        await new Promise((r) => setTimeout(r, 600));

        const tmSmtp = await sendEmailViaSmtp({
          to: targetEmail,
          subject: tmSubject,
          html: tmHtml,
          plainText: tmPlain,
          from: smtpFrom,
          fromName: 'Ignitron Accommodation Desk',
        });

        results.push({
          name: tm.fullName,
          to: targetEmail,
          success: tmSmtp.success,
          error: tmSmtp.error,
          role: hasValidEmail ? `Member #${memberNum}` : `Member #${memberNum} (via Lead Email)`,
        });
      }
    }

    const successCount = results.filter((r) => r.success).length;
    const anyFailed = results.some((r) => !r.success);

    return jsonResponse({
      success: successCount > 0,
      totalRecipients: results.length,
      totalSent: successCount,
      smtpDelivered: successCount > 0 && !anyFailed,
      results,
      smtpError: results.find((r) => !r.success)?.error,
      message:
        successCount === results.length
          ? `Successfully sent ${successCount} QR Pass email(s) via SMTP!`
          : `Sent ${successCount}/${results.length} QR Pass email(s). ${results.find((r) => !r.success)?.error || ''}`,
    });
  } catch (err: any) {
    console.error('send-confirmation error:', err);
    return errorResponse(err.message || 'Server error', 500);
  }
});
