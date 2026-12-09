import {
  buildClearCookies,
  buildSessionCookies,
  COOKIE_AT,
  getAuthUser,
  getOmnihubUser,
  isHttpsRequest,
  jsonResponse,
  parseCookies,
  resolveSessionFromRequest,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
  supabaseHeaders,
} from '../../lib/auth.js';

async function claimInviteWithSession(accessToken, inviteToken, authMethod) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/omnihub-invite`, {
    method: 'POST',
    headers: supabaseHeaders({ Authorization: `Bearer ${accessToken}` }),
    body: JSON.stringify({
      action: 'claim_authenticated',
      token: inviteToken,
      auth_method: authMethod,
    }),
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({ ok: false, error: 'Failed to claim invitation.' }));
  return { ok: res.ok && data?.ok, status: res.status, data };
}

function appendCookiesToHeaders(cookies) {
  return cookies.length ? { 'Set-Cookie': cookies } : null;
}

export async function GET(request) {
  const isHttps = isHttpsRequest(request);
  try {
    const session = await resolveSessionFromRequest(request);
    const extraCookies = session.refreshed
      ? buildSessionCookies(session.accessToken, session.refreshToken, isHttps)
      : [];

    const authenticated = Boolean(
      session.authUser && session.omnihubUser && session.omnihubUser.status === 'active',
    );

    return jsonResponse(
      {
        authenticated,
        user: session.omnihubUser || null,
        authEmail: session.authUser?.email || null,
        supabaseUrl: SUPABASE_URL,
        supabasePublishableKey: SUPABASE_PUBLISHABLE_KEY,
      },
      200,
      appendCookiesToHeaders(extraCookies),
    );
  } catch {
    return jsonResponse(
      {
        authenticated: false,
        user: null,
        authEmail: null,
        supabaseUrl: SUPABASE_URL,
        supabasePublishableKey: SUPABASE_PUBLISHABLE_KEY,
      },
      200,
    );
  }
}

export async function POST(request) {
  const isHttps = isHttpsRequest(request);
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON request body.' }, 400);
  }

  const inviteToken = typeof body?.invite_token === 'string' ? body.invite_token.trim() : '';

  // Mode 1: OAuth / existing token session sync
  if (typeof body?.access_token === 'string' && body.access_token.trim()) {
    const accessToken = body.access_token.trim();
    const refreshToken = typeof body?.refresh_token === 'string' ? body.refresh_token.trim() : '';

    const authUser = await getAuthUser(accessToken);
    if (!authUser) {
      return jsonResponse({ ok: false, error: 'Invalid or expired sign-in token.' }, 401);
    }

    let claimedRedirectPath = null;
    if (inviteToken) {
      const claim = await claimInviteWithSession(accessToken, inviteToken, 'google');
      if (!claim.ok) {
        return jsonResponse(
          {
            ok: false,
            code: claim.data?.code || 'INVITE_CLAIM_FAILED',
            error: claim.data?.error || 'Could not claim invitation.',
          },
          claim.status || 403,
        );
      }
      claimedRedirectPath = claim.data?.redirect_path || null;
    }

    let omnihubUser;
    try {
      omnihubUser = await getOmnihubUser(accessToken, authUser.id);
    } catch {
      return jsonResponse({ ok: false, error: 'Unable to verify OmniHub authorisation.' }, 500);
    }

    if (!omnihubUser) {
      return jsonResponse(
        {
          ok: false,
          code: 'NOT_AUTHORISED',
          email: authUser.email,
          error:
            'Your account does not currently have OmniHub access. Ask an administrator for an invitation.',
        },
        403,
      );
    }

    if (omnihubUser.status !== 'active') {
      return jsonResponse(
        {
          ok: false,
          code: 'REVOKED',
          email: authUser.email,
          error: 'Your OmniHub access has been revoked.',
        },
        403,
      );
    }

    const cookies = buildSessionCookies(accessToken, refreshToken, isHttps);
    return jsonResponse(
      { ok: true, user: omnihubUser, redirect_path: claimedRedirectPath },
      200,
      appendCookiesToHeaders(cookies),
    );
  }

  // Mode 2: Email + password sign-in
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!email || !password) {
    return jsonResponse({ ok: false, error: 'Email and password are required.' }, 400);
  }

  const signInRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: supabaseHeaders(),
    body: JSON.stringify({ email, password }),
    cache: 'no-store',
  });

  const signInData = await signInRes.json().catch(() => null);
  if (!signInRes.ok || !signInData?.access_token || !signInData?.user) {
    return jsonResponse(
      {
        ok: false,
        error:
          signInData?.error_description ||
          signInData?.msg ||
          'Invalid email or password.',
      },
      401,
    );
  }

  let claimedRedirectPath = null;
  if (inviteToken) {
    const claim = await claimInviteWithSession(signInData.access_token, inviteToken, 'password');
    if (!claim.ok) {
      return jsonResponse(
        {
          ok: false,
          code: claim.data?.code || 'INVITE_CLAIM_FAILED',
          error: claim.data?.error || 'Could not claim invitation.',
        },
        claim.status || 403,
      );
    }
    claimedRedirectPath = claim.data?.redirect_path || null;
  }

  let omnihubUser;
  try {
    omnihubUser = await getOmnihubUser(signInData.access_token, signInData.user.id);
  } catch {
    return jsonResponse({ ok: false, error: 'Unable to verify OmniHub authorisation.' }, 500);
  }

  if (!omnihubUser) {
    return jsonResponse(
      {
        ok: false,
        code: 'NOT_AUTHORISED',
        email: signInData.user.email,
        error:
          'This account does not currently have OmniHub access. Ask an administrator for an invitation.',
      },
      403,
    );
  }

  if (omnihubUser.status !== 'active') {
    return jsonResponse(
      {
        ok: false,
        code: 'REVOKED',
        email: signInData.user.email,
        error: 'Your OmniHub access has been revoked.',
      },
      403,
    );
  }

  const cookies = buildSessionCookies(
    signInData.access_token,
    signInData.refresh_token,
    isHttps,
  );
  return jsonResponse(
    { ok: true, user: omnihubUser, redirect_path: claimedRedirectPath },
    200,
    appendCookiesToHeaders(cookies),
  );
}

export async function DELETE(request) {
  const isHttps = isHttpsRequest(request);
  const cookies = parseCookies(request.headers.get('cookie') || '');
  const at = cookies[COOKIE_AT];

  if (at) {
    await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
      method: 'POST',
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${at}`,
      },
      cache: 'no-store',
    }).catch(() => null);
  }

  const clearCookies = buildClearCookies(isHttps);
  return jsonResponse({ ok: true }, 200, appendCookiesToHeaders(clearCookies));
}
