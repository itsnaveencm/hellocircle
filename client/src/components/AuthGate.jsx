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
    subtitle: 'Account Identity, Public Anonymity, Real-Time Safety Observation & Browser Controls',
    sections: [
      {
        heading: '1. Account & Identity Data',
        body: 'When signing in via Google OAuth (GOOGLE_CLIENT_ID) or Telegram Mini App (initData verified via HMAC-SHA256), Hello Circle collects and stores account identifiers (such as g_<id> or tg_<id>, email address if provided, and profile metadata including age-tier status, language, optional country flag, seeking preferences, policyAcceptedAt timestamp, Good Vibes karma, and trust score) on the server for authentication, rate limiting, abuse prevention, and /admin safety moderation.',
      },
      {
        heading: '2. Public Anonymity vs. Internal Accountability',
        body: 'While users appear to each other as anonymous (Stranger / You) with optional country flag and shared interest tags, technical session identifiers and server-side account records remain linked internally for trust, safety, and policy enforcement. Real-time typing indicators and message translation requests are processed transiently; personal contact details (emails/phones) are redacted in moderated rooms, and flagged text/media excerpts, Rule 6 reports, and moderation audit records are retained for Trust & Safety review.',
      },
      {
        heading: '3. Real-Time Safety Observation (Lobby, Queue & Rooms)',
        body: 'Authorized safety moderators (ADMIN_EMAILS) may conduct unannounced, real-time observation of active sessions—including both 1-on-1 chat rooms and users connected to the lobby or matchmaking queue—and may review live unrecorded audio/video streams (whenever camera or microphone permissions are granted by your browser), chat messages, active mini-game state, and session activity solely to enforce community rules, investigate Rule 6 reports, and prevent illegal activity. When no human partner is immediately available, 18+ users may optionally interact with a clearly labeled AI Warm-Up Host (text and mini-games only, no video stream) until a real participant joins.',
      },
      {
        heading: '4. Media & Browser Controls',
        body: 'Standard peer-to-peer audio and video streams are transmitted via encrypted WebRTC channels (using STUN/TURN relay when required by NAT) and are never recorded or archived on our servers. Client-side Privacy AR Masks and Soft Background Blur filters run locally in your browser via HTML5 Canvas with zero biometric storage. Camera and microphone access occurs only when enabled by you in your browser or device settings; you can mute audio, turn off video, or revoke camera/mic permissions at any time.',
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    subtitle: '100% Free Access, Eligibility & Platform Moderation',
    sections: [
      {
        heading: '1. Age Eligibility, Free Discovery & Verification',
        body: 'Hello Circle provides all discovery features—including Country/Region filtering, Gender filtering, Privacy AR Masks, Session Karma, Typing Indicators, and Synchronized Mini-Games—100% free with zero paywalls. Users must accurately declare their age group and accept the 6 Community Rules, Terms of Service, and Privacy Policy before entering the lobby, joining any queue, or enabling camera/microphone tracks. Adults (18+) may access Tier 1 Moderated Icebreakers and Tier 2 Live Video & Open Chat. Users under 18 are strictly isolated in the text-only Youth Support Queue.',
      },
      {
        heading: '2. Platform Moderation, Safety & Session Monitoring',
        list: [
          'Account & Session Records: By signing in and using Hello Circle, you acknowledge that account identifiers (Google or Telegram account IDs, email address if provided, and session logs) are maintained internally to operate the service, enforce community rules, and prevent abuse, even while users interact under anonymous display labels (Stranger / You).',
          'Camera & Microphone Initialization: Camera and microphone permissions are initialized upon entering the lobby to verify device readiness and maintain platform safety. You may mute audio, toggle off your public camera, or revoke browser device permissions at any time.',
          'Moderator Safety Observation & Stranger Privacy: Authorized platform moderators may observe active lobby, queue, and room sessions (including audio/video streams) to enforce community guidelines and prevent abuse, while other users can only view your video inside an active matched room when your public camera is turned on.',
        ],
      },
      {
        heading: '3. Two-Tier Consent, Automated Cooldowns & Reporting',
        body: 'Tier 1 conversations require mutual consent from both participants before graduating to Tier 2 Live Video. Triggering 3 AI moderation flags in a Tier 1 session automatically ends the session and applies a 10-minute queue cooldown. Users may submit Rule 6 reports at any time via the in-room Report button.',
      },
    ],
  },
  safety: {
    title: 'Safety Charter & 6 Community Rules',
    subtitle: 'Unannounced Connected-Session Observation, Age Isolation & Reporting',
    sections: [
      {
        heading: 'The 6 Community Safety Rules',
        list: [
          'Rule 1 — Dignity & Respect: Zero tolerance for harassment, bullying, hate speech, or coercion.',
          'Rule 2 — Privacy Protection: Never solicit or share phone numbers, addresses, or private social handles in moderated rooms.',
          'Rule 3 — Strict Age Boundaries: Under-18 accounts are isolated in text-only youth support queues; adults may never attempt to contact minors.',
          'Rule 4 — Safe Media & Consent: No sexually explicit content, non-consensual sharing, or unsolicited explicit imagery (applies equally to in-chat GIF/image sharing and live video).',
          'Rule 5 — Authentic Participation: No spam, phishing links, scams, or automated bot flooding (enforced via per-user rate limits across chat, queues, likes, and reports).',
          'Rule 6 — Active Reporting & Moderation: Report safety concerns immediately via the in-room Report button; verified abuse results in trust score penalties, forced disconnection, or account suspension.',
        ],
      },
      {
        heading: 'Moderator Observation & Enforcement Across Lobby, Queue & Rooms',
        body: 'By accepting the Community Rules and entering Hello Circle, you consent to unannounced real-time safety observation by authorized moderators (ADMIN_EMAILS) across the lobby, matchmaking queue, and active rooms, as well as automated AI filtering and human enforcement (warnings, forced disconnects, or account suspension) for rule violations. Live audio/video feeds are only accessible when camera/microphone permissions are granted by your browser and are never recorded or archived.',
      },
      {
        heading: 'Age-Group Isolation, Reporting & Crisis Resources',
        body: 'Under-18 accounts are routed exclusively to the text-only Youth Support Queue and cannot match with 18+ users. Every adult room includes a one-click Report button that captures recent context for Trust & Safety review and blocks the peer from future matches. If our AI safety layer detects self-harm or crisis indicators, 24/7 confidential helpline contacts (988, Childline, Tele-MANAS) are surfaced immediately.',
      },
    ],
  },
};

