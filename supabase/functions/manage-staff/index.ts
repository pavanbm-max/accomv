// =============================================================================
// EDGE FUNCTION: manage-staff (ADMIN ONLY)
//
// Uses Supabase Service Role Admin API to:
// 1. list   - List all auth.users + public.profiles (auto-syncing missing profiles)
// 2. create - Create confirmed staff/admin user via admin.createUser (NO email rate limit!)
// 3. delete - Revoke staff account from profiles & auth.users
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
    const token = authHeader.replace('Bearer ', '').trim();
    if (!token) {
      return errorResponse('Unauthorized: Admin login required.', 401);
    }

    const supabaseAdmin = getAdminClient();
    const { data: { user: caller }, error: callerErr } = await supabaseAdmin.auth.getUser(token);
    if (callerErr || !caller) {
      return errorResponse('Unauthorized: Invalid session token.', 401);
    }

    const { data: callerProfile } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', caller.id)
      .maybeSingle();

    if (!callerProfile || callerProfile.role !== 'admin') {
      return errorResponse('Forbidden: Administrator privileges required.', 403);
    }

    const body = await req.json();
    const action = body?.action || 'list';

    if (action === 'list') {
      const [{ data: authList, error: authErr }, { data: profilesList }] = await Promise.all([
        supabaseAdmin.auth.admin.listUsers({ perPage: 200 }),
        supabaseAdmin.from('profiles').select('*'),
      ]);

      if (authErr) {
        return errorResponse(authErr.message, 500);
      }

      const profileMap = new Map<string, any>();
      for (const p of profilesList || []) {
        profileMap.set(p.id, p);
      }

      const merged: any[] = [];
      for (const u of authList?.users || []) {
        if (!u.email_confirmed_at) {
          await supabaseAdmin.auth.admin.updateUserById(u.id, { email_confirm: true }).catch(() => {});
        }
        let prof = profileMap.get(u.id);
        const metaName = u.user_metadata?.full_name || u.email?.split('@')[0] || 'Staff Member';
        const metaRole = u.user_metadata?.role === 'admin' ? 'admin' : 'volunteer';

        // Auto-create missing profile row for accounts created in Supabase Dashboard
        if (!prof) {
          const { data: inserted } = await supabaseAdmin
            .from('profiles')
            .upsert({
              id: u.id,
              full_name: metaName,
              role: metaRole,
            })
            .select()
            .single();
          prof = inserted || {
            id: u.id,
            full_name: metaName,
            role: metaRole,
            created_at: u.created_at,
          };
        }

        merged.push({
          ...prof,
          email: u.email || prof.email || '',
        });
      }

      merged.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      return jsonResponse({ success: true, profiles: merged });
    }

    if (action === 'create') {
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const fullName = String(body.fullName || '').trim();
      const role = body.role === 'admin' ? 'admin' : 'volunteer';

      if (!email || !email.includes('@') || password.length < 6 || !fullName) {
        return errorResponse('Valid full name, email, and password (min 6 chars) are required.');
      }

      // Create user directly via Admin API (email_confirm: true -> zero email rate limit!)
      const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          role,
        },
      });

      let targetUser = created?.user || null;

      if (createErr || !targetUser) {
        const msg = createErr?.message || '';
        // If user already exists in auth.users, update password/metadata and sync profile
        if (msg.toLowerCase().includes('already') || msg.toLowerCase().includes('exists')) {
          const { data: listData } = await supabaseAdmin.auth.admin.listUsers({ perPage: 200 });
          const existing = listData?.users?.find((u: any) => (u.email || '').toLowerCase() === email);
          if (existing) {
            const { data: updated, error: updErr } = await supabaseAdmin.auth.admin.updateUserById(existing.id, {
              password,
              email_confirm: true,
              user_metadata: { full_name: fullName, role },
            });
            if (updErr) {
              return errorResponse(updErr.message, 400);
            }
            targetUser = updated.user || existing;
          } else {
            return errorResponse(msg || 'User already exists.', 400);
          }
        } else {
          return errorResponse(msg || 'Failed to create user in Supabase Auth.', 400);
        }
      }

      const { data: profile, error: profErr } = await supabaseAdmin
        .from('profiles')
        .upsert({
          id: targetUser.id,
          full_name: fullName,
          role,
        })
        .select()
        .single();

      if (profErr) {
        return errorResponse(profErr.message, 500);
      }

      return jsonResponse({
        success: true,
        message: created?.user
          ? `Staff account created for ${fullName}!`
          : `Existing account updated & added to Staff Users for ${fullName}!`,
        profile: { ...profile, email: targetUser.email || email },
      });
    }

    if (action === 'delete') {
      const userId = String(body.userId || '').trim();
      if (!userId) return errorResponse('userId is required.');
      if (userId === caller.id) return errorResponse('You cannot revoke your own admin account.', 400);

      await supabaseAdmin.from('profiles').delete().eq('id', userId);
      const { error: delErr } = await supabaseAdmin.auth.admin.deleteUser(userId);
      if (delErr) {
        return errorResponse(delErr.message, 500);
      }
      return jsonResponse({ success: true, message: 'Staff account deleted.' });
    }

    return errorResponse('Unsupported action.', 400);
  } catch (err: any) {
    console.error('manage-staff error:', err);
    return errorResponse(err?.message || 'Server error', 500);
  }
});
