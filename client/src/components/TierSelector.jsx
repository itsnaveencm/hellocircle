import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  Gamepad2,
  Globe,
  Heart,
  Lock,
  MessageSquareHeart,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import {
  GENDER_OPTIONS,
  SEEKING_OPTIONS,
  SUPPORTED_LANGUAGES,
} from '../utils/i18nRules';
import {
  COUNTRY_OPTIONS,
  MY_COUNTRY_OPTIONS,
  detectDefaultCountry,
} from '../utils/countries';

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
  presence,
  connected,
  matchPrefs,
  onUpdatePrefs,
  onSelectTier,
  autoReconnect,
  onToggleAutoReconnect,
  soundEnabled,
  onToggleSound,
  textOnlyMode,
  onToggleTextOnly,
  lobbyMediaStream = null,
  cameraStatus = 'idle',
  onRetryCamera,
  isTelegram = false,
  startParamInfo = null,
  onShareInvite,
  onOpenExternalBrowser,
}) {
  const [customTag, setCustomTag] = useState('');
  const [inviteCopied, setInviteCopied] = useState(false);
  const [showCameraPreview, setShowCameraPreview] = useState(true);
  const previewVideoRef = useRef(null);

  const hasLiveVideoTrack = Boolean(
    lobbyMediaStream?.getVideoTracks?.().some((t) => t.readyState === 'live')
  );

  useEffect(() => {
    const el = previewVideoRef.current;
    if (!el) return;
    if (showCameraPreview && lobbyMediaStream && hasLiveVideoTrack) {
      el.srcObject = lobbyMediaStream;
      el.play?.().catch(() => {});
    } else {
      el.srcObject = null;
    }
  }, [lobbyMediaStream, showCameraPreview, hasLiveVideoTrack]);

  async function handleInviteClick() {
    const result = await onShareInvite?.();
    if (result?.method === 'clipboard') {
      setInviteCopied(true);
      setTimeout(() => setInviteCopied(false), 2200);
    }
  }

  const selectedLanguage = matchPrefs?.language || user?.language || 'en';
  const selectedGender = matchPrefs?.gender || user?.gender || 'prefer_not_to_say';
  const selectedSeeking = matchPrefs?.seekingGender || user?.seekingGender || 'everyone';
  const selectedCountry =
    matchPrefs?.country && matchPrefs.country !== 'GLOBAL'
      ? matchPrefs.country
      : user?.country && user.country !== 'GLOBAL'
        ? user.country
        : detectDefaultCountry();
  const selectedSeekingCountry =
    matchPrefs?.seekingCountry || user?.seekingCountry || 'GLOBAL';
  const selectedInterests = Array.isArray(matchPrefs?.interests)
    ? matchPrefs.interests
    : Array.isArray(user?.interests) && user.interests.length > 0
      ? user.interests
      : ['Tech', 'Casual'];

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

  function launchTier(tier, soloMode = false) {
    onSelectTier(tier, {
      soloMode,
      language: selectedLanguage,
      gender: selectedGender,
      seekingGender: selectedSeeking,
      country: selectedCountry,
      seekingCountry: selectedSeekingCountry,
      interests: selectedInterests,
      textOnly: textOnlyMode,
    });
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 sm:py-8 space-y-6">
      {/* Hero Banner */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-500/15 border border-teal-400/35 px-3 py-1 text-xs font-semibold text-teal-200">
              <ShieldCheck className="w-3.5 h-3.5 text-cyan-300" />
              100% Free · Zero Paywalls · AI Protected
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.05] border border-white/10 px-2.5 py-1 text-xs text-rose-200">
              <Heart className="w-3 h-3 fill-rose-400 text-rose-400" />
              {user?.karma ?? 0} Good Vibes
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Dark Glassmorphism Theater &amp; Instant Matching
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Filter by country, gender, language, and interests — with privacy AR masks and
            synchronized mini-games built in for free.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0 self-start md:self-auto">
          <button
            type="button"
            onClick={handleInviteClick}
            className="glass-pill hover:bg-cyan-500/15 border-cyan-400/35 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-cyan-200 flex items-center gap-1.5 transition"
          >
            {inviteCopied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-300" />
                <span>Invite Link Copied!</span>
              </>
            ) : (
              <>
                <Send className="w-3.5 h-3.5 text-cyan-300" />
                <span>Invite Friends on Telegram</span>
              </>
            )}
          </button>

          <div className="glass-panel px-4 py-2.5 flex items-center gap-4 text-xs">
            <div className="flex items-center gap-2">
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  connected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                }`}
              />
              <span className="text-slate-200 font-medium">
                {connected ? 'Signaling Ready' : 'Connecting...'}
              </span>
            </div>
            <div className="h-4 w-px bg-white/10" />
            <div className="flex items-center gap-1.5 text-cyan-200 font-semibold">
              <Users className="w-4 h-4 text-cyan-400" />
              <span>{presence?.onlineCount ?? 0} online</span>
            </div>
          </div>
        </div>
      </div>

      {isTelegram && (
        <div className="glass-panel border-cyan-400/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-cyan-200 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
              Telegram Mini App Mode · Text Chat &amp; Synchronized Mini-Games
              {startParamInfo?.interest && (
                <span className="rounded-full bg-teal-500/20 border border-teal-400/40 px-2 py-0.5 text-[10px] text-teal-100">
                  Topic Prefilled: {startParamInfo.interest}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-300">
              Optimized for instant text chat &amp; 2 Truths &amp; 1 Lie without WebView camera
              popups. Want HD WebRTC video? Open in your external browser anytime.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenExternalBrowser?.()}
            className="glass-pill hover:bg-white/10 rounded-xl px-3.5 py-2 text-xs font-semibold text-white flex items-center gap-1.5 shrink-0 transition"
          >
            <ExternalLink className="w-3.5 h-3.5 text-cyan-300" />
            <span>Open in External Browser for HD Video</span>
          </button>
        </div>
      )}

      {/* Discovery & Match Settings Glass Card */}
      <div className="glass-panel p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-300">
            <Sparkles className="w-4 h-4 text-teal-400" />
            Match Filters &amp; Discovery Controls
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5 text-slate-300">
              <span>My Country:</span>
              <select
                value={selectedCountry}
                onChange={(e) => onUpdatePrefs?.({ country: e.target.value })}
                className="rounded-full bg-[#0B0E14]/90 border border-white/10 px-3 py-1 text-xs text-white focus:outline-none focus:border-cyan-400"
              >
                {MY_COUNTRY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.flag} {c.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex items-center gap-1.5 text-slate-300">
              <Globe className="w-3.5 h-3.5 text-cyan-400" />
              <span>Language:</span>
              <select
                value={selectedLanguage}
                onChange={(e) => onUpdatePrefs?.({ language: e.target.value })}
                className="rounded-full bg-[#0B0E14]/90 border border-white/10 px-3 py-1 text-xs text-white focus:outline-none focus:border-cyan-400"
              >
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.native}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          <div>
            <span className="block text-xs font-medium text-slate-400 mb-2">My Gender</span>
            <div className="flex flex-wrap gap-1.5">
              {GENDER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdatePrefs?.({ gender: opt.id })}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    selectedGender === opt.id
                      ? 'border-violet-400/60 bg-violet-500/20 text-violet-100'
                      : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-400 mb-2">
              Match Gender Filter (Free)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {SEEKING_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdatePrefs?.({ seekingGender: opt.id })}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                    selectedSeeking === opt.id
                      ? 'border-cyan-400/60 bg-teal-500/20 text-cyan-100'
                      : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-400 mb-2">
              Partner Country Filter (Free)
            </span>
            <select
              value={selectedSeekingCountry}
              onChange={(e) => onUpdatePrefs?.({ seekingCountry: e.target.value })}
              className="w-full rounded-xl bg-[#0B0E14]/90 border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
            >
              {COUNTRY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.flag} {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Interests + Instant Session Toggles */}
        <div className="pt-3 border-t border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2 flex-1">
            <span className="block text-xs font-medium text-slate-400">
              Interest Tags (up to 8)
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {Array.from(new Set([...LOBBY_INTEREST_CHIPS, ...selectedInterests])).map((chip) => {
                const active = selectedInterests.some(
                  (i) => i.toLowerCase() === chip.toLowerCase()
                );
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => toggleChip(chip)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                      active
                        ? 'border-teal-400/50 bg-teal-500/20 text-teal-100'
                        : 'border-white/10 bg-white/[0.03] text-slate-400 hover:text-white'
                    }`}
                  >
                    {chip}
                  </button>
                );
              })}

              <form onSubmit={addCustomInterest} className="inline-flex items-center gap-1">
                <input
                  type="text"
                  value={customTag}
                  onChange={(e) => setCustomTag(e.target.value)}
                  placeholder="+ Custom tag"
                  maxLength={24}
                  className="w-28 rounded-full bg-[#0B0E14]/90 border border-white/10 px-3 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                />
                <button
                  type="submit"
                  aria-label="Add custom interest"
                  className="h-7 w-7 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-cyan-300"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onToggleTextOnly?.(!textOnlyMode)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                textOnlyMode
                  ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                  : 'border-white/10 bg-white/[0.04] text-slate-300 hover:text-white'
              }`}
            >
              {textOnlyMode ? 'Text-Only Mode: ON' : 'Video + Text Ready'}
            </button>

            {!isTelegram && (
              <button
                type="button"
                onClick={() => {
                  if (!hasLiveVideoTrack && cameraStatus === 'denied') {
                    onRetryCamera?.();
                  } else {
                    setShowCameraPreview((prev) => !prev);
                  }
                }}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 transition ${
                  hasLiveVideoTrack
                    ? 'border-emerald-400/45 bg-emerald-500/15 text-emerald-100 hover:bg-emerald-500/25'
                    : cameraStatus === 'denied'
                      ? 'border-amber-400/45 bg-amber-500/15 text-amber-100 hover:bg-amber-500/25'
                      : 'border-white/10 bg-white/[0.04] text-slate-300 hover:text-white'
                }`}
              >
                {hasLiveVideoTrack ? (
                  showCameraPreview ? (
                    <Eye className="w-3.5 h-3.5 text-emerald-300" />
                  ) : (
                    <EyeOff className="w-3.5 h-3.5 text-emerald-300" />
                  )
                ) : cameraStatus === 'denied' ? (
                  <VideoOff className="w-3.5 h-3.5 text-amber-300" />
                ) : (
                  <Camera className="w-3.5 h-3.5 text-cyan-300" />
                )}
                <span>
                  {hasLiveVideoTrack
                    ? showCameraPreview
                      ? 'Your Camera Preview (Private until matched)'
                      : 'Show Camera Preview (Private)'
                    : cameraStatus === 'denied'
                      ? 'Camera Blocked — Retry'
                      : 'Initializing Camera...'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onToggleAutoReconnect?.(!autoReconnect)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 transition ${
                autoReconnect
                  ? 'border-teal-400/50 bg-teal-500/20 text-teal-100'
                  : 'border-white/10 bg-white/[0.04] text-slate-300 hover:text-white'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Auto-Next: {autoReconnect ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={() => onToggleSound?.(!soundEnabled)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 transition ${
                soundEnabled
                  ? 'border-violet-400/50 bg-violet-500/20 text-violet-100'
                  : 'border-white/10 bg-white/[0.04] text-slate-300 hover:text-white'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" />
              Chime: {soundEnabled ? 'ON' : 'OFF'}
            </button>
          </div>
        </div>

        {!isTelegram && showCameraPreview && (
          <div className="mt-4 pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="relative w-32 h-20 rounded-xl overflow-hidden bg-[#07090E] border border-white/15 shrink-0 flex items-center justify-center">
                {hasLiveVideoTrack ? (
                  <video
                    ref={previewVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover scale-x-[-1]"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-slate-500 gap-1">
                    <VideoOff className="w-4 h-4" />
                    <span className="text-[10px]">
                      {cameraStatus === 'denied' ? 'Permission Off' : 'Standby'}
                    </span>
                  </div>
                )}
                <span className="absolute bottom-1 left-1 inline-flex items-center gap-1 rounded-md bg-black/75 border border-white/10 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-200">
                  <Lock className="w-2.5 h-2.5 text-emerald-300" />
                  Private
                </span>
              </div>

              <div className="space-y-1 min-w-0">
                <div className="text-xs font-semibold text-white flex items-center gap-2 flex-wrap">
                  <span>Your Camera Preview (Private until matched)</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                      hasLiveVideoTrack
                        ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                        : cameraStatus === 'denied'
                          ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                          : 'bg-white/5 border-white/10 text-slate-300'
                    }`}
                  >
                    {hasLiveVideoTrack
                      ? 'Hardware Ready'
                      : cameraStatus === 'denied'
                        ? 'Access Needed'
                        : 'Requesting...'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {hasLiveVideoTrack
                    ? 'Camera and mic are initialized for safety readiness. Matched strangers only see your video inside an active room when your public camera is turned on.'
                    : 'Allow camera and microphone permissions to preview your video and verify device readiness before matching.'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {!hasLiveVideoTrack && (
                <button
                  type="button"
                  onClick={() => onRetryCamera?.()}
                  className="rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 px-3 py-1.5 text-xs font-semibold text-cyan-100 transition"
                >
                  Enable Camera &amp; Mic
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowCameraPreview(false)}
                className="rounded-xl border border-white/10 bg-white/[0.04] hover:bg-white/10 px-3 py-1.5 text-xs font-medium text-slate-300 transition"
              >
                Hide Preview
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Mode Launch Cards */}
      <div className="grid md:grid-cols-2 gap-5">
        <div className="glass-panel p-6 flex flex-col justify-between hover:border-cyan-400/40 transition">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-teal-500/25 to-cyan-500/20 border border-cyan-400/40 flex items-center justify-center text-cyan-300">
                <Video className="w-6 h-6" />
              </div>
              <span className="glass-pill rounded-full px-3 py-1 text-xs text-cyan-200 font-medium">
                {presence?.queues?.open ?? 0} in live queue
              </span>
            </div>

            <h2 className="text-lg font-bold text-white">Live Video &amp; Open Chat Theater</h2>
            <p className="text-sm text-slate-400 mt-2 leading-relaxed">
              Instant 1-on-1 WebRTC video or text-only discovery with PiP privacy AR masks, live
              volume control, auto-translation, safe GIF sharing, and 1-click Next Partner.
            </p>

            <ul className="mt-4 space-y-2 text-xs text-slate-300">
              <li className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
                Soft Background Blur &amp; Privacy Visor AR Masks
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
                STUN/TURN relay with automatic ICE restart &amp; AI safety moderation
              </li>
            </ul>
          </div>

          <div className="mt-6 flex flex-wrap gap-2.5">
            {isTelegram ? (
              <>
                <button
                  type="button"
                  disabled={!connected}
                  onClick={() => launchTier('open', false)}
                  className="flex-1 glass-pill hover:bg-white/10 disabled:opacity-50 rounded-xl px-4 py-2.5 text-xs font-bold text-white transition"
                >
                  Open Text Room
                </button>
                <button
                  type="button"
                  onClick={() => onOpenExternalBrowser?.()}
                  className="glow-cyan-btn rounded-xl px-4 py-2.5 text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>HD Video in Browser</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={!connected}
                onClick={() => launchTier('open', false)}
                className="flex-1 glow-cyan-btn disabled:opacity-50 rounded-xl px-4 py-2.5 text-sm font-bold transition"
              >
                Start Live Video Match
              </button>
            )}
          </div>
        </div>

        <div className="glass-panel p-6 flex flex-col justify-between hover:border-violet-400/40 transition">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-violet-500/25 to-indigo-500/20 border border-violet-400/40 flex items-center justify-center text-violet-300">
                <MessageSquareHeart className="w-6 h-6" />
              </div>
              <span className="glass-pill rounded-full px-3 py-1 text-xs text-violet-200 font-medium">
                {presence?.queues?.icebreaker ?? 0} in queue
              </span>
            </div>

            <h2 className="text-lg font-bold text-white">Tier 1 · Icebreaker &amp; Mini-Games</h2>
            <p className="text-sm text-slate-400 mt-2 leading-relaxed">
              Start gently with synchronized mini-games, 15s AI silence breakers, and strict PII
              redaction — then mutually unlock live Tier 2 video whenever you both feel ready.
            </p>

            <ul className="mt-4 space-y-2 text-xs text-slate-300">
              <li className="flex items-center gap-2">
                <Gamepad2 className="w-3.5 h-3.5 text-violet-300" />
                2 Truths &amp; 1 Lie, Would You Rather, Emoji Clue (30s)
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
                12s AI Warm-Up Host standby (max 2 sessions) until real match arrives
              </li>
            </ul>
          </div>

          <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              disabled={!connected}
              onClick={() => launchTier('icebreaker', false)}
              className={`flex-1 disabled:opacity-50 rounded-xl px-4 py-2.5 text-sm font-bold text-white transition ${
                isTelegram ? 'glow-cyan-btn !text-[#061218]' : 'bg-violet-600 hover:bg-violet-500'
              }`}
            >
              {isTelegram ? 'Start Text + Mini-Games Match' : 'Match Icebreaker'}
            </button>
            <button
              type="button"
              disabled={!connected}
              onClick={() => launchTier('icebreaker', true)}
              className="glass-pill hover:bg-white/10 disabled:opacity-50 rounded-xl px-4 py-2.5 text-xs font-semibold text-slate-200 transition"
            >
              Guided Solo Mode
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
