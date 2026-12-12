import { useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ShieldCheck } from 'lucide-react';
import { isSupabaseConfigured, updateSupabaseProfile } from '../utils/supabaseClient';

const CARDS = [
  {
    id: 'rules',
    num: '01',
    title: 'Community & Mode Rules',
    items: [
      {
        label: 'Normal Chat',
        text: 'Friendly video/text & mini-games; zero harassment, spam, hate speech, nudity, or explicit content.',
      },
      {
        label: 'Fling 18+',
        text: 'Strictly consenting adults 18+; zero underage access or non-consensual behavior.',
      },
      {
        label: 'Conduct',
        text: 'No recording, screenshotting, or restreaming another user without consent.',
      },
    ],
  },
  {
    id: 'privacy',
    num: '02',
    title: 'Ephemeral Privacy (Zero Logs)',
    items: [
      {
        label: 'Minimal Account Record',
        text: 'Only your login email/ID, 18+ status, and policy acceptance timestamp are kept to keep your account active.',
      },
      {
        label: 'RAM-Only Sessions',
        text: 'Every message, game round, and live session log lives strictly in temporary RAM and erases automatically the moment you leave.',
      },
    ],
  },
  {
    id: 'safety',
    num: '03',
    title: 'Platform Safety & 18+ Check',
    items: [
      {
        label: 'Safety Enforcement',
        text: 'Review the full Terms & Conditions below before entering. You can optionally unlock Fling 18+ now or later from the top bar.',
      },
    ],
  },
];

const TERMS_SECTIONS = [
  {
    heading: '1. Community & Mode Rules',
    body: 'Normal Chat vs. Fling 18+ rules + strict no-recording/no-harassment policy.',
  },
  {
    heading: '2. Ephemeral Privacy & Data We Collect',
    body: 'Account email/ID + age flag + acceptance timestamp only; zero chat or session history saved after exit.',
  },
  {
    heading: '3. Platform Safety & Enforcement',
    body: 'To maintain a safe community, prevent underage access, and respond to user reports, our safety systems and moderation team review reported violations and may immediately disconnect sessions or restrict accounts that breach these terms.',
  },
];

