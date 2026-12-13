import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import {
  accountSignInAvailable,
  signInWithSupabaseGoogle,
  signInWithSupabasePassword,
  signUpWithSupabasePassword,
} from '../utils/supabaseClient';

export const LEGAL_POLICIES = {
  privacy: {
    title: 'Ephemeral Privacy Policy',
    subtitle: 'Private Sessions & Minimal Account Data',
    sections: [
      {
        heading: '1. Community & Mode Rules',
        body: 'Normal Chat is for friendly video/text conversations and mini-games with zero harassment, spam, hate speech, nudity, or explicit content. Fling 18+ is strictly for consenting adults 18+ with zero underage access or non-consensual behavior. Recording, screenshotting, or restreaming another user without consent is strictly prohibited across all modes.',
      },
      {
        heading: '2. Ephemeral Privacy & Data We Collect',
        body: 'Account ID, email, age confirmation, rules acceptance, account status and creation date only; zero chat or session history saved after exit. Every message, game round, and active session lives strictly in temporary memory and erases automatically the moment you leave.',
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
        body: 'Account ID, email, age confirmation, rules acceptance, account status and creation date only; zero chat or session history saved after exit. Only your account ID, email, age confirmation, rules acceptance, account status and creation date are kept. All messages, game rounds, and room state exist only in temporary memory.',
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
        body: 'Account ID, email, age confirmation, rules acceptance, account status and creation date only; zero chat or session history saved after exit.',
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

export default function AuthGate({
  apiUrl,
  onAuthenticated,
  onGuestEntry,
  isTelegram = false,
  onOpenExternalBrowser,
  externalError = '',
}) {
  const [accountReady, setAccountReady] = useState(false);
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
    accountSignInAvailable(apiUrl).then(ready => { if (active) setAccountReady(ready); });
    return () => { active = false; };
  }, [apiUrl]);

  async function finalizeSupabaseToken(accessToken) {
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
            Chats, game rounds and session details are temporary and disappear when you leave.
          </p>
        </div>

        {onGuestEntry && (
          <button type="button" onClick={onGuestEntry} className="w-full btn-accent mb-4 py-3 px-4 text-sm font-bold active:scale-[0.98] transition-snap">Start Chatting as Guest</button>
        )}
        {!accountReady && <p className="text-xs text-[#8E8A9E] my-3">Account sign-in is currently unavailable. You can start chatting as a guest without an account.</p>}
        {accountReady && (
          <div className="mb-4">
            <button type="button" disabled={loading} onClick={async () => {
              setError('');
              try { await signInWithSupabaseGoogle(); }
              catch (err) { setError(err.message); }
            }} className="w-full amoled-btn py-2.5 px-4 text-xs font-semibold">Sign in with Google</button>
          </div>
        )}
        {isTelegram && onOpenExternalBrowser && (
          <button type="button" className="w-full amoled-btn py-2 mb-3 text-xs" onClick={onOpenExternalBrowser}>Open in browser</button>
        )}
        {accountReady && (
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
