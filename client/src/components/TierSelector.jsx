import { useEffect, useRef } from 'react';
import { Flame, Gamepad2, Loader2, Mic, MicOff, Video, VideoOff } from 'lucide-react';

export default function TierSelector({
  activeMode = 'normal',
  connected = false,
  presence,
  onStartMatch,
  onCancelQueue,
  isSearching = false,
  lobbyMediaStream = null,
  lobbyCamOn = false,
  lobbyMicOn = false,
  onToggleLobbyCam,
  onToggleLobbyMic,
}) {
  const previewVideoRef = useRef(null);
  const isFling = activeMode === 'fling';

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

  const camVisible = lobbyCamOn && hasLiveVideoTrack;
  const queueCount = isFling
    ? presence?.queues?.fling ?? 0
    : presence?.queues?.normal ?? 0;

  return (
    <div className="flex-1 min-h-0 w-full max-w-[1440px] mx-auto p-3 sm:p-4 flex flex-col lg:flex-row gap-3 sm:gap-4 overflow-y-auto lg:overflow-hidden">
      {/* LEFT PANE (~60%): Hardware Self-Preview */}
      <div className="w-full lg:w-[60%] h-[36dvh] min-h-[200px] lg:h-auto lg:flex-1 shrink-0 bg-[#000000] border border-[#1E1B29] rounded-[6px] relative overflow-hidden flex items-center justify-center">
        {camVisible ? (
          <video
            ref={previewVideoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover scale-x-[-1]"
          />
        ) : (
          <div className="flex flex-col items-center justify-center text-center px-6 gap-2.5">
            <div className="h-12 w-12 rounded-[6px] bg-[#0C0B10] border border-[#1E1B29] flex items-center justify-center text-[#8E8A9E]">
              <VideoOff className="w-5 h-5" />
            </div>
            <div className="font-dot text-xs text-[#F4F4F5]">CAMERA OFF</div>
            <p className="text-xs text-[#8E8A9E] max-w-xs">
              {isFling
                ? 'Fling matches always start with camera and mic off until you turn them on.'
                : 'Enable your camera below or jump into text & voice mode.'}
            </p>
          </div>
        )}

        {/* Top-left status tag */}
        <div className="absolute top-3 left-3 flex items-center gap-2">
          <span className="rounded-[4px] bg-[#0C0B10] border border-[#1E1B29] px-2.5 py-1 font-dot text-[10px] text-[#F4F4F5]">
            YOU // PREVIEW
          </span>
          <span
            className={`rounded-[4px] bg-[#0C0B10] border px-2 py-1 font-tech text-[10px] ${
              camVisible
                ? 'border-[#34D399]/60 text-[#34D399]'
                : 'border-[#1E1B29] text-[#8E8A9E]'
            }`}
          >
            {camVisible ? 'CAM ON' : 'CAM OFF'}
          </span>
        </div>

        {/* Bottom-left hardware controls */}
        <div className="absolute bottom-3 left-3 flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleLobbyMic}
            title={lobbyMicOn ? 'Mute microphone' : 'Turn microphone on'}
            className={`h-9 px-3 rounded-[4px] border flex items-center gap-1.5 font-tech text-xs transition-snap active:translate-y-px ${
              lobbyMicOn
                ? 'bg-[#0C0B10] border-[#34D399] text-[#34D399]'
                : 'bg-[#0C0B10] border-[#1E1B29] text-[#8E8A9E] hover:text-[#F4F4F5]'
            }`}
          >
            {lobbyMicOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
            <span>{lobbyMicOn ? 'MIC ON' : 'MIC OFF'}</span>
          </button>

          <button
            type="button"
            onClick={onToggleLobbyCam}
            title={camVisible ? 'Turn camera off' : 'Turn camera on'}
            className={`h-9 px-3 rounded-[4px] border flex items-center gap-1.5 font-tech text-xs transition-snap active:translate-y-px ${
              camVisible
                ? 'bg-[#0C0B10] border-[#34D399] text-[#34D399]'
                : 'bg-[#0C0B10] border-[#1E1B29] text-[#8E8A9E] hover:text-[#F4F4F5]'
            }`}
          >
            {camVisible ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
            <span>{camVisible ? 'CAM ON' : 'CAM OFF'}</span>
          </button>
        </div>
      </div>

      {/* RIGHT PANE (~40%): Mode Launchpad */}
      <div className="w-full lg:w-[40%] flex-1 lg:flex-initial min-h-0 amoled-panel p-5 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-[#1E1B29] pb-3.5">
            <div className="flex items-center gap-2">
              {isFling ? (
                <Flame className="w-4 h-4 text-[#A855F7]" />
              ) : (
                <Gamepad2 className="w-4 h-4 text-[#C084FC]" />
              )}
              <h1 className="font-dot text-base text-[#F4F4F5]">
                {isFling ? 'FLING 18+' : 'NORMAL CHAT'}
              </h1>
            </div>
            <span
              className={`rounded-[4px] border px-2 py-0.5 font-tech text-[10px] ${
                isFling
                  ? 'border-[#A855F7]/60 bg-[#A855F7]/15 text-[#D8B4FE]'
                  : 'border-[#C084FC]/60 bg-[rgba(192,132,252,0.14)] text-[#C084FC]'
              }`}
            >
              {queueCount} WAITING
            </span>
          </div>

          <p className="text-xs text-[#8E8A9E] leading-relaxed">
            {isFling
              ? 'Age-verified 18+ direct matching. Both cameras and microphones start OFF when paired so you stay in control.'
              : 'Random 1-on-1 video and text chat with 5 synced flashcard games and optional in-room Travel to Fling.'}
          </p>

          <div className="space-y-2">
            <div className="rounded-[4px] border border-[#1E1B29] bg-[#000000] p-3 space-y-1">
              <div className="font-tech text-[10px] uppercase text-[#8E8A9E]">
                Session Storage
              </div>
              <div className="text-xs text-[#F4F4F5]">
                Temporary session only — chat messages and room data clear on disconnect.
              </div>
            </div>

            {!isFling && (
              <div className="rounded-[4px] border border-[#1E1B29] bg-[#000000] p-3 space-y-1">
                <div className="font-tech text-[10px] uppercase text-[#C084FC]">
                  Included Games
                </div>
                <div className="text-xs text-[#8E8A9E]">
                  Truth or Dare · Would You Rather · Never Have I Ever · Kiss Marry Skip · Hot Seat
                </div>
              </div>
            )}

            {isFling && (
              <div className="rounded-[4px] border border-[#A855F7]/40 bg-[#000000] p-3 space-y-1">
                <div className="font-tech text-[10px] uppercase text-[#A855F7]">
                  18+ Privacy Default
                </div>
                <div className="text-xs text-[#F4F4F5]">
                  Cam &amp; mic start muted on match. Games and Travel bridge are disabled in Fling.
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="pt-2 border-t border-[#1E1B29]">
          {!isSearching ? (
            <button
              type="button"
              disabled={!connected}
              onClick={() => onStartMatch?.(activeMode)}
              className={`w-full disabled:opacity-40 py-3 px-4 font-dot text-xs uppercase tracking-wider active:translate-y-px ${
                isFling ? 'btn-fling' : 'btn-accent'
              }`}
            >
              {!connected
                ? 'CONNECTING...'
                : isFling
                  ? 'ENTER FLING 18+'
                  : 'START NORMAL CHAT'}
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <div
                className={`flex-1 rounded-[4px] bg-[#000000] border py-3 px-4 flex items-center justify-center gap-2 text-xs font-tech text-[#F4F4F5] ${
                  isFling ? 'border-[#A855F7]' : 'border-[#C084FC]'
                }`}
              >
                <Loader2
                  className={`w-3.5 h-3.5 animate-spin ${
                    isFling ? 'text-[#A855F7]' : 'text-[#C084FC]'
                  }`}
                />
                <span>MATCHING ({isFling ? 'FLING 18+' : 'NORMAL'})...</span>
              </div>
              <button
                type="button"
                onClick={onCancelQueue}
                className="rounded-[4px] bg-[#000000] border border-[#F43F5E] text-[#F43F5E] hover:bg-[#F43F5E]/15 py-3 px-4 font-tech text-xs uppercase transition-snap active:translate-y-px"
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
