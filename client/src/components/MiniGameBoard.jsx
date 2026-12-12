import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Clock,
  Gamepad2,
  RefreshCw,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';

const QUICK_EMOJIS = ['🌅', '☕', '⛺', '🎬', '🚀', '🌧️', '🔥', '✨', '🌊', '🍕', '🎵', '❄️'];

export default function MiniGameBoard({
  socket,
  roomData,
  user,
  game,
  prompt,
  isBotRoom = false,
  onCloseBoard,
}) {
  const [truth1, setTruth1] = useState('');
  const [truth2, setTruth2] = useState('');
  const [lieText, setLieText] = useState('');
  const [emojiInput, setEmojiInput] = useState('');
  const [emojiGuessInput, setEmojiGuessInput] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(30);

  useEffect(() => {
    if (!game || game.type !== 'emoji_clue' || game.revealed || !game.turnDeadline) {
      return undefined;
    }
    const tick = () => {
      setSecondsLeft(Math.max(0, Math.ceil((game.turnDeadline - Date.now()) / 1000)));
    };
    const immediate = setTimeout(tick, 0);
    const timer = setInterval(tick, 500);
    return () => {
      clearTimeout(immediate);
      clearInterval(timer);
    };
  }, [game]);

  const startGame = (gameType) => {
    socket?.emit('game:start', { roomId: roomData.roomId, gameType });
  };

  const endGame = () => {
    socket?.emit('game:end', { roomId: roomData.roomId });
  };

  const nextRound = () => {
    socket?.emit('game:next_round', { roomId: roomData.roomId });
  };

  const handleNextPrompt = () => {
    socket?.emit('icebreaker:next-prompt', { roomId: roomData.roomId });
  };

  const submitTwoTruths = (e) => {
    e.preventDefault();
    if (!truth1.trim() || !truth2.trim() || !lieText.trim()) return;
    socket?.emit('game:submit', {
      roomId: roomData.roomId,
      payload: {
        statements: [truth1.trim(), truth2.trim(), lieText.trim()],
        lieIndex: 2,
      },
    });
    setTruth1('');
    setTruth2('');
    setLieText('');
  };

  const voteTwoTruths = (guessIndex) => {
    socket?.emit('game:vote', {
      roomId: roomData.roomId,
      payload: { guessIndex },
    });
  };

  const voteWouldYouRather = (choice) => {
    socket?.emit('game:vote', {
      roomId: roomData.roomId,
      payload: { choice },
    });
  };

  const submitEmojis = (e) => {
    e.preventDefault();
    if (!emojiInput.trim()) return;
    socket?.emit('game:submit', {
      roomId: roomData.roomId,
      payload: { emojis: emojiInput.trim() },
    });
    setEmojiInput('');
  };

  const submitEmojiGuess = (guessValue) => {
    const clean = String(guessValue || '').trim();
    if (!clean) return;
    socket?.emit('game:vote', {
      roomId: roomData.roomId,
      payload: { guess: clean },
    });
    setEmojiGuessInput('');
  };

  const peerLabel = isBotRoom ? 'AI Host' : roomData.isSolo ? 'Guide' : 'Stranger';
  const myScore = game?.scores?.[user.id] ?? 0;
  const partnerScoreId = isBotRoom
    ? roomData.partner?.userId
    : roomData.isSolo
      ? 'guide_companion'
      : roomData.partner?.userId;
  const partnerScore = partnerScoreId ? game?.scores?.[partnerScoreId] ?? 0 : 0;

  return (
    <div className="glass-panel p-3.5 space-y-3 shrink-0">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="h-7 w-7 rounded-lg bg-gradient-to-br from-teal-500/25 to-violet-500/25 border border-teal-400/30 flex items-center justify-center text-cyan-300 shrink-0">
            <Gamepad2 className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-white truncate">
              {game
                ? game.type === 'two_truths'
                  ? `2 Truths & 1 Lie · R${game.round || 1}`
                  : game.type === 'would_you_rather'
                    ? `Would You Rather · R${game.round || 1}`
                    : `Emoji Clue · R${game.round || 1}`
                : 'Interactive Mini-Games'}
            </h3>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {game ? (
            <>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-semibold text-cyan-300">
                <Trophy className="w-3 h-3 text-amber-300" />
                {myScore}–{partnerScore}
              </span>
              <button
                type="button"
                onClick={endGame}
                className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-medium text-slate-300 transition"
              >
                Switch
              </button>
            </>
          ) : (
            onCloseBoard && (
              <button
                type="button"
                onClick={onCloseBoard}
                title="Collapse Mini-Game Card"
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )
          )}
        </div>
      </div>

      {/* Icebreaker Prompt Strip (when in Tier 1 & no active game) */}
      {!game && roomData.roomType === 'icebreaker' && prompt && (
        <div className="rounded-xl bg-white/[0.03] border border-white/10 px-3 py-2 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-teal-300">
              <Sparkles className="w-3 h-3" />
              Icebreaker Card
            </div>
            <p className="text-[11px] text-slate-200 leading-snug mt-0.5 line-clamp-2">{prompt}</p>
          </div>
          <button
            type="button"
            onClick={handleNextPrompt}
            title="New Icebreaker Card"
            className="shrink-0 p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Game Selector Cards */}
      {!game && (
        <div className="grid grid-cols-3 gap-2">
          {[
            { id: 'two_truths', title: '2 Truths 1 Lie', desc: 'Spot the bluff' },
            { id: 'would_you_rather', title: 'Would You Rather', desc: 'Compare vibes' },
            { id: 'emoji_clue', title: 'Emoji Clue', desc: '30s guesser' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => startGame(item.id)}
              className="text-left p-2.5 rounded-xl bg-white/[0.03] hover:bg-teal-500/10 border border-white/10 hover:border-teal-400/40 transition group"
            >
              <p className="text-[11px] font-semibold text-white group-hover:text-cyan-200 leading-tight">
                {item.title}
              </p>
              <p className="text-[10px] text-slate-400 mt-0.5">{item.desc}</p>
            </button>
          ))}
        </div>
      )}

      {/* GAME 1: 2 Truths & 1 Lie */}
      {game?.type === 'two_truths' && (
        <div className="space-y-2.5">
          {(!game.statements || game.statements.length === 0) && (
            <form onSubmit={submitTwoTruths} className="space-y-2">
              <p className="text-[11px] text-slate-300">
                Enter 2 truths and 1 lie — shuffled automatically for {peerLabel}.
              </p>
              <div className="grid grid-cols-1 gap-1.5">
                <input
                  type="text"
                  value={truth1}
                  onChange={(e) => setTruth1(e.target.value)}
                  placeholder="Truth #1..."
                  maxLength={120}
                  className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14]/80 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400/60"
                />
                <input
                  type="text"
                  value={truth2}
                  onChange={(e) => setTruth2(e.target.value)}
                  placeholder="Truth #2..."
                  maxLength={120}
                  className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14]/80 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400/60"
                />
                <input
                  type="text"
                  value={lieText}
                  onChange={(e) => setLieText(e.target.value)}
                  placeholder="The Lie..."
                  maxLength={120}
                  className="px-2.5 py-1.5 rounded-lg bg-[#0B0E14]/80 border border-rose-400/35 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-rose-400"
                />
              </div>
              <button
                type="submit"
                disabled={!truth1.trim() || !truth2.trim() || !lieText.trim()}
                className="w-full py-1.5 rounded-lg glow-cyan-btn disabled:opacity-40 text-xs font-bold transition"
              >
                Send Shuffled Cards
              </button>
            </form>
          )}

          {Array.isArray(game.statements) && game.statements.length === 3 && (
            <div className="space-y-2">
              <p className="text-[11px] text-slate-300">
                {game.revealed
                  ? game.authorId === user.id
                    ? game.correct
                      ? `${peerLabel} spotted your lie!`
                      : `You fooled ${peerLabel}!`
                    : game.correct
                      ? `You spotted ${peerLabel}'s lie!`
                      : `${peerLabel} fooled you!`
                  : game.authorId === user.id && !roomData.isSolo
                    ? `Waiting for ${peerLabel} to pick the lie...`
                    : `Guess ${peerLabel}'s Lie!`}
              </p>

              <div className="space-y-1.5">
                {game.statements.map((stmt, idx) => {
                  const isLie = game.revealed && game.lieIndex === idx;
                  const isPicked = game.guessIndex === idx;
                  const canVote =
                    !game.revealed && (game.authorId !== user.id || roomData.isSolo);

                  return (
                    <button
                      key={`${idx}-${stmt.slice(0, 12)}`}
                      type="button"
                      disabled={!canVote}
                      onClick={() => voteTwoTruths(idx)}
                      className={`w-full text-left px-3 py-2 rounded-xl border text-xs transition flex items-center justify-between gap-2 ${
                        game.revealed
                          ? isLie
                            ? 'bg-rose-500/15 border-rose-400/60 text-rose-100'
                            : 'bg-teal-500/10 border-teal-400/35 text-teal-100'
                          : canVote
                            ? 'bg-white/[0.04] hover:bg-cyan-500/10 border-white/10 hover:border-cyan-400/50 text-slate-100 cursor-pointer'
                            : 'bg-white/[0.03] border-white/10 text-slate-300'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className={`h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                            isPicked
                              ? 'border-cyan-400 bg-cyan-400/20 text-cyan-300'
                              : 'border-white/20 text-transparent'
                          }`}
                        >
                          <Check className="w-2.5 h-2.5" />
                        </span>
                        <span className="truncate">{stmt}</span>
                      </span>
                      {game.revealed && (
                        <span className="shrink-0 text-[9px] font-bold uppercase px-2 py-0.5 rounded-full bg-black/40 border border-white/10">
                          {isLie ? 'LIE' : 'TRUTH'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {game.revealed && (
                <button
                  type="button"
                  onClick={nextRound}
                  className="w-full py-1.5 rounded-lg glow-cyan-btn text-xs font-bold transition"
                >
                  Next Round
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* GAME 2: Would You Rather */}
      {game?.type === 'would_you_rather' && game.prompt && (
        <div className="space-y-2.5">
          <p className="text-xs font-medium text-slate-100">{game.prompt.question}</p>
          <div className="grid grid-cols-2 gap-2">
            {['A', 'B'].map((opt) => {
              const label = opt === 'A' ? game.prompt.optionA : game.prompt.optionB;
              const pickedByMe = game.myVote === opt;
              const voters = game.revealed
                ? Object.entries(game.votes || {})
                    .filter(([, v]) => v.choice === opt)
                    .map(([uid]) => (uid === user.id ? 'You' : peerLabel))
                : [];

              return (
                <button
                  key={opt}
                  type="button"
                  disabled={Boolean(game.revealed || game.myVote)}
                  onClick={() => voteWouldYouRather(opt)}
                  className={`text-left p-2.5 rounded-xl border transition space-y-1 ${
                    pickedByMe
                      ? 'bg-teal-500/15 border-cyan-400/60 text-white'
                      : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/10 text-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-cyan-300">Option {opt}</span>
                    {pickedByMe && <Check className="w-3.5 h-3.5 text-cyan-300" />}
                  </div>
                  <p className="text-[11px] leading-snug">{label}</p>
                  {game.revealed && voters.length > 0 && (
                    <p className="text-[10px] font-semibold text-emerald-300">
                      {voters.join(', ')}
                    </p>
                  )}
                </button>
              );
            })}
          </div>

          {!game.revealed && game.myVote && (
            <p className="text-[11px] text-slate-400">
              Locked in! Waiting for {peerLabel}...
            </p>
          )}

          {game.revealed && (
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                  game.matched
                    ? 'bg-teal-500/15 border border-teal-400/40 text-teal-200'
                    : 'bg-violet-500/15 border border-violet-400/40 text-violet-200'
                }`}
              >
                <CheckCircle2 className="w-3 h-3" />
                {game.matched ? 'Same Wavelength! (+1)' : 'Opposite Vibes!'}
              </span>
              <button
                type="button"
                onClick={nextRound}
                className="px-3 py-1 rounded-lg glow-cyan-btn text-[11px] font-bold transition"
              >
                Next Prompt
              </button>
            </div>
          )}
        </div>
      )}

      {/* GAME 3: Emoji Clue */}
      {game?.type === 'emoji_clue' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between text-[11px] text-slate-300">
            <span>
              Clue Giver:{' '}
              <strong className="text-white">
                {game.clueGiverId === user.id ? 'You' : peerLabel}
              </strong>
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-amber-300 font-semibold">
              <Clock className="w-3 h-3" />
              {secondsLeft}s
            </span>
          </div>

          {game.clueGiverId === user.id ? (
            <div className="space-y-2">
              <div className="px-2.5 py-1.5 rounded-lg bg-violet-500/15 border border-violet-400/30 text-[11px] text-violet-100">
                Secret Word: <strong className="text-white">{game.secretWord}</strong>
              </div>
              {!game.emojis ? (
                <form onSubmit={submitEmojis} className="space-y-1.5">
                  <div className="flex flex-wrap gap-1">
                    {QUICK_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setEmojiInput((prev) => `${prev}${em}`)}
                        className="px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 border border-white/10 text-sm"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={emojiInput}
                      onChange={(e) => setEmojiInput(e.target.value)}
                      placeholder="Tap emojis..."
                      maxLength={24}
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#0B0E14]/80 border border-white/10 text-xs text-white focus:outline-none focus:border-cyan-400/60"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg glow-cyan-btn text-xs font-bold"
                    >
                      Send
                    </button>
                  </div>
                </form>
              ) : (
                <p className="text-xs text-slate-200">
                  Clue sent: <span className="text-lg ml-1">{game.emojis}</span>
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {!game.emojis ? (
                <p className="text-[11px] text-slate-400">
                  Waiting for {peerLabel} to send emojis...
                </p>
              ) : (
                <>
                  <div className="p-2 rounded-xl bg-[#0B0E14]/80 border border-white/10 text-center text-xl tracking-widest">
                    {game.emojis}
                  </div>
                  {!game.revealed && Array.isArray(game.options) && (
                    <div className="grid grid-cols-2 gap-1.5">
                      {game.options.map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => submitEmojiGuess(opt)}
                          className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-teal-500/15 border border-white/10 hover:border-cyan-400/50 text-[11px] font-medium text-slate-100 transition"
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  )}
                  {!game.revealed && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        submitEmojiGuess(emojiGuessInput);
                      }}
                      className="flex gap-1.5"
                    >
                      <input
                        type="text"
                        value={emojiGuessInput}
                        onChange={(e) => setEmojiGuessInput(e.target.value)}
                        placeholder="Or type guess..."
                        className="flex-1 px-2.5 py-1 rounded-lg bg-[#0B0E14]/80 border border-white/10 text-[11px] text-white focus:outline-none focus:border-cyan-400/60"
                      />
                      <button
                        type="submit"
                        className="px-2.5 py-1 rounded-lg glow-cyan-btn text-[11px] font-bold"
                      >
                        Guess
                      </button>
                    </form>
                  )}
                </>
              )}
            </div>
          )}

          {game.revealed && (
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-[11px] font-semibold ${
                  game.correct ? 'text-teal-300' : 'text-amber-300'
                }`}
              >
                {game.correct
                  ? `Correct! "${game.secretWord}"`
                  : `Answer: "${game.secretWord}"`}
              </span>
              <button
                type="button"
                onClick={nextRound}
                className="px-3 py-1 rounded-lg glow-cyan-btn text-[11px] font-bold"
              >
                Next Round
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
