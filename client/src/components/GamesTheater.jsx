import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Flame,
  Heart,
  HeartOff,
  RotateCcw,
  Send,
  SkipForward,
  Sparkles,
  Timer,
  Users,
  Zap,
} from 'lucide-react';
import { playCardFlipSound } from '../utils/soundEffects';

export const GAME_CATALOG = [
  {
    id: 'truth_or_dare',
    title: 'Truth or Dare',
    subtitle: 'Mutual choice lock-in, timed Truth cards, or partner-written custom Dares',
    tag: 'CUSTOM DARES',
  },
  {
    id: 'would_you_rather',
    title: 'Would You Rather',
    subtitle: 'Secret A/B picks, simultaneous flip reveal & clash follow-up card',
    tag: 'MATCH / CLASH',
  },
  {
    id: 'never_have_i_ever',
    title: 'Never Have I Ever',
    subtitle: '3-heart tracker, quick confessions & 0-heart custom mini-dare',
    tag: '3 HEARTS',
  },
  {
    id: 'kiss_marry_skip',
    title: 'Kiss, Marry, Skip',
    subtitle: 'Draw 3 archetypes or deal 3 custom scenarios, then flip together',
    tag: '3 SLOTS',
  },
  {
    id: 'hot_seat',
    title: 'Hot Seat',
    subtitle: '3 rapid-fire 10s questions, timeout penalty card & seat swap',
    tag: '10S BLITZ',
  },
];

export function getGameTitle(gameId) {
  return GAME_CATALOG.find((g) => g.id === gameId)?.title || 'Flashcard Arena';
}

