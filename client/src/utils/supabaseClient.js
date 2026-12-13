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
  return Boolean(/^https?:\/\/[^\s]+$/i.test(SUPABASE_URL) && SUPABASE_ANON_KEY);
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

let accountClientPromise;
async function client() {
  if (!isSupabaseConfigured()) throw new Error('Account sign-in is temporarily unavailable. You can continue as a guest.');
  accountClientPromise ||= import('@supabase/supabase-js').then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, flowType: 'implicit' },
  }));
  return accountClientPromise;
}

function rememberSession(session) {
  if (!session?.access_token) throw new Error('Sign-in could not be completed. Please try again.');
  const normalized = {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_at: (session.expires_at || Math.floor(Date.now() / 1000) + (session.expires_in || 3600)) * 1000,
  };
  storeSupabaseSession(normalized);
  return normalized;
}

export async function refreshAccountSession() {
  const session = getStoredSupabaseSession();
  if (!session?.refresh_token) return null;
  const { data, error } = await (await client()).auth.refreshSession({ refresh_token: session.refresh_token });
  if (error || !data.session) return null;
  return rememberSession(data.session);
}

export async function accountSignInAvailable(apiUrl = API_URL) {
  if (!isSupabaseConfigured()) return false;
  try {
    const res = await fetch(`${apiUrl}/api/auth/config`);
    return res.ok && (await res.json()).supabaseEnabled === true;
  } catch { return false; }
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

export async function signInWithSupabaseGoogle({ upgradeChannel } = {}) {
  const redirectTo = upgradeChannel ? `${window.location.origin}/?hc_guest_upgrade=${encodeURIComponent(upgradeChannel)}` : window.location.origin;
  // Open synchronously to avoid popup blockers; isolate the window before navigation.
  const popup = upgradeChannel ? window.open('about:blank', '_blank') : null;
  if (upgradeChannel && !popup) throw new Error('Allow pop-ups, or sign in with email.');
  if (popup) popup.opener = null;
  try {
    const { data, error } = await (await client()).auth.signInWithOAuth({
      provider: 'google', options: { redirectTo, skipBrowserRedirect: true },
    });
    if (error || !data?.url) throw new Error('Google sign-in is temporarily unavailable.');
    if (popup) popup.location.assign(data.url);
    else window.location.assign(data.url);
  } catch {
    popup?.close();
    throw new Error('Could not open Google sign-in. Please try again or use email.');
  }
}

export async function signInWithSupabasePassword(email, password) {
  const { data, error } = await (await client()).auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error('Could not sign in. Check your email and password, and confirm your email if needed.');
  return rememberSession(data.session);
}

export async function signUpWithSupabasePassword(email, password) {
  const { data, error } = await (await client()).auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
  if (error) throw new Error('Could not create an account. Check your email and choose a strong password, or try signing in.');
  if (data.session) return { session: rememberSession(data.session), needsConfirmation: false };
  return { session: null, needsConfirmation: true };
}