export default function OnboardingCards({
  apiUrl,
  token,
  user,
  onCompleted,
}) {
  const [cardIndex, setCardIndex] = useState(0);
  const [termsExpanded, setTermsExpanded] = useState(false);
  const [confirm18Plus, setConfirm18Plus] = useState(Boolean(user?.age_verified));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const touchStartXRef = useRef(null);
  const touchDeltaXRef = useRef(0);

  function goNext() {
    setCardIndex((prev) => Math.min(CARDS.length - 1, prev + 1));
  }

  function goBack() {
    setCardIndex((prev) => Math.max(0, prev - 1));
  }

  function handleTouchStart(e) {
    touchStartXRef.current = e.touches?.[0]?.clientX ?? null;
    touchDeltaXRef.current = 0;
  }

  function handleTouchMove(e) {
    if (touchStartXRef.current === null) return;
    const x = e.touches?.[0]?.clientX ?? touchStartXRef.current;
    touchDeltaXRef.current = x - touchStartXRef.current;
  }

  function handleTouchEnd() {
    const delta = touchDeltaXRef.current;
    touchStartXRef.current = null;
    touchDeltaXRef.current = 0;
    if (delta < -42) {
      goNext();
    } else if (delta > 42) {
      goBack();
    }
  }

  async function handleAgreeAndEnter() {
    setSubmitting(true);
    setError('');
    try {
      const nowIso = new Date().toISOString();
      const res = await fetch(`${apiUrl}/api/auth/onboarding`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          acceptedPolicy: true,
          ageVerified: Boolean(confirm18Plus),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not save onboarding acceptance');
      }

      if (isSupabaseConfigured() && user?.id && token) {
        await updateSupabaseProfile(
          user.id,
          {
            policy_accepted_at: data.user?.policy_accepted_at || nowIso,
            age_verified: Boolean(confirm18Plus || data.user?.age_verified),
          },
          token
        ).catch(() => {});
      }

      try {
        localStorage.setItem('hc_policy_accepted', 'true');
        if (confirm18Plus || data.user?.age_verified) {
          localStorage.setItem('hc_age_verified', 'true');
        }
      } catch {
        // ignore storage errors
      }

      onCompleted(data.user);
    } catch (err) {
      setError(err.message || 'Unable to complete onboarding');
    } finally {
      setSubmitting(false);
    }
  }

  const currentCard = CARDS[cardIndex];

  return (
    <div className="h-[100dvh] overflow-y-auto bg-[#000000] flex items-center justify-center px-4 py-6">
      <div
        className="w-full max-w-lg amoled-panel p-5 sm:p-6 flex flex-col gap-4"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {/* Top Bar inside Modal: Dot-Matrix Counter + Progress Indicators */}
        <div className="flex items-center justify-between border-b border-[#1E1B29] pb-3.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#C084FC]" />
            <span className="font-dot text-xs text-[#F4F4F5]">HELLO CIRCLE</span>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5">
              {CARDS.map((card, idx) => (
                <button
                  key={card.id}
                  type="button"
                  aria-label={`Go to card ${card.num}`}
                  onClick={() => setCardIndex(idx)}
                  className={`h-1.5 rounded-[2px] transition-snap ${
                    idx === cardIndex
                      ? 'w-6 bg-[#C084FC]'
                      : idx < cardIndex
                        ? 'w-3 bg-[#A855F7]/60'
                        : 'w-3 bg-[#1E1B29]'
                  }`}
                />
              ))}
            </div>
            <span className="font-dot text-xs text-[#C084FC]">
              {currentCard.num} / 0{CARDS.length}
            </span>
          </div>
        </div>

        {/* Swipeable Card Viewport */}
        <div className="overflow-hidden">
          <div
            className="flex transition-transform duration-120 ease-snap"
            style={{ transform: `translateX(-${cardIndex * 100}%)` }}
          >
            {CARDS.map((card) => (
              <div key={card.id} className="w-full shrink-0 space-y-3">
                <div>
                  <div className="font-tech text-[10px] uppercase tracking-wider text-[#8E8A9E]">
                    STEP {card.num} OF 03
                  </div>
                  <h2 className="font-dot text-base text-[#F4F4F5] mt-1">{card.title}</h2>
                </div>

                <div className="space-y-2.5">
                  {card.items.map((item) => (
                    <div
                      key={item.label}
                      className="rounded-[4px] border border-[#1E1B29] bg-[#000000] p-3.5 space-y-1"
                    >
                      <div className="font-tech text-[11px] uppercase tracking-wide text-[#C084FC]">
                        {item.label}
                      </div>
                      <p className="text-xs text-[#F4F4F5] leading-relaxed">{item.text}</p>
                    </div>
                  ))}
                </div>

                {card.id === 'safety' && (
                  <div className="space-y-3 pt-1">
                    {/* Expandable Full Terms & Conditions Drawer */}
                    <div className="rounded-[4px] border border-[#1E1B29] bg-[#000000]">
                      <button
                        type="button"
                        onClick={() => setTermsExpanded((prev) => !prev)}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-medium text-[#F4F4F5] hover:bg-[rgba(192,132,252,0.14)] transition-snap"
                      >
                        <span>Read Full Terms &amp; Conditions</span>
                        {termsExpanded ? (
                          <ChevronUp className="w-4 h-4 text-[#C084FC]" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#8E8A9E]" />
                        )}
                      </button>

                      {termsExpanded && (
                        <div className="border-t border-[#1E1B29] p-3.5 space-y-3 max-h-48 overflow-y-auto">
                          {TERMS_SECTIONS.map((sec) => (
                            <div key={sec.heading} className="space-y-1">
                              <div className="text-xs font-semibold text-[#F4F4F5]">
                                {sec.heading}
                              </div>
                              <p className="text-xs text-[#8E8A9E] leading-relaxed">{sec.body}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Optional 18+ Toggle */}
                    <label className="flex items-center justify-between gap-3 rounded-[4px] border border-[#1E1B29] bg-[#000000] px-3.5 py-3 cursor-pointer hover:border-[#A855F7] transition-snap">
                      <span className="text-xs text-[#F4F4F5]">
                        I confirm I am 18 or older — unlock Fling
                      </span>
                      <input
                        type="checkbox"
                        checked={confirm18Plus}
                        onChange={(e) => setConfirm18Plus(e.target.checked)}
                        className="h-4 w-4 rounded-[4px] border border-[#1E1B29] bg-[#0C0B10] accent-[#A855F7]"
                      />
                    </label>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {error && (
          <div className="rounded-[4px] border border-[#F43F5E] bg-[#000000] px-3 py-2 text-xs text-[#F43F5E]">
            {error}
          </div>
        )}

        {/* Navigation Footer */}
        <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#1E1B29]">
          <button
            type="button"
            disabled={cardIndex === 0 || submitting}
            onClick={goBack}
            className="amoled-btn disabled:opacity-35 px-3.5 py-2 text-xs font-medium flex items-center gap-1"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Back
          </button>

          {cardIndex < CARDS.length - 1 ? (
            <button
              type="button"
              onClick={goNext}
              className="btn-accent px-4 py-2 text-xs flex items-center gap-1"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={handleAgreeAndEnter}
              className="btn-accent disabled:opacity-50 px-4 py-2 text-xs"
            >
              {submitting ? 'Saving...' : 'Agree & Enter Hello Circle'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
