import { memo, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ExternalLink,
  Loader2,
  Lock,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {
  fetchSupabaseUser,
  hydrateSupabaseProfile,
  isSupabaseConfigured,
  signInWithSupabaseGoogle,
  signInWithSupabasePassword,
  signUpWithSupabasePassword,
} from '../utils/supabaseClient';

export const LEGAL_POLICIES = {
  privacy: {
    title: 'Ephemeral Privacy Policy',
    subtitle: 'Zero-Log RAM Sessions & Minimal Account Data',
    sections: [
      {
        heading: '1. Community & Mode Rules',
        body: 'Normal Chat is for friendly video/text conversations and mini-games with zero harassment, spam, hate speech, nudity, or explicit content. Fling 18+ is strictly for consenting adults 18+ with zero underage access or non-consensual behavior. Recording, screenshotting, or restreaming another user without consent is strictly prohibited across all modes.',
      },
      {
        heading: '2. Ephemeral Privacy & Data We Collect',
        body: 'Account email/ID + age flag + acceptance timestamp only; zero chat or session history saved after exit. Every message, game round, and live session log lives strictly in temporary RAM and erases automatically the moment you leave.',
      },
      {
        heading: '3. Platform Safety & Enforcement',
        body: 'To maintain a safe community, prevent underage access, and respond to user reports, our safety systems and moderation team review reported violations and may immediately disconnect sessions or restrict accounts that breach these terms.',
      },
    ],
  },
  terms: {
    title: 'Terms & Conditions',
    subtitle: 'Community Rules, Ephemeral Privacy & Platform Safety',
    sections: [
      {
        heading: '1. Community & Mode Rules',
        body: 'Normal Chat vs. Fling 18+ rules + strict no-recording/no-harassment policy. Normal Chat supports friendly 1-on-1 video/text conversations and synced mini-games. Fling 18+ is restricted to age-verified adults (18+) and requires mutual consent. Recording, screenshotting, or restreaming another participant without consent results in immediate account restriction.',
      },
      {
        heading: '2. Ephemeral Privacy & Data We Collect',
        body: 'Account email/ID + age flag + acceptance timestamp only; zero chat or session history saved after exit. Only your login email/ID, 18+ verification status, and policy acceptance timestamp are stored to keep your account active. All messages, game rounds, and room state exist only in ephemeral RAM.',
      },
      {
        heading: '3. Platform Safety & Enforcement',
        body: 'To maintain a safe community, prevent underage access, and respond to user reports, our safety systems and moderation team review reported violations and may immediately disconnect sessions or restrict accounts that breach these terms.',
      },
    ],
  },
  safety: {
    title: 'Platform Safety',
    subtitle: 'Community Standards & Enforcement',
    sections: [
      {
        heading: '1. Community & Mode Rules',
        body: 'Normal Chat: friendly video/text & mini-games; zero harassment, spam, hate speech, nudity, or explicit content. Fling 18+: strictly consenting adults 18+; zero underage access or non-consensual behavior. Conduct: no recording, screenshotting, or restreaming another user without consent.',
      },
      {
        heading: '2. Ephemeral Privacy & Data We Collect',
        body: 'Account email/ID + age flag + acceptance timestamp only; zero chat or session history saved after exit.',
      },
      {
        heading: '3. Platform Safety & Enforcement',
        body: 'To maintain a safe community, prevent underage access, and respond to user reports, our safety systems and moderation team review reported violations and may immediately disconnect sessions or restrict accounts that breach these terms.',
      },
    ],
  },
};

export function LegalPolicyContent({ policyKey }) {
  const policy = LEGAL_POLICIES[policyKey] || LEGAL_POLICIES.terms;
  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-dot text-base text-[#F4F4F5]">{policy.title}</h2>
        <p className="text-xs text-[#C084FC] mt-1">{policy.subtitle}</p>
      </div>
      <div className="space-y-3 text-xs text-[#F4F4F5] leading-relaxed">
        {policy.sections.map((sec, idx) => (
          <div
            key={idx}
            className="rounded-[4px] border border-[#1E1B29] bg-[#000000] p-4 space-y-1.5"
          >
            <h3 className="font-semibold text-[#F4F4F5]">{sec.heading}</h3>
            <p className="text-[#8E8A9E]">{sec.body}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

export function LegalPolicyPage({ policyKey }) {
  return (
    <div className="min-h-[100dvh] bg-[#000000] text-[#F4F4F5] px-4 py-8">
      <div className="max-w-2xl mx-auto amoled-panel p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-[#1E1B29] pb-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#C084FC]" />
            <span className="font-dot text-xs text-[#F4F4F5]">HELLO CIRCLE // LEGAL</span>
          </div>
          <Link
            to="/"
            className="amoled-btn px-3 py-1.5 text-xs text-[#F4F4F5] flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </Link>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { key: 'terms', to: '/terms', label: 'Terms' },
            { key: 'privacy', to: '/privacy', label: 'Privacy' },
            { key: 'safety', to: '/safety', label: 'Safety' },
          ].map((item) => (
            <Link
              key={item.key}
              to={item.to}
              className={`rounded-[4px] px-3 py-1.5 text-xs font-medium border transition-snap ${
                policyKey === item.key
                  ? 'border-[#C084FC] bg-[rgba(192,132,252,0.14)] text-[#F4F4F5]'
                  : 'border-[#1E1B29] bg-[#000000] text-[#8E8A9E] hover:text-[#F4F4F5]'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </div>

        <LegalPolicyContent policyKey={policyKey} />
      </div>
    </div>
  );
}

const GoogleSignInButton = memo(function GoogleSignInButton({
  apiUrl,
  onAuthenticated,
  onError,
  onLoadingChange,
}) {
  const googleBtnRef = useRef(null);
  const renderedRef = useRef(false);
  const [showDivider, setShowDivider] = useState(Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID));

  const callbacksRef = useRef({ apiUrl, onAuthenticated, onError, onLoadingChange });
  useEffect(() => {
    callbacksRef.current = { apiUrl, onAuthenticated, onError, onLoadingChange };
  }, [apiUrl, onAuthenticated, onError, onLoadingChange]);

  useEffect(() => {
    let cancelled = false;
    let pollTimer = null;

    async function mountGsiOnce() {
      if (renderedRef.current) return;

      let clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
      if (!clientId) {
        try {
          const res = await fetch(`${callbacksRef.current.apiUrl}/api/auth/config`);
          const cfg = await res.json();
          if (cfg?.googleEnabled && cfg?.googleClientId) {
            clientId = cfg.googleClientId;
          }
        } catch {
          // ignore network hiccup if GSI not configured
        }
      }

      if (cancelled || !clientId) return;
      setShowDivider(true);

      const tryRender = () => {
        if (cancelled || renderedRef.current) return true;
        if (!window.google?.accounts?.id || !googleBtnRef.current) return false;

        renderedRef.current = true;
        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: async (response) => {
            const {
              apiUrl: currentApiUrl,
              onAuthenticated: notifyAuth,
              onError: notifyError,
              onLoadingChange: notifyLoading,
            } = callbacksRef.current;
            notifyLoading(true);
            notifyError('');
            try {
              const res = await fetch(`${currentApiUrl}/api/auth/google`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ idToken: response.credential }),
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error || 'Google sign-in failed');
              if (data.user?.is_banned) {
                throw new Error('This account has been restricted for violating community terms.');
              }
              notifyAuth(data.token, data.user);
            } catch (err) {
              notifyError(err.message);
            } finally {
              notifyLoading(false);
            }
          },
        });

        window.google.accounts.id.renderButton(googleBtnRef.current, {
          theme: 'filled_black',
          size: 'large',
          width: 320,
          shape: 'rectangular',
        });
        return true;
      };

      if (!tryRender()) {
        pollTimer = setInterval(() => {
          if (tryRender() && pollTimer) {
            clearInterval(pollTimer);
            pollTimer = null;
          }
        }, 150);
      }
    }

    mountGsiOnce();

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
    };
  }, []);

  return (
    <div className={showDivider ? 'mb-4 flex flex-col items-center' : 'hidden'}>
      <div ref={googleBtnRef} className="min-h-[40px] flex items-center justify-center" />
      <div className="flex items-center gap-3 w-full my-3">
        <div className="h-px flex-1 bg-[#1E1B29]" />
        <span className="font-tech text-[10px] uppercase tracking-wider text-[#8E8A9E]">or</span>
        <div className="h-px flex-1 bg-[#1E1B29]" />
      </div>
    </div>
  );
});

export default function AuthGate({
  apiUrl,
  onAuthenticated,
  onGuestEntry,
  isTelegram = false,
  telegramAuthLoading = false,
  telegramAuthError = '',
  onRetryTelegramAuth,
  onOpenExternalBrowser,
  externalError = '',
}) {
  const supabaseReady = isSupabaseConfigured();
  const [authConfig, setAuthConfig] = useState({
    supabaseEnabled: supabaseReady,
    googleEnabled: Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID),
    demoAuthEnabled: import.meta.env.VITE_ALLOW_DEMO_AUTH !== 'false',
  });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMode, setAuthMode] = useState('signin'); // 'signin' | 'signup'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(externalError || '');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (externalError) setError(externalError);
  }, [externalError]);

  useEffect(() => {
    let active = true;
    fetch(`${apiUrl}/api/auth/config`)
      .then((res) => res.json())
      .then((data) => {
        if (!active || !data) return;
        setAuthConfig((prev) => ({
          supabaseEnabled: typeof data.supabaseEnabled === 'boolean' ? data.supabaseEnabled : prev.supabaseEnabled,
          googleEnabled: typeof data.googleEnabled === 'boolean' ? data.googleEnabled : prev.googleEnabled,
          demoAuthEnabled: typeof data.demoAuthEnabled === 'boolean' ? data.demoAuthEnabled : prev.demoAuthEnabled,
        }));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [apiUrl]);

  async function finalizeSupabaseToken(accessToken) {
    const authUser = await fetchSupabaseUser(accessToken);
    if (authUser?.id) {
      await hydrateSupabaseProfile(authUser, accessToken);
    }

    const meRes = await fetch(`${apiUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const meData = await meRes.json().catch(() => ({}));
    if (!meRes.ok) {
      throw new Error(meData.error || 'Authentication check failed');
    }
    if (meData.user?.is_banned) {
      throw new Error('Account restricted for violating community terms.');
    }
    onAuthenticated(accessToken, meData.user);
  }

  async function handleSupabaseEmailAuth(e) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter both email and password.');
      return;
    }
    setLoading(true);
    setError('');
    setNotice('');
    try {
      if (authMode === 'signup') {
        const res = await signUpWithSupabasePassword(email.trim(), password);
        if (res.needsConfirmation) {
          setNotice('Check your email to confirm your account, then sign in.');
          return;
        }
        if (res.session?.access_token) {
          await finalizeSupabaseToken(res.session.access_token);
        }
      } else {
        const session = await signInWithSupabasePassword(email.trim(), password);
        await finalizeSupabaseToken(session.access_token);
      }
    } catch (err) {
      setError(err.message || 'Sign-in failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoLogin(e) {
    e.preventDefault();
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const cleanEmail = email.trim().toLowerCase();
      const displayName = cleanEmail ? cleanEmail.split('@')[0] : `Member_${Math.random().toString(36).slice(2, 6)}`;
      const res = await fetch(`${apiUrl}/api/auth/demo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: displayName,
          email: cleanEmail || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sign-in failed');
      if (data.user?.is_banned) {
        throw new Error('Account restricted for violating community terms.');
      }
      onAuthenticated(data.token, data.user);
    } catch (err) {
      setError(err.message || 'Unable to connect to server');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="h-[100dvh] overflow-y-auto bg-[#000000] flex items-center justify-center px-4 py-6">
      <div className="w-full max-w-md amoled-panel p-6">
        <div className="flex items-center justify-between border-b border-[#1E1B29] pb-4 mb-5">
          <div>
            <h1 className="font-dot text-lg text-[#F4F4F5] tracking-wide">HELLO CIRCLE</h1>
            <p className="text-xs text-[#8E8A9E] mt-1">
              Live 1-on-1 video, text &amp; synced games
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#1E1B29] bg-[#000000] px-2.5 py-1 font-tech text-[10px] text-[#34D399]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" />
            ZERO LOGS
          </span>
        </div>

        <div className="rounded-[4px] bg-[#000000] border border-[#1E1B29] p-3 mb-5 flex items-start gap-2.5 text-xs">
          <Lock className="w-3.5 h-3.5 text-[#C084FC] shrink-0 mt-0.5" />
          <p className="text-[#8E8A9E] leading-relaxed">
            Chats, game rounds, and session state stay strictly in temporary RAM and erase when you leave.
          </p>
        </div>

        {onGuestEntry && (
          <button type="button" onClick={onGuestEntry} className="w-full btn-accent mb-4 py-3 px-4 text-sm font-bold active:scale-[0.98] transition-snap">Start Chatting as Guest</button>
        )}
        {isTelegram ? (
          <div className="space-y-3 mb-5">
            {telegramAuthLoading ? (
              <div className="rounded-[4px] border border-[#1E1B29] bg-[#000000] p-4 flex items-center gap-3 text-xs text-[#F4F4F5]">
                <Loader2 className="w-4 h-4 animate-spin text-[#C084FC] shrink-0" />
                <span>Verifying Telegram session...</span>
              </div>
            ) : telegramAuthError ? (
              <div className="rounded-[4px] border border-[#F43F5E] bg-[#000000] p-4 space-y-3 text-xs text-[#F4F4F5]">
                <p className="leading-relaxed text-[#F43F5E]">{telegramAuthError}</p>
                <div className="flex flex-wrap gap-2">
                  {onRetryTelegramAuth && (
                    <button
                      type="button"
                      onClick={onRetryTelegramAuth}
                      className="btn-accent px-3.5 py-2 text-xs flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Retry Sign-In
                    </button>
                  )}
                  {onOpenExternalBrowser && (
                    <button
                      type="button"
                      onClick={() => onOpenExternalBrowser()}
                      className="amoled-btn px-3.5 py-2 text-xs font-medium flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[#C084FC]" />
                      Open in Browser
                    </button>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <>
            {supabaseReady && (
              <div className="mb-4">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setError('');
                    try {
                      signInWithSupabaseGoogle();
                    } catch (err) {
                      setError(err.message);
                    }
                  }}
                  className="w-full amoled-btn py-2.5 px-4 text-xs font-semibold flex items-center justify-center gap-2"
                >
                  <span>Continue with Google</span>
                </button>
              </div>
            )}

            <GoogleSignInButton
              apiUrl={apiUrl}
              onAuthenticated={onAuthenticated}
              onError={setError}
              onLoadingChange={setLoading}
            />
          </>
        )}

        {supabaseReady && !isTelegram && (
          <form onSubmit={handleSupabaseEmailAuth} className="space-y-3 mb-4">
            <div className="flex gap-1.5 p-1 rounded-[4px] bg-[#000000] border border-[#1E1B29]">
              <button
                type="button"
                onClick={() => setAuthMode('signin')}
                className={`flex-1 rounded-[4px] py-1.5 font-tech text-[11px] uppercase transition-snap ${
                  authMode === 'signin'
                    ? 'bg-[rgba(192,132,252,0.14)] text-[#C084FC] border border-[#C084FC]'
                    : 'text-[#8E8A9E] hover:text-[#F4F4F5] border border-transparent'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('signup')}
                className={`flex-1 rounded-[4px] py-1.5 font-tech text-[11px] uppercase transition-snap ${
                  authMode === 'signup'
                    ? 'bg-[rgba(192,132,252,0.14)] text-[#C084FC] border border-[#C084FC]'
                    : 'text-[#8E8A9E] hover:text-[#F4F4F5] border border-transparent'
                }`}
              >
                Create Account
              </button>
            </div>

            <div>
              <label className="block font-tech text-[11px] uppercase text-[#8E8A9E] mb-1">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-[4px] bg-[#000000] border border-[#1E1B29] px-3 py-2 text-sm text-[#F4F4F5] placeholder:text-[#8E8A9E]/50 focus:outline-none focus:border-[#C084FC]"
              />
            </div>

            <div>
              <label className="block font-tech text-[11px] uppercase text-[#8E8A9E] mb-1">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-[4px] bg-[#000000] border border-[#1E1B29] px-3 py-2 text-sm text-[#F4F4F5] placeholder:text-[#8E8A9E]/50 focus:outline-none focus:border-[#C084FC]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full btn-accent disabled:opacity-50 px-4 py-2.5 text-sm"
            >
              {loading
                ? 'Authenticating...'
                : authMode === 'signup'
                  ? 'Create Account'
                  : 'Sign In'}
            </button>
          </form>
        )}

        {authConfig.demoAuthEnabled && !supabaseReady && (
          <form onSubmit={handleDemoLogin} className="space-y-3">
            <div>
              <label className="block font-tech text-[11px] uppercase text-[#8E8A9E] mb-1.5">
                Email <span className="normal-case opacity-75">(optional for local dev)</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-[4px] bg-[#000000] border border-[#1E1B29] px-3 py-2.5 text-sm text-[#F4F4F5] placeholder:text-[#8E8A9E]/50 focus:outline-none focus:border-[#C084FC]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full btn-accent disabled:opacity-50 px-4 py-2.5 text-sm"
            >
              {loading ? 'Signing in...' : 'Enter Hello Circle'}
            </button>
          </form>
        )}

        {error && (
          <div className="mt-3 rounded-[4px] bg-[#000000] border border-[#F43F5E] px-3 py-2 text-xs text-[#F43F5E] flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div className="mt-3 rounded-[4px] bg-[#000000] border border-[#34D399] px-3 py-2 text-xs text-[#34D399]">
            {notice}
          </div>
        )}

        <footer className="mt-5 pt-4 border-t border-[#1E1B29] flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] text-[#8E8A9E]">
          <Link to="/terms" className="hover:text-[#F4F4F5] transition-snap">
            Terms
          </Link>
          <Link to="/privacy" className="hover:text-[#F4F4F5] transition-snap">
            Privacy
          </Link>
          <Link to="/safety" className="hover:text-[#F4F4F5] transition-snap">
            Safety
          </Link>
        </footer>
      </div>
    </div>
  );
}