export function LegalPolicyContent({ policyKey }) {
  const policy = LEGAL_POLICIES[policyKey] || LEGAL_POLICIES.safety;
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-white">{policy.title}</h2>
        <p className="text-xs text-indigo-300 mt-0.5">{policy.subtitle}</p>
      </div>
      <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
        {policy.sections.map((sec, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-1.5"
          >
            <h3 className="font-semibold text-white">{sec.heading}</h3>
            {sec.body && <p className="text-slate-300">{sec.body}</p>}
            {sec.list && (
              <ul className="list-disc pl-4 space-y-1 text-slate-300">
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
    <div className="min-h-screen text-slate-100 px-4 py-10">
      <div className="max-w-2xl mx-auto glass-panel-strong p-6 sm:p-8 space-y-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-cyan-300" />
            <span className="text-sm font-bold text-white">Hello Circle Safe Spaces</span>
          </div>
          <Link
            to="/"
            className="glass-pill hover:bg-white/10 rounded-xl px-3 py-1.5 text-xs text-slate-200 flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to App
          </Link>
        </div>

        <div className="flex gap-2">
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
                  ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                  : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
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
  const hasGoogleRef = useRef(Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID));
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
      hasGoogleRef.current = true;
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
    <div className={showDivider ? 'mb-6 flex flex-col items-center' : 'hidden'}>
      <div ref={googleBtnRef} className="min-h-[40px] flex items-center justify-center" />
      <div className="flex items-center gap-3 w-full my-5">
        <div className="h-px flex-1 bg-slate-800" />
        <span className="text-[11px] uppercase tracking-wider text-slate-500">
          or quick access
        </span>
        <div className="h-px flex-1 bg-slate-800" />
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
    <div className="min-h-screen flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md glass-panel-strong p-8 shadow-2xl">
        <div className="flex items-center gap-3 mb-6">
          <div className="h-11 w-11 rounded-full p-[2.5px] bg-gradient-to-tr from-teal-400 via-cyan-300 to-violet-500 shadow-[0_0_20px_rgba(34,211,238,0.3)] flex items-center justify-center">
            <div className="h-full w-full rounded-full bg-[#0B0E14] flex items-center justify-center text-cyan-300">
              <ShieldCheck className="w-5 h-5" />
            </div>
          </div>
          <div>
            <h1 className="text-xl font-bold text-white tracking-tight">Hello Circle</h1>
            <p className="text-xs text-slate-400">
              Free Glassmorphism Theater · AI-Moderated Video &amp; Chat
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-white/[0.03] border border-white/10 p-4 mb-6 space-y-2 text-xs text-slate-300">
          <div className="flex items-center gap-2 text-teal-300 font-medium">
            <Lock className="w-4 h-4" />
            <span>100% Free · Age-verified routing &amp; P2P WebRTC</span>
          </div>
          <p className="text-slate-400 leading-relaxed">
            Sign in to verify your session, customize country &amp; privacy filters, and match into
            live video theaters, synchronized mini-games, or youth support spaces.
          </p>
        </div>

        {isTelegram ? (
          <div className="space-y-3 mb-5">
            {telegramAuthLoading ? (
              <div className="rounded-xl border border-cyan-400/35 bg-cyan-500/10 p-4 flex items-center gap-3 text-xs text-cyan-100">
                <Loader2 className="w-4 h-4 animate-spin text-cyan-300 shrink-0" />
                <span>Verifying your Telegram Mini App session...</span>
              </div>
            ) : telegramAuthError ? (
              <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-4 space-y-3 text-xs text-amber-100">
                <p className="leading-relaxed">{telegramAuthError}</p>
                <div className="flex flex-wrap gap-2">
                  {onRetryTelegramAuth && (
                    <button
                      type="button"
                      onClick={onRetryTelegramAuth}
                      className="glow-cyan-btn rounded-xl px-3.5 py-2 text-xs font-bold flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Retry Telegram Sign-In
                    </button>
                  )}
                  {onOpenExternalBrowser && (
                    <button
                      type="button"
                      onClick={() => onOpenExternalBrowser()}
                      className="glass-pill hover:bg-white/10 rounded-xl px-3.5 py-2 text-xs font-semibold text-white flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-cyan-300" />
                      Open in External Browser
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
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Email <span className="text-slate-500">(optional for local session)</span>
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl bg-[#0B0E14]/80 border border-white/10 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>

            {error && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-400/35 px-3.5 py-2.5 text-xs text-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full glow-cyan-btn flex items-center justify-center gap-2 rounded-xl disabled:opacity-50 px-4 py-2.5 text-sm font-bold transition"
            >
              <Sparkles className="w-4 h-4" />
              {loading ? 'Signing in...' : 'Continue Anonymously'}
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={() => handleDemoLogin(true)}
              className="w-full glass-pill hover:bg-white/10 flex items-center justify-center gap-2 rounded-xl disabled:opacity-50 px-4 py-2 text-xs font-medium text-slate-200 transition"
            >
              <UserCheck className="w-4 h-4 text-amber-400" />
              Sign in as Demo Safety Admin
            </button>
          </form>
        )}

        <footer className="mt-6 pt-4 border-t border-white/10 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] text-slate-400">
          <Link to="/privacy" className="hover:text-cyan-300 underline-offset-2 hover:underline">
            Privacy Policy
          </Link>
          <Link to="/terms" className="hover:text-cyan-300 underline-offset-2 hover:underline">
            Terms of Service
          </Link>
          <Link to="/safety" className="hover:text-cyan-300 underline-offset-2 hover:underline">
            Safety &amp; 6 Rules
          </Link>
        </footer>
      </div>
    </div>
  );
}
