import crypto from 'node:crypto';
import {
  buildSessionCookies,
  isHttpsRequest,
  isReservedSystemPath,
  jsonResponse,
  normalizeRulePrefix,
  resolveSessionFromRequest,
  sanitizeNextPath,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
} from '../lib/auth.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function requireAdmin(request) {
  const isHttps = isHttpsRequest(request);
  const session = await resolveSessionFromRequest(request);
  const refreshedCookies = session.refreshed
    ? buildSessionCookies(session.accessToken, session.refreshToken, isHttps)
    : [];

  if (!session.authUser) {
    return { errorResponse: jsonResponse({ ok: false, error: 'Authentication required.' }, 401) };
  }
  if (!session.omnihubUser || session.omnihubUser.status !== 'active' || session.omnihubUser.role !== 'admin') {
    return {
      errorResponse: jsonResponse(
        { ok: false, error: 'Administrator privileges required.' },
        403,
        refreshedCookies.length ? { 'Set-Cookie': refreshedCookies } : null,
      ),
    };
  }
  return { session, refreshedCookies };
}

async function pgRest(accessToken, pathAndQuery, options = {}) {
  const { method = 'GET', body, prefer } = options;
  const headers = {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };
  if (prefer) headers.Prefer = prefer;

  const res = await fetch(`${SUPABASE_URL}/rest/v1/${pathAndQuery}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const text = await res.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text };
    }
  }
  return { ok: res.ok, status: res.status, data };
}

function sanitizeAllowedPaths(pathsInput) {
  if (!Array.isArray(pathsInput)) return [];
  const unique = new Set();
  for (const item of pathsInput) {
    const norm = normalizeRulePrefix(String(item || ''));
    if (norm && !isReservedSystemPath(norm)) {
      unique.add(norm);
    }
  }
  return Array.from(unique);
}

export async function GET(request) {
  const guard = await requireAdmin(request);
  if (guard.errorResponse) return guard.errorResponse;
  const { session, refreshedCookies } = guard;

  const [locksRes, usersRes, invitesRes] = await Promise.all([
    pgRest(
      session.accessToken,
      'omnihub_locked_paths?select=id,path_prefix,match_type,label,category,is_locked,notes,updated_at&order=is_locked.desc,path_prefix.asc',
    ),
    pgRest(
      session.accessToken,
      'omnihub_users?select=user_id,email,display_name,role,status,access_scope,allowed_paths,created_at,updated_at&order=role.asc,created_at.asc',
    ),
    pgRest(
      session.accessToken,
      'omnihub_invitations?select=id,token,email,display_name,role,access_scope,allowed_paths,redirect_path,allow_google,allow_password,expires_at,accepted_at,revoked_at,created_at&order=created_at.desc',
    ),
  ]);

  if (!locksRes.ok || !usersRes.ok || !invitesRes.ok) {
    return jsonResponse(
      {
        ok: false,
        error:
          locksRes.data?.message ||
          usersRes.data?.message ||
          invitesRes.data?.message ||
          'Failed to load admin dashboard data.',
      },
      500,
    );
  }

  return jsonResponse(
    {
      ok: true,
      admin: session.omnihubUser,
      locks: locksRes.data || [],
      users: usersRes.data || [],
      invitations: invitesRes.data || [],
    },
    200,
    refreshedCookies.length ? { 'Set-Cookie': refreshedCookies } : null,
  );
}

export async function POST(request) {
  const guard = await requireAdmin(request);
  if (guard.errorResponse) return guard.errorResponse;
  const { session, refreshedCookies } = guard;
  const cookieHeaders = refreshedCookies.length ? { 'Set-Cookie': refreshedCookies } : null;

  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON request body.' }, 400, cookieHeaders);
  }

  const action = typeof body?.action === 'string' ? body.action : '';

  if (action === 'toggle_lock') {
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    const isLocked = Boolean(body?.is_locked);
    if (!id) {
      return jsonResponse({ ok: false, error: 'Rule id is required.' }, 400, cookieHeaders);
    }

    const existing = await pgRest(
      session.accessToken,
      `omnihub_locked_paths?id=eq.${encodeURIComponent(id)}&select=id,path_prefix&limit=1`,
    );
    const row = Array.isArray(existing.data) ? existing.data[0] : null;
    if (!row) {
      return jsonResponse({ ok: false, error: 'Lock rule not found.' }, 404, cookieHeaders);
    }
    if (row.path_prefix === '/admin' && !isLocked) {
      return jsonResponse({ ok: false, error: '/admin must remain locked.' }, 400, cookieHeaders);
    }
    if (isReservedSystemPath(row.path_prefix) && isLocked) {
      return jsonResponse({ ok: false, error: 'System authentication routes cannot be locked.' }, 400, cookieHeaders);
    }

    const updated = await pgRest(
      session.accessToken,
      `omnihub_locked_paths?id=eq.${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          is_locked: isLocked,
          updated_by: session.omnihubUser.user_id,
        },
      },
    );

    if (!updated.ok) {
      return jsonResponse(
        { ok: false, error: updated.data?.message || 'Failed to update lock status.' },
        updated.status || 400,
        cookieHeaders,
      );
    }

    return jsonResponse({ ok: true, rule: updated.data?.[0] || null }, 200, cookieHeaders);
  }

  if (action === 'add_lock') {
    const pathPrefix = normalizeRulePrefix(body?.path_prefix);
    const matchType = body?.match_type === 'exact' ? 'exact' : 'prefix';
    const category = body?.category === 'page' ? 'page' : 'stub';
    const label = typeof body?.label === 'string' ? body.label.trim().slice(0, 120) : '';
    const notes = typeof body?.notes === 'string' ? body.notes.trim().slice(0, 280) : null;
    const isLocked = Boolean(body?.is_locked);

    if (!pathPrefix) {
      return jsonResponse(
        {
          ok: false,
          error:
            'Path must start with / and contain only lowercase letters, digits, underscores, hyphens, or slashes (e.g. /personal/mattress).',
        },
        400,
        cookieHeaders,
      );
    }
    if (isReservedSystemPath(pathPrefix) || pathPrefix === '/admin') {
      return jsonResponse(
        { ok: false, error: 'System routes (/login, /admin, /api) are managed automatically.' },
        400,
        cookieHeaders,
      );
    }
    if (!label) {
      return jsonResponse({ ok: false, error: 'A descriptive label is required.' }, 400, cookieHeaders);
    }

    const inserted = await pgRest(session.accessToken, 'omnihub_locked_paths', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        path_prefix: pathPrefix,
        match_type: matchType,
        label,
        category,
        is_locked: isLocked,
        notes,
        updated_by: session.omnihubUser.user_id,
      },
    });

    if (!inserted.ok) {
      return jsonResponse(
        {
          ok: false,
          error:
            inserted.status === 409
              ? `A rule for ${pathPrefix} already exists.`
              : inserted.data?.message || 'Failed to add path rule.',
        },
        inserted.status === 409 ? 409 : 400,
        cookieHeaders,
      );
    }

    return jsonResponse({ ok: true, rule: inserted.data?.[0] || null }, 200, cookieHeaders);
  }

  if (action === 'delete_lock') {
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return jsonResponse({ ok: false, error: 'Rule id is required.' }, 400, cookieHeaders);
    }

    const deleted = await pgRest(
      session.accessToken,
      `omnihub_locked_paths?id=eq.${encodeURIComponent(id)}`,
      { method: 'DELETE', prefer: 'return=representation' },
    );

    if (!deleted.ok) {
      return jsonResponse(
        { ok: false, error: deleted.data?.message || 'Failed to delete lock rule.' },
        deleted.status || 400,
        cookieHeaders,
      );
    }
    return jsonResponse({ ok: true }, 200, cookieHeaders);
  }

  if (action === 'create_invite') {
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const displayName =
      typeof body?.display_name === 'string' && body.display_name.trim()
        ? body.display_name.trim().slice(0, 120)
        : null;
    const role = body?.role === 'admin' ? 'admin' : 'member';
    const accessScope = role === 'admin' || body?.access_scope === 'all' ? 'all' : 'specific';
    const allowedPaths = accessScope === 'all' ? [] : sanitizeAllowedPaths(body?.allowed_paths);
    const allowGoogle = body?.allow_google !== false;
    const allowPassword = body?.allow_password !== false;
    const expiresDaysRaw = Number(body?.expires_in_days);
    const expiresInDays =
      Number.isFinite(expiresDaysRaw) && expiresDaysRaw >= 1 && expiresDaysRaw <= 90
        ? Math.floor(expiresDaysRaw)
        : 7;

    const rawRedirect = typeof body?.redirect_path === 'string' ? body.redirect_path.trim() : '';
    let redirectPath = null;
    if (rawRedirect) {
      redirectPath = rawRedirect.length <= 250 ? sanitizeNextPath(rawRedirect) : null;
      if (!redirectPath) {
        return jsonResponse(
          {
            ok: false,
            error: 'Redirect page must be a valid OmniHub path starting with / (and not /login).',
          },
          400,
          cookieHeaders,
        );
      }
    }

    if (!EMAIL_RE.test(email)) {
      return jsonResponse({ ok: false, error: 'Please enter a valid email address.' }, 400, cookieHeaders);
    }
    if (!allowGoogle && !allowPassword) {
      return jsonResponse(
        { ok: false, error: 'At least one sign-in method (Email & Password or Google) must be allowed.' },
        400,
        cookieHeaders,
      );
    }
    if (accessScope === 'specific' && allowedPaths.length === 0) {
      return jsonResponse(
        { ok: false, error: 'Select at least one stub or page when granting specific access.' },
        400,
        cookieHeaders,
      );
    }

    const token = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString();

    const inserted = await pgRest(session.accessToken, 'omnihub_invitations', {
      method: 'POST',
      prefer: 'return=representation',
      body: {
        token,
        email,
        display_name: displayName,
        role,
        access_scope: accessScope,
        allowed_paths: allowedPaths,
        redirect_path: redirectPath,
        allow_google: allowGoogle,
        allow_password: allowPassword,
        expires_at: expiresAt,
        created_by: session.omnihubUser.user_id,
      },
    });

    if (!inserted.ok) {
      return jsonResponse(
        { ok: false, error: inserted.data?.message || 'Failed to create invitation.' },
        400,
        cookieHeaders,
      );
    }

    const origin = new URL(request.url).origin;
    const inviteUrl = `${origin}/login?invite=${encodeURIComponent(token)}`;
    return jsonResponse(
      { ok: true, invitation: inserted.data?.[0] || null, invite_url: inviteUrl },
      200,
      cookieHeaders,
    );
  }

  if (action === 'revoke_invite') {
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    if (!id) {
      return jsonResponse({ ok: false, error: 'Invitation id is required.' }, 400, cookieHeaders);
    }

    const updated = await pgRest(
      session.accessToken,
      `omnihub_invitations?id=eq.${encodeURIComponent(id)}&accepted_at=is.null`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: { revoked_at: new Date().toISOString() },
      },
    );

    if (!updated.ok) {
      return jsonResponse(
        { ok: false, error: updated.data?.message || 'Failed to revoke invitation.' },
        400,
        cookieHeaders,
      );
    }

    return jsonResponse({ ok: true, invitation: updated.data?.[0] || null }, 200, cookieHeaders);
  }

  if (action === 'update_user') {
    const userId = typeof body?.user_id === 'string' ? body.user_id.trim() : '';
    if (!userId) {
      return jsonResponse({ ok: false, error: 'User id is required.' }, 400, cookieHeaders);
    }

    const isSelf = userId === session.omnihubUser.user_id;
    const role = body?.role === 'admin' ? 'admin' : 'member';
    const status = body?.status === 'revoked' ? 'revoked' : 'active';
    const accessScope = role === 'admin' || body?.access_scope === 'all' ? 'all' : 'specific';
    const allowedPaths = accessScope === 'all' ? [] : sanitizeAllowedPaths(body?.allowed_paths);
    const displayName =
      typeof body?.display_name === 'string' && body.display_name.trim()
        ? body.display_name.trim().slice(0, 120)
        : null;

    if (isSelf && (role !== 'admin' || status !== 'active')) {
      return jsonResponse(
        { ok: false, error: 'You cannot demote or revoke your own admin account.' },
        400,
        cookieHeaders,
      );
    }

    const updated = await pgRest(
      session.accessToken,
      `omnihub_users?user_id=eq.${encodeURIComponent(userId)}`,
      {
        method: 'PATCH',
        prefer: 'return=representation',
        body: {
          display_name: displayName,
          role,
          status,
          access_scope: accessScope,
          allowed_paths: allowedPaths,
        },
      },
    );

    if (!updated.ok) {
      return jsonResponse(
        { ok: false, error: updated.data?.message || 'Failed to update user.' },
        400,
        cookieHeaders,
      );
    }

    return jsonResponse({ ok: true, user: updated.data?.[0] || null }, 200, cookieHeaders);
  }

  if (action === 'delete_user') {
    const userId = typeof body?.user_id === 'string' ? body.user_id.trim() : '';
    if (!userId) {
      return jsonResponse({ ok: false, error: 'User id is required.' }, 400, cookieHeaders);
    }
    if (userId === session.omnihubUser.user_id) {
      return jsonResponse(
        { ok: false, error: 'You cannot remove your own admin account.' },
        400,
        cookieHeaders,
      );
    }

    const deleted = await pgRest(
      session.accessToken,
      `omnihub_users?user_id=eq.${encodeURIComponent(userId)}`,
      { method: 'DELETE' },
    );

    if (!deleted.ok) {
      return jsonResponse(
        { ok: false, error: deleted.data?.message || 'Failed to remove user.' },
        400,
        cookieHeaders,
      );
    }
    return jsonResponse({ ok: true }, 200, cookieHeaders);
  }

  return jsonResponse({ ok: false, error: 'Unsupported action.' }, 400, cookieHeaders);
}
