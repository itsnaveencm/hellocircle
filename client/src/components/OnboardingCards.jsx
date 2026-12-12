import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ShieldAlert, ShieldCheck } from 'lucide-react';
import { GENDER_OPTIONS, SEEKING_OPTIONS } from '../utils/i18nRules';
import { MY_COUNTRY_OPTIONS, detectDefaultCountry } from '../utils/countries';

export default function OnboardingCards({
  apiUrl,
  token,
  user,
  preselectedInterest = '',
  onCompleted,
}) {
  const [country, setCountry] = useState(
    user?.country && user.country !== 'GLOBAL' ? user.country : detectDefaultCountry()
  );
  const [ageGroup, setAgeGroup] = useState(user?.ageGroup || '18-24');
  const [gender, setGender] = useState(
    ['man', 'woman', 'other'].includes(user?.gender) ? user.gender : 'other'
  );
  const [seekingGender, setSeekingGender] = useState(user?.seekingGender || 'everyone');
  const [acceptedPolicy, setAcceptedPolicy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit() {
    if (!acceptedPolicy) {
      setError('Please confirm that you understand and accept the safety & monitoring policy.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const interests = preselectedInterest ? [preselectedInterest] : user?.interests || [];
      const res = await fetch(`${apiUrl}/api/auth/onboarding`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          avatarColor: user?.avatarColor || '#B87D9B',
          language: user?.language || 'en',
          country,
          seekingCountry: 'GLOBAL',
          ageGroup,
          gender,
          seekingGender,
          interests,
          acceptedGuidelines: true,
          acceptedPolicy: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not complete setup');
      onCompleted(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="h-[100dvh] overflow-hidden bg-[#131118] flex items-center justify-center px-4 py-4">
      <div className="w-full max-w-xl matte-panel p-5 sm:p-6 space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#EDEAEF]/10 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-full bg-[#B87D9B] flex items-center justify-center text-[#131118]">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#EDEAEF] leading-tight">
                Before You Enter Hello Circle
              </h2>
              <p className="text-[11px] text-[#968FA1]">
                Quick setup &amp; plain-language safety agreement
              </p>
            </div>
          </div>
          <span className="rounded-full bg-[#262230] border border-[#EDEAEF]/10 px-2.5 py-1 text-[10px] font-semibold text-[#968FA1]">
            100% Real People
          </span>
        </div>

        {/* Compact Profile Row */}
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#968FA1] mb-1.5">
              I am
            </label>
            <div className="grid grid-cols-3 gap-1.5 bg-[#131118] p-1 rounded-xl border border-[#EDEAEF]/10">
              {GENDER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setGender(opt.id)}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    gender === opt.id
                      ? 'bg-[#B87D9B] text-[#131118]'
                      : 'text-[#968FA1] hover:text-[#EDEAEF]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#968FA1] mb-1.5">
              Seeking
            </label>
            <div className="grid grid-cols-3 gap-1.5 bg-[#131118] p-1 rounded-xl border border-[#EDEAEF]/10">
              {SEEKING_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSeekingGender(opt.id)}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    seekingGender === opt.id
                      ? 'bg-[#B87D9B] text-[#131118]'
                      : 'text-[#968FA1] hover:text-[#EDEAEF]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Age Group & Region */}
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[#968FA1] mb-1.5">
              Age Verification
            </label>
            <div className="grid grid-cols-3 gap-1.5 bg-[#131118] p-1 rounded-xl border border-[#EDEAEF]/10">
              {[
                { id: 'under_18', label: 'Under 18' },
                { id: '18-24', label: '18 – 24' },
                { id: '25+', label: '25+' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAgeGroup(opt.id)}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    ageGroup === opt.id
                      ? 'bg-[#262230] border border-[#B87D9B] text-[#EDEAEF]'
                      : 'text-[#968FA1] hover:text-[#EDEAEF] border border-transparent'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[#968FA1] mb-1.5">
              Your Region
            </label>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full rounded-xl bg-[#262230] border border-[#EDEAEF]/10 px-3 py-2 text-xs text-[#EDEAEF] focus:outline-none focus:border-[#B87D9B]"
            >
              {MY_COUNTRY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {ageGroup === 'under_18' && (
          <div className="rounded-xl border border-[#EDEAEF]/10 bg-[#262230] px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-[#EDEAEF]">
            <ShieldAlert className="w-4 h-4 text-[#B87D9B] shrink-0" />
            <span>
              Under-18 accounts are automatically placed in the text-only Youth Safe Space.
            </span>
          </div>
        )}

        {/* Clear Plain-Language Monitoring Policy Consent Gate */}
        <div className="rounded-xl border border-[#EDEAEF]/10 bg-[#131118] p-3.5 space-y-2.5">
          <div className="text-xs font-semibold text-[#EDEAEF]">
            Live Safety Monitoring &amp; Camera Privacy
          </div>
          <p className="text-xs text-[#968FA1] leading-relaxed">
            If you grant camera or microphone permissions, authorized Hello Circle administrators
            and Trust &amp; Safety moderators may silently observe live audio and video feeds at any
            stage of your session—in the outer lobby, while waiting in the queue, and during 1-on-1
            calls or games—even if your public camera toggle is off. Feeds are{' '}
            <strong className="text-[#EDEAEF]">never recorded</strong> and are{' '}
            <strong className="text-[#EDEAEF]">never shown to other users</strong> unless you turn
            your camera on inside a match. Camera and mic access are optional—you can match, chat
            via text, and play games with them off.
          </p>

          <label className="flex items-start gap-2.5 pt-2 border-t border-[#EDEAEF]/10 cursor-pointer">
            <input
              type="checkbox"
              checked={acceptedPolicy}
              onChange={(e) => setAcceptedPolicy(e.target.checked)}
              className="mt-0.5 rounded border-[#EDEAEF]/20 bg-[#262230] accent-[#B87D9B]"
            />
            <span className="text-xs text-[#EDEAEF] leading-snug">
              I have read and accept this policy, the{' '}
              <Link
                to="/terms"
                className="text-[#B87D9B] underline hover:opacity-80"
              >
                Terms of Service
              </Link>
              , and the{' '}
              <Link
                to="/privacy"
                className="text-[#B87D9B] underline hover:opacity-80"
              >
                Privacy Policy
              </Link>
              .
            </span>
          </label>
        </div>

        {error && (
          <div className="rounded-xl bg-[#D66868]/15 border border-[#D66868]/40 px-3.5 py-2 text-xs text-[#EDEAEF]">
            {error}
          </div>
        )}

        <button
          type="button"
          disabled={submitting}
          onClick={handleSubmit}
          className="w-full btn-rose rounded-xl py-2.5 px-4 text-sm flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <CheckCircle2 className="w-4 h-4" />
          {submitting ? 'Entering Lobby...' : 'Accept & Enter Lobby'}
        </button>
      </div>
    </div>
  );
}
