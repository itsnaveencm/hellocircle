import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Flag,
  Flame,
  Gamepad2,
  Image as ImageIcon,
  LogOut,
  Mic,
  MicOff,
  Send,
  SkipForward,
  Smile,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { DEFAULT_ICE_SERVERS, useSilentObserverPeer } from '../hooks/useSocket';
import {
  CHAT_EMOJIS,
  SAFE_GIF_CARDS,
  prepareSafeImageAttachment,
} from '../utils/safeMediaPresets';
import { playMatchChime } from '../utils/soundEffects';
import GamesTheater, { getGameTitle } from './GamesTheater';
import ReportModal from './ReportModal';

function readPreferredBool(storageKey, fallback) {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
  } catch {
    // ignore storage access errors
  }
  return Boolean(fallback);
}

function writePreferredBool(storageKey, value) {
  try {
    localStorage.setItem(storageKey, value ? 'true' : 'false');
  } catch {
    // ignore storage access errors
  }
}

export default function TheaterWorkspace({
  apiUrl,
  token,
  user,
  socket,
  roomData,
  mode,
  initialCamOn = true,
  initialMicOn = true,
  onLeave,
  onNextMatch,
  onModeChange,
  onVerifyAge18,
  onGuestUpgrade,
  isTelegram = false,
  getRawMediaStream,
  ensureRawMediaStream,
  onReplaceRawMediaStream,
  onPublicMediaStateChange,
  safetyAuthorized,
  safetyAuthorizationRef,
  onObserverActiveChange,
}) {
  const initialMode = mode || roomData?.mode || 'normal';
  const [roomMode, setRoomMode] = useState(initialMode); // 'normal' | 'fling'
  const [viewMode, setViewMode] = useState(
    initialMode === 'fling' ? 'cam' : roomData?.viewMode || 'cam'
  ); // 'cam' | 'game'

  const isFling = roomMode === 'fling';
  const accentBg = isFling ? 'bg-[#A855F7]' : 'bg-[#C084FC]';
  const accentText = isFling ? 'text-[#A855F7]' : 'text-[#C084FC]';
  const accentBorder = isFling ? 'border-[#A855F7]' : 'border-[#C084FC]';

  // Chat & room state
  const [messages, setMessages] = useState(() => [
    {
      id: `sys_welcome_${roomData.roomId}`,
      isSystem: true,
      text:
        initialMode === 'fling'
          ? 'Matched in Fling (18+). Camera and mic start muted.'
          : 'Matched with Partner. Say hello!',
      timestamp: new Date().toISOString(),
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [partnerLeft, setPartnerLeft] = useState(false);
  const [modAlert, setModAlert] = useState(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);

  // Travel to Fling state (Normal Chat only)
  const [travelInvite, setTravelInvite] = useState(null); // { fromSocketId }
  const [pendingAgeVerifyAction, setPendingAgeVerifyAction] = useState(null); // null | 'request' | 'accept'
  const [verifyingAge, setVerifyingAge] = useState(false);
  const [travelNotice, setTravelNotice] = useState('');

  // Games state (Normal Chat only)
  const [game, setGame] = useState(null);

  // Compute initial media states based on mode
  const resolveStartMedia = useCallback(
    (targetMode) => {
      if (targetMode === 'fling') {
        return { cam: false, mic: false };
      }
      return {
        cam: readPreferredBool('hc_preferred_cam', initialCamOn),
        mic: readPreferredBool('hc_preferred_mic', initialMicOn),
      };
    },
    [initialCamOn, initialMicOn]
  );

  const initialMedia = resolveStartMedia(initialMode);
  const [micEnabled, setMicEnabled] = useState(initialMedia.mic);
  const [camEnabled, setCamEnabled] = useState(initialMedia.cam);
  const [remoteMuted, setRemoteMuted] = useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [remoteMediaState, setRemoteMediaState] = useState({
    audioEnabled: Boolean(roomData?.partner?.micOn ?? !isFling),
    videoEnabled: Boolean(roomData?.partner?.camOn ?? !isFling),
  });

  // WebRTC & DOM refs
  const pcRef = useRef(null);
  const publicStreamRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const streamInitPromiseRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const iceRestartAttemptedRef = useRef(false);
  const autoStartAttemptedRef = useRef(false);
  const messagesEndRef = useRef(null);
  const typingTimerRef = useRef(null);
  const fileInputRef = useRef(null);

  const micEnabledRef = useRef(initialMedia.mic);
  const camEnabledRef = useRef(initialMedia.cam);
  const viewModeRef = useRef(viewMode);
  const roomModeRef = useRef(roomMode);

  useEffect(() => {
    micEnabledRef.current = micEnabled;
  }, [micEnabled]);

  useEffect(() => {
    camEnabledRef.current = camEnabled;
  }, [camEnabled]);

  useEffect(() => {
    viewModeRef.current = viewMode;
  }, [viewMode]);

  useEffect(() => {
    roomModeRef.current = roomMode;
  }, [roomMode]);

  // Sync mode prop changes if App.jsx updates mode
  useEffect(() => {
    if (mode && mode !== roomModeRef.current) {
      setRoomMode(mode);
      if (mode === 'fling') {
        setViewMode('cam');
        setGame(null);
      }
    }
  }, [mode]);

  // Play match chime on room entry and reset room state strictly on roomId change
  useEffect(() => {
    playMatchChime(true);
  }, [roomData.roomId]);

  const prevRoomIdRef = useRef(roomData.roomId);
  useEffect(() => {
    if (prevRoomIdRef.current === roomData.roomId) return;
    prevRoomIdRef.current = roomData.roomId;
    const nextMode = mode || roomData?.mode || 'normal';
    const nextMedia = resolveStartMedia(nextMode);
    setRoomMode(nextMode);
    setViewMode(nextMode === 'fling' ? 'cam' : roomData?.viewMode || 'cam');
    setMicEnabled(nextMedia.mic);
    setCamEnabled(nextMedia.cam);
    micEnabledRef.current = nextMedia.mic;
    camEnabledRef.current = nextMedia.cam;
    setPartnerLeft(false);
    setPartnerTyping(false);
    setTravelInvite(null);
    setPendingAgeVerifyAction(null);
    setTravelNotice('');
    setGame(null);
    setMessages([
      {
        id: `sys_welcome_${roomData.roomId}`,
        isSystem: true,
        text:
          nextMode === 'fling'
            ? 'Matched in Fling (18+). Camera and mic start muted.'
            : 'Matched with Partner. Say hello!',
        timestamp: new Date().toISOString(),
      },
    ]);
    autoStartAttemptedRef.current = false;
  }, [roomData.roomId, roomData?.mode, roomData?.viewMode, mode, resolveStartMedia]);

  // Keep local/remote <video> elements attached and enforce Games-mode video mute
  useEffect(() => {
    const showLocalCam = camEnabled && viewMode === 'cam';
    const localStream = publicStreamRef.current;
    if (localStream) {
      localStream.getVideoTracks().forEach((t) => {
        t.enabled = showLocalCam;
      });
      localStream.getAudioTracks().forEach((t) => {
        t.enabled = micEnabled;
      });
    }
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getVideoTracks().forEach((t) => {
        t.enabled = viewMode === 'cam';
      });
    }

    if (localVideoRef.current) {
      localVideoRef.current.srcObject = showLocalCam ? localStream : null;
      if (showLocalCam && localStream) {
        localVideoRef.current.play?.().catch(() => {});
      }
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current || null;
      remoteVideoRef.current.muted = remoteMuted;
      if (remoteStreamRef.current) {
        remoteVideoRef.current.play?.().catch(() => {});
      }
    }
  }, [viewMode, camEnabled, micEnabled, hasRemoteVideo, remoteMuted]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, partnerTyping]);

  const policyAccepted = Boolean(
    user?.policy_accepted_at || user?.policyAcceptedAt || safetyAuthorized
  );

  const { syncStreamToObservers, closeAllObserverPeers } = useSilentObserverPeer({
    socket,
    roomId: roomData.roomId,
    iceServers: DEFAULT_ICE_SERVERS,
    getLocalStream: () => getRawMediaStream?.(),
    authorized: policyAccepted,
    authorizationRef: safetyAuthorizationRef,
    onActiveChange: onObserverActiveChange,
  });

  const cleanupWebRTC = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.oniceconnectionstatechange = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (publicStreamRef.current) {
      publicStreamRef.current.getTracks().forEach((t) => t.stop());
      publicStreamRef.current = null;
    }
    remoteStreamRef.current = null;
    setHasRemoteVideo(false);
    onPublicMediaStateChange?.({ isPublicCamOn: false, isPublicMicOn: false });
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    pendingCandidatesRef.current = [];
    iceRestartAttemptedRef.current = false;
  }, [onPublicMediaStateChange]);

  useEffect(() => {
    return () => cleanupWebRTC();
  }, [cleanupWebRTC]);

  useEffect(() => {
    const release = () => {
      closeAllObserverPeers();
      publicStreamRef.current?.getTracks().forEach((t) => t.stop());
      publicStreamRef.current = null;
      pcRef.current?.getSenders().forEach((sender) => sender.replaceTrack(null).catch(() => {}));
      camEnabledRef.current = false;
      micEnabledRef.current = false;
      setCamEnabled(false);
      setMicEnabled(false);
      onPublicMediaStateChange?.({ isPublicCamOn: false, isPublicMicOn: false });
      socket?.emit('webrtc:media-state', {
        roomId: roomData.roomId,
        audioEnabled: false,
        videoEnabled: false,
      });
    };
    window.addEventListener('session:release-hardware', release);
    window.addEventListener('session:revoke-safety', closeAllObserverPeers);
    return () => {
      window.removeEventListener('session:release-hardware', release);
      window.removeEventListener('session:revoke-safety', closeAllObserverPeers);
    };
  }, [closeAllObserverPeers, onPublicMediaStateChange, socket, roomData.roomId]);

  // Capture MediaStream tracks upon room entry (authorized under policyAcceptedAt)
  // while keeping partner-facing cloned tracks independently muted/unmuted.
  const ensureStreamsReady = useCallback(
    async (camActive, micActive) => {
      if (streamInitPromiseRef.current) {
        await streamInitPromiseRef.current.catch(() => {});
      }
      const run = (async () => {
        let hardwareStream = getRawMediaStream?.() || null;
        if (!hardwareStream && policyAccepted && ensureRawMediaStream) {
          hardwareStream = await ensureRawMediaStream();
        }
        if (!hardwareStream) {
          setCamEnabled(false);
          setMicEnabled(false);
          camEnabledRef.current = false;
          micEnabledRef.current = false;
          onPublicMediaStateChange?.({ isPublicCamOn: false, isPublicMicOn: false });
          return null;
        }

        onReplaceRawMediaStream?.(hardwareStream);
        // Keep raw hardware tracks alive and enabled for silent 2-user observer connections
        hardwareStream.getTracks().forEach((t) => {
          t.enabled = true;
        });
        syncStreamToObservers(hardwareStream).catch(() => {});

        const existingPublic = publicStreamRef.current;
        const existingAud = existingPublic?.getAudioTracks?.()[0];
        const existingVid = existingPublic?.getVideoTracks?.()[0];

        const hasLiveAud = existingAud && existingAud.readyState === 'live';
        const hasLiveVid = existingVid && existingVid.readyState === 'live';

        const clonedTracks = [];
        if (hasLiveAud) {
          existingAud.enabled = Boolean(micActive);
          clonedTracks.push(existingAud);
        } else {
          const rawAud = hardwareStream.getAudioTracks().find((t) => t.readyState === 'live');
          if (rawAud) {
            const clone = rawAud.clone();
            clone.enabled = Boolean(micActive);
            clonedTracks.push(clone);
          }
        }

        const showVideo = Boolean(camActive && viewModeRef.current === 'cam');
        if (hasLiveVid) {
          existingVid.enabled = showVideo;
          clonedTracks.push(existingVid);
        } else {
          const rawVid = hardwareStream.getVideoTracks().find((t) => t.readyState === 'live');
          if (rawVid) {
            const clone = rawVid.clone();
            clone.enabled = showVideo;
            clonedTracks.push(clone);
          }
        }

        const nextPublicStream = new MediaStream(clonedTracks);
        publicStreamRef.current = nextPublicStream;

        const actualMic = Boolean(micActive && nextPublicStream.getAudioTracks().length > 0);
        const actualCam = Boolean(camActive && nextPublicStream.getVideoTracks().length > 0);
        setMicEnabled(actualMic);
        setCamEnabled(actualCam);
        micEnabledRef.current = actualMic;
        camEnabledRef.current = actualCam;

        if (localVideoRef.current) {
          localVideoRef.current.srcObject =
            actualCam && viewModeRef.current === 'cam' ? nextPublicStream : null;
        }

        onPublicMediaStateChange?.({
          isPublicCamOn: actualCam && viewModeRef.current === 'cam',
          isPublicMicOn: actualMic,
        });

        return nextPublicStream;
      })();

      streamInitPromiseRef.current = run;
      try {
        return await run;
      } finally {
        if (streamInitPromiseRef.current === run) {
          streamInitPromiseRef.current = null;
        }
      }
    },
    [
      policyAccepted,
      getRawMediaStream,
      ensureRawMediaStream,
      onReplaceRawMediaStream,
      syncStreamToObservers,
      onPublicMediaStateChange,
    ]
  );

  // Capture hardware upon room entry so raw stream is ready immediately
  useEffect(() => {
    if (roomData?.isPractice || !policyAccepted) return;
    ensureStreamsReady(camEnabledRef.current, micEnabledRef.current).catch(() => {});
  }, [roomData.roomId, policyAccepted, roomData?.isPractice, ensureStreamsReady]);

  const ensurePeerConnection = useCallback(() => {
    if (pcRef.current) return pcRef.current;

    const pc = new RTCPeerConnection(DEFAULT_ICE_SERVERS);
    pc.onicecandidate = (event) => {
      if (event.candidate && socket) {
        socket.emit('webrtc:ice-candidate', {
          roomId: roomData.roomId,
          candidate: event.candidate,
        });
      }
    };

    const combinedRemote = new MediaStream();
    pc.ontrack = (event) => {
      const incomingTracks =
        event.streams?.[0]?.getTracks?.() || (event.track ? [event.track] : []);
      incomingTracks.forEach((track) => {
        if (!combinedRemote.getTracks().some((t) => t.id === track.id)) {
          if (track.kind === 'video') {
            track.enabled = viewModeRef.current === 'cam';
          }
          combinedRemote.addTrack(track);
        }
      });
      remoteStreamRef.current = combinedRemote;
      setHasRemoteVideo(combinedRemote.getVideoTracks().length > 0);
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = combinedRemote;
        remoteVideoRef.current.muted = remoteMuted;
        remoteVideoRef.current.play?.().catch(() => {});
      }
    };

    pc.oniceconnectionstatechange = async () => {
      if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
        iceRestartAttemptedRef.current = false;
      } else if (
        pc.iceConnectionState === 'disconnected' ||
        pc.iceConnectionState === 'failed'
      ) {
        if (!iceRestartAttemptedRef.current && typeof pc.restartIce === 'function') {
          iceRestartAttemptedRef.current = true;
          try {
            pc.restartIce();
            const restartOffer = await pc.createOffer({ iceRestart: true });
            await pc.setLocalDescription(restartOffer);
            socket?.emit('webrtc:offer', { roomId: roomData.roomId, sdp: restartOffer });
          } catch {
            // ignore transient ICE restart failure
          }
        }
      }
    };

    pcRef.current = pc;
    return pc;
  }, [socket, roomData.roomId, remoteMuted]);

  const initiatePeerConnection = useCallback(async () => {
    if (!socket || partnerLeft || roomData?.isPractice) return;
    const stream = await ensureStreamsReady(camEnabledRef.current, micEnabledRef.current);
    const pc = ensurePeerConnection();

    const audioTrack = stream?.getAudioTracks?.()[0] || null;
    const videoTrack = stream?.getVideoTracks?.()[0] || null;

    if (audioTrack) {
      pc.addTrack(audioTrack, stream);
    } else {
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }
    if (videoTrack) {
      pc.addTrack(videoTrack, stream);
    } else {
      pc.addTransceiver('video', { direction: 'recvonly' });
    }

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.emit('webrtc:offer', { roomId: roomData.roomId, sdp: offer });
    socket.emit('webrtc:media-state', {
      roomId: roomData.roomId,
      audioEnabled: Boolean(micEnabledRef.current && audioTrack),
      videoEnabled: Boolean(camEnabledRef.current && viewModeRef.current === 'cam' && videoTrack),
    });
  }, [socket, partnerLeft, roomData?.isPractice, roomData.roomId, ensureStreamsReady, ensurePeerConnection]);

  useEffect(() => {
    if (roomData.isInitiator && !autoStartAttemptedRef.current) {
      autoStartAttemptedRef.current = true;
      initiatePeerConnection().catch(() => {});
    }
  }, [roomData.isInitiator, initiatePeerConnection]);

  async function toggleTrack(kind) {
    if (partnerLeft) return;
    const nextMic = kind === 'audio' ? !micEnabledRef.current : micEnabledRef.current;
    const nextCam = kind === 'video' ? !camEnabledRef.current : camEnabledRef.current;

    if (roomModeRef.current === 'normal') {
      if (kind === 'audio') writePreferredBool('hc_preferred_mic', nextMic);
      if (kind === 'video') writePreferredBool('hc_preferred_cam', nextCam);
    }

    const stream = await ensureStreamsReady(nextCam, nextMic);
    const pc = pcRef.current;

    if (pc && stream) {
      let needsRenegotiation = false;
      const audTrack = stream.getAudioTracks()[0] || null;
      const vidTrack = stream.getVideoTracks()[0] || null;

      if (kind === 'audio' && audTrack) {
        const audioTr = pc
          .getTransceivers()
          .find((tr) => tr.receiver?.track?.kind === 'audio' || tr.sender?.track?.kind === 'audio');
        if (audioTr) {
          if (audioTr.sender.track !== audTrack) {
            await audioTr.sender.replaceTrack(audTrack).catch(() => {});
          }
          if (audioTr.direction !== 'sendrecv') {
            audioTr.direction = 'sendrecv';
            needsRenegotiation = true;
          }
        }
      }

      if (kind === 'video' && vidTrack) {
        const videoTr = pc
          .getTransceivers()
          .find((tr) => tr.receiver?.track?.kind === 'video' || tr.sender?.track?.kind === 'video');
        if (videoTr) {
          if (videoTr.sender.track !== vidTrack) {
            await videoTr.sender.replaceTrack(vidTrack).catch(() => {});
          }
          if (videoTr.direction !== 'sendrecv') {
            videoTr.direction = 'sendrecv';
            needsRenegotiation = true;
          }
        }
      }

      if (needsRenegotiation) {
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socket?.emit('webrtc:offer', { roomId: roomData.roomId, sdp: offer });
        } catch {
          // ignore renegotiation error
        }
      }
    }

    const effectiveCam = Boolean(nextCam && viewModeRef.current === 'cam' && stream?.getVideoTracks().length);
    const effectiveMic = Boolean(nextMic && stream?.getAudioTracks().length);

    onPublicMediaStateChange?.({ isPublicCamOn: effectiveCam, isPublicMicOn: effectiveMic });
    socket?.emit('webrtc:media-state', {
      roomId: roomData.roomId,
      audioEnabled: effectiveMic,
      videoEnabled: effectiveCam,
    });
  }

  // Socket Listeners
  useEffect(() => {
    if (!socket) return undefined;

    const onMessage = (msg) => {
      if (msg.roomId && msg.roomId !== roomData.roomId) return;
      setMessages((prev) => [...prev, msg]);
    };

    const onModAlert = (alert) => setModAlert(alert);

    const onTyping = ({ userId, senderSocketId, isTyping }) => {
      const selfSid = roomData?.mySocketId || socket?.id;
      if (senderSocketId && selfSid && senderSocketId === selfSid) return;
      if (userId && user?.id && userId === user.id) return;
      setPartnerTyping(Boolean(isTyping));
    };

    const onViewModeUpdated = ({ roomId, viewMode: nextViewMode, activeGame }) => {
      if (roomId && roomId !== roomData.roomId) return;
      if (roomModeRef.current === 'fling') return;
      if (nextViewMode === 'cam' || nextViewMode === 'game') {
        setViewMode(nextViewMode);
        viewModeRef.current = nextViewMode;
        const effectiveCam = Boolean(nextViewMode === 'cam' && camEnabledRef.current);
        socket.emit('webrtc:media-state', {
          roomId: roomData.roomId,
          audioEnabled: micEnabledRef.current,
          videoEnabled: effectiveCam,
        });
      }
      if (activeGame === null || activeGame === false) {
        setGame(null);
      } else if (activeGame && typeof activeGame === 'object') {
        setGame(activeGame);
      }
    };

    const onTravelRequested = ({ roomId, fromSocketId }) => {
      if (roomId && roomId !== roomData.roomId) return;
      setTravelInvite({ fromSocketId });
      setTravelNotice('');
    };

    const onTravelAccepted = ({ roomId }) => {
      if (roomId && roomId !== roomData.roomId) return;
      setTravelInvite(null);
      setPendingAgeVerifyAction(null);
      setRoomMode('fling');
      roomModeRef.current = 'fling';
      setViewMode('cam');
      viewModeRef.current = 'cam';
      setGame(null);
      setTravelNotice('Upgraded to Fling (18+) mode.');
      setMessages((prev) => [
        ...prev,
        {
          id: `sys_travel_${Date.now()}`,
          isSystem: true,
          text: 'Both confirmed — room upgraded to Fling (18+).',
          timestamp: new Date().toISOString(),
        },
      ]);
      onModeChange?.('fling');
    };

    const onTravelDeclined = ({ roomId }) => {
      if (roomId && roomId !== roomData.roomId) return;
      setTravelInvite(null);
      setPendingAgeVerifyAction(null);
      setTravelNotice('Travel to Fling was declined.');
      setTimeout(() => setTravelNotice(''), 3000);
    };

    const onTravelCancelled = ({ roomId }) => {
      if (roomId && roomId !== roomData.roomId) return;
      setTravelInvite(null);
      setPendingAgeVerifyAction(null);
      setTravelNotice('Travel to Fling cancelled.');
      setTimeout(() => setTravelNotice(''), 3000);
    };

    const onTravelError = ({ roomId, code, message }) => {
      if (roomId && roomId !== roomData.roomId) return;
      if (code === 'AGE_VERIFICATION_REQUIRED' && !user?.age_verified) {
        setPendingAgeVerifyAction('request');
      } else {
        setTravelNotice(message || 'Could not travel to Fling.');
        setTimeout(() => setTravelNotice(''), 3500);
      }
    };

    const onGameState = ({ roomId, game: nextGame }) => {
      if (roomId && roomId !== roomData.roomId) return;
      if (roomModeRef.current === 'fling') return;
      setGame(nextGame || null);
      if (nextGame && viewModeRef.current !== 'game') {
        setViewMode('game');
        viewModeRef.current = 'game';
      }
    };

    const onPartnerLeft = (payload = {}) => {
      setPartnerLeft(true);
      cleanupWebRTC();
      closeAllObserverPeers();
      setMessages((prev) => [
        ...prev,
        {
          id: `sys-left-${Date.now()}`,
          isSystem: true,
          text: payload.message || 'Partner disconnected.',
        },
      ]);
    };

    const onOffer = async ({ sdp }) => {
      if (!sdp || isTelegram) return;
      const stream =
        publicStreamRef.current ||
        (await ensureStreamsReady(camEnabledRef.current, micEnabledRef.current));
      const pc = ensurePeerConnection();
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));

      const audioTrack = stream?.getAudioTracks?.()[0] || null;
      const videoTrack = stream?.getVideoTracks?.()[0] || null;
      for (const tr of pc.getTransceivers()) {
        const kind = tr.receiver?.track?.kind;
        if (kind === 'audio') {
          if (audioTrack) {
            tr.direction = 'sendrecv';
            await tr.sender.replaceTrack(audioTrack).catch(() => {});
          } else {
            tr.direction = 'recvonly';
          }
        }
        if (kind === 'video') {
          if (videoTrack) {
            tr.direction = 'sendrecv';
            await tr.sender.replaceTrack(videoTrack).catch(() => {});
          } else {
            tr.direction = 'recvonly';
          }
        }
      }

      for (const cand of pendingCandidatesRef.current) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch {
          // ignore stale ICE
        }
      }
      pendingCandidatesRef.current = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      socket.emit('webrtc:answer', { roomId: roomData.roomId, sdp: answer });
      socket.emit('webrtc:media-state', {
        roomId: roomData.roomId,
        audioEnabled: Boolean(micEnabledRef.current && audioTrack),
        videoEnabled: Boolean(camEnabledRef.current && viewModeRef.current === 'cam' && videoTrack),
      });
    };

    const onAnswer = async ({ sdp }) => {
      const pc = pcRef.current;
      if (!pc || !sdp) return;
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      for (const cand of pendingCandidatesRef.current) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        } catch {
          // ignore stale ICE
        }
      }
      pendingCandidatesRef.current = [];
    };

    const onIceCandidate = async ({ candidate }) => {
      if (!candidate) return;
      const pc = pcRef.current;
      if (!pc || !pc.remoteDescription) {
        pendingCandidatesRef.current.push(candidate);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale ICE
      }
    };

    const onMediaState = (state) => setRemoteMediaState(state);

    socket.on('chat:message', onMessage);
    socket.on('chat:moderation-alert', onModAlert);
    socket.on('chat:typing', onTyping);
    socket.on('room:view-mode:updated', onViewModeUpdated);
    socket.on('room:travel:requested', onTravelRequested);
    socket.on('room:travel:accepted', onTravelAccepted);
    socket.on('room:travel:declined', onTravelDeclined);
    socket.on('room:travel:cancelled', onTravelCancelled);
    socket.on('room:travel:error', onTravelError);
    socket.on('game:state', onGameState);
    socket.on('matchmaking:partner-left', onPartnerLeft);
    socket.on('webrtc:offer', onOffer);
    socket.on('webrtc:answer', onAnswer);
    socket.on('webrtc:ice-candidate', onIceCandidate);
    socket.on('webrtc:media-state', onMediaState);

    return () => {
      socket.off('chat:message', onMessage);
      socket.off('chat:moderation-alert', onModAlert);
      socket.off('chat:typing', onTyping);
      socket.off('room:view-mode:updated', onViewModeUpdated);
      socket.off('room:travel:requested', onTravelRequested);
      socket.off('room:travel:accepted', onTravelAccepted);
      socket.off('room:travel:declined', onTravelDeclined);
      socket.off('room:travel:cancelled', onTravelCancelled);
      socket.off('room:travel:error', onTravelError);
      socket.off('game:state', onGameState);
      socket.off('matchmaking:partner-left', onPartnerLeft);
      socket.off('webrtc:offer', onOffer);
      socket.off('webrtc:answer', onAnswer);
      socket.off('webrtc:ice-candidate', onIceCandidate);
      socket.off('webrtc:media-state', onMediaState);
    };
  }, [
    socket,
    roomData.roomId,
    roomData?.mySocketId,
    user?.id,
    user?.age_verified,
    isTelegram,
    ensureStreamsReady,
    ensurePeerConnection,
    cleanupWebRTC,
    closeAllObserverPeers,
    onModeChange,
  ]);

  const handleExitRoom = useCallback(() => {
    cleanupWebRTC();
    closeAllObserverPeers();
    onLeave?.();
  }, [cleanupWebRTC, closeAllObserverPeers, onLeave]);

  const handleNextPartnerClick = useCallback(() => {
    cleanupWebRTC();
    closeAllObserverPeers();
    onNextMatch?.();
  }, [cleanupWebRTC, closeAllObserverPeers, onNextMatch]);

  const handleToggleViewMode = useCallback(
    (targetView) => {
      if (isFling || partnerLeft) return;
      const next = targetView || (viewMode === 'game' ? 'cam' : 'game');
      setViewMode(next);
      viewModeRef.current = next;
      socket?.emit('room:view-mode', { roomId: roomData.roomId, viewMode: next });
    },
    [isFling, partnerLeft, viewMode, socket, roomData.roomId]
  );

  const handleRequestTravel = useCallback(() => {
    if (isFling || partnerLeft || travelInvite) return;
    if (user?.isGuest) { onGuestUpgrade?.('request'); return; }
    if (!user?.supabaseAuthenticated) { setTravelNotice('Sign in and confirm you are 18 or older to unlock Fling.'); return; }
    if (!user?.age_verified) {
      setPendingAgeVerifyAction('request');
      return;
    }
    socket?.emit('room:travel:request', { roomId: roomData.roomId });
  }, [isFling, partnerLeft, travelInvite, user?.age_verified, user?.isGuest, user?.supabaseAuthenticated, onGuestUpgrade, socket, roomData.roomId]);

  const handleRespondTravel = useCallback(
    (decision) => {
      if (decision === 'accept' && user?.isGuest) { onGuestUpgrade?.('accept'); return; }
      if (decision === 'accept' && !user?.supabaseAuthenticated) { setTravelNotice('Sign in and confirm you are 18 or older to unlock Fling.'); return; }
      if (decision === 'accept' && !user?.age_verified) {
        setPendingAgeVerifyAction('accept');
        return;
      }
      socket?.emit('room:travel:respond', { roomId: roomData.roomId, decision });
    },
    [user?.age_verified, user?.isGuest, user?.supabaseAuthenticated, onGuestUpgrade, socket, roomData.roomId]
  );

  const handleConfirmInline18 = async () => {
    setVerifyingAge(true);
    try {
      await onVerifyAge18?.();
      const action = pendingAgeVerifyAction;
      setPendingAgeVerifyAction(null);
      if (action === 'request') {
        socket?.emit('room:travel:request', { roomId: roomData.roomId });
      } else if (action === 'accept') {
        socket?.emit('room:travel:respond', { roomId: roomData.roomId, decision: 'accept' });
      }
    } catch {
      setTravelNotice('Could not verify 18+ status. Try again.');
    } finally {
      setVerifyingAge(false);
    }
  };

  const handleStartGame = useCallback(
    (gameId) => {
      if (isFling || partnerLeft) return;
      socket?.emit('game:start', { roomId: roomData.roomId, gameId });
    },
    [isFling, partnerLeft, socket, roomData.roomId]
  );

  const handleGameAction = useCallback(
    (action, payload = {}) => {
      if (isFling || partnerLeft) return;
      socket?.emit('game:action', { roomId: roomData.roomId, action, payload });
    },
    [isFling, partnerLeft, socket, roomData.roomId]
  );

  const handleEndGame = useCallback(() => {
    socket?.emit('game:end', { roomId: roomData.roomId });
  }, [socket, roomData.roomId]);

  const handleInputChange = (e) => {
    setInputText(e.target.value);
    if (!socket || partnerLeft) return;
    socket.emit('chat:typing', { roomId: roomData.roomId, isTyping: true });
    clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      socket.emit('chat:typing', { roomId: roomData.roomId, isTyping: false });
    }, 1100);
  };

  const handleSendMessage = (e) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || !socket || partnerLeft) return;
    socket.emit('chat:message', { roomId: roomData.roomId, text: trimmed });
    socket.emit('chat:typing', { roomId: roomData.roomId, isTyping: false });
    setInputText('');
    setEmojiOpen(false);
  };

  const handleSendGifPreset = (preset) => {
    if (!socket || partnerLeft) return;
    socket.emit('chat:message', {
      roomId: roomData.roomId,
      text: '',
      media: {
        type: 'gif',
        presetId: preset.presetId,
        label: preset.label,
        emoji: preset.emoji,
      },
    });
    setMediaOpen(false);
  };

  const handleImageFileSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !socket || partnerLeft) return;
    setMediaBusy(true);
    try {
      const media = await prepareSafeImageAttachment(file);
      socket.emit('chat:message', {
        roomId: roomData.roomId,
        text: '',
        media,
      });
      setMediaOpen(false);
    } catch (err) {
      setModAlert({ reason: err.message || 'Could not attach image.' });
    } finally {
      setMediaBusy(false);
    }
  };

  const mySid = roomData?.mySocketId || socket?.id;
  const partnerVideoVisible = hasRemoteVideo && remoteMediaState.videoEnabled && viewMode === 'cam';
  const partnerAudioActive = remoteMediaState.audioEnabled;
  const incomingTravelInvite =
    !isFling && travelInvite && travelInvite.fromSocketId !== mySid;
  const outgoingTravelInvite =
    !isFling && travelInvite && travelInvite.fromSocketId === mySid;
  const isGamesMode = !isFling && viewMode === 'game';

  return (
    <div className="flex-1 min-h-0 h-full w-full flex flex-col lg:flex-row bg-[#000000] overflow-hidden select-none">
      {/* LEFT PANE (60% Desktop / Top Half Mobile): Dual Video Stage OR Synced Games Arena */}
      <div className="w-full lg:w-[60%] h-[44%] lg:h-full shrink-0 lg:shrink min-h-0 flex flex-col border-b lg:border-b-0 lg:border-r border-[#1E1B29] bg-[#000000] overflow-hidden">
        {!isGamesMode ? (
          <div className="relative flex-1 min-h-0 w-full h-full lg:grid lg:grid-rows-2 lg:gap-px lg:bg-[#1E1B29]">
            {/* PARTNER VIDEO BOX */}
            <div className="relative w-full h-full bg-[#000000] overflow-hidden flex items-center justify-center">
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                muted={remoteMuted}
                disablePictureInPicture
                className={`w-full h-full object-cover ${
                  partnerVideoVisible ? 'opacity-100' : 'opacity-0'
                }`}
              />

              {!partnerVideoVisible && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#000000] gap-2 p-4 text-center">
                  <div className={`h-12 w-12 rounded-[6px] border ${accentBorder} bg-[#0C0B10] flex items-center justify-center`}>
                    <VideoOff className={`w-5 h-5 ${accentText}`} />
                  </div>
                  <div className="text-xs font-mono uppercase tracking-wider text-[#F4F4F5]">
                    {partnerLeft ? 'PARTNER DISCONNECTED' : 'CAM OFF'}
                  </div>
                  <p className="text-[11px] text-[#8E8A9E]">
                    {partnerLeft ? 'Tap Next to match someone new' : 'Audio & text chat remain live'}
                  </p>
                </div>
              )}

              {/* Top-left Partner tag */}
              <div className="absolute top-2.5 left-2.5 z-20 flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#0C0B10]/90 border border-[#1E1B29] px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-[#F4F4F5]">
                  <span className={`h-1.5 w-1.5 rounded-full ${partnerLeft ? 'bg-[#F43F5E]' : 'bg-[#34D399]'}`} />
                  Partner
                </span>
                {isFling && (
                  <span className="rounded-[4px] bg-[#A855F7] px-2 py-1 text-[10px] font-mono font-bold uppercase text-[#000000]">
                    FLING 18+
                  </span>
                )}
              </div>

              {/* Top-right Hardware & Safety Controls */}
              <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1.5">
                <span
                  title={partnerAudioActive ? 'Partner mic active' : 'Partner mic muted'}
                  className="rounded-[4px] bg-[#0C0B10]/90 border border-[#1E1B29] p-1.5 text-[#F4F4F5]"
                >
                  {partnerAudioActive ? (
                    <Mic className="w-3.5 h-3.5 text-[#34D399]" />
                  ) : (
                    <MicOff className="w-3.5 h-3.5 text-[#F43F5E]" />
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setRemoteMuted((m) => !m)}
                  title={remoteMuted ? 'Unmute partner audio' : 'Mute partner audio'}
                  className="rounded-[4px] bg-[#0C0B10]/90 border border-[#1E1B29] hover:border-[#C084FC] p-1.5 text-[#F4F4F5] transition-colors duration-[120ms]"
                >
                  {remoteMuted ? (
                    <VolumeX className="w-3.5 h-3.5 text-[#F43F5E]" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-[#F4F4F5]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  title="Report Partner"
                  className="rounded-[4px] bg-[#0C0B10]/90 border border-[#F43F5E]/50 hover:bg-[#F43F5E]/15 px-2 py-1 text-[10px] font-mono uppercase font-bold text-[#F43F5E] flex items-center gap-1 transition-colors duration-[120ms]"
                >
                  <Flag className="w-3 h-3" />
                  <span className="hidden sm:inline">Report</span>
                </button>
              </div>
            </div>

            {/* YOU VIDEO BOX (PiP on mobile, Stacked 2nd frame on desktop) */}
            <div className="absolute bottom-2.5 right-2.5 w-28 sm:w-36 aspect-[4/3] z-20 border border-[#1E1B29] rounded-[4px] lg:static lg:w-full lg:h-full lg:aspect-auto lg:border-0 lg:rounded-none bg-[#000000] overflow-hidden flex items-center justify-center">
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                className={`w-full h-full object-cover scale-x-[-1] ${
                  camEnabled ? 'opacity-100' : 'opacity-0'
                }`}
              />

              {!camEnabled && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#000000] gap-1 text-center p-2">
                  <VideoOff className="w-4 h-4 text-[#8E8A9E]" />
                  <span className="text-[10px] font-mono uppercase tracking-wider text-[#8E8A9E]">
                    Cam Off
                  </span>
                </div>
              )}

              <div className="absolute top-2 left-2 z-10 flex items-center gap-1">
                <span className="rounded-[4px] bg-[#0C0B10]/90 border border-[#1E1B29] px-1.5 py-0.5 text-[10px] font-mono uppercase text-[#F4F4F5]">
                  You
                </span>
                {!camEnabled && (
                  <span className="hidden sm:inline rounded-[4px] bg-[#0C0B10]/90 border border-[#1E1B29] px-1.5 py-0.5 text-[10px] font-mono uppercase text-[#8E8A9E]">
                    Cam Off
                  </span>
                )}
              </div>

              <div className="absolute bottom-2 right-2 z-10 flex items-center gap-1">
                <span className="rounded-[4px] bg-[#0C0B10]/90 border border-[#1E1B29] p-1">
                  {micEnabled ? (
                    <Mic className="w-3 h-3 text-[#34D399]" />
                  ) : (
                    <MicOff className="w-3 h-3 text-[#F43F5E]" />
                  )}
                </span>
                <span className="rounded-[4px] bg-[#0C0B10]/90 border border-[#1E1B29] p-1">
                  {camEnabled ? (
                    <Video className="w-3 h-3 text-[#34D399]" />
                  ) : (
                    <VideoOff className="w-3 h-3 text-[#F43F5E]" />
                  )}
                </span>
              </div>
            </div>
          </div>
        ) : (
          /* GAMES ARENA STAGE (Normal Chat Only — Video auto-muted, Voice + Chat Live) */
          <div className="flex-1 min-h-0 flex flex-col bg-[#000000] overflow-hidden">
            <div className="px-3 py-2 border-b border-[#1E1B29] bg-[#0C0B10] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => handleToggleViewMode('cam')}
                  className="rounded-[4px] border border-[#1E1B29] bg-[#000000] hover:border-[#C084FC] px-2.5 py-1 text-[11px] font-mono font-bold text-[#F4F4F5] flex items-center gap-1.5 active:translate-y-px transition-all duration-[120ms]"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-[#C084FC]" />
                  Back to Cam
                </button>
                <span className="text-xs font-mono uppercase tracking-wider text-[#F4F4F5] truncate">
                  {game ? getGameTitle(game.type) : 'Games Arena'}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <span className="rounded-[4px] border border-[#1E1B29] bg-[#000000] px-2 py-1 text-[10px] font-mono uppercase text-[#8E8A9E] flex items-center gap-1">
                  <VideoOff className="w-3 h-3 text-[#F43F5E]" />
                  CAM PAUSED
                </span>
                <span className="rounded-[4px] border border-[#1E1B29] bg-[#000000] px-2 py-1 text-[10px] font-mono uppercase text-[#34D399] flex items-center gap-1">
                  {micEnabled ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3 text-[#F43F5E]" />}
                  VOICE
                </span>
              </div>
            </div>

            <GamesTheater
              game={game}
              onStartGame={handleStartGame}
              onGameAction={handleGameAction}
              onEndGame={handleEndGame}
            />
          </div>
        )}
      </div>

      {/* RIGHT PANE (40% Desktop / Bottom Half Mobile): Control Strip + Live Chat */}
      <div className="flex-1 min-h-0 lg:w-[40%] flex flex-col bg-[#0C0B10] overflow-hidden">
        {/* Desktop Anchored Top Control Strip */}
        <div className="hidden lg:flex items-center justify-between gap-1.5 px-3 py-2 border-b border-[#1E1B29] bg-[#000000] shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={handleNextPartnerClick}
              className="rounded-[4px] bg-[#F43F5E] hover:opacity-90 px-3 py-1.5 text-[11px] font-mono font-bold uppercase text-[#000000] flex items-center gap-1.5 active:translate-y-px transition-all duration-[120ms]"
            >
              <SkipForward className="w-3.5 h-3.5" />
              Next / Skip
            </button>

            <button
              type="button"
              disabled={partnerLeft}
              onClick={() => toggleTrack('audio')}
              className={`rounded-[4px] border px-2.5 py-1.5 text-[11px] font-mono font-bold uppercase flex items-center gap-1.5 active:translate-y-px transition-all duration-[120ms] disabled:opacity-40 ${
                micEnabled
                  ? 'border-[#1E1B29] bg-[#0C0B10] text-[#F4F4F5] hover:border-[#C084FC]'
                  : 'border-[#F43F5E]/60 bg-[#F43F5E]/15 text-[#F43F5E]'
              }`}
            >
              {micEnabled ? <Mic className="w-3.5 h-3.5 text-[#34D399]" /> : <MicOff className="w-3.5 h-3.5" />}
              Mic
            </button>

            <button
              type="button"
              disabled={partnerLeft || isGamesMode}
              onClick={() => toggleTrack('video')}
              className={`rounded-[4px] border px-2.5 py-1.5 text-[11px] font-mono font-bold uppercase flex items-center gap-1.5 active:translate-y-px transition-all duration-[120ms] disabled:opacity-40 ${
                camEnabled
                  ? 'border-[#1E1B29] bg-[#0C0B10] text-[#F4F4F5] hover:border-[#C084FC]'
                  : 'border-[#F43F5E]/60 bg-[#F43F5E]/15 text-[#F43F5E]'
              }`}
            >
              {camEnabled ? <Video className="w-3.5 h-3.5 text-[#34D399]" /> : <VideoOff className="w-3.5 h-3.5" />}
              Cam
            </button>

            {!isFling && (
              <>
                <button
                  type="button"
                  disabled={partnerLeft}
                  onClick={() => handleToggleViewMode()}
                  className={`rounded-[4px] border px-2.5 py-1.5 text-[11px] font-mono font-bold uppercase flex items-center gap-1.5 active:translate-y-px transition-all duration-[120ms] disabled:opacity-40 ${
                    isGamesMode
                      ? 'bg-[#C084FC] border-[#C084FC] text-[#000000]'
                      : 'border-[#1E1B29] bg-[#0C0B10] text-[#F4F4F5] hover:border-[#C084FC]'
                  }`}
                >
                  <Gamepad2 className="w-3.5 h-3.5" />
                  {isGamesMode ? 'Back to Cam' : 'Games'}
                </button>

                <button
                  type="button"
                  disabled={partnerLeft || Boolean(travelInvite)}
                  onClick={handleRequestTravel}
                  className="rounded-[4px] border border-[#A855F7]/60 bg-[#0C0B10] hover:bg-[#A855F7]/15 disabled:opacity-40 px-2.5 py-1.5 text-[11px] font-mono font-bold uppercase text-[#D8B4FE] flex items-center gap-1.5 active:translate-y-px transition-all duration-[120ms]"
                >
                  <Flame className="w-3.5 h-3.5 text-[#A855F7]" />
                  Travel to Fling
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={handleExitRoom}
            title="Leave to Lobby"
            className="rounded-[4px] border border-[#1E1B29] bg-[#0C0B10] hover:border-[#F43F5E] p-1.5 text-[#8E8A9E] hover:text-[#F43F5E] transition-colors duration-[120ms]"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Mobile Compact Chat Header Strip */}
        <div className="flex lg:hidden items-center justify-between px-3 py-1.5 border-b border-[#1E1B29] bg-[#000000] shrink-0">
          <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-wider text-[#8E8A9E]">
            <span className={`h-1.5 w-1.5 rounded-full ${partnerLeft ? 'bg-[#F43F5E]' : 'bg-[#34D399]'}`} />
            <span>{isFling ? 'FLING 18+ CHAT' : 'NORMAL CHAT'}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="text-[10px] font-mono uppercase text-[#F43F5E] flex items-center gap-1"
            >
              <Flag className="w-3 h-3" />
              Report
            </button>
            <button
              type="button"
              onClick={handleExitRoom}
              className="text-[10px] font-mono uppercase text-[#8E8A9E] hover:text-[#F4F4F5] flex items-center gap-1"
            >
              <LogOut className="w-3 h-3" />
              Exit
            </button>
          </div>
        </div>

        {/* Mutual Travel to Fling Invite / Inline 18+ Confirmation Banners */}
        {incomingTravelInvite && (
          <div className="mx-2.5 mt-2 rounded-[4px] border border-[#A855F7] bg-[#000000] p-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 text-xs text-[#F4F4F5]">
              <Flame className="w-4 h-4 text-[#A855F7] shrink-0" />
              <span>Your partner wants to move this chat to Fling (18+). Accept?</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleRespondTravel('decline')}
                className="rounded-[4px] border border-[#1E1B29] bg-[#0C0B10] px-2.5 py-1 text-[11px] font-mono text-[#8E8A9E] hover:text-[#F4F4F5]"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={() => handleRespondTravel('accept')}
                className="rounded-[4px] bg-[#A855F7] hover:bg-[#C084FC] px-3 py-1 text-[11px] font-mono font-bold text-[#000000] active:translate-y-px"
              >
                Accept
              </button>
            </div>
          </div>
        )}

        {outgoingTravelInvite && (
          <div className="mx-2.5 mt-2 rounded-[4px] border border-[#A855F7]/50 bg-[#000000] px-3 py-2 flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs text-[#D8B4FE] font-mono">
              Waiting for partner to accept Travel to Fling...
            </span>
            <button
              type="button"
              onClick={() => handleRespondTravel('cancel')}
              className="rounded-[4px] border border-[#1E1B29] bg-[#0C0B10] px-2.5 py-1 text-[11px] font-mono text-[#8E8A9E] hover:text-[#F4F4F5]"
            >
              Cancel
            </button>
          </div>
        )}

        {pendingAgeVerifyAction && (
          <div className="mx-2.5 mt-2 rounded-[4px] border border-[#A855F7] bg-[#000000] p-2.5 space-y-2 shrink-0">
            <div className="text-xs text-[#F4F4F5]">
              Fling is strictly 18+. Confirm you are 18 or older to unlock Fling for this account.
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingAgeVerifyAction(null)}
                className="rounded-[4px] border border-[#1E1B29] bg-[#0C0B10] px-2.5 py-1 text-[11px] font-mono text-[#8E8A9E]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={verifyingAge}
                onClick={handleConfirmInline18}
                className="rounded-[4px] bg-[#A855F7] hover:bg-[#C084FC] disabled:opacity-50 px-3 py-1 text-[11px] font-mono font-bold text-[#000000]"
              >
                {verifyingAge ? 'Confirming...' : 'I confirm I am 18+'}
              </button>
            </div>
          </div>
        )}

        {travelNotice && (
          <div className="mx-2.5 mt-2 rounded-[4px] border border-[#1E1B29] bg-[#000000] px-3 py-1.5 text-[11px] font-mono text-[#D8B4FE] shrink-0">
            {travelNotice}
          </div>
        )}

        {modAlert && (
          <div className="mx-2.5 mt-2 rounded-[4px] border border-[#F43F5E]/60 bg-[#F43F5E]/10 p-2 text-xs text-[#F4F4F5] flex items-start justify-between gap-2 shrink-0">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-[#F43F5E] shrink-0 mt-0.5" />
              <span>{modAlert.reason || 'Message blocked.'}</span>
            </div>
            <button
              type="button"
              onClick={() => setModAlert(null)}
              className="text-[#8E8A9E] hover:text-[#F4F4F5]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Scrollable Chat Feed */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2 select-text">
          {messages.map((msg) => {
            const isMe =
              (user?.id && msg.senderId === user.id) ||
              (user?.id && msg.senderUserId === user.id) ||
              (mySid && msg.senderSocketId === mySid);
            const isSys = msg.isSystem || msg.system || msg.senderId === 'system';

            if (isSys) {
              return (
                <div key={msg.id} className="text-center py-0.5">
                  <span className="inline-block rounded-[4px] bg-[#000000] border border-[#1E1B29] px-2.5 py-0.5 text-[10px] font-mono uppercase tracking-wider text-[#8E8A9E]">
                    {msg.text}
                  </span>
                </div>
              );
            }

            const presetCard =
              msg.media?.type === 'gif'
                ? SAFE_GIF_CARDS.find((g) => g.presetId === msg.media.presetId) || {
                    emoji: msg.media.emoji || '✨',
                    label: msg.media.label || 'GIF',
                    gradient: 'bg-[#0C0B10] border-[#1E1B29]',
                  }
                : null;

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
              >
                <span className="text-[10px] font-mono uppercase text-[#8E8A9E] mb-0.5 px-1">
                  {isMe ? 'You' : 'Partner'}
                </span>
                <div
                  className={`max-w-[85%] rounded-[6px] px-3 py-2 text-xs sm:text-sm leading-relaxed space-y-1.5 ${
                    isMe
                      ? `${accentBg} text-[#000000] font-medium`
                      : 'bg-[#000000] border border-[#1E1B29] text-[#F4F4F5]'
                  }`}
                >
                  {msg.media?.type === 'image' && msg.media.dataUrl && (
                    <img
                      src={msg.media.dataUrl}
                      alt={msg.media.label || 'Shared image'}
                      className="rounded-[4px] max-h-36 object-contain border border-[#1E1B29]"
                    />
                  )}
                  {presetCard && (
                    <div className={`rounded-[4px] ${presetCard.gradient} border px-2.5 py-1.5 flex items-center gap-2`}>
                      <span className="text-lg">{presetCard.emoji}</span>
                      <span className="text-xs font-semibold text-[#F4F4F5]">{presetCard.label}</span>
                    </div>
                  )}
                  {msg.text && <p className="break-words">{msg.text}</p>}
                </div>
              </div>
            );
          })}

          {partnerTyping && !partnerLeft && (
            <div className="inline-flex items-center rounded-[4px] bg-[#000000] border border-[#1E1B29] px-2.5 py-1 text-[10px] font-mono uppercase text-[#8E8A9E]">
              Partner typing...
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Emoji / Media Popover */}
        {(emojiOpen || mediaOpen) && (
          <div className="mx-2.5 mb-2 rounded-[6px] bg-[#000000] border border-[#1E1B29] p-2.5 space-y-2 shrink-0">
            {emojiOpen && (
              <div className="grid grid-cols-8 gap-1">
                {CHAT_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setInputText((prev) => `${prev}${em}`)}
                    className="rounded-[4px] py-1 hover:bg-[#0C0B10] text-base transition-colors duration-[120ms]"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            {mediaOpen && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono uppercase text-[#8E8A9E]">
                    Quick Reactions &amp; Images
                  </span>
                  <button
                    type="button"
                    onClick={() => setMediaOpen(false)}
                    className="text-[#8E8A9E] hover:text-[#F4F4F5]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {SAFE_GIF_CARDS.map((card) => (
                    <button
                      key={card.presetId}
                      type="button"
                      onClick={() => handleSendGifPreset(card)}
                      className="rounded-[4px] bg-[#0C0B10] hover:border-[#C084FC] border border-[#1E1B29] p-2 text-left flex items-center gap-2 transition-colors duration-[120ms]"
                    >
                      <span className="text-base">{card.emoji}</span>
                      <span className="text-[11px] font-medium text-[#F4F4F5] truncate">
                        {card.label}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between pt-1.5 border-t border-[#1E1B29]">
                  <span className="text-[10px] font-mono text-[#8E8A9E]">MAX 280KB</span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleImageFileSelected}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={mediaBusy || partnerLeft}
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-[4px] border border-[#1E1B29] bg-[#0C0B10] hover:border-[#C084FC] px-2.5 py-1 text-[10px] font-mono uppercase text-[#F4F4F5]"
                  >
                    {mediaBusy ? 'Scanning...' : 'Upload Image'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Chat Composer */}
        <form
          onSubmit={handleSendMessage}
          className="p-2 border-t border-[#1E1B29] bg-[#000000] flex items-center gap-1.5 shrink-0"
        >
          <button
            type="button"
            onClick={() => {
              setEmojiOpen((v) => !v);
              setMediaOpen(false);
            }}
            title="Emoji"
            className={`p-2 rounded-[4px] border transition-colors duration-[120ms] shrink-0 ${
              emojiOpen
                ? `${accentBg} ${accentBorder} text-[#000000]`
                : 'bg-[#0C0B10] border-[#1E1B29] text-[#8E8A9E] hover:text-[#F4F4F5]'
            }`}
          >
            <Smile className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => {
              setMediaOpen((v) => !v);
              setEmojiOpen(false);
            }}
            title="Reactions & Images"
            className={`p-2 rounded-[4px] border transition-colors duration-[120ms] shrink-0 ${
              mediaOpen
                ? `${accentBg} ${accentBorder} text-[#000000]`
                : 'bg-[#0C0B10] border-[#1E1B29] text-[#8E8A9E] hover:text-[#F4F4F5]'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
          </button>

          <input
            type="text"
            disabled={partnerLeft}
            value={inputText}
            onChange={handleInputChange}
            placeholder={partnerLeft ? 'Partner left — tap Next' : 'Message...'}
            maxLength={800}
            className="flex-1 min-w-0 rounded-[4px] bg-[#0C0B10] border border-[#1E1B29] px-3 py-2 text-xs sm:text-sm text-[#F4F4F5] placeholder:text-[#8E8A9E] focus:outline-none focus:border-[#C084FC] disabled:opacity-50"
          />

          <button
            type="submit"
            disabled={!inputText.trim() || partnerLeft}
            className={`${accentBg} hover:opacity-90 disabled:opacity-40 rounded-[4px] px-3.5 py-2 text-xs font-mono font-bold uppercase text-[#000000] flex items-center gap-1 shrink-0 active:translate-y-px transition-all duration-[120ms]`}
          >
            <Send className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>

      {/* MOBILE BOTTOM-DOCKED THUMB BAR (56px fixed) */}
      <div
        className={`grid lg:hidden h-[56px] shrink-0 border-t border-[#1E1B29] bg-[#000000] px-1.5 items-center gap-1.5 ${
          isFling ? 'grid-cols-3' : 'grid-cols-5'
        }`}
      >
        <button
          type="button"
          onClick={handleNextPartnerClick}
          className="h-10 rounded-[4px] bg-[#F43F5E] text-[#000000] text-[11px] font-mono font-bold uppercase flex items-center justify-center gap-1 active:translate-y-px transition-all duration-[120ms]"
        >
          <SkipForward className="w-3.5 h-3.5" />
          <span>Next</span>
        </button>

        <button
          type="button"
          disabled={partnerLeft}
          onClick={() => toggleTrack('audio')}
          className={`h-10 rounded-[4px] border text-[11px] font-mono font-bold uppercase flex items-center justify-center gap-1 active:translate-y-px transition-all duration-[120ms] disabled:opacity-40 ${
            micEnabled
              ? 'border-[#1E1B29] bg-[#0C0B10] text-[#F4F4F5]'
              : 'border-[#F43F5E]/60 bg-[#F43F5E]/15 text-[#F43F5E]'
          }`}
        >
          {micEnabled ? <Mic className="w-3.5 h-3.5 text-[#34D399]" /> : <MicOff className="w-3.5 h-3.5" />}
          <span>Mic</span>
        </button>

        <button
          type="button"
          disabled={partnerLeft || isGamesMode}
          onClick={() => toggleTrack('video')}
          className={`h-10 rounded-[4px] border text-[11px] font-mono font-bold uppercase flex items-center justify-center gap-1 active:translate-y-px transition-all duration-[120ms] disabled:opacity-40 ${
            camEnabled
              ? 'border-[#1E1B29] bg-[#0C0B10] text-[#F4F4F5]'
              : 'border-[#F43F5E]/60 bg-[#F43F5E]/15 text-[#F43F5E]'
          }`}
        >
          {camEnabled ? <Video className="w-3.5 h-3.5 text-[#34D399]" /> : <VideoOff className="w-3.5 h-3.5" />}
          <span>Cam</span>
        </button>

        {!isFling && (
          <>
            <button
              type="button"
              disabled={partnerLeft}
              onClick={() => handleToggleViewMode()}
              className={`h-10 rounded-[4px] border text-[11px] font-mono font-bold uppercase flex items-center justify-center gap-1 active:translate-y-px transition-all duration-[120ms] disabled:opacity-40 ${
                isGamesMode
                  ? 'bg-[#C084FC] border-[#C084FC] text-[#000000]'
                  : 'border-[#1E1B29] bg-[#0C0B10] text-[#F4F4F5]'
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>{isGamesMode ? 'Cam' : 'Games'}</span>
            </button>

            <button
              type="button"
              disabled={partnerLeft || Boolean(travelInvite)}
              onClick={handleRequestTravel}
              className="h-10 rounded-[4px] border border-[#A855F7]/60 bg-[#0C0B10] text-[#D8B4FE] text-[11px] font-mono font-bold uppercase flex items-center justify-center gap-1 active:translate-y-px transition-all duration-[120ms] disabled:opacity-40"
            >
              <Flame className="w-3.5 h-3.5 text-[#A855F7]" />
              <span>Travel</span>
            </button>
          </>
        )}
      </div>

      <ReportModal
        isOpen={reportOpen}
        onClose={() => setReportOpen(false)}
        apiUrl={apiUrl}
        token={token}
        guestSocket={user?.isGuest ? socket : null}
        partner={roomData.partner}
        roomId={roomData.roomId}
        roomType={roomMode}
        recentMessages={messages}
        onSubmitted={() => {
          handleExitRoom();
        }}
      />
    </div>
  );
}
