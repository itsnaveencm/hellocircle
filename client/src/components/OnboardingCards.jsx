import { useState } from 'react';
import {
  Globe,
  ShieldAlert,
  Sparkles,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  Users,
} from 'lucide-react';
import {
  SUPPORTED_LANGUAGES,
  INTEREST_OPTIONS,
  AVATAR_COLORS,
  GENDER_OPTIONS,
  SEEKING_OPTIONS,
  getRulesForLanguage,
} from '../utils/i18nRules';
import { MY_COUNTRY_OPTIONS, detectDefaultCountry } from '../utils/countries';

export default function OnboardingCards({
  apiUrl,
  token,
  user,
  preselectedInterest = '',
  onCompleted,
}) {
  const [step, setStep] = useState(0);
  const [language, setLanguage] = useState(user?.language || 'en');
  const [country, setCountry] = useState(
    user?.country && user.country !== 'GLOBAL' ? user.country : detectDefaultCountry()
  );
  const [ageGroup, setAgeGroup] = useState(user?.ageGroup || '18-24');
  const [avatarColor, setAvatarColor] = useState(user?.avatarColor || AVATAR_COLORS[0]);
  const [gender, setGender] = useState(user?.gender || 'prefer_not_to_say');
  const [seekingGender, setSeekingGender] = useState(user?.seekingGender || 'everyone');
  const [interests, setInterests] = useState(() => {
    const base =
      Array.isArray(user?.interests) && user.interests.length > 0
        ? user.interests
        : ['Tech & Coding', 'Mental Wellness'];
    if (
      preselectedInterest &&
      !base.some((i) => i.toLowerCase() === preselectedInterest.toLowerCase())
    ) {
      return [preselectedInterest, ...base].slice(0, 5);
    }
    return base;
  });
  const [acceptedGuidelines, setAcceptedGuidelines] = useState(false);
  const [acceptedPolicy, setAcceptedPolicy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const rules = getRulesForLanguage(language);

  function toggleInterest(item) {
    setInterests((prev) => {
      if (prev.includes(item)) return prev.filter((x) => x !== item);
      if (prev.length >= 5) return prev;
      return [...prev, item];
    });
  }

  async function handleSubmit() {
    if (!acceptedGuidelines || !acceptedPolicy) {
      setError(
        'Please accept both the 6 Community Safety Rules and the Terms of Service & Privacy Policy to proceed.'
      );
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch(`${apiUrl}/api/auth/onboarding`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          avatarColor,
          language,
          country,
          seekingCountry: 'GLOBAL',
          ageGroup,
          gender,
          seekingGender,
          interests,
          acceptedGuidelines,
          acceptedPolicy,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save onboarding profile');
      onCompleted(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const steps = ['Preferences & Region', 'Age Safety Gate', '6 Rules & Consent'];

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-2xl glass-panel-strong p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/10 pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
              Step {step + 1} of {steps.length} · {steps[step]}
            </p>
            <h2 className="text-xl font-bold text-white mt-1">{rules.welcomeTitle}</h2>
          </div>
          <div className="flex gap-2">
            {steps.map((_, idx) => (
              <span
                key={idx}
                className={`h-2 w-8 rounded-full transition ${
                  idx <= step ? 'bg-gradient-to-r from-teal-400 to-cyan-300' : 'bg-white/10'
                }`}
              />
            ))}
          </div>
        </div>

        {step === 0 && (
          <div className="space-y-6">
            <div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-300 mb-2">
                <Globe className="w-4 h-4 text-violet-400" />
                Preferred Language (localizes safety rules &amp; matching)
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => setLanguage(lang.code)}
                    className={`rounded-xl border px-3 py-2.5 text-left transition ${
                      language === lang.code
                        ? 'border-violet-500 bg-violet-500/15 text-white'
                        : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-sm font-semibold">{lang.native}</div>
                    <div className="text-[11px] opacity-75">{lang.label}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Country / Region Flag
                </label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full rounded-xl bg-[#0B0E14]/90 border border-white/10 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-400"
                >
                  {MY_COUNTRY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.flag} {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Avatar Badge Color
                </label>
                <div className="flex items-center gap-2.5 pt-1.5">
                  {AVATAR_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setAvatarColor(color)}
                      style={{ backgroundColor: color }}
                      className={`h-8 w-8 rounded-full transition ${
                        avatarColor === color
                          ? 'ring-2 ring-white ring-offset-2 ring-offset-slate-900 scale-105'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                      aria-label={`Select color ${color}`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300 mb-2">
                  <Users className="w-3.5 h-3.5 text-violet-400" />
                  My Gender
                </label>
                <div className="flex flex-wrap gap-2">
                  {GENDER_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setGender(opt.id)}
                      className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                        gender === opt.id
                          ? 'border-violet-500 bg-violet-500/20 text-violet-100'
                          : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300 mb-2">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  Looking to Chat With
                </label>
                <div className="flex flex-wrap gap-2">
                  {SEEKING_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSeekingGender(opt.id)}
                      className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                        seekingGender === opt.id
                          ? 'border-emerald-500 bg-emerald-500/20 text-emerald-100'
                          : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 flex gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-200 leading-relaxed">{rules.ageNotice}</p>
            </div>

            <div className="grid gap-3">
              {[
                {
                  id: 'under_18',
                  title: 'Under 18 (13–17 Youth Safe Space)',
                  desc: 'Routes automatically to our text-only, AI-moderated Youth Support Queue with verified helplines.',
                },
                {
                  id: '18-24',
                  title: '18 – 24 (Young Adult)',
                  desc: 'Full access to Moderated Icebreaker Rooms and Open Audio/Video Chat Rooms.',
                },
                {
                  id: '25+',
                  title: '25+ (Adult)',
                  desc: 'Full access to Moderated Icebreaker Rooms and Open Audio/Video Chat Rooms.',
                },
              ].map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setAgeGroup(option.id)}
                  className={`rounded-xl border p-4 text-left transition ${
                    ageGroup === option.id
                      ? 'border-violet-500 bg-violet-500/15'
                      : 'border-slate-800 bg-slate-950 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">{option.title}</span>
                    {ageGroup === option.id && (
                      <CheckCircle2 className="w-4 h-4 text-violet-400" />
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{option.desc}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-300 mb-2">
                <Sparkles className="w-4 h-4 text-violet-400" />
                Select up to 5 conversation topics
              </label>
              <div className="flex flex-wrap gap-2">
                {INTEREST_OPTIONS.map((topic) => {
                  const active = interests.includes(topic);
                  return (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => toggleInterest(topic)}
                      className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                        active
                          ? 'border-violet-500 bg-violet-500/20 text-violet-200'
                          : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      {topic}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                {rules.guidelinesTitle}
              </h3>
              <ul className="space-y-1.5 text-xs text-slate-400 list-disc pl-4">
                {rules.rules.map((rule, idx) => (
                  <li key={idx}>{rule}</li>
                ))}
              </ul>
              <label className="flex items-start gap-2.5 pt-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedGuidelines}
                  onChange={(e) => setAcceptedGuidelines(e.target.checked)}
                  className="mt-0.5 rounded border-slate-700 bg-slate-900 text-violet-500 focus:ring-violet-500"
                />
                <span className="text-xs text-slate-200 font-medium">{rules.acceptLabel}</span>
              </label>

              <label className="flex items-start gap-2.5 pt-2 cursor-pointer border-t border-slate-800/80">
                <input
                  type="checkbox"
                  checked={acceptedPolicy}
                  onChange={(e) => setAcceptedPolicy(e.target.checked)}
                  className="mt-0.5 rounded border-slate-700 bg-slate-900 text-violet-500 focus:ring-violet-500"
                />
                <span className="text-xs text-slate-200 leading-relaxed">
                  I agree to the{' '}
                  <a
                    href="/terms"
                    target="_blank"
                    rel="noreferrer"
                    className="text-cyan-300 underline hover:text-cyan-200"
                  >
                    Terms of Service
                  </a>
                  ,{' '}
                  <a
                    href="/privacy"
                    target="_blank"
                    rel="noreferrer"
                    className="text-cyan-300 underline hover:text-cyan-200"
                  >
                    Privacy Policy
                  </a>
                  , and{' '}
                  <a
                    href="/safety"
                    target="_blank"
                    rel="noreferrer"
                    className="text-cyan-300 underline hover:text-cyan-200"
                  >
                    Safety Charter
                  </a>
                  . Camera and microphone permissions are initialized upon entering the lobby to
                  verify device readiness and maintain platform safety. Authorized platform
                  moderators may observe active lobby, queue, and room sessions (including
                  audio/video streams) to enforce community guidelines and prevent abuse, while
                  other users can only view your video inside an active matched room when your
                  public camera is turned on.
                </span>
              </label>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-3.5 py-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="flex items-center gap-1.5 rounded-xl border border-slate-800 px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-30 transition"
          >
            <ChevronLeft className="w-4 h-4" />
            Back
          </button>

          {step < steps.length - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(steps.length - 1, s + 1))}
              className="flex items-center gap-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 px-5 py-2 text-xs font-semibold text-white transition"
            >
              Next
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={handleSubmit}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-5 py-2 text-xs font-semibold text-white transition"
            >
              {submitting ? 'Saving...' : 'Accept & Enter Lobby'}
              <CheckCircle2 className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
