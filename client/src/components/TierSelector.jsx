import { useEffect, useRef, useState } from 'react';
import {
  Flame,
  Gamepad2,
  Loader2,
  Mic,
  MicOff,
  Plus,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import { GENDER_OPTIONS, SEEKING_OPTIONS } from '../utils/i18nRules';
import { COUNTRY_OPTIONS } from '../utils/countries';

const LOBBY_INTEREST_CHIPS = [
  'Music',
  'Tech',
  'Movies',
  'Gaming',
  'Travel',
  'Deep Talks',
  'Casual',
  'Language Exchange',
];

export default function TierSelector({
  user,
  connected,
  matchPrefs,
  onUpdatePrefs,
  onStartMatch,
  onCancelQueue,
  isSearching = false,
  lobbyMediaStream = null,
  lobbyCamOn = false,
  lobbyMicOn = false,
  onToggleLobbyCam,
  onToggleLobbyMic,
}) {
  const [interestsOpen, setInterestsOpen] = useState(false);
  const [customTag, setCustomTag] = useState('');
  const previewVideoRef = useRef(null);
  const popoverRef = useRef(null);

  const hasLiveVideoTrack = Boolean(
    lobbyMediaStream?.getVideoTracks?.().some((t) => t.readyState === 'live')
  );

  useEffect(() => {
    const el = previewVideoRef.current;
    if (!el) return;
    if (lobbyCamOn && lobbyMediaStream && hasLiveVideoTrack) {
      el.srcObject = lobbyMediaStream;
      el.play?.().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [lobbyMediaStream, lobbyCamOn, hasLiveVideoTrack]);

  useEffect(() => {
    if (!interestsOpen) return undefined;
    const onPointerDown = (e) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target)) {
        setInterestsOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [interestsOpen]);

  const selectedGender = ['man', 'woman', 'other'].includes(matchPrefs?.gender || user?.gender)
    ? matchPrefs?.gender || user?.gender
    : 'other';
  const selectedSeeking = ['everyone', 'women', 'men'].includes(
    matchPrefs?.seekingGender || user?.seekingGender
  )
    ? matchPrefs?.seekingGender || user?.seekingGender
    : 'everyone';
  const selectedSeekingCountry =
    matchPrefs?.seekingCountry || user?.seekingCountry || 'GLOBAL';
  const selectedInterests = Array.isArray(matchPrefs?.interests)
    ? matchPrefs.interests
    : Array.isArray(user?.interests)
      ? user.interests
      : [];

  function toggleChip(chip) {
    const exists = selectedInterests.some((i) => i.toLowerCase() === chip.toLowerCase());
    const next = exists
      ? selectedInterests.filter((i) => i.toLowerCase() !== chip.toLowerCase())
      : selectedInterests.length >= 8
        ? selectedInterests
        : [...selectedInterests, chip];
    onUpdatePrefs?.({ interests: next });
  }

  function addCustomInterest(e) {
    e.preventDefault();
    const clean = customTag.trim().slice(0, 24);
    if (!clean) return;
    if (!selectedInterests.some((i) => i.toLowerCase() === clean.toLowerCase())) {
      onUpdatePrefs?.({ interests: [...selectedInterests.slice(0, 7), clean] });
    }
    setCustomTag('');
  }

  const camVisible = lobbyCamOn && hasLiveVideoTrack;
  const statusPillText = camVisible
    ? lobbyMicOn
      ? 'Your camera is on • Ready'
      : 'Your camera is on • Mic muted'
    : lobbyMicOn
      ? 'Mic on • Camera off • Ready'
      : 'Mic & Cam muted • Text mode ready';

  return (
    <div className="flex-1 min-h-0 w-full max-w-[1440px] mx-auto px-3 sm:px-4 py-2.5 sm:py-4 flex flex-col lg:flex-row gap-3 sm:gap-4 overflow-y-auto lg:overflow-hidden">
      {/* LEFT COLUMN (~55%): Private Self-Preview Card */}
      <div className="w-full lg:w-[55%] h-[32dvh] min-h-[190px] max-h-[260px] lg:h-auto lg:max-h-none lg:flex-1 shrink-0 matte-panel relative overflow-hidden flex items-center justify-center bg-[#1C1924]">
        {camVisible ? (
          <video
            ref={previewVideoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover scale-x-[-1]"
          />
        ) : (
          <div className="flex flex-col items-center justify-center text-center px-6 gap-3">
            <div className="h-16 w-16 rounded-full bg-[#262230] border border-[#EDEAEF]/10 flex items-center justify-center text-[#968FA1]">
              <VideoOff className="w-7 h-7" />
            </div>
            <p className="text-sm font-medium text-[#968FA1] max-w-xs">
              Camera is off — you can still match and chat via text
            </p>
          </div>
        )}

        {/* Top-left subtle pill */}
        <div className="absolute top-3.5 left-3.5 rounded-full bg-[#131118]/90 border border-[#EDEAEF]/10 px-3 py-1.5 text-[11px] font-medium text-[#EDEAEF]">
          Camera preview — only you see this until matched
        </div>

        {/* Bottom-left stacked circular hardware toggles + status pill */}
        <div className="absolute bottom-3.5 left-3.5 flex items-end gap-3">
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={onToggleLobbyMic}
              title={lobbyMicOn ? 'Mute microphone' : 'Turn microphone on'}
              className={`h-10 w-10 rounded-full border flex items-center justify-center transition ${
                lobbyMicOn
                  ? 'bg-[#262230] border-[#EDEAEF]/15 text-[#EDEAEF] hover:bg-[#2e293a]'
                  : 'bg-[#131118] border-[#D66868]/50 text-[#D66868]'
              }`}
            >
              {lobbyMicOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onToggleLobbyCam}
              title={camVisible ? 'Turn camera off' : 'Turn camera on'}
              className={`h-10 w-10 rounded-full border flex items-center justify-center transition ${
                camVisible
                  ? 'bg-[#262230] border-[#EDEAEF]/15 text-[#EDEAEF] hover:bg-[#2e293a]'
                  : 'bg-[#131118] border-[#D66868]/50 text-[#D66868]'
              }`}
            >
              {camVisible ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
            </button>
          </div>

          <div className="rounded-full bg-[#131118]/90 border border-[#EDEAEF]/10 px-3.5 py-1.5 text-xs font-medium text-[#EDEAEF]">
            {statusPillText}
          </div>
        </div>
      </div>

      {/* RIGHT COLUMN (~45%): Clean Match Launchpad + Concise Tab Guide */}
      <div className="w-full lg:w-[45%] flex-1 lg:flex-initial min-h-0 matte-panel p-4 sm:p-5 flex flex-col justify-between gap-3 sm:gap-4 lg:overflow-hidden">
        {/* Top Filters Section */}
        <div className="space-y-3.5">
          <div>
            <h1 className="text-lg font-bold text-[#EDEAEF] tracking-tight">
              Meet someone new
            </h1>
            <p className="text-xs text-[#968FA1] mt-0.5">
              100% real-human pairing. Set your preferences and jump right in.
            </p>
          </div>

          {/* 1. I am */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#968FA1]">I am</label>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#131118] border border-[#EDEAEF]/10 p-1">
              {GENDER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isSearching}
                  onClick={() => onUpdatePrefs?.({ gender: opt.id })}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    selectedGender === opt.id
                      ? 'bg-[#B87D9B] text-[#131118]'
                      : 'text-[#968FA1] hover:text-[#EDEAEF]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 2. Seeking */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#968FA1]">Seeking</label>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#131118] border border-[#EDEAEF]/10 p-1">
              {SEEKING_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isSearching}
                  onClick={() => onUpdatePrefs?.({ seekingGender: opt.id })}
                  className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                    selectedSeeking === opt.id
                      ? 'bg-[#B87D9B] text-[#131118]'
                      : 'text-[#968FA1] hover:text-[#EDEAEF]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 3. Region & 4. + Add Interests (Optional) */}
          <div className="grid sm:grid-cols-2 gap-3 items-end">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[#968FA1]">Region</label>
              <select
                disabled={isSearching}
                value={selectedSeekingCountry}
                onChange={(e) => onUpdatePrefs?.({ seekingCountry: e.target.value })}
                className="w-full rounded-xl bg-[#262230] border border-[#EDEAEF]/10 px-3 py-2 text-xs font-medium text-[#EDEAEF] focus:outline-none focus:border-[#B87D9B]"
              >
                {COUNTRY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.flag} {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative" ref={popoverRef}>
              <button
                type="button"
                disabled={isSearching}
                onClick={() => setInterestsOpen((v) => !v)}
                className="w-full rounded-xl bg-[#262230] hover:bg-[#2e293a] border border-[#EDEAEF]/10 px-3 py-2 text-xs font-semibold text-[#EDEAEF] flex items-center justify-center gap-1.5 transition"
              >
                <Plus className="w-3.5 h-3.5 text-[#B87D9B]" />
                <span>
                  {selectedInterests.length > 0
                    ? `Interests (${selectedInterests.length})`
                    : '+ Add Interests (Optional)'}
                </span>
              </button>

              {interestsOpen && (
                <div className="absolute right-0 bottom-11 z-30 w-72 matte-panel p-3.5 space-y-3 bg-[#1C1924] border border-[#EDEAEF]/15">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[#EDEAEF]">
                      Optional Interests (max 8)
                    </span>
                    <button
                      type="button"
                      onClick={() => setInterestsOpen(false)}
                      className="text-[#968FA1] hover:text-[#EDEAEF]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {Array.from(new Set([...LOBBY_INTEREST_CHIPS, ...selectedInterests])).map(
                      (chip) => {
                        const active = selectedInterests.some(
                          (i) => i.toLowerCase() === chip.toLowerCase()
                        );
                        return (
                          <button
                            key={chip}
                            type="button"
                            onClick={() => toggleChip(chip)}
                            className={`rounded-full px-2.5 py-1 text-[11px] font-medium border transition ${
                              active
                                ? 'bg-[#B87D9B] border-[#B87D9B] text-[#131118]'
                                : 'bg-[#262230] border-[#EDEAEF]/10 text-[#968FA1] hover:text-[#EDEAEF]'
                            }`}
                          >
                            {chip}
                          </button>
                        );
                      }
                    )}
                  </div>

                  <form onSubmit={addCustomInterest} className="flex gap-1.5">
                    <input
                      type="text"
                      value={customTag}
                      onChange={(e) => setCustomTag(e.target.value)}
                      placeholder="Custom interest..."
                      maxLength={24}
                      className="flex-1 rounded-lg bg-[#131118] border border-[#EDEAEF]/10 px-2.5 py-1.5 text-xs text-[#EDEAEF] placeholder:text-[#968FA1]/60 focus:outline-none focus:border-[#B87D9B]"
                    />
                    <button
                      type="submit"
                      className="btn-rose rounded-lg px-3 py-1.5 text-xs"
                    >
                      Add
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Concise "What's Inside" Strip (3 Compact 1-Line Info Pills) */}
        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#968FA1]">
            What&apos;s Inside
          </div>
          <div className="space-y-1.5">
            <div className="rounded-xl bg-[#131118] border border-[#EDEAEF]/10 px-3 py-2 flex items-center gap-2.5 text-xs">
              <Video className="w-3.5 h-3.5 text-[#B87D9B] shrink-0" />
              <div className="truncate">
                <strong className="text-[#EDEAEF]">Video &amp; Chat</strong>
                <span className="text-[#968FA1]"> — 1-on-1 live video with instant text chat; mute mic or cam anytime.</span>
              </div>
            </div>

            <div className="rounded-xl bg-[#131118] border border-[#EDEAEF]/10 px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5 min-w-0">
                <Gamepad2 className="w-3.5 h-3.5 text-[#B87D9B] shrink-0" />
                <div className="truncate">
                  <strong className="text-[#EDEAEF]">Games Tab</strong>
                  <span className="text-[#968FA1]"> — Truth or Dare, Hot Seat &amp; 3 more.</span>
                </div>
              </div>
              {onPreviewGames && (
                <button type="button" onClick={onPreviewGames} className="shrink-0 rounded-lg bg-[#262230] hover:bg-[#2e293a] border border-[#B87D9B]/40 px-2.5 py-1 text-[11px] font-semibold text-[#B87D9B]">
                  Play Solo
                </button>
              )}
            </div>

            <div className="rounded-xl bg-[#131118] border border-[#EDEAEF]/10 px-3 py-2 flex items-center gap-2.5 text-xs">
              <Flame className="w-3.5 h-3.5 text-[#D66868] shrink-0" />
              <div className="truncate">
                <strong className="text-[#EDEAEF]">18+ Unlock</strong>
                <span className="text-[#968FA1]"> — Private adult chat &amp; spicy game decks open only when both agree.</span>
              </div>
            </div>
          </div>
        </div>

        {/* Primary CTA Button */}
        <div>
          {!isSearching ? (
            <button
              type="button"
              disabled={!connected}
              onClick={onStartMatch}
              className="w-full btn-rose disabled:opacity-50 rounded-xl py-3 px-4 text-sm"
            >
              {connected ? 'Start Video Chat' : 'Connecting...'}
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <div className="flex-1 rounded-xl bg-[#262230] border border-[#B87D9B]/40 py-3 px-4 flex items-center justify-center gap-2 text-sm font-semibold text-[#EDEAEF]">
                <Loader2 className="w-4 h-4 animate-spin text-[#B87D9B]" />
                <span>Finding someone to talk to...</span>
              </div>
              <button
                type="button"
                onClick={onCancelQueue}
                className="matte-pill rounded-xl py-3 px-4 text-sm font-semibold text-[#EDEAEF]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
