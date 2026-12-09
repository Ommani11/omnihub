import { next } from '@vercel/functions';
import {
  buildClearCookies,
  buildSessionCookies,
  getLockedRules,
  isHttpsRequest,
  normalizePath,
  pathMatchesRule,
  resolveSessionFromRequest,
  userCanAccessPath,
} from './lib/auth.js';

const BLOCKED_EXACT_FILES = new Set([
  '/proxy.js',
  '/package.json',
  '/package-lock.json',
  '/vercel.json',
  '/agents.md',
  '/readme.md',
  '/.gitignore',
]);

const BLOCKED_PREFIXES = ['/lib', '/supabase', '/.git', '/.env', '/.vercel', '/node_modules'];

const ASSET_EXT_RE = /\.(json|js|mjs|css|png|jpe?g|gif|svg|webp|ico|pdf|woff2?|ttf|map)$/i;

function isDocumentRequest(request, normPath) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return false;
  if (ASSET_EXT_RE.test(normPath)) return false;
  const dest = (request.headers.get('sec-fetch-dest') || '').toLowerCase();
  if (dest === 'document') return true;
  const accept = (request.headers.get('accept') || '').toLowerCase();
  return accept.includes('text/html') || accept === '*/*' || accept === '';
}

function redirectResponse(location, extraCookies = []) {
  const headers = new Headers({
    Location: location,
    'Cache-Control': 'no-store, max-age=0',
  });
  for (const c of extraCookies) {
    headers.append('Set-Cookie', c);
  }
  return new Response(null, { status: 302, headers });
}

function deniedJsonResponse(status, error, extraCookies = []) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store, max-age=0',
  });
  for (const c of extraCookies) {
    headers.append('Set-Cookie', c);
  }
  return new Response(JSON.stringify({ ok: false, error }), { status, headers });
}

function nextWithNoStore(cookiesToSet = []) {
  const headers = new Headers({
    'Cache-Control': 'private, no-store, max-age=0',
  });
  for (const c of cookiesToSet) {
    headers.append('Set-Cookie', c);
  }
  return next({ headers });
}

export default async function proxy(request) {
  const url = new URL(request.url);
  const normPath = normalizePath(url.pathname);

  if (!normPath) {
    return new Response('Bad Request', { status: 400 });
  }

  // Block internal server/config files from public CDN serving
  if (
    BLOCKED_EXACT_FILES.has(normPath) ||
    BLOCKED_PREFIXES.some((prefix) => normPath === prefix || normPath.startsWith(`${prefix}/`))
  ) {
    return new Response('Not Found', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }

  // Forward OAuth callbacks landing on bare origin / directly to /login
  if (
    (normPath === '/' || normPath === '/index' || normPath === '/index.html') &&
    (url.searchParams.has('code') ||
      url.searchParams.has('error_description') ||
      url.searchParams.has('error'))
  ) {
    return redirectResponse(`/login${url.search}`);
  }

  // Always allow public auth & static crawler/meta routes
  if (
    normPath === '/' ||
    normPath === '/index' ||
    normPath === '/index.html' ||
    normPath === '/login' ||
    normPath.startsWith('/login/') ||
    normPath.startsWith('/api/') ||
    normPath === '/robots.txt' ||
    normPath === '/ai.txt' ||
    normPath === '/favicon.ico'
  ) {
    return next();
  }

  const isHttps = isHttpsRequest(request);
  const isDoc = isDocumentRequest(request, normPath);
  const isAdminRoute = pathMatchesRule(normPath, '/admin', 'prefix');

  if (isAdminRoute) {
    let session;
    try {
      session = await resolveSessionFromRequest(request);
    } catch {
      return new Response('Authentication service temporarily unavailable.', {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    const refreshedCookies = session.refreshed
      ? buildSessionCookies(session.accessToken, session.refreshToken, isHttps)
      : [];

    if (!session.authUser) {
      if (isDoc) {
        return redirectResponse(`/login?next=${encodeURIComponent(url.pathname + url.search)}`);
      }
      return deniedJsonResponse(401, 'Authentication required');
    }

    if (!session.omnihubUser || session.omnihubUser.status !== 'active') {
      const clearCookies = buildClearCookies(isHttps);
      if (isDoc) {
        return redirectResponse(
          `/login?error=not_authorised&next=${encodeURIComponent(url.pathname + url.search)}`,
          clearCookies,
        );
      }
      return deniedJsonResponse(403, 'Account is not authorised for OmniHub', clearCookies);
    }

    if (session.omnihubUser.role !== 'admin') {
      if (isDoc) {
        return redirectResponse('/login?error=admin_required', refreshedCookies);
      }
      return deniedJsonResponse(403, 'Administrator access required', refreshedCookies);
    }

    return nextWithNoStore(refreshedCookies);
  }

  // Evaluate dynamic page/stub locks from Supabase
  let lockedRules;
  try {
    lockedRules = await getLockedRules();
  } catch {
    // Fail closed so protected stubs cannot be exposed on transient upstream errors
    return new Response('Access policy temporarily unavailable. Please retry shortly.', {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'Retry-After': '5' },
    });
  }

  const matchedRules = lockedRules.filter((rule) =>
    pathMatchesRule(normPath, rule.path_prefix, rule.match_type || 'prefix'),
  );

  if (matchedRules.length === 0) {
    return next();
  }

  let session;
  try {
    session = await resolveSessionFromRequest(request);
  } catch {
    return new Response('Authentication check temporarily unavailable. Please retry shortly.', {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'Retry-After': '5' },
    });
  }

  const refreshedCookies = session.refreshed
    ? buildSessionCookies(session.accessToken, session.refreshToken, isHttps)
    : [];

  if (!session.authUser) {
    if (isDoc) {
      return redirectResponse(`/login?next=${encodeURIComponent(url.pathname + url.search)}`);
    }
    return deniedJsonResponse(401, 'Authentication required');
  }

  if (!session.omnihubUser || session.omnihubUser.status !== 'active') {
    const clearCookies = buildClearCookies(isHttps);
    if (isDoc) {
      return redirectResponse(
        `/login?error=not_authorised&next=${encodeURIComponent(url.pathname + url.search)}`,
        clearCookies,
      );
    }
    return deniedJsonResponse(403, 'Account is not authorised for OmniHub', clearCookies);
  }

  if (!userCanAccessPath(session.omnihubUser, normPath, matchedRules)) {
    if (isDoc) {
      return redirectResponse(
        `/login?error=no_access&path=${encodeURIComponent(url.pathname)}`,
        refreshedCookies,
      );
    }
    return deniedJsonResponse(403, 'Access to this resource is not permitted for your account', refreshedCookies);
  }

  return nextWithNoStore(refreshedCookies);
}
