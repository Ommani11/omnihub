export const SUPABASE_URL =
  process.env.SUPABASE_URL || 'https://deyzuidilaelrtvmokaa.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_v7rsxFaKVzFStkwZDg0wIA_S5-t5V8r';

export const COOKIE_AT = 'oh_at';
export const COOKIE_RT = 'oh_rt';

const SYSTEM_UNAUTHENTICATED_PATHS = ['/login', '/api', '/auth'];

export function isHttpsRequest(request) {
  const xfProto = request.headers.get('x-forwarded-proto');
  if (xfProto) {
    return xfProto.split(',')[0].trim().toLowerCase() === 'https';
  }
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return true;
  }
}

export function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return out;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(rawVal);
    } catch {
      out[key] = rawVal;
    }
  }
  return out;
}

export function buildSessionCookies(accessToken, refreshToken, isHttps) {
  const secureAttr = isHttps ? '; Secure' : '';
  const cookies = [
    `${COOKIE_AT}=${encodeURIComponent(accessToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=3600${secureAttr}`,
  ];
  if (refreshToken) {
    cookies.push(
      `${COOKIE_RT}=${encodeURIComponent(refreshToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${secureAttr}`,
    );
  }
  return cookies;
}

export function buildClearCookies(isHttps) {
  const secureAttr = isHttps ? '; Secure' : '';
  return [
    `${COOKIE_AT}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureAttr}`,
    `${COOKIE_RT}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureAttr}`,
  ];
}

export function normalizePath(rawPathname) {
  if (typeof rawPathname !== 'string' || !rawPathname) return '/';
  let decoded;
  try {
    decoded = decodeURIComponent(rawPathname);
  } catch {
    return null;
  }
  const withLeading = decoded.startsWith('/') ? decoded : `/${decoded}`;
  let resolved;
  try {
    resolved = new URL(withLeading.replace(/\/+/g, '/'), 'https://example.local').pathname;
  } catch {
    return null;
  }
  let lower = resolved.replace(/\/+/g, '/').toLowerCase();
  if (lower.length > 1 && lower.endsWith('/')) {
    lower = lower.slice(0, -1);
  }
  return lower || '/';
}

export function getPathVariants(normPath) {
  const variants = new Set();
  if (!normPath) return variants;
  variants.add(normPath);

  if (normPath.endsWith('.html')) {
    const noHtml = normPath.slice(0, -5) || '/';
    variants.add(noHtml);
    if (noHtml.endsWith('/index')) {
      variants.add(noHtml.slice(0, -6) || '/');
    }
  } else if (normPath.endsWith('/index')) {
    variants.add(normPath.slice(0, -6) || '/');
  }

  return variants;
}

export function normalizeRulePrefix(rawRule) {
  if (typeof rawRule !== 'string') return null;
  let s = rawRule.trim().toLowerCase().replace(/\/+/g, '/');
  if (!s.startsWith('/')) s = `/${s}`;
  if (s.length > 1 && s.endsWith('/')) s = s.slice(0, -1);
  if (s.endsWith('.html')) s = s.slice(0, -5) || '/';
  if (s.endsWith('/index')) s = s.slice(0, -6) || '/';
  if (!/^\/[a-z0-9/_-]+$/.test(s)) return null;
  return s;
}

export function isReservedSystemPath(rulePrefix) {
  const norm = normalizeRulePrefix(rulePrefix);
  if (!norm) return true;
  return SYSTEM_UNAUTHENTICATED_PATHS.some((sys) => norm === sys || norm.startsWith(`${sys}/`));
}

export function pathMatchesRule(rawPathname, rulePrefix, matchType = 'prefix') {
  const norm = normalizePath(rawPathname);
  const rule = normalizeRulePrefix(rulePrefix);
  if (!norm || !rule) return false;
  const variants = getPathVariants(norm);

  if (matchType === 'exact') {
    return variants.has(rule);
  }

  for (const variant of variants) {
    if (variant === rule || variant.startsWith(`${rule}/`)) {
      return true;
    }
  }
  return false;
}