function FlipShell({ flipKey, children, borderTone = 'border-[#1E1B29]' }) {
  const [flipping, setFlipping] = useState(false);
  const prevKeyRef = useRef(flipKey);

  useEffect(() => {
    if (prevKeyRef.current !== flipKey) {
      prevKeyRef.current = flipKey;
      setFlipping(true);
      playCardFlipSound(true);
      const t = setTimeout(() => setFlipping(false), 150);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [flipKey]);

  return (
    <div className="w-full max-w-lg perspective-1000">
      <div
        className={`w-full bg-[#0C0B10] border ${borderTone} rounded-[6px] p-4 sm:p-5 transition-transform duration-150 [transition-timing-function:cubic-bezier(0.2,0,0,1)] preserve-3d ${
          flipping ? '[transform:rotateY(90deg)_scale(0.98)]' : '[transform:rotateY(0deg)_scale(1)]'
        }`}
      >
        {children}
      </div>
    </div>
  );
}

function StatusChip({ label, active = false, tone = 'default' }) {
  const toneCls =
    tone === 'emerald'
      ? 'border-[#34D399]/50 bg-[#34D399]/10 text-[#34D399]'
      : tone === 'rose'
        ? 'border-[#F43F5E]/50 bg-[#F43F5E]/10 text-[#F43F5E]'
        : active
          ? 'border-[#C084FC] bg-[#C084FC]/15 text-[#D8B4FE]'
          : 'border-[#1E1B29] bg-[#000000] text-[#8E8A9E]';
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider ${toneCls}`}>
      {label}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* 1. TRUTH OR DARE                                                           */
/* -------------------------------------------------------------------------- */
function TruthOrDareBoard({ game, onAction }) {
  const [customDare, setCustomDare] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(25);
  const timeoutSentRef = useRef('');

  const mySid = game.mySocketId;
  const partnerSid = game.partnerSocketId;
  const isChooser = game.chooserSocketId === mySid;
  const isWriter = game.writerSocketId === mySid;
  const myChoice = game.myChoice ?? game.choices?.[mySid] ?? null;
  const partnerChoiceLocked = Boolean(
    game.partnerLocked || (partnerSid && game.choices?.[partnerSid])
  );

  useEffect(() => {
    setCustomDare('');
  }, [game.round, game.phase]);

  useEffect(() => {
    if (!game.deadline || (game.phase !== 'truth_card' && game.phase !== 'custom_dare' && game.phase !== 'fallback_dare')) {
      setSecondsLeft(25);
      return undefined;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((game.deadline - Date.now()) / 1000));
      setSecondsLeft(rem);
      const token = `${game.round}:${game.phase}:${game.deadline}`;
      if (rem === 0 && isChooser && game.phase === 'truth_card' && timeoutSentRef.current !== token) {
        timeoutSentRef.current = token;
        onAction('timeout');
      }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [game.deadline, game.phase, game.round, isChooser, onAction]);

  const handleSendDare = (e) => {
    e.preventDefault();
    const trimmed = customDare.trim();
    if (!trimmed) return;
    onAction('submit_dare', { text: trimmed });
    setCustomDare('');
  };

  return (
    <div className="h-full flex flex-col items-center justify-center gap-3 p-3 sm:p-4 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <StatusChip label={`ROUND ${String(game.round || 1).padStart(2, '0')}`} active />
        <StatusChip
          label={isChooser ? 'YOUR TURN (CHOOSER)' : 'PARTNER TURN'}
          tone={isChooser ? 'emerald' : 'default'}
        />
        {(game.phase === 'truth_card' || game.phase === 'fallback_dare' || game.phase === 'custom_dare') && game.deadline && (
          <StatusChip label={`${secondsLeft}S`} tone={secondsLeft <= 5 ? 'rose' : 'default'} />
        )}
      </div>

      <FlipShell
        flipKey={`${game.round}:${game.phase}`}
        borderTone={game.phase === 'fallback_dare' ? 'border-[#F43F5E]/60' : 'border-[#1E1B29]'}
      >
        {game.phase === 'choose' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#1E1B29] pb-2.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#C084FC]">
                STEP 01 · LOCK IN CHOICE
              </span>
              <span className="text-[11px] font-mono text-[#8E8A9E]">
                {partnerChoiceLocked ? 'Partner Locked' : 'Partner Choosing'}
              </span>
            </div>

            <p className="text-sm text-[#F4F4F5] leading-relaxed">
              {isChooser
                ? 'Both players lock in TRUTH or DARE. Your pick breaks ties if you split.'
                : 'Lock in TRUTH or DARE with your partner. If they pick Dare, you write it.'}
            </p>

            <div className="grid grid-cols-2 gap-2.5">
              {['truth', 'dare'].map((opt) => {
                const selected = myChoice === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={Boolean(myChoice)}
                    onClick={() => onAction('choose', { choice: opt })}
                    className={`rounded-[4px] border py-3.5 px-3 text-xs font-mono font-bold uppercase tracking-wider transition-all duration-[120ms] active:translate-y-px disabled:opacity-60 ${
                      selected
                        ? 'bg-[#C084FC] border-[#C084FC] text-[#000000]'
                        : 'bg-[#000000] border-[#1E1B29] text-[#F4F4F5] hover:border-[#C084FC]'
                    }`}
                  >
                    {opt === 'truth' ? 'TRUTH' : 'DARE'}
                  </button>
                );
              })}
            </div>

            {myChoice && (
              <div className="text-center text-xs font-mono text-[#8E8A9E]">
                Locked <span className="text-[#C084FC] uppercase">{myChoice}</span> — waiting for partner...
              </div>
            )}
          </div>
        )}

        {game.phase === 'truth_card' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#1E1B29] pb-2.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#C084FC]">
                STEP 02A · TRUTH CARD
              </span>
              <span className="text-[11px] font-mono text-[#8E8A9E] flex items-center gap-1">
                <Timer className="w-3.5 h-3.5 text-[#C084FC]" />
                {secondsLeft}s
              </span>
            </div>

            <p className="text-base font-medium text-[#F4F4F5] leading-relaxed py-2">
              {game.cardText}
            </p>

            {isChooser ? (
              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#1E1B29]">
                <button
                  type="button"
                  onClick={() => onAction('skip')}
                  className="rounded-[4px] border border-[#F43F5E]/60 bg-[#000000] hover:bg-[#F43F5E]/15 py-2.5 px-3 text-xs font-mono font-bold text-[#F43F5E] flex items-center justify-center gap-1.5 active:translate-y-px transition-all duration-[120ms]"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  Skip / Refuse
                </button>
                <button
                  type="button"
                  onClick={() => onAction('complete')}
                  className="rounded-[4px] bg-[#C084FC] hover:bg-[#D8B4FE] py-2.5 px-3 text-xs font-mono font-bold text-[#000000] flex items-center justify-center gap-1.5 active:translate-y-px transition-all duration-[120ms]"
                >
                  <Check className="w-3.5 h-3.5" />
                  Answered
                </button>
              </div>
            ) : (
              <div className="text-xs text-[#8E8A9E] border-t border-[#1E1B29] pt-2.5">
                Listening to partner&apos;s answer. Refusing or timing out flips to a Dare card.
              </div>
            )}
          </div>
        )}

        {game.phase === 'fallback_dare' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#1E1B29] pb-2.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#F43F5E]">
                FALLBACK · LIGHT DARE
              </span>
              <StatusChip label="TRUTH SKIPPED" tone="rose" />
            </div>

            <p className="text-base font-medium text-[#F4F4F5] leading-relaxed py-2">
              {game.cardText}
            </p>

            {isChooser ? (
              <button
                type="button"
                onClick={() => onAction('complete')}
                className="w-full rounded-[4px] bg-[#C084FC] hover:bg-[#D8B4FE] py-2.5 text-xs font-mono font-bold text-[#000000] active:translate-y-px transition-all duration-[120ms]"
              >
                Mark Dare Complete
              </button>
            ) : (
              <div className="text-xs text-[#8E8A9E] border-t border-[#1E1B29] pt-2.5">
                Waiting for partner to complete the fallback dare...
              </div>
            )}
          </div>
        )}

        {game.phase === 'write_dare' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#1E1B29] pb-2.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#C084FC]">
                STEP 02B · CUSTOM DARE
              </span>
              <StatusChip label={isWriter ? 'WRITE DARE' : 'INCOMING'} active />
            </div>

            {isWriter ? (
              <form onSubmit={handleSendDare} className="space-y-3">
                <label className="block text-sm font-medium text-[#F4F4F5]">
                  Write a dare for your partner
                </label>
                <input
                  type="text"
                  value={customDare}
                  onChange={(e) => setCustomDare(e.target.value)}
                  maxLength={180}
                  placeholder="Type a fun dare to pop onto their screen..."
                  className="w-full rounded-[4px] bg-[#000000] border border-[#1E1B29] px-3 py-2.5 text-sm text-[#F4F4F5] placeholder:text-[#8E8A9E] focus:outline-none focus:border-[#C084FC]"
                />
                <button
                  type="submit"
                  disabled={!customDare.trim()}
                  className="w-full rounded-[4px] bg-[#C084FC] hover:bg-[#D8B4FE] disabled:opacity-40 py-2.5 text-xs font-mono font-bold text-[#000000] flex items-center justify-center gap-1.5 active:translate-y-px transition-all duration-[120ms]"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send Dare
                </button>
              </form>
            ) : (
              <div className="py-4 text-center space-y-1.5">
                <div className="text-sm font-medium text-[#F4F4F5]">
                  Partner is writing a dare for you...
                </div>
                <p className="text-xs text-[#8E8A9E]">
                  It will flip onto your screen as soon as they hit Send Dare.
                </p>
              </div>
            )}
          </div>
        )}

        {game.phase === 'custom_dare' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#1E1B29] pb-2.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#C084FC]">
                CUSTOM PARTNER DARE
              </span>
              <StatusChip label={isChooser ? 'FOR YOU' : 'SENT'} active />
            </div>

            <p className="text-base font-medium text-[#F4F4F5] leading-relaxed py-2">
              {game.customDareText || game.cardText}
            </p>

            {isChooser ? (
              <button
                type="button"
                onClick={() => onAction('complete')}
                className="w-full rounded-[4px] bg-[#34D399] hover:opacity-90 py-2.5 text-xs font-mono font-bold text-[#000000] flex items-center justify-center gap-1.5 active:translate-y-px transition-all duration-[120ms]"
              >
                <Check className="w-3.5 h-3.5" />
                Dare Completed
              </button>
            ) : (
              <div className="text-xs text-[#8E8A9E] border-t border-[#1E1B29] pt-2.5">
                Dare delivered to partner&apos;s screen.
              </div>
            )}
          </div>
        )}

        {game.phase === 'resolved' && (
          <div className="space-y-4 text-center">
            <div className="flex items-center justify-between border-b border-[#1E1B29] pb-2.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#34D399]">
                ROUND COMPLETE
              </span>
              <StatusChip label="RESOLVED" tone="emerald" />
            </div>

            <p className="text-sm text-[#F4F4F5] py-2">
              {game.customDareText || game.cardText || 'Turn resolved!'}
            </p>

            <button
              type="button"
              onClick={() => onAction('next_round')}
              className="w-full rounded-[4px] bg-[#C084FC] hover:bg-[#D8B4FE] py-2.5 text-xs font-mono font-bold text-[#000000] flex items-center justify-center gap-1.5 active:translate-y-px transition-all duration-[120ms]"
            >
              Swap Turns · Next Round
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </FlipShell>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. WOULD YOU RATHER                                                        */
/* -------------------------------------------------------------------------- */
function WouldYouRatherBoard({ game, onAction }) {
  const [followupInput, setFollowupInput] = useState('');
  const [answerInput, setAnswerInput] = useState('');

  const mySid = game.mySocketId;
  const partnerSid = game.partnerSocketId;
  const prompt = game.prompt || {};
  const rawMyPick = game.myPick ?? game.picks?.[mySid] ?? null;
  const myPick = typeof rawMyPick === 'string' ? rawMyPick : rawMyPick?.choice ?? null;
  const rawPartnerPick = game.picks?.[partnerSid] ?? null;
  const partnerPick = typeof rawPartnerPick === 'string' ? rawPartnerPick : rawPartnerPick?.choice ?? null;
  const isFollowUpOwner = game.followUpOwnerSocketId === mySid;

  useEffect(() => {
    setFollowupInput('');
    setAnswerInput('');
  }, [game.round, game.phase]);

  const handleSendFollowUp = (e) => {
    e.preventDefault();
    const trimmed = followupInput.trim();
    if (!trimmed) return;
    onAction('submit_followup', { text: trimmed });
    setFollowupInput('');
  };

  const handleSendAnswer = (e) => {
    e.preventDefault();
    const trimmed = answerInput.trim();
    if (!trimmed) return;
    onAction('submit_followup_answer', { text: trimmed });
    setAnswerInput('');
  };

  return (
    <div className="h-full flex flex-col items-center justify-center gap-3 p-3 sm:p-4 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <StatusChip label={`ROUND ${String(game.round || 1).padStart(2, '0')}`} active />
        <StatusChip
          label={`ALIGNMENT ${game.chemistryPct ?? 0}%`}
          tone={(game.chemistryPct ?? 0) >= 50 ? 'emerald' : 'default'}
        />
      </div>

      <FlipShell
        flipKey={`${game.round}:${game.phase}`}
        borderTone={
          game.phase === 'reveal'
            ? game.matched
              ? 'border-[#34D399]/60'
              : 'border-[#F43F5E]/60'
            : 'border-[#1E1B29]'
        }
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-[#1E1B29] pb-2.5">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#C084FC]">
              WOULD YOU RATHER
            </span>
            {game.phase !== 'pick' && (
              <StatusChip
                label={game.matched ? 'MATCH' : 'CLASH'}
                tone={game.matched ? 'emerald' : 'rose'}
              />
            )}
          </div>

          <p className="text-sm font-medium text-[#F4F4F5] leading-relaxed">
            {prompt.question}
          </p>

          <div className="grid grid-cols-2 gap-2.5">
            {['A', 'B'].map((opt) => {
              const label = opt === 'A' ? prompt.optionA : prompt.optionB;
              const iPicked = myPick === opt;
              const partnerPicked = game.phase !== 'pick' && partnerPick === opt;

              return (
                <button
                  key={opt}
                  type="button"
                  disabled={game.phase !== 'pick' || Boolean(myPick)}
                  onClick={() => onAction('pick', { choice: opt })}
                  className={`text-left rounded-[4px] border p-3 min-h-[104px] flex flex-col justify-between transition-all duration-[120ms] active:translate-y-px ${
                    iPicked
                      ? 'bg-[#C084FC]/15 border-[#C084FC] text-[#F4F4F5]'
                      : 'bg-[#000000] border-[#1E1B29] text-[#F4F4F5] hover:border-[#C084FC]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase text-[#8E8A9E]">OPTION {opt}</span>
                    {iPicked && <Check className="w-3.5 h-3.5 text-[#C084FC]" />}
                  </div>
                  <p className="text-xs font-medium leading-snug my-1.5">{label}</p>
                  <div className="text-[10px] font-mono min-h-[14px]">
                    {game.phase !== 'pick' ? (
                      <span className={partnerPicked && iPicked ? 'text-[#34D399]' : 'text-[#8E8A9E]'}>
                        {[iPicked ? 'You' : null, partnerPicked ? 'Partner' : null].filter(Boolean).join(' · ') || '—'}
                      </span>
                    ) : null}
                  </div>
                </button>
              );
            })}
          </div>

          {game.phase === 'pick' && !myPick && (
            <button
              type="button"
              onClick={() => onAction('pick', { choice: 'skip' })}
              className="w-full rounded-[4px] border border-[#1E1B29] bg-[#000000] hover:border-[#F43F5E] py-2 text-[11px] font-mono text-[#8E8A9E] hover:text-[#F43F5E] transition-colors duration-[120ms]"
            >
              Skip This Card (Unlocks Follow-Up)
            </button>
          )}

          {game.phase === 'pick' && myPick && (
            <div className="text-center text-xs font-mono text-[#8E8A9E]">
              Locked {myPick === 'skip' ? 'SKIP' : `OPTION ${myPick}`} — waiting for partner...
            </div>
          )}

          {game.phase === 'reveal' && (
            <div className="space-y-3 pt-2 border-t border-[#1E1B29]">
              {game.followUpUnlocked ? (
                isFollowUpOwner ? (
                  <form onSubmit={handleSendFollowUp} className="space-y-2">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[#F43F5E]">
                      CLASH UNLOCKED · ASK A 1-LINE FOLLOW-UP
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={followupInput}
                        onChange={(e) => setFollowupInput(e.target.value)}
                        maxLength={140}
                        placeholder="Why did you pick that?"
                        className="flex-1 min-w-0 rounded-[4px] bg-[#000000] border border-[#1E1B29] px-3 py-2 text-xs text-[#F4F4F5] placeholder:text-[#8E8A9E] focus:outline-none focus:border-[#C084FC]"
                      />
                      <button
                        type="submit"
                        disabled={!followupInput.trim()}
                        className="rounded-[4px] bg-[#C084FC] hover:bg-[#D8B4FE] disabled:opacity-40 px-3 py-2 text-xs font-mono font-bold text-[#000000] shrink-0"
                      >
                        Ask
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="text-xs font-mono text-[#8E8A9E]">
                    Clash! Partner unlocked a 1-line follow-up question for you...
                  </div>
                )
              ) : null}

              <button
                type="button"
                onClick={() => onAction('next_round')}
                className="w-full rounded-[4px] bg-[#C084FC] hover:bg-[#D8B4FE] py-2.5 text-xs font-mono font-bold text-[#000000] flex items-center justify-center gap-1.5 active:translate-y-px transition-all duration-[120ms]"
              >
                Next Dilemma
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {game.phase === 'followup' && (
            <div className="space-y-3 pt-2 border-t border-[#1E1B29]">
              <div className="rounded-[4px] bg-[#000000] border border-[#C084FC]/50 p-3 space-y-1">
                <div className="text-[10px] font-mono uppercase text-[#C084FC]">FOLLOW-UP QUESTION</div>
                <p className="text-sm text-[#F4F4F5]">{game.followUpQuestion}</p>
              </div>
              {!isFollowUpOwner ? (
                <form onSubmit={handleSendAnswer} className="flex gap-2">
                  <input
                    type="text"
                    value={answerInput}
                    onChange={(e) => setAnswerInput(e.target.value)}
                    maxLength={160}
                    placeholder="Type your 1-line answer..."
                    className="flex-1 min-w-0 rounded-[4px] bg-[#000000] border border-[#1E1B29] px-3 py-2 text-xs text-[#F4F4F5] placeholder:text-[#8E8A9E] focus:outline-none focus:border-[#C084FC]"
                  />
                  <button
                    type="submit"
                    disabled={!answerInput.trim()}
                    className="rounded-[4px] bg-[#C084FC] hover:bg-[#D8B4FE] disabled:opacity-40 px-3 py-2 text-xs font-mono font-bold text-[#000000] shrink-0"
                  >
                    Reply
                  </button>
                </form>
              ) : (
                <div className="text-xs font-mono text-[#8E8A9E]">Waiting for partner&apos;s reply...</div>
              )}
            </div>
          )}

          {game.phase === 'followup_answered' && (
            <div className="space-y-3 pt-2 border-t border-[#1E1B29]">
              <div className="rounded-[4px] bg-[#000000] border border-[#1E1B29] p-3 space-y-1.5">
                <div className="text-[10px] font-mono uppercase text-[#C084FC]">{game.followUpQuestion}</div>
                <p className="text-sm text-[#F4F4F5]">&ldquo;{game.followUpAnswer}&rdquo;</p>
              </div>
              <button
                type="button"
                onClick={() => onAction('next_round')}
                className="w-full rounded-[4px] bg-[#C084FC] hover:bg-[#D8B4FE] py-2.5 text-xs font-mono font-bold text-[#000000] flex items-center justify-center gap-1.5 active:translate-y-px transition-all duration-[120ms]"
              >
                Next Dilemma
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </FlipShell>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. NEVER HAVE I EVER                                                       */
/* -------------------------------------------------------------------------- */
function HeartMeter({ label, count }) {
  const safe = Math.max(0, Math.min(3, count ?? 3));
  return (
    <div className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#1E1B29] bg-[#000000] px-2.5 py-1">
      <span className="text-[10px] font-mono uppercase text-[#8E8A9E]">{label}</span>
      <div className="flex items-center gap-0.5">
        {[0, 1, 2].map((idx) =>
          idx < safe ? (
            <Heart key={idx} className="w-3 h-3 text-[#F43F5E] fill-[#F43F5E]" />
          ) : (
            <HeartOff key={idx} className="w-3 h-3 text-[#1E1B29]" />
          )
        )}
      </div>
    </div>
  );
}

function NeverHaveIEverBoard({ game, onAction }) {
  const [confession, setConfession] = useState('');
  const [miniDare, setMiniDare] = useState('');

  const mySid = game.mySocketId;
  const partnerSid = game.partnerSocketId;
  const myHearts = game.hearts?.[mySid] ?? 3;
  const partnerHearts = game.hearts?.[partnerSid] ?? 3;
  const rawMyVote = game.myVote ?? game.votes?.[mySid] ?? null;
  const myVote = typeof rawMyVote === 'string' ? rawMyVote : rawMyVote?.choice ?? null;
  const rawPartnerVote = game.votes?.[partnerSid] ?? null;
  const partnerVote = typeof rawPartnerVote === 'string' ? rawPartnerVote : rawPartnerVote?.choice ?? null;
  const myConfession = game.confessions?.[mySid] || null;
  const partnerConfession = game.confessions?.[partnerSid] || null;

  const needsMyConfession =
    game.revealed &&
    myVote === 'have' &&
    !myConfession &&
    (Boolean(game.confessionPromptFor?.[mySid]) ||
      game.confessionPromptFor === mySid ||
      (Array.isArray(game.confessionPromptFor) && game.confessionPromptFor.includes(mySid)) ||
      !game.confessionPromptFor);

  const isMiniDareWriter = game.miniDareWriterSocketId === mySid;

  useEffect(() => {
    setConfession('');
    setMiniDare('');
  }, [game.round, game.phase]);

  const handleSubmitConfession = (e) => {
    e.preventDefault();
    const trimmed = confession.trim();
    if (!trimmed) return;
    onAction('submit_confession', { text: trimmed });
    setConfession('');
  };

  const handleSubmitMiniDare = (e) => {
    e.preventDefault();
    const trimmed = miniDare.trim();
    if (!trimmed) return;
    onAction('submit_mini_dare', { text: trimmed });
    setMiniDare('');
  };

  return (
    <div className="h-full flex flex-col items-center justify-center gap-3 p-3 sm:p-4 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <StatusChip label={`ROUND ${String(game.round || 1).padStart(2, '0')}`} active />
        <HeartMeter label="YOU" count={myHearts} />
        <HeartMeter label="PARTNER" count={partnerHearts} />
      </div>

      <FlipShell
        flipKey={`${game.round}:${game.phase}:${game.revealed ? 'rev' : 'pick'}`}
        borderTone={game.phase !== 'statement' ? 'border-[#F43F5E]/60' : 'border-[#1E1B29]'}
      >
        {game.phase === 'statement' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#1E1B29] pb-2.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#C084FC]">
                NEVER HAVE I EVER
              </span>
              <span className="text-[10px] font-mono text-[#8E8A9E]">-1 HEART IF YES</span>
            </div>

            <p className="text-base font-medium text-[#F4F4F5] leading-relaxed">
              {game.prompt}
            </p>

            {!game.revealed ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={Boolean(myVote)}
                    onClick={() => onAction('vote', { choice: 'have' })}
                    className={`rounded-[4px] border py-3 text-xs font-mono font-bold transition-all duration-[120ms] active:translate-y-px ${
                      myVote === 'have'
                        ? 'bg-[#F43F5E] border-[#F43F5E] text-[#000000]'
                        : 'bg-[#000000] border-[#1E1B29] text-[#F4F4F5] hover:border-[#F43F5E]'
                    }`}
                  >
                    I Have (-1 ♥)
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(myVote)}
                    onClick={() => onAction('vote', { choice: 'never' })}
                    className={`rounded-[4px] border py-3 text-xs font-mono font-bold transition-all duration-[120ms] active:translate-y-px ${
                      myVote === 'never'
                        ? 'bg-[#34D399] border-[#34D399] text-[#000000]'
                        : 'bg-[#000000] border-[#1E1B29] text-[#F4F4F5] hover:border-[#34D399]'
                    }`}
                  >
                    I Haven&apos;t
                  </button>
                </div>
                {myVote && (
                  <div className="text-center text-xs font-mono text-[#8E8A9E]">
                    Locked — waiting for partner...
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    { label: 'You', choice: myVote, note: myConfession },
                    { label: 'Partner', choice: partnerVote, note: partnerConfession },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className={`rounded-[4px] border p-2.5 ${
                        item.choice === 'have'
                          ? 'bg-[#F43F5E]/10 border-[#F43F5E]/50'
                          : 'bg-[#000000] border-[#1E1B29]'
                      }`}
                    >
                      <div className="text-[10px] font-mono uppercase text-[#8E8A9E]">{item.label}</div>
                      <div className="text-xs font-mono font-bold text-[#F4F4F5] mt-0.5">
                        {item.choice === 'have' ? 'I Have' : "I Haven't"}
                      </div>
                      {item.note && (
                        <p className="text-[11px] text-[#D8B4FE] mt-1.5 border-t border-[#1E1B29] pt-1">
                          &ldquo;{item.note}&rdquo;
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {needsMyConfession && (
                  <form onSubmit={handleSubmitConfession} className="space-y-2 border-t border-[#1E1B29] pt-2.5">
                    <label className="block text-[11px] font-mono uppercase text-[#F43F5E]">
                      QUICK CONFESSION (YOU LOST 1 HEART)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={confession}
                        onChange={(e) => setConfession(e.target.value)}
                        maxLength={140}
                        placeholder="Drop the quick story..."
                        className="flex-1 min-w-0 rounded-[4px] bg-[#000000] border border-[#1E1B29] px-3 py-2 text-xs text-[#F4F4F5] placeholder:text-[#8E8A9E] focus:outline-none focus:border-[#C084FC]"
                      />
                      <button
                        type="submit"
                        disabled={!confession.trim()}
                        className="rounded-[4px] bg-[#C084FC] hover:bg-[#D8B4FE] disabled:opacity-40 px-3 py-2 text-xs font-mono font-bold text-[#000000] shrink-0"
                      >
                        Confess
                      </button>
                    </div>
                  </form>
                )}

                <button
                  type="button"
                  onClick={() => onAction('next_round')}
                  className="w-full rounded-[4px] bg-[#C084FC] hover:bg-[#D8B4FE] py-2.5 text-xs font-mono font-bold text-[#000000] flex items-center justify-center gap-1.5 active:translate-y-px transition-all duration-[120ms]"
                >
                  Next Card
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {game.phase === 'mini_dare_write' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#1E1B29] pb-2.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#F43F5E]">
                0 HEARTS · CUSTOM MINI-DARE
              </span>
              <StatusChip label="OUT OF HEARTS" tone="rose" />
            </div>

            {isMiniDareWriter ? (
              <form onSubmit={handleSubmitMiniDare} className="space-y-3">
                <p className="text-sm text-[#F4F4F5]">
                  Your partner lost all 3 hearts! Write a custom mini-dare for them.
                </p>
                <input
                  type="text"
                  value={miniDare}
                  onChange={(e) => setMiniDare(e.target.value)}
                  maxLength={160}
                  placeholder="Write a playful mini-dare..."
                  className="w-full rounded-[4px] bg-[#000000] border border-[#1E1B29] px-3 py-2.5 text-sm text-[#F4F4F5] placeholder:text-[#8E8A9E] focus:outline-none focus:border-[#C084FC]"
                />
                <button
                  type="submit"
                  disabled={!miniDare.trim()}
                  className="w-full rounded-[4px] bg-[#F43F5E] hover:opacity-90 disabled:opacity-40 py-2.5 text-xs font-mono font-bold text-[#000000]"
                >
                  Send Mini-Dare
                </button>
              </form>
            ) : (
              <div className="py-3 text-center space-y-1.5">
                <p className="text-sm font-medium text-[#F4F4F5]">You hit 0 hearts!</p>
                <p className="text-xs text-[#8E8A9E]">
                  Partner is writing a custom mini-dare for you...
                </p>
              </div>
            )}
          </div>
        )}

        {game.phase === 'mini_dare_active' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#1E1B29] pb-2.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#F43F5E]">
                MINI-DARE ACTIVE
              </span>
              <StatusChip label={game.miniDareForSocketId === mySid ? 'FOR YOU' : 'FOR PARTNER'} tone="rose" />
            </div>

            <p className="text-base font-medium text-[#F4F4F5] py-2">
              {game.miniDareText}
            </p>

            <button
              type="button"
              onClick={() => onAction('complete_mini_dare')}
              className="w-full rounded-[4px] bg-[#34D399] hover:opacity-90 py-2.5 text-xs font-mono font-bold text-[#000000] flex items-center justify-center gap-1.5 active:translate-y-px transition-all duration-[120ms]"
            >
              <Check className="w-3.5 h-3.5" />
              Complete &amp; Reset Hearts
            </button>
          </div>
        )}
      </FlipShell>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. KISS, MARRY, SKIP                                                       */
/* -------------------------------------------------------------------------- */
const KMS_LABELS = ['kiss', 'marry', 'skip'];

function KissMarrySkipBoard({ game, onAction }) {
  const [customItems, setCustomItems] = useState(['', '', '']);
  const [slots, setSlots] = useState([null, null, null]);

  const mySid = game.mySocketId;
  const partnerSid = game.partnerSocketId;
  const mySetupReady = Boolean(game.setupReady?.[mySid]);
  const partnerSetupReady = Boolean(partnerSid && game.setupReady?.[partnerSid]);
  const myCards = game.myCards || [];
  const alreadyAssigned = Array.isArray(game.myAssignments) && game.myAssignments.length === 3;

  useEffect(() => {
    setCustomItems(['', '', '']);
    setSlots([null, null, null]);
  }, [game.round, game.phase]);

  const handleAssignSlot = (cardIdx, choice) => {
    if (alreadyAssigned) return;
    setSlots((prev) => {
      const next = [...prev];
      const existingIdx = next.indexOf(choice);
      if (existingIdx !== -1 && existingIdx !== cardIdx) {
        next[existingIdx] = next[cardIdx];
      }
      next[cardIdx] = choice;
      return next;
    });
  };

  const allSlotsAssigned = slots.every((s) => KMS_LABELS.includes(s)) && new Set(slots).size === 3;

  const handleSubmitCustom = (e) => {
    e.preventDefault();
    const cleaned = customItems.map((s) => s.trim());
    if (cleaned.some((s) => !s)) return;
    onAction('submit_custom', { items: cleaned });
  };

  return (
    <div className="h-full flex flex-col items-center justify-center gap-3 p-3 sm:p-4 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <StatusChip label={`ROUND ${String(game.round || 1).padStart(2, '0')}`} active />
        <StatusChip label={game.phase?.toUpperCase() || 'SETUP'} />
      </div>

      <FlipShell flipKey={`${game.round}:${game.phase}`}>
        {game.phase === 'setup' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#1E1B29] pb-2.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#C084FC]">
                KISS, MARRY, SKIP · DEAL 3 CARDS
              </span>
              <span className="text-[10px] font-mono text-[#8E8A9E]">
                {partnerSetupReady ? 'Partner Ready' : 'Partner Setting Up'}
              </span>
            </div>

            {mySetupReady ? (
              <div className="py-5 text-center space-y-1.5">
                <p className="text-sm font-medium text-[#34D399]">Your 3 cards are locked in.</p>
                <p className="text-xs text-[#8E8A9E]">Waiting for partner to deal theirs...</p>
              </div>
            ) : (
              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => onAction('draw_archetypes')}
                  className="w-full rounded-[4px] bg-[#C084FC] hover:bg-[#D8B4FE] py-2.5 text-xs font-mono font-bold text-[#000000] flex items-center justify-center gap-1.5 active:translate-y-px transition-all duration-[120ms]"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Draw 3 Archetype Cards
                </button>

                <div className="flex items-center gap-2 text-[10px] font-mono uppercase text-[#8E8A9E]">
                  <span className="h-px flex-1 bg-[#1E1B29]" />
                  OR ENTER 3 CUSTOM NAMES / SCENARIOS
                  <span className="h-px flex-1 bg-[#1E1B29]" />
                </div>

                <form onSubmit={handleSubmitCustom} className="space-y-2">
                  {[0, 1, 2].map((idx) => (
                    <input
                      key={idx}
                      type="text"
                      value={customItems[idx]}
                      onChange={(e) =>
                        setCustomItems((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                      }
                      maxLength={60}
                      placeholder={`Card ${idx + 1} (name, celeb, or scenario)...`}
                      className="w-full rounded-[4px] bg-[#000000] border border-[#1E1B29] px-3 py-2 text-xs text-[#F4F4F5] placeholder:text-[#8E8A9E] focus:outline-none focus:border-[#C084FC]"
                    />
                  ))}
                  <button
                    type="submit"
                    disabled={customItems.some((s) => !s.trim())}
                    className="w-full rounded-[4px] border border-[#1E1B29] bg-[#000000] hover:border-[#C084FC] disabled:opacity-40 py-2 text-xs font-mono font-bold text-[#F4F4F5] transition-colors duration-[120ms]"
                  >
                    Deal 3 Custom Cards
                  </button>
                </form>
              </div>
            )}
          </div>
        )}

        {game.phase === 'assign' && (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between border-b border-[#1E1B29] pb-2.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#C084FC]">
                ASSIGN KISS · MARRY · SKIP
              </span>
              <span className="text-[10px] font-mono text-[#8E8A9E]">1 EACH</span>
            </div>

            <div className="space-y-2.5">
              {myCards.map((cardLabel, idx) => (
                <div
                  key={`${idx}-${cardLabel}`}
                  className="rounded-[4px] border border-[#1E1B29] bg-[#000000] p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <span className="text-xs font-medium text-[#F4F4F5] truncate">{cardLabel}</span>
                  <div className="grid grid-cols-3 gap-1.5 shrink-0">
                    {KMS_LABELS.map((choice) => {
                      const activeChoice = alreadyAssigned
                        ? game.myAssignments[idx] === choice
                        : slots[idx] === choice;
                      return (
                        <button
                          key={choice}
                          type="button"
                          disabled={alreadyAssigned}
                          onClick={() => handleAssignSlot(idx, choice)}
                          className={`rounded-[4px] border px-2.5 py-1 text-[10px] font-mono uppercase font-bold transition-all duration-[120ms] ${
                            activeChoice
                              ? choice === 'kiss'
                                ? 'bg-[#C084FC] border-[#C084FC] text-[#000000]'
                                : choice === 'marry'
                                  ? 'bg-[#34D399] border-[#34D399] text-[#000000]'
                                  : 'bg-[#F43F5E] border-[#F43F5E] text-[#000000]'
                              : 'bg-[#0C0B10] border-[#1E1B29] text-[#8E8A9E] hover:text-[#F4F4F5]'
                          }`}
                        >
                          {choice}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {!alreadyAssigned ? (
              <button
                type="button"
                disabled={!allSlotsAssigned}
                onClick={() => onAction('assign', { assignments: slots })}
                className="w-full rounded-[4px] bg-[#C084FC] hover:bg-[#D8B4FE] disabled:opacity-40 py-2.5 text-xs font-mono font-bold text-[#000000] active:translate-y-px transition-all duration-[120ms]"
              >
                Lock In Picks
              </button>
            ) : (
              <div className="text-center text-xs font-mono text-[#8E8A9E]">
                Locked — waiting for partner to finish assigning...
              </div>
            )}
          </div>
        )}

        {game.phase === 'reveal' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#1E1B29] pb-2.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#34D399]">
                SIMULTANEOUS REVEAL
              </span>
              <StatusChip label="FLIPPED" tone="emerald" />
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              {[
                { title: 'Your Picks', sid: mySid },
                { title: "Partner's Picks", sid: partnerSid },
              ].map((col) => {
                const cards = game.cardsForPlayer?.[col.sid] || [];
                const picks = game.assignments?.[col.sid] || [];
                return (
                  <div key={col.title} className="rounded-[4px] border border-[#1E1B29] bg-[#000000] p-2.5 space-y-2">
                    <div className="text-[10px] font-mono uppercase text-[#C084FC]">{col.title}</div>
                    {cards.map((card, i) => (
                      <div key={i} className="flex items-center justify-between gap-2 text-xs border-t border-[#1E1B29] pt-1.5">
                        <span className="text-[#F4F4F5] truncate">{card}</span>
                        <span className="font-mono uppercase text-[10px] font-bold text-[#D8B4FE] shrink-0">
                          {picks[i] || '—'}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => onAction('next_round')}
              className="w-full rounded-[4px] bg-[#C084FC] hover:bg-[#D8B4FE] py-2.5 text-xs font-mono font-bold text-[#000000] flex items-center justify-center gap-1.5 active:translate-y-px transition-all duration-[120ms]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Next Round
            </button>
          </div>
        )}
      </FlipShell>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. HOT SEAT                                                                */
/* -------------------------------------------------------------------------- */
function HotSeatBoard({ game, onAction }) {
  const [answerText, setAnswerText] = useState('');
  const [tenthsLeft, setTenthsLeft] = useState(100);
  const timeoutSentRef = useRef('');

  const mySid = game.mySocketId;
  const isHotSeat = game.hotSeatSocketId === mySid;
  const questions = game.questions || [];
  const qIndex = game.questionIndex || 0;
  const currentQuestion = questions[qIndex] || '';

  useEffect(() => {
    setAnswerText('');
  }, [game.round, game.phase, qIndex]);

  useEffect(() => {
    if (game.phase !== 'question' || !game.deadline) {
      setTenthsLeft(100);
      return undefined;
    }
    const tick = () => {
      const remMs = Math.max(0, game.deadline - Date.now());
      const tenths = Math.ceil(remMs / 100);
      setTenthsLeft(tenths);
      const token = `${game.round}:${qIndex}:${game.deadline}`;
      if (remMs === 0 && isHotSeat && timeoutSentRef.current !== token) {
        timeoutSentRef.current = token;
        onAction('timeout');
      }
    };
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [game.phase, game.deadline, game.round, qIndex, isHotSeat, onAction]);

  const handleSubmitAnswer = (e) => {
    e.preventDefault();
    onAction('answer', { text: answerText.trim() });
    setAnswerText('');
  };

  return (
    <div className="h-full flex flex-col items-center justify-center gap-3 p-3 sm:p-4 overflow-y-auto">
      <div className="flex flex-wrap items-center justify-center gap-2">
        <StatusChip label={`ROUND ${String(game.round || 1).padStart(2, '0')}`} active />
        <StatusChip
          label={isHotSeat ? 'YOU ARE IN HOT SEAT' : 'PARTNER IN HOT SEAT'}
          tone={isHotSeat ? 'emerald' : 'default'}
        />
        {game.phase === 'question' && (
          <StatusChip label={`${(tenthsLeft / 10).toFixed(1)}S`} tone={tenthsLeft <= 30 ? 'rose' : 'default'} />
        )}
      </div>

      <FlipShell
        flipKey={`${game.round}:${game.phase}:${qIndex}`}
        borderTone={game.phase === 'penalty' ? 'border-[#F43F5E]/60' : 'border-[#1E1B29]'}
      >
        {game.phase === 'question' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#1E1B29] pb-2.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#C084FC] flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5" />
                QUESTION {String(qIndex + 1).padStart(2, '0')} / {String(questions.length || 3).padStart(2, '0')}
              </span>
              <span className="text-xs font-mono font-bold text-[#F4F4F5]">
                {(tenthsLeft / 10).toFixed(1)}s
              </span>
            </div>

            <div className="w-full h-1 bg-[#000000] border border-[#1E1B29] overflow-hidden">
              <div
                className={`h-full transition-all duration-100 ${tenthsLeft <= 30 ? 'bg-[#F43F5E]' : 'bg-[#C084FC]'}`}
                style={{ width: `${Math.min(100, tenthsLeft)}%` }}
              />
            </div>

            <p className="text-base font-medium text-[#F4F4F5] leading-relaxed py-2">
              {currentQuestion}
            </p>

            {isHotSeat ? (
              <form onSubmit={handleSubmitAnswer} className="space-y-2.5 pt-2 border-t border-[#1E1B29]">
                <input
                  type="text"
                  value={answerText}
                  onChange={(e) => setAnswerText(e.target.value)}
                  maxLength={140}
                  placeholder="Optional quick answer (or answer live on mic)..."
                  className="w-full rounded-[4px] bg-[#000000] border border-[#1E1B29] px-3 py-2 text-xs text-[#F4F4F5] placeholder:text-[#8E8A9E] focus:outline-none focus:border-[#C084FC]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onAction('skip')}
                    className="rounded-[4px] border border-[#F43F5E]/60 bg-[#000000] hover:bg-[#F43F5E]/15 py-2 text-xs font-mono font-bold text-[#F43F5E]"
                  >
                    Skip (Penalty)
                  </button>
                  <button
                    type="submit"
                    className="rounded-[4px] bg-[#C084FC] hover:bg-[#D8B4FE] py-2 text-xs font-mono font-bold text-[#000000]"
                  >
                    Answered
                  </button>
                </div>
              </form>
            ) : (
              <div className="text-xs font-mono text-[#8E8A9E] border-t border-[#1E1B29] pt-2.5">
                Watch &amp; listen! Timeout or skip triggers a penalty card.
              </div>
            )}
          </div>
        )}

        {game.phase === 'penalty' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#1E1B29] pb-2.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#F43F5E]">
                LIGHT PENALTY CARD
              </span>
              <StatusChip label="TIME / SKIP" tone="rose" />
            </div>

            <p className="text-base font-medium text-[#F4F4F5] py-2">
              {game.penaltyCard || 'Do a quick 5-second dramatic pose or confession!'}
            </p>

            {isHotSeat ? (
              <button
                type="button"
                onClick={() => onAction('complete_penalty')}
                className="w-full rounded-[4px] bg-[#34D399] hover:opacity-90 py-2.5 text-xs font-mono font-bold text-[#000000]"
              >
                Penalty Completed · Continue
              </button>
            ) : (
              <div className="text-xs font-mono text-[#8E8A9E] border-t border-[#1E1B29] pt-2.5">
                Partner is completing their penalty card...
              </div>
            )}
          </div>
        )}

        {game.phase === 'round_complete' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#1E1B29] pb-2.5">
              <span className="text-[11px] font-mono uppercase tracking-wider text-[#34D399]">
                HOT SEAT ROUND COMPLETE
              </span>
              <StatusChip label="3 / 3 DONE" tone="emerald" />
            </div>

            {Array.isArray(game.answers) && game.answers.some(Boolean) && (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {game.answers.map((entry, idx) => {
                  if (!entry) return null;
                  const isStr = typeof entry === 'string';
                  const qText = isStr ? questions[idx] : entry.question || questions[idx];
                  const aText = isStr
                    ? entry
                    : entry.answer ||
                      (entry.status === 'skipped' || entry.status === 'timeout'
                        ? 'Skipped / Penalty'
                        : 'Answered on voice');
                  return (
                    <div key={idx} className="rounded-[4px] border border-[#1E1B29] bg-[#000000] p-2 text-xs">
                      <div className="text-[#8E8A9E]">{qText}</div>
                      <div className="text-[#F4F4F5] font-medium mt-0.5">{aText}</div>
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => onAction('next_round')}
              className="w-full rounded-[4px] bg-[#C084FC] hover:bg-[#D8B4FE] py-2.5 text-xs font-mono font-bold text-[#000000] flex items-center justify-center gap-1.5 active:translate-y-px transition-all duration-[120ms]"
            >
              <Users className="w-3.5 h-3.5" />
              Swap Hot Seat · Next Round
            </button>
          </div>
        )}
      </FlipShell>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* MAIN ARENA SHELL                                                           */
/* -------------------------------------------------------------------------- */
export default function GamesTheater({
  game,
  onStartGame,
  onGameAction,
  onEndGame,
}) {
  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[#000000] overflow-hidden">
      {!game ? (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5 flex flex-col justify-center gap-4">
          <div className="flex items-center justify-between border-b border-[#1E1B29] pb-2.5">
            <div>
              <h3 className="text-xs font-mono uppercase tracking-wider font-bold text-[#F4F4F5]">
                SYNCED FLASHCARD ARENA
              </h3>
              <p className="text-xs text-[#8E8A9E] mt-0.5">
                Pick a game — voice audio &amp; text chat remain live while video pauses.
              </p>
            </div>
            <StatusChip label="5 GAMES" active />
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {GAME_CATALOG.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onStartGame?.(item.id)}
                className="text-left bg-[#0C0B10] border border-[#1E1B29] hover:border-[#C084FC] rounded-[6px] p-3.5 flex flex-col justify-between gap-2.5 transition-colors duration-[120ms] active:translate-y-px group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-[4px] border border-[#1E1B29] bg-[#000000] px-2 py-0.5 text-[10px] font-mono text-[#C084FC]">
                    {item.tag}
                  </span>
                  <Flame className="w-3.5 h-3.5 text-[#8E8A9E] group-hover:text-[#C084FC] transition-colors duration-[120ms]" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-[#F4F4F5] group-hover:text-[#D8B4FE]">
                    {item.title}
                  </div>
                  <p className="text-xs text-[#8E8A9E] mt-1 leading-snug">{item.subtitle}</p>
                </div>
                <div className="text-[11px] font-mono font-bold text-[#C084FC] flex items-center gap-1 pt-1 border-t border-[#1E1B29]">
                  Launch Deck
                  <ArrowRight className="w-3 h-3" />
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="px-3.5 py-2 border-b border-[#1E1B29] bg-[#0C0B10] flex items-center justify-between shrink-0">
            <span className="text-[11px] font-mono uppercase tracking-wider text-[#C084FC] font-bold">
              {getGameTitle(game.type)}
            </span>
            <button
              type="button"
              onClick={onEndGame}
              className="rounded-[4px] border border-[#1E1B29] bg-[#000000] hover:border-[#C084FC] px-2.5 py-1 text-[11px] font-mono text-[#8E8A9E] hover:text-[#F4F4F5] transition-colors duration-[120ms]"
            >
              Switch Game
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-hidden">
            {game.type === 'truth_or_dare' && (
              <TruthOrDareBoard game={game} onAction={onGameAction} />
            )}
            {game.type === 'would_you_rather' && (
              <WouldYouRatherBoard game={game} onAction={onGameAction} />
            )}
            {game.type === 'never_have_i_ever' && (
              <NeverHaveIEverBoard game={game} onAction={onGameAction} />
            )}
            {game.type === 'kiss_marry_skip' && (
              <KissMarrySkipBoard game={game} onAction={onGameAction} />
            )}
            {game.type === 'hot_seat' && (
              <HotSeatBoard game={game} onAction={onGameAction} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
