import {
  buildSessionCookies,
  getOmnihubUser,
  isHttpsRequest,
  jsonResponse,
  SUPABASE_URL,
  supabaseHeaders,
} from '../../lib/auth.js';

export async function GET(request) {
  const url = new URL(request.url);
  const token = (url.searchParams.get('token') || '').trim();
  if (!token) {
    return jsonResponse({ valid: false, reason: 'invalid' }, 200);
  }

  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/omnihub-invite`, {
      method: 'POST',
      headers: supabaseHeaders(),
      body: JSON.stringify({ action: 'preview', token }),
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({ valid: false, reason: 'invalid' }));
    return jsonResponse(data, res.ok ? 200 : res.status);
  } catch {
    return jsonResponse({ valid: false, error: 'Unable to validate invitation right now.' }, 502);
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

  const token = typeof body?.token === 'string' ? body.token.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  const displayName = typeof body?.display_name === 'string' ? body.display_name.trim() : '';

  if (!token) {
    return jsonResponse({ ok: false, error: 'Invitation token is required.' }, 400);
  }
  if (password.length < 8 || password.length > 256) {
    return jsonResponse({ ok: false, error: 'Password must be at least 8 characters.' }, 400);
  }

  const regRes = await fetch(`${SUPABASE_URL}/functions/v1/omnihub-invite`, {
    method: 'POST',
    headers: supabaseHeaders(),
    body: JSON.stringify({
      action: 'register_password',
      token,
      password,
      display_name: displayName,
    }),
    cache: 'no-store',
  });

  const regData = await regRes.json().catch(() => null);
  if (!regRes.ok || !regData?.ok || !regData?.email) {
    return jsonResponse(
      {
        ok: false,
        code: regData?.code || 'REGISTER_FAILED',
        error: regData?.error || 'Could not complete invitation registration.',
      },
      regRes.status || 400,
    );
  }

  // Immediately sign the newly created user in and issue HttpOnly session cookies
  const signInRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: supabaseHeaders(),
    body: JSON.stringify({ email: regData.email, password }),
    cache: 'no-store',
  });
  const signInData = await signInRes.json().catch(() => null);
  if (!signInRes.ok || !signInData?.access_token || !signInData?.user) {
    return jsonResponse(
      {
        ok: true,
        requiresSignIn: true,
        email: regData.email,
        redirect_path: regData.redirect_path || null,
        message: 'Account created. Please sign in with your new email and password.',
      },
      200,
    );
  }

  const omnihubUser = await getOmnihubUser(signInData.access_token, signInData.user.id).catch(
    () => null,
  );

  const cookies = buildSessionCookies(
    signInData.access_token,
    signInData.refresh_token,
    isHttps,
  );
  return jsonResponse(
    { ok: true, user: omnihubUser, redirect_path: regData.redirect_path || null },
    200,
    { 'Set-Cookie': cookies },
  );
}