export function userCanAccessPath(omnihubUser, rawPathname, matchedRules = []) {
  if (!omnihubUser || omnihubUser.status !== 'active') return false;
  if (omnihubUser.role === 'admin') return true;
  if (omnihubUser.access_scope === 'all') return true;

  const allowed = Array.isArray(omnihubUser.allowed_paths) ? omnihubUser.allowed_paths : [];
  if (!allowed.length) return false;

  const allowedMatchesRequest = allowed.some((entry) => pathMatchesRule(rawPathname, entry, 'prefix'));
  if (!allowedMatchesRequest) return false;

  if (Array.isArray(matchedRules) && matchedRules.length > 0) {
    return matchedRules.every((rule) =>
      allowed.some(
        (entry) =>
          pathMatchesRule(rawPathname, entry, 'prefix') &&
          (pathMatchesRule(rule.path_prefix, entry, 'prefix') ||
            pathMatchesRule(entry, rule.path_prefix, rule.match_type || 'prefix')),
      ),
    );
  }

  return true;
}

export function sanitizeNextPath(rawNext) {
  if (typeof rawNext !== 'string') return null;
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  if (/[\r\n\0\\]/.test(trimmed)) return null;
  let parsed;
  try {
    parsed = new URL(trimmed, 'https://example.local');
  } catch {
    return null;
  }
  if (parsed.origin !== 'https://example.local') return null;
  const norm = normalizePath(parsed.pathname);
  if (!norm || norm === '/login' || norm.startsWith('/login/')) return null;
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}

export function supabaseHeaders(extra = {}) {
  return {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    'Content-Type': 'application/json',
    ...extra,
  };
}

export async function getAuthUser(accessToken) {
  if (!accessToken) return null;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${accessToken}`,
    },
    cache: 'no-store',
  });
  if (!res.ok) return null;
  const user = await res.json().catch(() => null);
  return user && user.id ? user : null;
}

export async function refreshSession(refreshToken) {
  if (!refreshToken) return null;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: supabaseHeaders(),
    body: JSON.stringify({ refresh_token: refreshToken }),
    cache: 'no-store',
  });
  if (!res.ok) return null;
  const data = await res.json().catch(() => null);
  if (!data || !data.access_token || !data.user) return null;
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token || refreshToken,
    user: data.user,
  };
}

export async function getOmnihubUser(accessToken, userId) {
  if (!accessToken || !userId) return null;
  const url =
    `${SUPABASE_URL}/rest/v1/omnihub_users` +
    `?user_id=eq.${encodeURIComponent(userId)}` +
    `&select=user_id,email,display_name,role,status,access_scope,allowed_paths&limit=1`;

  const res = await fetch(url, {
    method: 'GET',
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${accessToken}`,
    },
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch OmniHub user (${res.status})`);
  }
  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

export async function resolveSessionFromRequest(request) {
  const cookies = parseCookies(request.headers.get('cookie') || '');
  const at = cookies[COOKIE_AT] || null;
  const rt = cookies[COOKIE_RT] || null;

  if (at) {
    const authUser = await getAuthUser(at);
    if (authUser) {
      const omnihubUser = await getOmnihubUser(at, authUser.id);
      return {
        authUser,
        omnihubUser,
        accessToken: at,
        refreshToken: rt,
        refreshed: false,
      };
    }
  }

  if (rt) {
    const refreshedData = await refreshSession(rt);
    if (refreshedData) {
      const omnihubUser = await getOmnihubUser(refreshedData.access_token, refreshedData.user.id);
      return {
        authUser: refreshedData.user,
        omnihubUser,
        accessToken: refreshedData.access_token,
        refreshToken: refreshedData.refresh_token,
        refreshed: true,
      };
    }
  }

  return {
    authUser: null,
    omnihubUser: null,
    accessToken: null,
    refreshToken: null,
    refreshed: false,
  };
}

export async function getLockedRules() {
  const url =
    `${SUPABASE_URL}/rest/v1/omnihub_locked_paths` +
    `?is_locked=eq.true&select=path_prefix,match_type,label`;

  const res = await fetch(url, {
    method: 'GET',
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
    },
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Lock rules lookup failed (${res.status})`);
  }
  const rows = await res.json();
  return Array.isArray(rows) ? rows : [];
}

export function jsonResponse(body, status = 200, extraHeaders = null) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      if (Array.isArray(v)) {
        v.forEach((item) => headers.append(k, item));
      } else {
        headers.set(k, v);
      }
    }
  }
  return new Response(JSON.stringify(body), { status, headers });
}
