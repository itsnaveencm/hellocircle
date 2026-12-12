import { useEffect, useState } from 'react';
import {
  Check,
  Flame,
  Heart,
  RefreshCw,
  RotateCw,
  Shield,
  Smile,
  Sparkles,
  Timer,
  Zap,
} from 'lucide-react';

export const GAME_CATALOG = [
  {
    id: 'truth_or_dare',
    title: 'Truth or Dare',
    subtitle: 'Spin wheel, 3D card flip & 25s timer',
    tag: 'Escalating Deck',
  },
  {
    id: 'never_have_i_ever',
    title: 'Never Have I Ever',
    subtitle: 'Blind picks & dual-card flip reveal',
    tag: 'Shared Secrets',
  },
  {
    id: 'hot_seat',
    title: 'Hot Seat',
    subtitle: '60s rapid-fire spotlight deck',
    tag: '5 Questions',
  },
  {
    id: 'would_you_rather',
    title: 'Blind Compatibility',
    subtitle: 'Would You Rather + Chemistry Meter',
    tag: 'Alignment %',
  },
  {
    id: 'vibe_check',
    title: '30s Eye Contact',
    subtitle: 'Breathing ring & First to Smile',
    tag: 'Vibe Check',
  },
];

export function getGameTitle(gameId) {
  return GAME_CATALOG.find((g) => g.id === gameId)?.title || 'Icebreaker Game';
}

