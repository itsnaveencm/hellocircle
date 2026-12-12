import { memo, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  Sparkles,
  UserCheck,
  Lock,
  ArrowLeft,
  ExternalLink,
  Loader2,
  Send,
} from 'lucide-react';

export const LEGAL_POLICIES = {
  privacy: {
    title: 'Privacy Policy',
    subtitle: 'Account Identity, Public Anonymity, Live Safety Observation & Browser Controls',
    sections: [
      {
        heading: '1. Account & Identity Data',
        body: 'When signing in via Google OAuth or Telegram Mini App, Hello Circle stores account identifiers (such as your account ID, email address if provided, age-tier status, language, optional region, seeking preferences, policyAcceptedAt consent timestamp, Good Vibes count, and trust score) on the server for authentication, rate limiting, abuse prevention, and Trust & Safety moderation.',
      },
      {
        heading: '2. Public Anonymity vs. Internal Accountability',
        body: 'While participants appear to one another anonymously (Stranger / You) with optional region and shared interests, technical session identifiers and server-side account records remain linked internally for trust, safety, and policy enforcement. Real-time typing indicators and translation requests are processed transiently; flagged text/media excerpts, Rule 6 reports, and moderation audit records are retained for Trust & Safety review.',
      },
      {
        heading: '3. Live Safety Observation Across Lobby, Queue & Active Rooms',
        body: 'Upon entering Hello Circle and granting browser camera or microphone permissions, authorized platform administrators and Trust & Safety moderators may silently observe live audio and video feeds at any stage of an active session—immediately upon entering the outer lobby, while waiting in the matchmaking queue, and during paired 1-on-1 rooms or games—even if you turn your public camera toggle off to other participants. Streams are never recorded or archived, and they are never shared with other users unless you enable your public camera inside an active match.',
      },
      {
        heading: '4. Peer-to-Peer Streams & Browser Controls',
        body: 'Standard 1-on-1 audio and video feeds between matched participants travel over encrypted WebRTC channels (using STUN/TURN relays when needed) and are not recorded. Camera and microphone access is optional: you can mute your microphone, turn your camera off, deny browser permissions, or revoke device permissions at any time and still match, text chat, and play games.',
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    subtitle: 'Free Access, Real-Human Discovery & Live Trust & Safety Monitoring',
    sections: [
      {
        heading: '1. Age Eligibility, Real-Human Pairing & Free Access',
        body: 'Hello Circle provides 1-on-1 video chat, text chat, regional/gender filters, and interactive games free of charge. Every match pairs real human participants—no AI bots are used in matchmaking. Users must accurately declare their age group and accept the Privacy Policy, Terms of Service, and Community Safety Rules before entering the lobby. Adults (18+) can access live video, text chat, games, and mutually consented 18+ mode. Users under 18 are strictly isolated in the text-only Youth Support Queue.',
      },
      {
        heading: '2. Live Audio & Video Safety Observation Policy',
        list: [
          'Session Monitoring Across All Stages: Upon entering Hello Circle and granting browser camera or microphone permissions, authorized platform administrators and Trust & Safety moderators may silently observe live audio and video feeds at any stage of an active session—immediately upon entering the outer lobby, while waiting in the matchmaking queue, and during paired 1-on-1 rooms or games—even if you turn your public camera toggle off to other participants.',
          'No Recording & Stranger Privacy: Live streams observed for Trust & Safety are never recorded or stored, and your video/audio is never shared with other users unless you enable your public camera or microphone inside an active 1-on-1 match.',
          'Optional Camera & Mic: Granting camera or microphone access is optional. Denying permissions or keeping your mic and camera off never blocks lobby entry, matchmaking, text chat, or games.',
        ],
      },
      {
        heading: '3. Mutual 18+ Consent, Automated Cooldowns & Rule 6 Reporting',
        body: '18+ chat and spicy game decks remain locked until both adult participants explicitly agree via the in-room consent prompt, and either participant can relock the room at any time. Users may submit Rule 6 safety reports at any time via the in-room Report button.',
      },
    ],
  },
  safety: {
    title: 'Safety Charter & 6 Community Rules',
    subtitle: 'Live Safety Observation, Age Isolation & Reporting',
    sections: [
      {
        heading: 'The 6 Community Safety Rules',
        list: [
          'Rule 1 — Dignity & Respect: Zero tolerance for harassment, bullying, hate speech, or coercion.',
          'Rule 2 — Privacy Protection: Never solicit or share phone numbers, addresses, or private social handles in moderated spaces.',
          'Rule 3 — Strict Age Boundaries: Under-18 accounts are isolated in text-only youth support queues; adults may never attempt to contact minors.',
          'Rule 4 — Safe Media & Mutual Consent: Unsolicited explicit imagery is prohibited; 18+ chat & spicy game decks open only when both 18+ participants explicitly consent.',
          'Rule 5 — Authentic Participation: No spam, phishing links, scams, or automated flooding.',
          'Rule 6 — Active Reporting & Moderation: Report safety concerns immediately via the in-room Report button; verified abuse results in trust score penalties, forced disconnection, or account suspension.',
        ],
      },
      {
        heading: 'Live Safety Observation Across Lobby, Queue & Rooms',
        body: 'Upon entering Hello Circle and granting browser camera or microphone permissions, authorized platform administrators and Trust & Safety moderators may silently observe live audio and video feeds at any stage of an active session—immediately upon entering the outer lobby, while waiting in the matchmaking queue, and during paired 1-on-1 rooms or games—even if you turn your public camera toggle off to other participants. Streams are not recorded or shared with other users unless you enable your public camera inside an active match.',
      },
      {
        heading: 'Age-Group Isolation & Crisis Resources',
        body: 'Under-18 accounts are routed exclusively to the text-only Youth Support Queue and cannot match with 18+ users. If our safety filter detects self-harm or crisis indicators, 24/7 confidential helpline contacts (988, Childline, Tele-MANAS) are surfaced immediately.',
      },
    ],
  },
};

export function LegalPolicyContent({ policyKey }) {
  const policy = LEGAL_POLICIES[policyKey] || LEGAL_POLICIES.safety;
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-[#EDEAEF]">{policy.title}</h2>
        <p className="text-xs text-[#B87D9B] mt-0.5">{policy.subtitle}</p>
      </div>
      <div className="space-y-3 text-xs text-[#EDEAEF]/90 leading-relaxed">
        {policy.sections.map((sec, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-[#EDEAEF]/10 bg-[#131118] p-4 space-y-1.5"
          >
            <h3 className="font-semibold text-[#EDEAEF]">{sec.heading}</h3>
            {sec.body && <p className="text-[#968FA1]">{sec.body}</p>}
            {sec.list && (
              <ul className="list-disc pl-4 space-y-1.5 text-[#968FA1]">
                {sec.list.map((item, i) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export function LegalPolicyPage({ policyKey }) {
  return (
    <div className="min-h-[100dvh] bg-[#131118] text-[#EDEAEF] px-4 py-8">
      <div className="max-w-2xl mx-auto matte-panel p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between border-b border-[#EDEAEF]/10 pb-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#B87D9B]" />
            <span className="text-sm font-bold text-[#EDEAEF]">Hello Circle Safety &amp; Legal</span>
          </div>
          <Link
            to="/"
            className="matte-pill rounded-xl px-3 py-1.5 text-xs text-[#EDEAEF] flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to App
          </Link>
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { key: 'privacy', to: '/privacy', label: 'Privacy Policy' },
            { key: 'terms', to: '/terms', label: 'Terms of Service' },
            { key: 'safety', to: '/safety', label: 'Safety & 6 Rules' },
          ].map((item) => (
            <Link
              key={item.key}
              to={item.to}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold border transition ${
                policyKey === item.key
                  ? 'border-[#B87D9B] bg-[#B87D9B]/15 text-[#EDEAEF]'
                  : 'border-[#EDEAEF]/10 bg-[#262230] text-[#968FA1] hover:text-[#EDEAEF]'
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
          shape: 'pill',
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
    <div className={showDivider ? 'mb-5 flex flex-col items-center' : 'hidden'}>
      <div ref={googleBtnRef} className="min-h-[40px] flex items-center justify-center" />
      <div className="flex items-center gap-3 w-full my-4">
        <div className="h-px flex-1 bg-[#EDEAEF]/10" />
        <span className="text-[11px] uppercase tracking-wider text-[#968FA1]">
          or quick access
        </span>
        <div className="h-px flex-1 bg-[#EDEAEF]/10" />
      </div>
    </div>
  );
});

export default function AuthGate({
  apiUrl,
  onAuthenticated,
  isTelegram = false,
  telegramAuthLoading = false,
  telegramAuthError = '',
  onRetryTelegramAuth,
  onOpenExternalBrowser,
}) {
  const [demoAuthEnabled, setDemoAuthEnabled] = useState(
    import.meta.env.VITE_ALLOW_DEMO_AUTH !== 'false'
  );
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    fetch(`${apiUrl}/api/auth/config`)
      .then((res) => res.json())
      .then((data) => {
        if (active && typeof data?.demoAuthEnabled === 'boolean') {
          setDemoAuthEnabled(data.demoAuthEnabled);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [apiUrl]);

  async function handleDemoLogin(asAdmin = false) {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${apiUrl}/api/auth/demo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: asAdmin ? 'Safety Moderator' : `Member_${Math.random().toString(36).slice(2, 6)}`,
          email: email.trim() || (asAdmin ? 'admin@socialchat.local' : undefined),
          asAdmin,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Sign-in failed');
      onAuthenticated(data.token, data.user);
    } catch (err) {
      setError(err.message || 'Unable to connect to server');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="h-[100dvh] overflow-hidden flex items-center justify-center px-4 bg-[#131118]">
      <div className="w-full max-w-md matte-panel p-7">
        <div className="flex items-center gap-3 mb-5">
          <div className="h-10 w-10 rounded-full bg-[#B87D9B] flex items-center justify-center text-[#131118] shrink-0">
            <span className="h-3.5 w-3.5 rounded-full bg-[#131118]" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-[#EDEAEF] tracking-tight">Hello Circle</h1>
            <p className="text-xs text-[#968FA1]">
              Real-human video chat, text &amp; tabletop games
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-[#131118] border border-[#EDEAEF]/10 p-3.5 mb-5 space-y-1.5 text-xs">
          <div className="flex items-center gap-2 text-[#B87D9B] font-semibold">
            <Lock className="w-3.5 h-3.5" />
            <span>100% Free · Verified real-human pairing</span>
          </div>
          <p className="text-[#968FA1] leading-relaxed">
            Sign in to customize who you meet, chat by video or text, and play live games together.
          </p>
        </div>

        {isTelegram ? (
          <div className="space-y-3 mb-5">
            {telegramAuthLoading ? (
              <div className="rounded-xl border border-[#EDEAEF]/10 bg-[#262230] p-4 flex items-center gap-3 text-xs text-[#EDEAEF]">
                <Loader2 className="w-4 h-4 animate-spin text-[#B87D9B] shrink-0" />
                <span>Verifying your Telegram session...</span>
              </div>
            ) : telegramAuthError ? (
              <div className="rounded-xl border border-[#D66868]/40 bg-[#D66868]/10 p-4 space-y-3 text-xs text-[#EDEAEF]">
                <p className="leading-relaxed">{telegramAuthError}</p>
                <div className="flex flex-wrap gap-2">
                  {onRetryTelegramAuth && (
                    <button
                      type="button"
                      onClick={onRetryTelegramAuth}
                      className="btn-rose rounded-xl px-3.5 py-2 text-xs flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Retry Sign-In
                    </button>
                  )}
                  {onOpenExternalBrowser && (
                    <button
                      type="button"
                      onClick={() => onOpenExternalBrowser()}
                      className="matte-pill rounded-xl px-3.5 py-2 text-xs font-semibold flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[#B87D9B]" />
                      Open in Browser
                    </button>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <GoogleSignInButton
            apiUrl={apiUrl}
            onAuthenticated={onAuthenticated}
            onError={setError}
            onLoadingChange={setLoading}
          />
        )}

        {demoAuthEnabled && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleDemoLogin(false);
            }}
            className="space-y-3.5"
          >
            <div>
              <label className="block text-xs font-medium text-[#968FA1] mb-1.5">
                Email <span className="opacity-75">(optional for local session)</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl bg-[#262230] border border-[#EDEAEF]/10 px-3.5 py-2.5 text-sm text-[#EDEAEF] placeholder:text-[#968FA1]/60 focus:outline-none focus:border-[#B87D9B]"
              />
            </div>

            {error && (
              <div className="rounded-xl bg-[#D66868]/15 border border-[#D66868]/40 px-3.5 py-2 text-xs text-[#EDEAEF]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full btn-rose flex items-center justify-center gap-2 rounded-xl disabled:opacity-50 px-4 py-2.5 text-sm"
            >
              <Sparkles className="w-4 h-4" />
              {loading ? 'Signing in...' : 'Continue Anonymously'}
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => handleDemoLogin(true)}
              className="w-full matte-pill flex items-center justify-center gap-2 rounded-xl disabled:opacity-50 px-4 py-2 text-xs font-medium"
            >
              <UserCheck className="w-4 h-4 text-[#B87D9B]" />
              Sign in as Demo Safety Admin
            </button>
          </form>
        )}

        <footer className="mt-5 pt-4 border-t border-[#EDEAEF]/10 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] text-[#968FA1]">
          <Link to="/privacy" className="hover:text-[#EDEAEF] underline-offset-2 hover:underline">
            Privacy Policy
          </Link>
          <Link to="/terms" className="hover:text-[#EDEAEF] underline-offset-2 hover:underline">
            Terms of Service
          </Link>
          <Link to="/safety" className="hover:text-[#EDEAEF] underline-offset-2 hover:underline">
            Safety &amp; 6 Rules
          </Link>
        </footer>
      </div>
    </div>
  );
}
