const SUPABASE_URL = String(import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_ANON_KEY = String(import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
const SERVER_URL = String(import.meta.env.VITE_SERVER_URL || '').trim().replace(/\/+$/, '');
const API_URL = String(
  import.meta.env.VITE_API_URL || SERVER_URL || 'http://localhost:5000'
)
  .trim()
  .replace(/\/+$/, '');
const SOCKET_URL = String(
  import.meta.env.VITE_SOCKET_URL ||
    SERVER_URL ||
    import.meta.env.VITE_API_URL ||
    'http://localhost:5000'
)
  .trim()
  .replace(/\/+$/, '');

// Session tokens stay in sessionStorage so localStorage holds ONLY UI preferences.
const SB_SESSION_KEY = 'hc_supabase_session';

export function isSupabaseConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export function validateClientEnv() {
  const warnings = [];
  if (SUPABASE_URL && !/^https?:\/\//i.test(SUPABASE_URL)) {
    warnings.push('VITE_SUPABASE_URL should start with http:// or https://');
  }
  if (SUPABASE_URL && !SUPABASE_ANON_KEY) {
    warnings.push('VITE_SUPABASE_ANON_KEY is missing while VITE_SUPABASE_URL is set');
  }
  if (SUPABASE_ANON_KEY && !SUPABASE_URL) {
    warnings.push('VITE_SUPABASE_URL is missing while VITE_SUPABASE_ANON_KEY is set');
  }
  if (!/^https?:\/\//i.test(API_URL)) {
    warnings.push('VITE_API_URL / VITE_SERVER_URL should be a valid http(s) URL');
  }
  if (!/^https?:\/\//i.test(SOCKET_URL)) {
    warnings.push('VITE_SOCKET_URL / VITE_SERVER_URL should be a valid http(s) URL');
  }

  return {
    supabaseConfigured: isSupabaseConfigured(),
    supabaseUrl: SUPABASE_URL,
    supabaseAnonKey: SUPABASE_ANON_KEY,
    serverUrl: SERVER_URL,
    apiUrl: API_URL,
    socketUrl: SOCKET_URL,
    warnings,
  };
}

export function getStoredSupabaseSession() {
  try {
    const raw = sessionStorage.getItem(SB_SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function storeSupabaseSession(session) {
  try {
    if (!session) {
      sessionStorage.removeItem(SB_SESSION_KEY);
      return;
    }
    sessionStorage.setItem(SB_SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

export function clearSupabaseSession() {
  try {
    sessionStorage.removeItem(SB_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

function buildSupabaseHeaders(accessToken) {
  const headers = {
    'Content-Type': 'application/json',
    apikey: SUPABASE_ANON_KEY,
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  return headers;
}

/**
 * Extracts Supabase OAuth tokens from URL hash after Google/OAuth redirect
 * and cleans the hash from browser location.
 */
export function parseSupabaseHashCallback() {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash || '';
  if (!hash.includes('access_token=')) return null;

  try {
    const params = new URLSearchParams(hash.replace(/^#/, ''));
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    const expiresIn = Number(params.get('expires_in') || 3600);
    if (!accessToken) return null;

    const session = {
      access_token: accessToken,
      refresh_token: refreshToken || '',
      expires_at: Date.now() + expiresIn * 1000,
    };
    storeSupabaseSession(session);
    window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
    return session;
  } catch {
    return null;
  }
}

export function signInWithSupabaseGoogle({ upgradeChannel } = {}) {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase environment variables are not configured.');
  }
  const redirectTo = upgradeChannel ? `${window.location.origin}/?hc_guest_upgrade=${encodeURIComponent(upgradeChannel)}` : window.location.origin;
  const url = `${SUPABASE_URL}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}`;
  if (upgradeChannel) {
    window.open(url, '_blank', 'noopener');
  } else window.location.assign(url);
}

export async function signInWithSupabasePassword(email, password) {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase environment variables are not configured.');
  }
  const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: buildSupabaseHeaders(),
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error_description || data.msg || data.error || 'Sign-in failed');
  }
  const session = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + Number(data.expires_in || 3600) * 1000,
    user: data.user || null,
  };
  storeSupabaseSession(session);
  return session;
}

export async function signUpWithSupabasePassword(email, password) {
  if (!isSupabaseConfigured()) {
    throw new Error('Supabase environment variables are not configured.');
  }
  const res = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
    method: 'POST',
    headers: buildSupabaseHeaders(),
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error_description || data.msg || data.error || 'Sign-up failed');
  }
  if (data.access_token) {
    const session = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + Number(data.expires_in || 3600) * 1000,
      user: data.user || null,
    };
    storeSupabaseSession(session);
    return { session, needsConfirmation: false };
  }
  return { session: null, needsConfirmation: true };
}

export async function fetchSupabaseUser(accessToken) {
  if (!isSupabaseConfigured() || !accessToken) return null;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: buildSupabaseHeaders(accessToken),
  });
  if (!res.ok) return null;
  return res.json();
}

export async function hydrateSupabaseProfile(authUser, accessToken) {
  if (!isSupabaseConfigured() || !authUser?.id || !accessToken) return null;

  const queryUrl = `${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(authUser.id)}&select=*`;
  const getRes = await fetch(queryUrl, {
    headers: buildSupabaseHeaders(accessToken),
  });

  if (getRes.ok) {
    const rows = await getRes.json();
    if (Array.isArray(rows) && rows.length > 0) {
      const profile = rows[0];
      if (profile.is_banned === true) {
        throw new Error('Account suspended for violating community terms.');
      }
      return profile;
    }
  }

  // Auto-hydrate missing public.profiles row on first login
  const insertRes = await fetch(`${SUPABASE_URL}/rest/v1/profiles`, {
    method: 'POST',
    headers: {
      ...buildSupabaseHeaders(accessToken),
      Prefer: 'return=representation',
    },
    body: JSON.stringify({
      id: authUser.id,
      email: String(authUser.email || '').trim().toLowerCase(),
      age_verified: false,
      policy_accepted_at: null,
      is_banned: false,
    }),
  });

  if (!insertRes.ok) return null;
  const inserted = await insertRes.json();
  const profile = Array.isArray(inserted) ? inserted[0] : inserted;
  if (profile?.is_banned === true) {
    throw new Error('Account suspended for violating community terms.');
  }
  return profile;
}

export async function updateSupabaseProfile(userId, patch, accessToken) {
  if (!isSupabaseConfigured() || !userId || !accessToken) return null;
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}`,
    {
      method: 'PATCH',
      headers: {
        ...buildSupabaseHeaders(accessToken),
        Prefer: 'return=representation',
      },
      body: JSON.stringify(patch),
    }
  );
  if (!res.ok) return null;
  const rows = await res.json();
  return Array.isArray(rows) ? rows[0] : rows;
}