function TruthOrDareBoard({ game, isSpicy, onAction }) {
  const [secondsLeft, setSecondsLeft] = useState(25);
  const [spinning, setSpinning] = useState(false);
  const [burning, setBurning] = useState(false);

  useEffect(() => {
    if (!game.turnDeadline || game.phase !== 'card') {
      setSecondsLeft(25);
      return undefined;
    }
    const tick = () => {
      setSecondsLeft(Math.max(0, Math.ceil((game.turnDeadline - Date.now()) / 1000)));
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [game.turnDeadline, game.phase]);

  useEffect(() => {
    if (!game.burnNonce) return undefined;
    setBurning(true);
    const t = setTimeout(() => setBurning(false), 450);
    return () => clearTimeout(t);
  }, [game.burnNonce]);

  const handleSpin = (forcedChoice = null) => {
    setSpinning(true);
    setTimeout(() => {
      setSpinning(false);
      onAction('spin', forcedChoice ? { choice: forcedChoice } : {});
    }, 520);
  };

  const pct = Math.max(0, Math.min(100, (secondsLeft / 25) * 100));
  const circumference = 2 * Math.PI * 20;
  const strokeDashoffset = circumference - (pct / 100) * circumference;
  const isCardPhase = game.phase === 'card';
  const accentHex = isSpicy ? '#D66868' : '#B87D9B';

  return (
    <div className="h-full flex flex-col items-center justify-center gap-4 px-4 py-2">
      {/* Turn Indicator */}
      <div className="flex items-center gap-2 text-xs">
        <span className="rounded-full bg-[#262230] border border-[#EDEAEF]/10 px-3 py-1 font-semibold text-[#EDEAEF]">
          Round {game.round} · {game.isMyTurn ? 'Your Turn' : "Stranger's Turn"}
        </span>
        {isCardPhase && (
          <div className="flex items-center gap-1.5 rounded-full bg-[#262230] border border-[#EDEAEF]/10 px-2.5 py-1 text-xs font-bold text-[#EDEAEF]">
            <svg className="w-5 h-5 -rotate-90" viewBox="0 0 48 48">
              <circle
                cx="24"
                cy="24"
                r="20"
                fill="none"
                stroke="rgba(237,234,239,0.12)"
                strokeWidth="4"
              />
              <circle
                cx="24"
                cy="24"
                r="20"
                fill="none"
                stroke={accentHex}
                strokeWidth="4"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
              />
            </svg>
            <span>{secondsLeft}s</span>
          </div>
        )}
      </div>

      {/* Tabletop 3D Card & Wheel */}
      <div className="w-full max-w-md perspective-1000">
        <div
          className={`relative w-full min-h-[210px] transition-transform duration-500 preserve-3d ${
            isCardPhase ? 'rotate-y-180' : ''
          }`}
        >
          {/* Front: Spin Wheel */}
          <div className="absolute inset-0 backface-hidden matte-panel p-5 flex flex-col items-center justify-center gap-4">
            <div className="relative h-28 w-28 flex items-center justify-center">
              <div
                className={`h-28 w-28 rounded-full border-4 border-[#EDEAEF]/15 flex items-center justify-center transition-transform duration-500 ${
                  spinning ? 'rotate-[540deg]' : ''
                }`}
                style={{
                  background: `conic-gradient(${accentHex} 0deg 180deg, #262230 180deg 360deg)`,
                }}
              >
                <div className="h-14 w-14 rounded-full bg-[#1C1924] border border-[#EDEAEF]/15 flex items-center justify-center text-[11px] font-bold text-[#EDEAEF]">
                  SPIN
                </div>
              </div>
              <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#131118] border border-[#EDEAEF]/15 text-[#EDEAEF]">
                Truth / Dare
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={spinning}
                onClick={() => handleSpin()}
                className={`${isSpicy ? 'btn-spicy' : 'btn-rose'} rounded-xl px-4 py-2 text-xs flex items-center gap-1.5`}
              >
                <RotateCw className={`w-3.5 h-3.5 ${spinning ? 'animate-spin' : ''}`} />
                {spinning ? 'Spinning...' : 'Spin Wheel'}
              </button>
              <button
                type="button"
                disabled={spinning}
                onClick={() => handleSpin('truth')}
                className="matte-pill rounded-xl px-3 py-2 text-xs font-semibold"
              >
                Pick Truth
              </button>
              <button
                type="button"
                disabled={spinning}
                onClick={() => handleSpin('dare')}
                className="matte-pill rounded-xl px-3 py-2 text-xs font-semibold"
              >
                Pick Dare
              </button>
            </div>
          </div>

          {/* Back: 3D Flipped Tabletop Prompt Card */}
          <div
            className={`absolute inset-0 backface-hidden rotate-y-180 matte-panel p-5 flex flex-col justify-between ${
              burning ? 'animate-card-burn' : ''
            } ${isSpicy ? 'border-[#D66868]/40' : 'border-[#B87D9B]/40'}`}
          >
            <div className="flex items-center justify-between">
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                  isSpicy
                    ? 'bg-[#D66868]/20 text-[#D66868]'
                    : 'bg-[#B87D9B]/20 text-[#B87D9B]'
                }`}
              >
                {game.wheelChoice === 'dare' ? 'Dare' : 'Truth'} · {isSpicy ? '18+ Spicy' : 'Standard'}
              </span>
              <span className="text-[11px] text-[#968FA1]">
                {game.isMyTurn ? 'For You' : 'For Stranger'}
              </span>
            </div>

            <p className="text-sm sm:text-base font-semibold text-[#EDEAEF] leading-relaxed text-center px-2">
              {game.cardText}
            </p>

            <div className="flex items-center justify-between gap-2 pt-2">
              <button
                type="button"
                disabled={game.mySwapUsed}
                onClick={() => onAction('swap')}
                className="matte-pill disabled:opacity-35 rounded-xl px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {game.mySwapUsed ? 'Swap Used' : '1x Swap Card'}
              </button>
              <button
                type="button"
                onClick={() => onAction('next')}
                className={`${isSpicy ? 'btn-spicy' : 'btn-rose'} rounded-xl px-4 py-1.5 text-xs`}
              >
                Done · Next Turn
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function NeverHaveIEverBoard({ game, isSpicy, onAction }) {
  const myVote = game.myVote;
  const partnerVoted = (game.votedUserIds || []).length > (myVote ? 1 : 0);
  const votesList = Object.values(game.votes || {});
  const myRevealed = votesList.find((v) => v.alias === 'You');
  const partnerRevealed = votesList.find((v) => v.alias !== 'You');

  return (
    <div className="h-full flex flex-col items-center justify-center gap-4 px-4 py-2">
      <div className="flex items-center gap-2 text-xs">
        <span className="rounded-full bg-[#262230] border border-[#EDEAEF]/10 px-3 py-1 font-semibold text-[#EDEAEF]">
          Round {game.round}
        </span>
        <span
          className={`rounded-full border px-3 py-1 font-semibold flex items-center gap-1.5 ${
            game.bothHad
              ? 'bg-[#D66868]/20 border-[#D66868]/50 text-[#EDEAEF]'
              : 'bg-[#262230] border-[#EDEAEF]/10 text-[#EDEAEF]'
          }`}
        >
          <Flame className={`w-3.5 h-3.5 ${isSpicy ? 'text-[#D66868]' : 'text-[#B87D9B]'}`} />
          Shared Secrets: {game.sharedSecrets || 0}
        </span>
      </div>

      {/* Prompt Card */}
      <div
        className={`w-full max-w-md matte-panel p-5 text-center space-y-4 transition ${
          game.revealed && game.bothHad
            ? isSpicy
              ? 'border-[#D66868]/60 bg-[#262230]'
              : 'border-[#B87D9B]/60 bg-[#262230]'
            : ''
        }`}
      >
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#968FA1]">
          {isSpicy ? '18+ Spicy Deck' : 'Standard Deck'}
        </div>
        <p className="text-sm sm:text-base font-semibold text-[#EDEAEF] leading-relaxed">
          {game.prompt}
        </p>

        {/* Dual Card Flip Row */}
        <div className="grid grid-cols-2 gap-3 pt-1">
          {[
            {
              label: 'You',
              lockedIn: Boolean(myVote),
              revealedVal: myRevealed?.choice,
            },
            {
              label: 'Stranger',
              lockedIn: partnerVoted || game.revealed,
              revealedVal: partnerRevealed?.choice,
            },
          ].map((card) => (
            <div
              key={card.label}
              className="perspective-1000 h-20"
            >
              <div
                className={`relative w-full h-full transition-transform duration-500 preserve-3d ${
                  game.revealed ? 'rotate-y-180' : ''
                }`}
              >
                {/* Face-down hidden card */}
                <div className="absolute inset-0 backface-hidden rounded-xl bg-[#131118] border border-[#EDEAEF]/10 flex flex-col items-center justify-center p-2">
                  <span className="text-[11px] font-semibold text-[#968FA1]">{card.label}</span>
                  <span className="text-xs font-bold text-[#EDEAEF] mt-1">
                    {card.lockedIn ? 'Card Locked' : 'Choosing...'}
                  </span>
                </div>
                {/* Revealed card */}
                <div
                  className={`absolute inset-0 backface-hidden rotate-y-180 rounded-xl border flex flex-col items-center justify-center p-2 ${
                    card.revealedVal === 'have'
                      ? isSpicy
                        ? 'bg-[#D66868]/20 border-[#D66868]/50'
                        : 'bg-[#B87D9B]/20 border-[#B87D9B]/50'
                      : 'bg-[#262230] border-[#EDEAEF]/15'
                  }`}
                >
                  <span className="text-[10px] text-[#968FA1]">{card.label}</span>
                  <span className="text-xs font-bold text-[#EDEAEF] mt-0.5">
                    {card.revealedVal === 'have' ? 'I Have' : 'Never'}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Controls */}
        {!game.revealed ? (
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              disabled={Boolean(myVote)}
              onClick={() => onAction('vote', { choice: 'have' })}
              className={`rounded-xl py-2.5 text-xs font-bold border transition ${
                myVote === 'have'
                  ? isSpicy
                    ? 'bg-[#D66868] text-[#131118] border-[#D66868]'
                    : 'bg-[#B87D9B] text-[#131118] border-[#B87D9B]'
                  : 'bg-[#262230] hover:bg-[#2e293a] border-[#EDEAEF]/10 text-[#EDEAEF] disabled:opacity-50'
              }`}
            >
              I Have
            </button>
            <button
              type="button"
              disabled={Boolean(myVote)}
              onClick={() => onAction('vote', { choice: 'never' })}
              className={`rounded-xl py-2.5 text-xs font-bold border transition ${
                myVote === 'never'
                  ? 'bg-[#EDEAEF] text-[#131118] border-[#EDEAEF]'
                  : 'bg-[#262230] hover:bg-[#2e293a] border-[#EDEAEF]/10 text-[#EDEAEF] disabled:opacity-50'
              }`}
            >
              Never
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-xs font-semibold text-[#EDEAEF]">
              {game.bothHad ? 'Shared Secret! (+1)' : 'Card revealed'}
            </span>
            <button
              type="button"
              onClick={() => onAction('next')}
              className={`${isSpicy ? 'btn-spicy' : 'btn-rose'} rounded-xl px-4 py-1.5 text-xs`}
            >
              Next Card
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function HotSeatBoard({ game, isSpicy, onAction }) {
  const [tenthsLeft, setTenthsLeft] = useState(600);

  useEffect(() => {
    if (!game.deadline || game.finished) return undefined;
    const tick = () => {
      const rem = Math.max(0, game.deadline - Date.now());
      setTenthsLeft(Math.ceil(rem / 100));
    };
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [game.deadline, game.finished]);

  const timeExpired = tenthsLeft <= 0 || game.finished;
  const displaySec = (tenthsLeft / 10).toFixed(1);
  const questions = game.questions || [];
  const currentQ = questions[game.questionIndex || 0] || '';

  return (
    <div className="h-full flex flex-col items-center justify-center gap-4 px-4 py-2">
      <div className="flex items-center gap-2.5 text-xs">
        <span
          className={`rounded-full border px-3 py-1 font-semibold flex items-center gap-1.5 ${
            game.isMyHotSeat
              ? isSpicy
                ? 'bg-[#D66868]/20 border-[#D66868]/50 text-[#EDEAEF]'
                : 'bg-[#B87D9B]/20 border-[#B87D9B]/50 text-[#EDEAEF]'
              : 'bg-[#262230] border-[#EDEAEF]/10 text-[#EDEAEF]'
          }`}
        >
          <Zap className="w-3.5 h-3.5" />
          {game.isMyHotSeat ? 'You are in the Hot Seat' : 'Stranger is in the Hot Seat'}
        </span>

        <span className="rounded-full bg-[#262230] border border-[#EDEAEF]/10 px-3 py-1 font-mono font-bold text-[#EDEAEF] flex items-center gap-1">
          <Timer className="w-3.5 h-3.5 text-[#B87D9B]" />
          {displaySec}s
        </span>
      </div>

      {/* Sliding Prompt Card Deck */}
      <div className="w-full max-w-md matte-panel p-5 space-y-4">
        <div className="flex items-center justify-between text-[11px] text-[#968FA1]">
          <span>
            Prompt {Math.min((game.questionIndex || 0) + 1, questions.length)} of {questions.length}
          </span>
          <div className="flex gap-1">
            {questions.map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 w-5 rounded-full transition ${
                  idx <= (game.questionIndex || 0)
                    ? isSpicy
                      ? 'bg-[#D66868]'
                      : 'bg-[#B87D9B]'
                    : 'bg-[#262230]'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="rounded-xl bg-[#131118] border border-[#EDEAEF]/10 p-5 min-h-[110px] flex items-center justify-center text-center">
          {timeExpired ? (
            <div className="space-y-1">
              <div className="text-sm font-bold text-[#EDEAEF]">Hot Seat Round Complete</div>
              <p className="text-xs text-[#968FA1]">
                Swap seats for another 60-second rapid fire round.
              </p>
            </div>
          ) : (
            <p className="text-base font-bold text-[#EDEAEF] leading-snug">{currentQ}</p>
          )}
        </div>

        <div className="flex items-center justify-between gap-2">
          {!timeExpired ? (
            <button
              type="button"
              onClick={() => onAction('next_question')}
              className={`w-full ${isSpicy ? 'btn-spicy' : 'btn-rose'} rounded-xl py-2.5 text-xs`}
            >
              {(game.questionIndex || 0) < questions.length - 1
                ? 'Next Rapid Question'
                : 'Finish Round'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onAction('next_round')}
              className={`w-full ${isSpicy ? 'btn-spicy' : 'btn-rose'} rounded-xl py-2.5 text-xs`}
            >
              Swap Hot Seat (Next 60s)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function WouldYouRatherBoard({ game, isSpicy, onAction }) {
  const pct = game.chemistryPct || 0;
  const prompt = game.prompt || {};

  return (
    <div className="h-full flex flex-col items-center justify-center gap-4 px-4 py-2">
      {/* Chemistry Meter */}
      <div className="w-full max-w-md matte-panel p-3.5 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[#EDEAEF] flex items-center gap-1.5">
            <Heart className={`w-3.5 h-3.5 ${isSpicy ? 'text-[#D66868]' : 'text-[#B87D9B]'}`} />
            Chemistry Meter
          </span>
          <span className="font-bold text-[#EDEAEF]">{pct}%</span>
        </div>
        <div className="w-full h-2.5 rounded-full bg-[#131118] overflow-hidden border border-[#EDEAEF]/10">
          <div
            className={`h-full transition-all duration-500 ${
              isSpicy ? 'bg-[#D66868]' : 'bg-[#B87D9B]'
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* Blind Dilemma Cards */}
      <div className="w-full max-w-md matte-panel p-5 space-y-4">
        <div className="text-center space-y-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#968FA1]">
            Round {game.round} · {isSpicy ? '18+ Spicy' : 'Standard'}
          </span>
          <p className="text-sm font-semibold text-[#EDEAEF]">{prompt.question}</p>
        </div>

        <div className="grid grid-cols-2 gap-3">
          {['A', 'B'].map((opt) => {
            const label = opt === 'A' ? prompt.optionA : prompt.optionB;
            const picked = game.myVote === opt;
            const voters = game.revealed
              ? Object.values(game.votes || {})
                  .filter((v) => v.choice === opt)
                  .map((v) => v.alias)
              : [];

            return (
              <button
                key={opt}
                type="button"
                disabled={Boolean(game.revealed || game.myVote)}
                onClick={() => onAction('vote', { choice: opt })}
                className={`text-left p-3.5 rounded-xl border transition flex flex-col justify-between min-h-[110px] ${
                  picked
                    ? isSpicy
                      ? 'bg-[#D66868]/20 border-[#D66868] text-[#EDEAEF]'
                      : 'bg-[#B87D9B]/20 border-[#B87D9B] text-[#EDEAEF]'
                    : 'bg-[#262230] hover:bg-[#2e293a] border-[#EDEAEF]/10 text-[#EDEAEF]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase text-[#968FA1]">Option {opt}</span>
                  {picked && <Check className="w-3.5 h-3.5 text-[#B87D9B]" />}
                </div>
                <p className="text-xs font-medium leading-snug my-2">{label}</p>
                <div className="text-[10px] font-semibold text-[#B87D9B] min-h-[14px]">
                  {game.revealed ? (voters.length ? voters.join(' & ') : '—') : ''}
                </div>
              </button>
            );
          })}
        </div>

        {!game.revealed && game.myVote && (
          <p className="text-center text-xs text-[#968FA1]">
            Choice locked — waiting for Stranger...
          </p>
        )}

        {game.revealed && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-xs font-semibold text-[#EDEAEF]">
              {game.matched ? 'Aligned! Chemistry boosted' : 'Different picks!'}
            </span>
            <button
              type="button"
              onClick={() => onAction('next')}
              className={`${isSpicy ? 'btn-spicy' : 'btn-rose'} rounded-xl px-4 py-1.5 text-xs`}
            >
              Next Dilemma
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function VibeCheckBoard({ game, isSpicy, onAction }) {
  const [secondsLeft, setSecondsLeft] = useState(30);

  useEffect(() => {
    if (!game.deadline || game.completed) return undefined;
    const tick = () => {
      const rem = Math.max(0, Math.ceil((game.deadline - Date.now()) / 1000));
      setSecondsLeft(rem);
      if (rem === 0 && !game.completed) {
        onAction('complete');
      }
    };
    tick();
    const id = setInterval(tick, 300);
    return () => clearInterval(id);
  }, [game.deadline, game.completed, onAction]);

  const formatted = `00:${String(secondsLeft).padStart(2, '0')}`;

  return (
    <div className="h-full flex flex-col items-center justify-center gap-5 px-4 py-2 text-center">
      {/* Breathing Ring */}
      <div className="relative h-36 w-36 flex items-center justify-center">
        <div
          className={`absolute inset-0 rounded-full border-2 ${
            !game.completed ? 'animate-breathe-ring' : ''
          } ${isSpicy ? 'border-[#D66868] bg-[#D66868]/10' : 'border-[#B87D9B] bg-[#B87D9B]/10'}`}
        />
        <div className="relative z-10 flex flex-col items-center">
          <span className="text-2xl font-bold font-mono text-[#EDEAEF]">{formatted}</span>
          <span className="text-[10px] uppercase tracking-wider text-[#968FA1]">
            {game.completed ? 'Complete' : 'Eye Contact'}
          </span>
        </div>
      </div>

      <div className="max-w-sm space-y-1.5">
        <p className="text-xs sm:text-sm font-medium text-[#EDEAEF] leading-relaxed">
          {game.prompt}
        </p>
        {game.completed && (
          <p className="text-xs font-semibold text-[#B87D9B]">
            {game.smiledById
              ? `${game.smiledByAlias} smiled first at ${(game.smiledElapsedMs / 1000).toFixed(1)}s!`
              : 'Full 30 seconds held — unbroken vibe!'}
          </p>
        )}
      </div>

      <div className="flex items-center gap-2.5">
        {!game.completed ? (
          <button
            type="button"
            onClick={() => onAction('smile')}
            className={`${isSpicy ? 'btn-spicy' : 'btn-rose'} rounded-xl px-5 py-2.5 text-xs flex items-center gap-1.5`}
          >
            <Smile className="w-4 h-4" />
            First to Smile
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onAction('next')}
            className={`${isSpicy ? 'btn-spicy' : 'btn-rose'} rounded-xl px-5 py-2.5 text-xs flex items-center gap-1.5`}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Restart 30s
          </button>
        )}
      </div>
    </div>
  );
}

export default function GamesTheater({
  game,
  pendingInvite,
  userId,
  adultConsent,
  onInviteGame,
  onRespondInvite,
  onGameAction,
  onEndGame,
  onRequestAdult,
}) {
  const isSpicy = adultConsent?.status === 'unlocked';

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Pending Game Invite Bar */}
      {pendingInvite && (
        <div className="mx-3 mt-2 rounded-xl border border-[#B87D9B]/40 bg-[#262230] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
          {pendingInvite.requesterId === userId ? (
            <>
              <span className="text-xs text-[#EDEAEF]">
                Invited Stranger to play <strong>{getGameTitle(pendingInvite.gameId)}</strong> — waiting...
              </span>
              <button
                type="button"
                onClick={() => onRespondInvite('cancel')}
                className="matte-pill rounded-lg px-3 py-1 text-xs font-semibold"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <span className="text-xs text-[#EDEAEF]">
                Stranger invited you to play <strong>{getGameTitle(pendingInvite.gameId)}</strong>
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onRespondInvite('decline')}
                  className="matte-pill rounded-lg px-3 py-1 text-xs font-semibold"
                >
                  Decline
                </button>
                <button
                  type="button"
                  onClick={() => onRespondInvite('accept')}
                  className="btn-rose rounded-lg px-3.5 py-1 text-xs"
                >
                  Accept
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Active Game Board OR 5-Game Picker */}
      {!game ? (
        <div className="flex-1 min-h-0 flex flex-col justify-center p-4 gap-3 overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#EDEAEF]">
                Pick a Game to Invite Stranger
              </h3>
              <p className="text-xs text-[#968FA1]">
                {isSpicy
                  ? '18+ Spicy decks are unlocked for both of you.'
                  : 'Playing Standard decks. Unlock 18+ mode anytime for spicy decks.'}
              </p>
            </div>

            {!isSpicy && (
              <button
                type="button"
                onClick={onRequestAdult}
                disabled={adultConsent?.status === 'pending'}
                className="rounded-full border border-[#D66868]/40 bg-[#D66868]/15 hover:bg-[#D66868]/25 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-[#EDEAEF] flex items-center gap-1.5"
              >
                <Flame className="w-3.5 h-3.5 text-[#D66868]" />
                {adultConsent?.status === 'pending'
                  ? 'Waiting for 18+...'
                  : 'Unlock 18+ Spicy Decks'}
              </button>
            )}
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {GAME_CATALOG.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onInviteGame(item.id)}
                className="text-left matte-panel hover:bg-[#262230] p-4 flex flex-col justify-between gap-2.5 transition group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      isSpicy
                        ? 'bg-[#D66868]/20 text-[#D66868]'
                        : 'bg-[#B87D9B]/20 text-[#B87D9B]'
                    }`}
                  >
                    {isSpicy ? '18+ Spicy' : 'Standard'}
                  </span>
                  <span className="text-[10px] text-[#968FA1]">{item.tag}</span>
                </div>
                <div>
                  <div className="text-sm font-bold text-[#EDEAEF] group-hover:text-[#B87D9B] transition">
                    {item.title}
                  </div>
                  <p className="text-xs text-[#968FA1] mt-0.5 leading-snug">{item.subtitle}</p>
                </div>
                <div className="text-[11px] font-semibold text-[#B87D9B] flex items-center gap-1">
                  <Sparkles className="w-3 h-3" />
                  Tap to Invite
                </div>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="px-4 pt-2 flex items-center justify-between shrink-0">
            <span className="text-[11px] text-[#968FA1] flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-[#B87D9B]" />
              {isSpicy ? '18+ Spicy Deck Active' : 'Standard Deck Active'}
            </span>
            <button
              type="button"
              onClick={onEndGame}
              className="matte-pill rounded-lg px-2.5 py-1 text-[11px] font-semibold"
            >
              Switch Game
            </button>
          </div>

          <div className="flex-1 min-h-0">
            {game.type === 'truth_or_dare' && (
              <TruthOrDareBoard game={game} isSpicy={isSpicy} onAction={onGameAction} />
            )}
            {game.type === 'never_have_i_ever' && (
              <NeverHaveIEverBoard game={game} isSpicy={isSpicy} onAction={onGameAction} />
            )}
            {game.type === 'hot_seat' && (
              <HotSeatBoard game={game} isSpicy={isSpicy} onAction={onGameAction} />
            )}
            {game.type === 'would_you_rather' && (
              <WouldYouRatherBoard game={game} isSpicy={isSpicy} onAction={onGameAction} />
            )}
            {game.type === 'vibe_check' && (
              <VibeCheckBoard game={game} isSpicy={isSpicy} onAction={onGameAction} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
