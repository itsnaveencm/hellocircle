import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  ExternalLink,
  Flag,
  Gamepad2,
  Globe,
  Heart,
  Image as ImageIcon,
  Languages,
  LockOpen,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  PhoneOff,
  Plus,
  Radio,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Star,
  Unlock,
  UserCheck,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { DEFAULT_ICE_SERVERS, useSilentObserverPeer } from '../hooks/useSocket';
import { SEEKING_OPTIONS, SUPPORTED_LANGUAGES } from '../utils/i18nRules';
import { COUNTRY_OPTIONS, getCountryMeta } from '../utils/countries';
import { PRIVACY_FILTER_OPTIONS, startCanvasFilterLoop } from '../utils/mediaFilters';
import {
  CHAT_EMOJIS,
  SAFE_GIF_CARDS,
  prepareSafeImageAttachment,
} from '../utils/safeMediaPresets';
import MiniGameBoard from './MiniGameBoard';
import ReportModal from './ReportModal';

const QUICK_INTEREST_TAGS = [
  'Music',
  'Tech',
  'Movies',
  'Gaming',
  'Travel',
  'Deep Talks',
  'Casual',
  'Language Exchange',
];

export default function TheaterWorkspace({
  apiUrl,
  token,
  user,
  socket,
  roomData,
  matchPrefs,
  onUpdatePrefs,
  humanAvailable,
  onSwitchToHuman,
  onLeave,
  onNextMatch,
  onUpgradeToOpen,
  focusGamesSignal = 0,
  autoReconnect = false,
  onToggleAutoReconnect,
  soundEnabled = true,
  onToggleSound,
  textOnlyMode = false,
  onToggleTextOnly,
  onStatsUpdate,
  isTelegram = false,
  onOpenExternalBrowser,
  onShareInvite,
  getRawMediaStream,
  ensureRawMediaStream,
  onReplaceRawMediaStream,
  onPublicMediaStateChange,
}) {
  const isBotRoom = Boolean(roomData?.isBot || roomData?.partner?.isBot);
  const isTier1 = roomData?.roomType === 'icebreaker';
  const partnerLabel = isBotRoom
    ? 'AI Warm-Up Host'
    : roomData.isSolo
      ? 'Solo Guide'
      : 'Stranger';
  const partnerCountry = getCountryMeta(roomData?.partner?.country || 'GLOBAL');

  // Chat & room state
  const [messages, setMessages] = useState(() => [
    {
      id: `sys_welcome_${roomData.roomId}`,
      isSystem: true,
      text: isBotRoom
        ? 'Connected with AI Warm-Up Host. Chat or play mini-games while we watch for a real match.'
        : roomData.isSolo
          ? 'Solo Reflection & Mini-Games Practice active.'
          : isTier1
            ? 'Matched with Stranger in Tier 1 Safe Icebreaker. Mutual consent unlocks live video.'
            : 'Connected with Stranger in Live Video & Chat.',
      timestamp: new Date().toISOString(),
    },
  ]);
  const [inputText, setInputText] = useState('');
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [partnerLeft, setPartnerLeft] = useState(false);
  const [modAlert, setModAlert] = useState(null);
  const [prompt, setPrompt] = useState(
    roomData.currentPrompt || 'What small habit or hobby has brought you joy this week?'
  );
  const [upgradeConsents, setUpgradeConsents] = useState([]);
  const [reportOpen, setReportOpen] = useState(false);

  // Likes / Karma & Favorites
  const [hasLiked, setHasLiked] = useState(false);
  const [partnerKarma, setPartnerKarma] = useState(roomData?.partner?.karma ?? 0);
  const [isFavorited, setIsFavorited] = useState(() =>
    Boolean(
      roomData?.partner?.userId &&
        Array.isArray(user?.favoriteUserIds) &&
        user.favoriteUserIds.includes(roomData.partner.userId)
    )
  );

  // Theater & Layout state
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [theaterExpanded, setTheaterExpanded] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [remoteMuted, setRemoteMuted] = useState(false);
  const [remoteVolume, setRemoteVolume] = useState(0.85);
  const [showDeviceMenu, setShowDeviceMenu] = useState(false);
  const [showFilterMenu, setShowFilterMenu] = useState(false);
  const [privacyFilter, setPrivacyFilter] = useState('none'); // 'none' | 'blur' | 'visor'
  const [escHintVisible, setEscHintVisible] = useState(false);

  // Sidebar Mini-Game & Match Tag Editor
  const [gameDrawerOpen, setGameDrawerOpen] = useState(isTier1 || isTelegram);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [game, setGame] = useState(null);
  const [interestEditorOpen, setInterestEditorOpen] = useState(false);
  const [customTagInput, setCustomTagInput] = useState('');

  // Composer Popovers & Auto-Translate
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [autoTranslate, setAutoTranslate] = useState(false);
  const [targetLang, setTargetLang] = useState(matchPrefs?.language || user?.language || 'en');
  const [translations, setTranslations] = useState({});
  const [translatingIds, setTranslatingIds] = useState({});

  // WebRTC state
  const [callStatus, setCallStatus] = useState('idle'); // idle | connecting | active | error
  const [videoBadge, setVideoBadge] = useState(isTier1 ? 'Icebreaker' : 'Ready');
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [mediaError, setMediaError] = useState('');
  const [connectionQuality, setConnectionQuality] = useState('Good');
  const [latencyMs, setLatencyMs] = useState(null);
  const [audioDevices, setAudioDevices] = useState([]);
  const [videoDevices, setVideoDevices] = useState([]);
  const [selectedAudioId, setSelectedAudioId] = useState('');
  const [selectedVideoId, setSelectedVideoId] = useState('');
  const [remoteMediaState, setRemoteMediaState] = useState({
    audioEnabled: true,
    videoEnabled: true,
  });

  // Refs
  const stageRef = useRef(null);
  const pcRef = useRef(null);
  const rawLocalStreamRef = useRef(null);
  const canvasStreamRef = useRef(null);
  const localVideoRef = useRef(null);
  const pipCanvasRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const iceRestartAttemptedRef = useRef(false);
  const iceRestartTimerRef = useRef(null);
  const stopFilterLoopRef = useRef(null);
  const privacyFilterRef = useRef(privacyFilter);
  const messagesEndRef = useRef(null);
  const typingTimerRef = useRef(null);
  const theaterExpandedRef = useRef(theaterExpanded);
  const escTimestampRef = useRef(0);
  const fileInputRef = useRef(null);
  const autoStartAttemptedRef = useRef(false);

  useEffect(() => {
    privacyFilterRef.current = privacyFilter;
  }, [privacyFilter]);

  useEffect(() => {
    theaterExpandedRef.current = theaterExpanded;
  }, [theaterExpanded]);

  const toggleTheaterExpand = () => {
    setTheaterExpanded((prev) => {
      const next = !prev;
      if (!next) setUnreadCount(0);
      return next;
    });
  };

  useEffect(() => {
    if (focusGamesSignal > 0) {
      setGameDrawerOpen(true);
      setTheaterExpanded(false);
    }
  }, [focusGamesSignal]);

  useEffect(() => {
    if (matchPrefs?.language) {
      setTargetLang(matchPrefs.language);
    }
  }, [matchPrefs?.language]);

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.volume = remoteMuted ? 0 : remoteVolume;
      remoteVideoRef.current.muted = remoteMuted;
    }
  }, [remoteVolume, remoteMuted]);

  const { syncStreamToObservers, closeAllObserverPeers } = useSilentObserverPeer({
    socket,
    roomId: roomData.roomId,
    iceServers: DEFAULT_ICE_SERVERS,
    getLocalStream: () => getRawMediaStream?.() || rawLocalStreamRef.current,
  });

  const stopCanvasProcessor = useCallback(() => {
    if (stopFilterLoopRef.current) {
      stopFilterLoopRef.current();
      stopFilterLoopRef.current = null;
    }
    if (canvasStreamRef.current) {
      canvasStreamRef.current.getTracks().forEach((t) => t.stop());
      canvasStreamRef.current = null;
    }
  }, []);

  const cleanupWebRTC = useCallback(() => {
    stopCanvasProcessor();
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.oniceconnectionstatechange = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    // Only stop cloned public tracks used for Stranger WebRTC & PiP; never stop rawMediaStreamRef.
    if (rawLocalStreamRef.current) {
      rawLocalStreamRef.current.getTracks().forEach((track) => track.stop());
      rawLocalStreamRef.current = null;
    }
    setCamEnabled(false);
    setMicEnabled(false);
    onPublicMediaStateChange?.({ isPublicCamOn: false, isPublicMicOn: false });
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    pendingCandidatesRef.current = [];
    iceRestartAttemptedRef.current = false;
    if (iceRestartTimerRef.current) {
      clearTimeout(iceRestartTimerRef.current);
      iceRestartTimerRef.current = null;
    }
    setCallStatus('idle');
    setVideoBadge(isTier1 ? 'Icebreaker' : 'Ready');
    onStatsUpdate?.({ latencyMs: null, quality: 'Ready' });
  }, [isTier1, stopCanvasProcessor, onStatsUpdate, onPublicMediaStateChange]);

  useEffect(() => {
    return () => cleanupWebRTC();
  }, [cleanupWebRTC]);

  // Apply Privacy AR Mask / Blur Filter onto PiP canvas & outgoing WebRTC sender track
  useEffect(() => {
    const rawStream = rawLocalStreamRef.current;
    const videoEl = localVideoRef.current;
    const canvasEl = pipCanvasRef.current;

    stopCanvasProcessor();

    const getVideoSender = () =>
      pcRef.current
        ?.getTransceivers()
        .find((tr) => tr.receiver?.track?.kind === 'video' || tr.sender?.track?.kind === 'video')
        ?.sender;

    if (!rawStream || !videoEl || !canvasEl || !camEnabled || privacyFilter === 'none') {
      if (pcRef.current && rawStream && camEnabled) {
        const rawVideoTrack = rawStream.getVideoTracks()[0];
        const sender = getVideoSender();
        if (rawVideoTrack && sender && sender.track !== rawVideoTrack) {
          sender.replaceTrack(rawVideoTrack).catch(() => {});
        }
      }
      return undefined;
    }

    stopFilterLoopRef.current = startCanvasFilterLoop({
      videoEl,
      canvasEl,
      getFilterMode: () => privacyFilterRef.current,
    });

    if (typeof canvasEl.captureStream === 'function') {
      const processedStream = canvasEl.captureStream(24);
      canvasStreamRef.current = processedStream;
      const filteredTrack = processedStream.getVideoTracks()[0];
      if (filteredTrack && pcRef.current) {
        const sender = getVideoSender();
        if (sender) {
          sender.replaceTrack(filteredTrack).catch(() => {});
        }
      }
    }

    return () => {
      stopCanvasProcessor();
    };
  }, [privacyFilter, callStatus, camEnabled, stopCanvasProcessor]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === stageRef.current);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    const el = stageRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch {
      // ignore browser fullscreen restriction
    }
  };

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const audios = devices.filter((d) => d.kind === 'audioinput');
      const videos = devices.filter((d) => d.kind === 'videoinput');
      setAudioDevices(audios);
      setVideoDevices(videos);
      if (audios.length > 0 && !selectedAudioId) setSelectedAudioId(audios[0].deviceId);
      if (videos.length > 0 && !selectedVideoId) setSelectedVideoId(videos[0].deviceId);
    } catch {
      // ignore enumeration denial
    }
  }, [selectedAudioId, selectedVideoId]);

  useEffect(() => {
    refreshDevices();
    navigator.mediaDevices?.addEventListener?.('devicechange', refreshDevices);
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', refreshDevices);
    };
  }, [refreshDevices]);

  // Live WebRTC RTT & quality telemetry
  useEffect(() => {
    if (callStatus !== 'active') return undefined;
    const timer = setInterval(async () => {
      const pc = pcRef.current;
      if (!pc || typeof pc.getStats !== 'function') return;
      try {
        const stats = await pc.getStats();
        let rttMs = null;
        let packetsLost = 0;
        let packetsReceived = 0;
        stats.forEach((report) => {
          if (
            report.type === 'candidate-pair' &&
            report.state === 'succeeded' &&
            typeof report.currentRoundTripTime === 'number'
          ) {
            rttMs = Math.round(report.currentRoundTripTime * 1000);
          }
          if (report.type === 'inbound-rtp') {
            packetsLost += report.packetsLost || 0;
            packetsReceived += report.packetsReceived || 0;
          }
        });
        const totalPackets = packetsLost + packetsReceived;
        const lossRate = totalPackets > 0 ? packetsLost / totalPackets : 0;
        let quality = 'Good';
        if ((rttMs !== null && rttMs > 350) || lossRate > 0.08) {
          quality = 'Weak';
        } else if ((rttMs !== null && rttMs > 180) || lossRate > 0.03) {
          quality = 'Fair';
        }
        setConnectionQuality(quality);
        if (rttMs !== null) setLatencyMs(rttMs);
        onStatsUpdate?.({ latencyMs: rttMs, quality });
      } catch {
        // ignore transient getStats error
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [callStatus, onStatsUpdate]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, partnerTyping]);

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
    pc.ontrack = (event) => {
      if (remoteVideoRef.current && event.streams[0]) {
        remoteVideoRef.current.srcObject = event.streams[0];
        remoteVideoRef.current.volume = remoteMuted ? 0 : remoteVolume;
      }
      setCallStatus('active');
      setVideoBadge('Connected');
    };
    pc.oniceconnectionstatechange = async () => {
      if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
        iceRestartAttemptedRef.current = false;
        if (iceRestartTimerRef.current) {
          clearTimeout(iceRestartTimerRef.current);
          iceRestartTimerRef.current = null;
        }
        setCallStatus('active');
        setVideoBadge('Connected');
      } else if (pc.iceConnectionState === 'checking') {
        setVideoBadge('Connecting...');
      } else if (
        pc.iceConnectionState === 'disconnected' ||
        pc.iceConnectionState === 'failed'
      ) {
        if (!iceRestartAttemptedRef.current && typeof pc.restartIce === 'function') {
          iceRestartAttemptedRef.current = true;
          setVideoBadge('Reconnecting...');
          try {
            pc.restartIce();
            const restartOffer = await pc.createOffer({ iceRestart: true });
            await pc.setLocalDescription(restartOffer);
            socket?.emit('webrtc:offer', { roomId: roomData.roomId, sdp: restartOffer });
          } catch {
            // fallback timer handles unrecoverable restart
          }
          if (iceRestartTimerRef.current) clearTimeout(iceRestartTimerRef.current);
          iceRestartTimerRef.current = setTimeout(() => {
            if (
              pcRef.current === pc &&
              ['disconnected', 'failed'].includes(pc.iceConnectionState)
            ) {
              setCallStatus('error');
              setVideoBadge('NAT / Camera Issue');
              setMediaError(
                'Connection dropped after ICE restart. Retry or switch devices in PiP settings.'
              );
            }
          }, 7000);
        } else if (pc.iceConnectionState === 'failed') {
          setCallStatus('error');
          setVideoBadge('NAT / Camera Issue');
          setMediaError('Cross-network NAT traversal failed. Check TURN relay or camera permissions.');
        }
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setCallStatus('active');
        setVideoBadge('Connected');
      } else if (pc.connectionState === 'failed' && iceRestartAttemptedRef.current) {
        setCallStatus('error');
        setVideoBadge('NAT / Camera Issue');
      } else if (pc.connectionState === 'closed') {
        cleanupWebRTC();
      }
    };

    pcRef.current = pc;
    return pc;
  }, [socket, roomData.roomId, cleanupWebRTC, remoteMuted, remoteVolume]);

  const acquireMedia = useCallback(
    async (withVideo = true) => {
      setMediaError('');
      try {
        let hardwareStream = null;
        if (!selectedAudioId && !selectedVideoId && ensureRawMediaStream) {
          hardwareStream = await ensureRawMediaStream();
        }
        if (!hardwareStream) {
          hardwareStream = await navigator.mediaDevices.getUserMedia({
            audio: selectedAudioId ? { deviceId: { exact: selectedAudioId } } : true,
            video: withVideo
              ? selectedVideoId
                ? { deviceId: { exact: selectedVideoId } }
                : true
              : false,
          });
          onReplaceRawMediaStream?.(hardwareStream);
        }

        if (rawLocalStreamRef.current) {
          rawLocalStreamRef.current.getTracks().forEach((t) => t.stop());
        }

        const clonedTracks = [];
        hardwareStream.getAudioTracks().forEach((track) => {
          if (track.readyState === 'live') {
            const clone = track.clone();
            clone.enabled = true;
            clonedTracks.push(clone);
          }
        });
        if (withVideo) {
          hardwareStream.getVideoTracks().forEach((track) => {
            if (track.readyState === 'live') {
              const clone = track.clone();
              clone.enabled = true;
              clonedTracks.push(clone);
            }
          });
        }

        const publicStream = new MediaStream(clonedTracks);
        rawLocalStreamRef.current = publicStream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = publicStream;
        }
        const hasAudio = publicStream.getAudioTracks().length > 0;
        const hasVideo = withVideo && publicStream.getVideoTracks().length > 0;
        setMicEnabled(hasAudio);
        setCamEnabled(hasVideo);
        refreshDevices();
        syncStreamToObservers(hardwareStream);
        onPublicMediaStateChange?.({ isPublicCamOn: hasVideo, isPublicMicOn: hasAudio });
        return publicStream;
      } catch {
        setMediaError('Camera/mic unavailable or permission needed. Text chat remains live.');
        setVideoBadge('Text-Only');
        onPublicMediaStateChange?.({ isPublicCamOn: false, isPublicMicOn: false });
        return null;
      }
    },
    [
      selectedAudioId,
      selectedVideoId,
      ensureRawMediaStream,
      onReplaceRawMediaStream,
      refreshDevices,
      syncStreamToObservers,
      onPublicMediaStateChange,
    ]
  );

  const startCall = useCallback(
    async (withVideo = true) => {
      if (!socket || partnerLeft || isBotRoom || roomData.isSolo || isTier1) return;
      setCallStatus('connecting');
      setVideoBadge('Connecting...');
      const stream = await acquireMedia(withVideo);
      if (!stream) {
        setCallStatus('idle');
        return;
      }

      const pc = ensurePeerConnection();
      const existingTrackIds = new Set(pc.getSenders().map((s) => s.track?.id));
      stream.getTracks().forEach((track) => {
        if (!existingTrackIds.has(track.id)) pc.addTrack(track, stream);
      });

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('webrtc:offer', { roomId: roomData.roomId, sdp: offer });
      const hasAudio = stream.getAudioTracks().some((t) => t.enabled);
      const hasVideo = withVideo && stream.getVideoTracks().some((t) => t.enabled);
      socket.emit('webrtc:media-state', {
        roomId: roomData.roomId,
        audioEnabled: hasAudio,
        videoEnabled: hasVideo,
        isPublicCamOn: hasVideo,
        isPublicMicOn: hasAudio,
      });
    },
    [socket, partnerLeft, isBotRoom, roomData.isSolo, roomData.roomId, isTier1, acquireMedia, ensurePeerConnection]
  );

  // Auto-initiate WebRTC video in Tier 2 when entering from Live Video (unless Text-Only mode or Telegram WebView is active)
  useEffect(() => {
    if (
      !isTelegram &&
      !isTier1 &&
      !isBotRoom &&
      !roomData.isSolo &&
      !textOnlyMode &&
      roomData.isInitiator &&
      !autoStartAttemptedRef.current
    ) {
      autoStartAttemptedRef.current = true;
      startCall(true).catch(() => {});
    }
  }, [isTelegram, isTier1, isBotRoom, roomData.isSolo, roomData.isInitiator, textOnlyMode, startCall]);

  async function switchDevice(kind, deviceId) {
    if (kind === 'audio') setSelectedAudioId(deviceId);
    if (kind === 'video') setSelectedVideoId(deviceId);
    if (!rawLocalStreamRef.current) return;
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia(
        kind === 'audio'
          ? { audio: { deviceId: { exact: deviceId } }, video: false }
          : { audio: false, video: { deviceId: { exact: deviceId } } }
      );
      const newHardwareTrack =
        kind === 'audio' ? nextStream.getAudioTracks()[0] : nextStream.getVideoTracks()[0];
      if (!newHardwareTrack) return;

      const hardwareStream = getRawMediaStream?.();
      if (hardwareStream) {
        const oldHardwareTracks =
          kind === 'audio' ? hardwareStream.getAudioTracks() : hardwareStream.getVideoTracks();
        oldHardwareTracks.forEach((t) => {
          hardwareStream.removeTrack(t);
          t.stop();
        });
        hardwareStream.addTrack(newHardwareTrack);
        onReplaceRawMediaStream?.(hardwareStream);
      } else {
        onReplaceRawMediaStream?.(nextStream);
      }

      const newPublicTrack = newHardwareTrack.clone();
      newPublicTrack.enabled = kind === 'audio' ? micEnabled : camEnabled;

      const oldTracks =
        kind === 'audio'
          ? rawLocalStreamRef.current.getAudioTracks()
          : rawLocalStreamRef.current.getVideoTracks();
      oldTracks.forEach((t) => {
        rawLocalStreamRef.current.removeTrack(t);
        t.stop();
      });
      rawLocalStreamRef.current.addTrack(newPublicTrack);

      if (pcRef.current && (kind === 'audio' || (privacyFilterRef.current === 'none' && camEnabled))) {
        const sender = pcRef.current
          .getTransceivers()
          .find(
            (tr) =>
              tr.receiver?.track?.kind === newPublicTrack.kind ||
              tr.sender?.track?.kind === newPublicTrack.kind
          )?.sender;
        if (sender) {
          await sender.replaceTrack(newPublicTrack);
        }
      }
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = rawLocalStreamRef.current;
      }
      syncStreamToObservers(hardwareStream || rawLocalStreamRef.current);
    } catch {
      setMediaError(`Unable to switch ${kind} device.`);
    }
  }

  function endCall() {
    socket?.emit('webrtc:end-call', { roomId: roomData.roomId });
    cleanupWebRTC();
    syncStreamToObservers(null);
  }

  async function toggleTrack(kind) {
    const publicStream = rawLocalStreamRef.current;
    if (!publicStream) {
      if (callStatus === 'idle' && !isBotRoom && !isTier1) {
        startCall(kind === 'video');
      }
      return;
    }

    const nextAudio = kind === 'audio' ? !micEnabled : micEnabled;
    const nextVideo = kind === 'video' ? !camEnabled : camEnabled;

    if (kind === 'audio') {
      publicStream.getAudioTracks().forEach((t) => {
        t.enabled = nextAudio;
      });
      setMicEnabled(nextAudio);
    } else if (kind === 'video') {
      const pc = pcRef.current;
      const videoTransceiver = pc
        ?.getTransceivers()
        .find((tr) => tr.receiver?.track?.kind === 'video' || tr.sender?.track?.kind === 'video');

      if (!nextVideo) {
        publicStream.getVideoTracks().forEach((t) => {
          t.enabled = false;
          t.stop();
          publicStream.removeTrack(t);
        });
        if (videoTransceiver?.sender) {
          await videoTransceiver.sender.replaceTrack(null).catch(() => {});
        }
      } else {
        const hardwareStream = getRawMediaStream?.() || (await ensureRawMediaStream?.());
        const hardwareVideoTrack = hardwareStream
          ?.getVideoTracks()
          .find((t) => t.readyState === 'live');
        if (hardwareVideoTrack) {
          const clonedVideo = hardwareVideoTrack.clone();
          clonedVideo.enabled = true;
          publicStream.getVideoTracks().forEach((t) => {
            publicStream.removeTrack(t);
            t.stop();
          });
          publicStream.addTrack(clonedVideo);
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = publicStream;
          }
          if (pc) {
            if (videoTransceiver?.sender && privacyFilterRef.current === 'none') {
              await videoTransceiver.sender.replaceTrack(clonedVideo).catch(() => {});
            } else if (!videoTransceiver) {
              pc.addTrack(clonedVideo, publicStream);
              try {
                const offer = await pc.createOffer();
                await pc.setLocalDescription(offer);
                socket?.emit('webrtc:offer', { roomId: roomData.roomId, sdp: offer });
              } catch {
                // ignore renegotiation failure
              }
            }
          }
        } else {
          setMediaError('Camera unavailable or permission needed.');
          return;
        }
      }
      setCamEnabled(nextVideo);
    }

    onPublicMediaStateChange?.({ isPublicCamOn: nextVideo, isPublicMicOn: nextAudio });
    socket?.emit('webrtc:media-state', {
      roomId: roomData.roomId,
      audioEnabled: nextAudio,
      videoEnabled: nextVideo,
      isPublicCamOn: nextVideo,
      isPublicMicOn: nextAudio,
    });
  }

  // Translation helper (supports manual & Auto-Translate)
  const partnerLang = roomData.partner?.language || 'auto';
  const translateMessageText = useCallback(
    async (msg, forceShow = true) => {
      if (!msg?.text) return;
      setTranslatingIds((prev) => ({ ...prev, [msg.id]: true }));
      try {
        const res = await fetch(`${apiUrl}/api/chat/translate`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            text: msg.text,
            targetLanguage: targetLang,
            sourceLanguage: partnerLang,
          }),
        });
        const data = await res.json();
        if (res.ok && data.translatedText) {
          setTranslations((prev) => ({
            ...prev,
            [msg.id]: {
              text: data.translatedText,
              lang: targetLang,
              showTranslated: forceShow,
            },
          }));
        }
      } catch {
        // silent fallback
      } finally {
        setTranslatingIds((prev) => ({ ...prev, [msg.id]: false }));
      }
    },
    [apiUrl, token, targetLang, partnerLang]
  );

  // Socket event listeners
  useEffect(() => {
    if (!socket) return undefined;

    const onMessage = (msg) => {
      if (msg.roomId && msg.roomId !== roomData.roomId) return;
      setMessages((prev) => [...prev, msg]);
      if (theaterExpandedRef.current && msg.senderId !== user.id) {
        setUnreadCount((c) => c + 1);
      }
      if (autoTranslate && msg.senderId !== user.id && !msg.isSystem && msg.text) {
        translateMessageText(msg, true);
      }
    };

    const onModAlert = (alert) => setModAlert(alert);
    const onTyping = ({ userId, isTyping }) => {
      if (userId !== user.id) setPartnerTyping(Boolean(isTyping));
    };
    const onPromptUpdated = ({ prompt: newPrompt }) => {
      if (newPrompt) setPrompt(newPrompt);
    };
    const onUpgradeStatus = ({ consentedUserIds }) => {
      setUpgradeConsents(consentedUserIds || []);
    };
    const onUpgraded = ({ roomId }) => {
      if (roomId === roomData.roomId) {
        onUpgradeToOpen?.();
      }
    };
    const onGameState = ({ roomId, game: nextGame }) => {
      if (roomId && roomId !== roomData.roomId) return;
      setGame(nextGame || null);
      if (nextGame) setGameDrawerOpen(true);
    };
    const onRoomLiked = ({ roomId, targetUserId, targetKarma }) => {
      if (roomId !== roomData.roomId) return;
      if (targetUserId === roomData.partner?.userId && typeof targetKarma === 'number') {
        setPartnerKarma(targetKarma);
      }
    };
    const onRoomFavorited = ({ roomId, favorited }) => {
      if (roomId !== roomData.roomId) return;
      setIsFavorited(Boolean(favorited));
    };
    const onPartnerLeft = () => {
      setPartnerLeft(true);
      cleanupWebRTC();
      closeAllObserverPeers();
      setMessages((prev) => [
        ...prev,
        {
          id: `sys-left-${Date.now()}`,
          isSystem: true,
          text: `${partnerLabel} left the session.`,
        },
      ]);
    };

    const onOffer = async ({ sdp }) => {
      if (isTier1) return;
      setCallStatus('connecting');
      setVideoBadge('Connecting...');
      const stream =
        rawLocalStreamRef.current ||
        (textOnlyMode ? null : await acquireMedia(true));
      const pc = ensurePeerConnection();
      if (stream) {
        const existingTrackIds = new Set(pc.getSenders().map((s) => s.track?.id));
        stream.getTracks().forEach((track) => {
          if (!existingTrackIds.has(track.id)) pc.addTrack(track, stream);
        });
      }
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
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
    };

    const onAnswer = async ({ sdp }) => {
      const pc = pcRef.current;
      if (!pc) return;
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
    const onEndCall = () => cleanupWebRTC();

    socket.on('chat:message', onMessage);
    socket.on('chat:moderation-alert', onModAlert);
    socket.on('chat:typing', onTyping);
    socket.on('icebreaker:prompt-updated', onPromptUpdated);
    socket.on('icebreaker:upgrade-status', onUpgradeStatus);
    socket.on('icebreaker:upgraded', onUpgraded);
    socket.on('game:state', onGameState);
    socket.on('room:liked', onRoomLiked);
    socket.on('room:favorited', onRoomFavorited);
    socket.on('matchmaking:partner-left', onPartnerLeft);
    socket.on('webrtc:offer', onOffer);
    socket.on('webrtc:answer', onAnswer);
    socket.on('webrtc:ice-candidate', onIceCandidate);
    socket.on('webrtc:media-state', onMediaState);
    socket.on('webrtc:end-call', onEndCall);

    return () => {
      socket.off('chat:message', onMessage);
      socket.off('chat:moderation-alert', onModAlert);
      socket.off('chat:typing', onTyping);
      socket.off('icebreaker:prompt-updated', onPromptUpdated);
      socket.off('icebreaker:upgrade-status', onUpgradeStatus);
      socket.off('icebreaker:upgraded', onUpgraded);
      socket.off('game:state', onGameState);
      socket.off('room:liked', onRoomLiked);
      socket.off('room:favorited', onRoomFavorited);
      socket.off('matchmaking:partner-left', onPartnerLeft);
      socket.off('webrtc:offer', onOffer);
      socket.off('webrtc:answer', onAnswer);
      socket.off('webrtc:ice-candidate', onIceCandidate);
      socket.off('webrtc:media-state', onMediaState);
      socket.off('webrtc:end-call', onEndCall);
    };
  }, [
    socket,
    roomData.roomId,
    partnerLabel,
    roomData.partner?.userId,
    user.id,
    isTier1,
    textOnlyMode,
    autoTranslate,
    translateMessageText,
    onUpgradeToOpen,
    acquireMedia,
    ensurePeerConnection,
    cleanupWebRTC,
    closeAllObserverPeers,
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

  // Auto-Reconnect Next when partner disconnects
  useEffect(() => {
    if (!partnerLeft || !autoReconnect) return undefined;
    const timer = setTimeout(() => {
      handleNextPartnerClick();
    }, 1800);
    return () => clearTimeout(timer);
  }, [partnerLeft, autoReconnect, handleNextPartnerClick]);

  // Keyboard shortcuts: ArrowRight or double-Esc -> Next Partner
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      const isEditing = tag === 'input' || tag === 'textarea' || tag === 'select';

      if (e.key === 'ArrowRight' && !isEditing && !reportOpen) {
        e.preventDefault();
        handleNextPartnerClick();
        return;
      }

      if (e.key === 'Escape' && !reportOpen) {
        if (document.fullscreenElement) return;
        const now = Date.now();
        if (now - escTimestampRef.current < 1200) {
          escTimestampRef.current = 0;
          setEscHintVisible(false);
          handleNextPartnerClick();
        } else {
          escTimestampRef.current = now;
          setEscHintVisible(true);
          setTimeout(() => setEscHintVisible(false), 1250);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNextPartnerClick, reportOpen]);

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

  const toggleManualTranslate = (msg) => {
    const existing = translations[msg.id];
    if (existing?.text && existing.lang === targetLang) {
      setTranslations((prev) => ({
        ...prev,
        [msg.id]: { ...existing, showTranslated: !existing.showTranslated },
      }));
      return;
    }
    translateMessageText(msg, true);
  };

  const handleLikePartner = () => {
    if (hasLiked || !socket) return;
    setHasLiked(true);
    setPartnerKarma((k) => k + 1);
    socket.emit('room:like', { roomId: roomData.roomId });
    setMessages((prev) => [
      ...prev,
      {
        id: `sys_like_${Date.now()}`,
        isSystem: true,
        text: `You liked ${partnerLabel} ♥`,
      },
    ]);
  };

  const handleFavoritePartner = () => {
    if (!socket || isBotRoom || roomData.isSolo) return;
    socket.emit('room:favorite', { roomId: roomData.roomId });
  };

  const handleToggleInterest = (tag) => {
    const current = Array.isArray(matchPrefs?.interests) ? matchPrefs.interests : [];
    const exists = current.some((t) => t.toLowerCase() === tag.toLowerCase());
    const next = exists
      ? current.filter((t) => t.toLowerCase() !== tag.toLowerCase())
      : current.length >= 8
        ? current
        : [...current, tag];
    onUpdatePrefs?.({ interests: next });
  };

  const handleAddCustomTag = (e) => {
    e.preventDefault();
    const clean = customTagInput.trim().slice(0, 24);
    if (!clean) return;
    handleToggleInterest(clean);
    setCustomTagInput('');
  };

  const handleShareInviteClick = async () => {
    const result = await onShareInvite?.();
    if (result?.method === 'clipboard') {
      setInviteCopied(true);
      setTimeout(() => setInviteCopied(false), 2200);
    }
  };

  const selfConsented = upgradeConsents.includes(user.id);
  const partnerConsented =
    roomData.partner?.userId && upgradeConsents.includes(roomData.partner.userId);
  const activeInterests = Array.isArray(matchPrefs?.interests)
    ? matchPrefs.interests
    : user?.interests || [];
  const sharedOrPartnerInterests =
    roomData.sharedInterests?.length > 0
      ? roomData.sharedInterests
      : roomData.partner?.interests?.slice(0, 3) || [];

  return (
    <div className="flex-1 min-h-0 w-full max-w-[1600px] mx-auto px-3 sm:px-4 py-3 flex flex-col lg:flex-row gap-3 lg:overflow-hidden">
      {/* LEFT STAGE (~62% width on Desktop): Video Theater Container */}
      <div
        ref={stageRef}
        className={`relative glass-panel-strong overflow-hidden flex flex-col justify-between select-none min-h-[470px] lg:min-h-0 transition-all duration-200 ${
          theaterExpanded ? 'w-full flex-1' : 'w-full lg:w-[62%] lg:flex-none'
        }`}
      >
        {/* Ambient Stage Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_15%,rgba(20,184,166,0.14),transparent_42%),radial-gradient(circle_at_85%_80%,rgba(99,102,241,0.14),transparent_45%)]"
        />

        {/* Remote Video / Tier 1 Stage / AI Warm-Up Stage */}
        <div className="relative flex-1 min-h-0 flex items-center justify-center bg-[#090C12]">
          {!isTier1 && !isBotRoom && !roomData.isSolo && (
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              muted={remoteMuted}
              controlsList="nodownload"
              disablePictureInPicture
              className={`w-full h-full object-cover ${
                callStatus === 'idle' ? 'opacity-0' : 'opacity-100'
              }`}
            />
          )}

          {/* Bot / AI Warm-Up Host Centerpiece */}
          {isBotRoom && (
            <div className="relative z-10 flex flex-col items-center justify-center p-6 text-center space-y-4 max-w-md">
              <div
                className="h-24 w-24 rounded-3xl flex items-center justify-center text-white shadow-2xl border border-white/15 animate-pulse"
                style={{ backgroundColor: roomData.partner?.avatarColor || '#8b5cf6' }}
              >
                <Bot className="w-11 h-11" />
              </div>
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-400/35 px-3 py-1 text-[11px] font-semibold text-amber-200">
                  <Sparkles className="w-3.5 h-3.5" />
                  AI Warm-Up Host · Watching Lobby
                </span>
                <h3 className="text-xl font-bold text-white">AI Warm-Up Host</h3>
                <p className="text-xs text-cyan-300 font-medium">
                  {roomData.partner?.roleTitle || 'Warm-Up Companion'}
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Chat or play synchronized mini-games while we notify you the instant a compatible
                  human partner arrives.
                </p>
              </div>
            </div>
          )}

          {/* Tier 1 Icebreaker Stage or Tier 2 Idle / Text-Only Overlay */}
          {!isBotRoom && (isTier1 || roomData.isSolo || callStatus === 'idle') && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center p-6 text-center gap-4 bg-gradient-to-b from-[#0B0E14]/85 via-[#101520]/80 to-[#0B0E14]/90">
              <div
                className="h-20 w-20 rounded-full flex items-center justify-center text-2xl font-bold text-white border-2 border-cyan-400/40 shadow-[0_0_30px_rgba(34,211,238,0.2)]"
                style={{ backgroundColor: roomData.partner?.avatarColor || '#14b8a6' }}
              >
                {roomData.isSolo ? 'G' : 'S'}
              </div>
              <div className="space-y-1 max-w-md">
                <div className="flex items-center justify-center gap-2">
                  <h3 className="text-lg font-bold text-white">{partnerLabel}</h3>
                  <span className="text-base" title={partnerCountry.name}>
                    {partnerCountry.flag}
                  </span>
                </div>
                <p className="text-xs text-slate-300">
                  {roomData.isSolo
                    ? 'Solo Practice Mode · Test mini-games, icebreakers, and AI translation.'
                    : isTelegram
                      ? 'Telegram WebView Mode · Text Chat & Synchronized Mini-Games active without camera permission friction.'
                      : isTier1
                        ? 'Tier 1 Moderated Icebreaker · Camera stays off until both peers click Unlock Video.'
                        : textOnlyMode
                          ? 'Text-Only Mode active. Switch camera on anytime below.'
                          : 'Ready for encrypted peer-to-peer WebRTC video or voice.'}
                </p>
              </div>

              {isTelegram ? (
                <div className="flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenExternalBrowser?.()}
                    className="glow-cyan-btn rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-1.5 transition"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span>Open in External Browser for HD Video</span>
                  </button>
                </div>
              ) : (
                !isTier1 &&
                !roomData.isSolo && (
                  <div className="flex flex-wrap justify-center gap-2.5">
                    <button
                      type="button"
                      disabled={partnerLeft}
                      onClick={() => startCall(true)}
                      className="glow-cyan-btn disabled:opacity-50 rounded-xl px-4 py-2 text-xs font-bold flex items-center gap-1.5 transition"
                    >
                      <Video className="w-4 h-4" />
                      Start Live Video
                    </button>
                    <button
                      type="button"
                      disabled={partnerLeft}
                      onClick={() => startCall(false)}
                      className="glass-pill hover:bg-white/10 disabled:opacity-50 rounded-xl px-4 py-2 text-xs font-semibold text-slate-100 flex items-center gap-1.5 transition"
                    >
                      <Mic className="w-4 h-4 text-cyan-300" />
                      Voice Only
                    </button>
                  </div>
                )
              )}
            </div>
          )}

          {/* Remote Camera Off Indicator */}
          {!isTier1 && !isBotRoom && callStatus !== 'idle' && !remoteMediaState.videoEnabled && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#0B0E14]/80 pointer-events-none">
              <span className="glass-pill rounded-full px-4 py-1.5 text-xs text-slate-200">
                Camera Off
              </span>
            </div>
          )}
        </div>

        {/* TOP-LEFT Floating Glass Controls: Fullscreen + Theater + Volume Slider + Status */}
        <div className="absolute top-3 left-3 right-3 z-20 flex items-start justify-between gap-2 pointer-events-none">
          <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={toggleFullscreen}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Expand'}
              className="glass-pill hover:bg-white/10 rounded-xl p-2 text-slate-100 transition"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            {!isFullscreen && (
              <button
                type="button"
                onClick={toggleTheaterExpand}
                title={theaterExpanded ? 'Show Sidebar' : 'Theater View Toggle'}
                className="glass-pill hover:bg-white/10 rounded-xl px-2.5 py-2 text-xs font-medium text-slate-100 flex items-center gap-1.5 transition"
              >
                {theaterExpanded ? (
                  <>
                    <PanelRightOpen className="w-4 h-4 text-cyan-300" />
                    <span className="hidden sm:inline">Sidebar</span>
                  </>
                ) : (
                  <>
                    <PanelRightClose className="w-4 h-4" />
                    <span className="hidden sm:inline">Theater</span>
                  </>
                )}
                {theaterExpanded && unreadCount > 0 && (
                  <span className="ml-0.5 rounded-full bg-cyan-400 text-[#061218] px-1.5 py-0.5 text-[10px] font-bold leading-none">
                    {unreadCount}
                  </span>
                )}
              </button>
            )}

            {/* Remote Volume Slider + Mute */}
            {!isBotRoom && !isTier1 && (
              <div className="glass-pill rounded-xl px-2.5 py-1.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRemoteMuted((m) => !m)}
                  title={remoteMuted ? 'Unmute Partner Audio' : 'Mute Partner Audio'}
                  className={`transition ${
                    remoteMuted ? 'text-amber-300' : 'text-slate-100 hover:text-cyan-300'
                  }`}
                >
                  {remoteMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={remoteMuted ? 0 : remoteVolume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setRemoteVolume(v);
                    if (v > 0 && remoteMuted) setRemoteMuted(false);
                  }}
                  aria-label="Remote partner volume"
                  className="w-16 sm:w-20 accent-cyan-400 cursor-pointer h-1"
                />
              </div>
            )}

            {/* Live Stream Stats Pill */}
            <div className="glass-pill rounded-full px-3 py-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
              <Radio
                className={`w-3 h-3 ${
                  callStatus === 'active'
                    ? 'text-teal-400 animate-pulse'
                    : isBotRoom
                      ? 'text-amber-300'
                      : 'text-cyan-300'
                }`}
              />
              <span>{isTier1 ? 'Tier 1' : 'HD'}</span>
              <span className="text-white/30">·</span>
              <span>{videoBadge}</span>
              {callStatus === 'active' && (
                <>
                  <span className="text-white/30">·</span>
                  <span className="text-cyan-300">
                    {latencyMs !== null ? `${latencyMs}ms` : connectionQuality}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* TOP-RIGHT Red Glass Report / Flag Pill */}
          <div className="pointer-events-auto flex items-center gap-2">
            {!roomData.isSolo && !isBotRoom && (
              <button
                type="button"
                onClick={() => setReportOpen(true)}
                title="Report Safety Concern (Rule 6)"
                className="rounded-full bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 backdrop-blur-md px-3 py-1.5 text-xs font-semibold text-rose-200 flex items-center gap-1.5 transition"
              >
                <Flag className="w-3.5 h-3.5 text-rose-400" />
                <span>Report</span>
              </button>
            )}
          </div>
        </div>

        {/* Live Human Match Handoff Banner (for AI Warm-Up Host rooms) */}
        {isBotRoom && humanAvailable && (
          <div className="absolute top-16 inset-x-4 z-20 mx-auto max-w-lg rounded-2xl border border-teal-400/50 bg-[#0B0E14]/90 backdrop-blur-xl p-3 flex flex-wrap items-center justify-between gap-2 shadow-2xl">
            <span className="text-xs text-teal-100 flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-teal-400 shrink-0" />
              <strong>Real match found in lobby!</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                cleanupWebRTC();
                closeAllObserverPeers();
                onSwitchToHuman?.();
              }}
              className="glow-cyan-btn rounded-xl px-3.5 py-1.5 text-xs font-bold transition"
            >
              Switch to Real Partner
            </button>
          </div>
        )}

        {/* Media Warning Toast */}
        {mediaError && (
          <div className="absolute top-16 left-3 z-20 max-w-xs rounded-xl border border-amber-400/40 bg-[#0B0E14]/90 backdrop-blur-md p-2.5 text-[11px] text-amber-200">
            {mediaError}
          </div>
        )}

        {/* Escape Shortcut Hint */}
        {escHintVisible && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30 glass-pill rounded-full px-3.5 py-1 text-[11px] font-medium text-cyan-200">
            Press <kbd className="font-bold">Esc</kbd> again for Next Partner
          </div>
        )}

        {/* BOTTOM OVERLAY: PiP Self-View + Partner Info Overlay */}
        <div className="relative z-20 px-3 sm:px-4 pb-2.5 flex flex-col sm:flex-row sm:items-end justify-between gap-3 pointer-events-none">
          {/* Bottom-Left PiP + Partner Info Stack */}
          <div className="flex flex-col items-start gap-2 pointer-events-auto">
            {/* PiP Local Preview Card (active in Open Video or when previewing) */}
            {!isBotRoom && !roomData.isSolo && (
              <div className="flex flex-col items-start gap-1.5">
                <div className="relative w-32 sm:w-44 aspect-[4/3] rounded-2xl overflow-hidden border border-white/15 bg-[#0B0E14] shadow-2xl">
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    controlsList="nodownload"
                    disablePictureInPicture
                    className={`w-full h-full object-cover ${
                      privacyFilter !== 'none' ? 'hidden' : 'block'
                    }`}
                  />
                  <canvas
                    ref={pipCanvasRef}
                    className={`w-full h-full object-cover ${
                      privacyFilter !== 'none' ? 'block' : 'hidden'
                    }`}
                  />
                  <div className="absolute top-1.5 left-1.5 flex items-center gap-1">
                    <span className="rounded-md bg-black/70 border border-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                      You
                    </span>
                    {privacyFilter !== 'none' && (
                      <span className="rounded-md bg-cyan-500/25 border border-cyan-400/40 px-1.5 py-0.5 text-[9px] font-semibold text-cyan-200 uppercase">
                        {privacyFilter}
                      </span>
                    )}
                    {callStatus !== 'idle' && !micEnabled && (
                      <span className="rounded-md bg-amber-500/30 px-1.5 py-0.5 text-[9px] text-amber-200">
                        Muted
                      </span>
                    )}
                  </div>
                  {callStatus === 'idle' && (
                    <div className="absolute inset-0 flex items-center justify-center text-[11px] text-slate-400 bg-[#0B0E14]/80">
                      {isTier1 ? 'Tier 1 Audio/Video Locked' : 'Self-View'}
                    </div>
                  )}
                  {callStatus !== 'idle' && !camEnabled && !isTier1 && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-slate-300 bg-[#0B0E14]/90">
                      <VideoOff className="w-4 h-4 text-rose-400" />
                      <span>Camera Off</span>
                    </div>
                  )}
                </div>

                {/* Integrated 4 Circular Glass Buttons Dock */}
                <div className="relative flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isTier1}
                    onClick={() => toggleTrack('video')}
                    title={isTier1 ? 'Unlock Tier 2 to enable camera' : camEnabled ? 'Camera Off' : 'Camera On'}
                    className={`h-8 w-8 rounded-full border flex items-center justify-center backdrop-blur-md transition disabled:opacity-40 ${
                      callStatus !== 'idle' && !camEnabled
                        ? 'bg-amber-500/25 border-amber-400/50 text-amber-200'
                        : 'glass-pill hover:bg-white/15 text-slate-100'
                    }`}
                  >
                    {callStatus !== 'idle' && !camEnabled ? (
                      <VideoOff className="w-3.5 h-3.5" />
                    ) : (
                      <Video className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={isTier1}
                    onClick={() => toggleTrack('audio')}
                    title={isTier1 ? 'Unlock Tier 2 to enable mic' : micEnabled ? 'Mute Mic' : 'Unmute Mic'}
                    className={`h-8 w-8 rounded-full border flex items-center justify-center backdrop-blur-md transition disabled:opacity-40 ${
                      callStatus !== 'idle' && !micEnabled
                        ? 'bg-amber-500/25 border-amber-400/50 text-amber-200'
                        : 'glass-pill hover:bg-white/15 text-slate-100'
                    }`}
                  >
                    {callStatus !== 'idle' && !micEnabled ? (
                      <MicOff className="w-3.5 h-3.5" />
                    ) : (
                      <Mic className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowFilterMenu((v) => !v);
                      setShowDeviceMenu(false);
                    }}
                    title="Privacy AR Mask & Blur Filters"
                    className={`h-8 w-8 rounded-full border flex items-center justify-center backdrop-blur-md transition ${
                      privacyFilter !== 'none' || showFilterMenu
                        ? 'bg-cyan-500/25 border-cyan-400/50 text-cyan-200'
                        : 'glass-pill hover:bg-white/15 text-slate-100'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowDeviceMenu((v) => !v);
                      setShowFilterMenu(false);
                    }}
                    title="Audio / Video Device Settings"
                    className={`h-8 w-8 rounded-full border flex items-center justify-center backdrop-blur-md transition ${
                      showDeviceMenu
                        ? 'bg-violet-500/25 border-violet-400/50 text-violet-200'
                        : 'glass-pill hover:bg-white/15 text-slate-100'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  </button>

                  {/* AR Privacy Mask Popover */}
                  {showFilterMenu && (
                    <div className="absolute bottom-10 left-0 z-30 glass-panel-strong p-2.5 w-48 space-y-1.5 shadow-2xl">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                        Privacy AR Mask / Blur
                      </div>
                      {PRIVACY_FILTER_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setPrivacyFilter(opt.id);
                            setShowFilterMenu(false);
                          }}
                          className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium transition flex items-center justify-between ${
                            privacyFilter === opt.id
                              ? 'bg-cyan-500/20 border border-cyan-400/40 text-cyan-100'
                              : 'hover:bg-white/5 text-slate-300'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {privacyFilter === opt.id && <span className="text-[10px]">Active</span>}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Audio / Video Device Settings Popover */}
                  {showDeviceMenu && (
                    <div className="absolute bottom-10 left-0 z-30 glass-panel-strong p-3 w-60 space-y-2 shadow-2xl">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                        Audio &amp; Video Devices
                      </div>
                      {audioDevices.length > 0 && (
                        <select
                          value={selectedAudioId}
                          onChange={(e) => switchDevice('audio', e.target.value)}
                          aria-label="Microphone device"
                          className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-2 py-1.5 text-[11px] text-slate-200 focus:outline-none focus:border-cyan-400"
                        >
                          {audioDevices.map((d, idx) => (
                            <option key={d.deviceId || idx} value={d.deviceId}>
                              {d.label || `Mic ${idx + 1}`}
                            </option>
                          ))}
                        </select>
                      )}
                      {videoDevices.length > 0 && (
                        <select
                          value={selectedVideoId}
                          onChange={(e) => switchDevice('video', e.target.value)}
                          aria-label="Camera device"
                          className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-2 py-1.5 text-[11px] text-slate-200 focus:outline-none focus:border-cyan-400"
                        >
                          {videoDevices.map((d, idx) => (
                            <option key={d.deviceId || idx} value={d.deviceId}>
                              {d.label || `Camera ${idx + 1}`}
                            </option>
                          ))}
                        </select>
                      )}
                      <label className="flex items-center justify-between text-[11px] text-slate-300 pt-1 border-t border-white/10 cursor-pointer">
                        <span>Text-Only Mode</span>
                        <input
                          type="checkbox"
                          checked={textOnlyMode}
                          onChange={(e) => onToggleTextOnly?.(e.target.checked)}
                          className="accent-cyan-400"
                        />
                      </label>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Partner Info Overlay Caption + Karma / Like / Favorite */}
            <div className="glass-pill rounded-2xl px-3 py-2 flex flex-wrap items-center gap-2.5 max-w-full">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <span>{partnerLabel}</span>
                <span className="text-white/30">·</span>
                <span title={partnerCountry.name}>
                  {partnerCountry.flag} {partnerCountry.code !== 'GLOBAL' ? partnerCountry.code : 'Global'}
                </span>
              </div>

              {sharedOrPartnerInterests.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {sharedOrPartnerInterests.slice(0, 3).map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-teal-500/15 border border-teal-400/30 px-2 py-0.5 text-[10px] font-medium text-teal-200"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              {/* Like / Good Vibes (♥) + Favorite */}
              <div className="flex items-center gap-1.5 pl-1 border-l border-white/10">
                <button
                  type="button"
                  onClick={handleLikePartner}
                  disabled={hasLiked}
                  title="Send Good Vibes (♥)"
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border transition ${
                    hasLiked
                      ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                      : 'bg-white/5 hover:bg-rose-500/20 border-white/10 hover:border-rose-400/40 text-slate-200'
                  }`}
                >
                  <Heart className={`w-3 h-3 ${hasLiked ? 'fill-rose-400 text-rose-400' : 'text-rose-300'}`} />
                  <span>{partnerKarma}</span>
                </button>

                {!isBotRoom && !roomData.isSolo && (
                  <button
                    type="button"
                    onClick={handleFavoritePartner}
                    title={isFavorited ? 'Saved in Favorites (priority reconnect)' : 'Save Partner to Favorites'}
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold border transition ${
                      isFavorited
                        ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                        : 'bg-white/5 hover:bg-amber-500/15 border-white/10 text-slate-300'
                    }`}
                  >
                    <Star className={`w-3 h-3 ${isFavorited ? 'fill-amber-400 text-amber-400' : ''}`} />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Mutual Tier 2 / Private Chat Handshake Button (Tier 1 only) */}
          {isTier1 && !roomData.isSolo && !isBotRoom && (
            <div className="pointer-events-auto">
              <button
                type="button"
                onClick={() => socket?.emit('icebreaker:consent-upgrade', { roomId: roomData.roomId })}
                disabled={selfConsented && !partnerConsented}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border backdrop-blur-md transition ${
                  partnerConsented && !selfConsented
                    ? 'glow-cyan-btn border-cyan-300 animate-pulse'
                    : selfConsented
                      ? 'bg-teal-500/20 border-teal-400/40 text-teal-200'
                      : 'glass-pill hover:bg-white/10 border-cyan-400/40 text-cyan-200'
                }`}
              >
                {selfConsented ? (
                  <>
                    <LockOpen className="w-3.5 h-3.5" />
                    Waiting ({upgradeConsents.length}/2)
                  </>
                ) : partnerConsented ? (
                  <>
                    <Unlock className="w-3.5 h-3.5" />
                    Accept Video &amp; Tier 2!
                  </>
                ) : (
                  <>
                    <Unlock className="w-3.5 h-3.5" />
                    Unlock Tier 2 Video
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* BOTTOM ACTION DOCK: < Back/Stop | Next Partner > | Start Mini-Game */}
        <div className="relative z-20 px-3 sm:px-4 py-3 border-t border-white/10 bg-[#0B0E14]/85 backdrop-blur-xl flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExitRoom}
              className="glass-pill hover:bg-white/10 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back / Stop</span>
            </button>

            {callStatus !== 'idle' && !isBotRoom && !isTier1 && (
              <button
                type="button"
                onClick={endCall}
                className="rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 px-3 py-2 text-xs font-semibold text-rose-200 flex items-center gap-1 transition"
              >
                <PhoneOff className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Stop Cam</span>
              </button>
            )}
          </div>

          {/* Center Prominent Glowing Cyan-Teal Next Partner > */}
          <button
            type="button"
            onClick={handleNextPartnerClick}
            title="Shortcut: Right Arrow or Esc twice"
            className="glow-cyan-btn rounded-xl px-5 py-2 text-xs sm:text-sm font-bold flex items-center gap-2 transition"
          >
            <span>Next Partner</span>
            <ArrowRight className="w-4 h-4" />
            <span className="hidden md:inline-block text-[10px] font-semibold bg-black/20 rounded px-1.5 py-0.5">
              →
            </span>
          </button>

          {/* Right Action Cluster: Invite on Telegram + Start Mini-Game */}
          <div className="flex items-center gap-2">
            {onShareInvite && (
              <button
                type="button"
                onClick={handleShareInviteClick}
                title="Invite Friends on Telegram"
                className="glass-pill hover:bg-cyan-500/15 border-cyan-400/30 rounded-xl px-3 py-2 text-xs font-semibold text-cyan-200 flex items-center gap-1.5 transition"
              >
                {inviteCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300" />
                    <span className="hidden sm:inline">Copied!</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5 text-cyan-300" />
                    <span className="hidden xl:inline">Invite Friends on Telegram</span>
                    <span className="xl:hidden hidden sm:inline">Invite</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setGameDrawerOpen((prev) => !prev);
                setTheaterExpanded(false);
              }}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold border flex items-center gap-1.5 transition ${
                gameDrawerOpen || game
                  ? 'bg-violet-500/20 border-violet-400/50 text-violet-100'
                  : 'glass-pill hover:bg-white/10 text-slate-200'
              }`}
            >
              <Gamepad2 className="w-4 h-4 text-cyan-300" />
              <span>{game ? 'Mini-Game Live' : 'Start Mini-Game'}</span>
            </button>
          </div>
        </div>

        {/* Partner Left Floating Banner */}
        {partnerLeft && (
          <div className="absolute inset-x-4 bottom-20 z-30 mx-auto max-w-md glass-panel-strong p-3.5 flex items-center justify-between gap-3 border-amber-400/40">
            <div className="text-xs text-slate-200">
              <strong className="text-white block">Partner disconnected</strong>
              <span>
                {autoReconnect
                  ? 'Auto-reconnecting to a new partner...'
                  : 'Click Next Partner to continue.'}
              </span>
            </div>
            <button
              type="button"
              onClick={handleNextPartnerClick}
              className="glow-cyan-btn rounded-xl px-3.5 py-1.5 text-xs font-bold shrink-0"
            >
              Next Partner
            </button>
          </div>
        )}
      </div>

      {/* RIGHT SIDEBAR (~38% width on Desktop): Stacked Glass Modules */}
      {!theaterExpanded && (
        <div className="w-full lg:w-[38%] lg:flex-none flex-1 min-h-[420px] lg:min-h-0 flex flex-col gap-3">
          {/* TOP MODULE: Match Settings Card */}
          <div className="glass-panel p-3.5 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-teal-400" />
                Live Match Settings
              </span>

              <div className="flex items-center gap-2 text-[11px] text-slate-300">
                <label className="flex items-center gap-1 cursor-pointer" title="Auto-queue next partner on disconnect">
                  <input
                    type="checkbox"
                    checked={autoReconnect}
                    onChange={(e) => onToggleAutoReconnect?.(e.target.checked)}
                    className="accent-cyan-400"
                  />
                  <span>Auto-Next</span>
                </label>
                <label className="flex items-center gap-1 cursor-pointer" title="Play subtle chime on match">
                  <input
                    type="checkbox"
                    checked={soundEnabled}
                    onChange={(e) => onToggleSound?.(e.target.checked)}
                    className="accent-cyan-400"
                  />
                  <span>Chime</span>
                </label>
              </div>
            </div>

            {/* Inline Compact Pill Dropdowns: Gender, Country, Interests (+) */}
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Filter by gender"
                value={matchPrefs?.seekingGender || user?.seekingGender || 'everyone'}
                onChange={(e) => onUpdatePrefs?.({ seekingGender: e.target.value })}
                className="rounded-full bg-white/[0.06] border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-100 focus:outline-none focus:border-cyan-400"
              >
                {SEEKING_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-[#121722] text-white">
                    Gender: {opt.label}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by country"
                value={matchPrefs?.seekingCountry || user?.seekingCountry || 'GLOBAL'}
                onChange={(e) => onUpdatePrefs?.({ seekingCountry: e.target.value })}
                className="rounded-full bg-white/[0.06] border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-100 focus:outline-none focus:border-cyan-400"
              >
                {COUNTRY_OPTIONS.map((c) => (
                  <option key={c.code} value={c.code} className="bg-[#121722] text-white">
                    {c.flag} {c.name}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setInterestEditorOpen((v) => !v)}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium flex items-center gap-1 transition ${
                  interestEditorOpen
                    ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                    : 'bg-white/[0.06] hover:bg-white/10 border-white/10 text-slate-200'
                }`}
              >
                <Plus className="w-3.5 h-3.5 text-cyan-300" />
                <span>Interests ({activeInterests.length})</span>
              </button>
            </div>

            {/* Interests Tag Editor Drawer */}
            {interestEditorOpen && (
              <div className="pt-2 border-t border-white/10 space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {Array.from(new Set([...QUICK_INTEREST_TAGS, ...activeInterests])).map((tag) => {
                    const active = activeInterests.some(
                      (t) => t.toLowerCase() === tag.toLowerCase()
                    );
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => handleToggleInterest(tag)}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-medium border transition ${
                          active
                            ? 'bg-teal-500/20 border-teal-400/50 text-teal-200'
                            : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
                <form onSubmit={handleAddCustomTag} className="flex gap-1.5">
                  <input
                    type="text"
                    value={customTagInput}
                    onChange={(e) => setCustomTagInput(e.target.value)}
                    placeholder="Add custom interest..."
                    maxLength={24}
                    className="flex-1 rounded-lg bg-[#0B0E14]/80 border border-white/10 px-2.5 py-1 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1 text-xs font-semibold text-white"
                  >
                    Add
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* MIDDLE MODULE: Active Mini-Game Card */}
          {(gameDrawerOpen || game) && (
            <MiniGameBoard
              socket={socket}
              roomData={roomData}
              user={user}
              game={game}
              prompt={prompt}
              isBotRoom={isBotRoom}
              onCloseBoard={() => setGameDrawerOpen(false)}
            />
          )}

          {/* BOTTOM MODULE: Glass Chat Feed & Composer */}
          <div className="glass-panel flex-1 min-h-[240px] flex flex-col overflow-hidden">
            {/* Moderation Alert Banner */}
            {modAlert && (
              <div className="mx-3 mt-3 rounded-xl border border-amber-400/40 bg-amber-500/15 p-2.5 text-xs text-amber-100 flex items-start justify-between gap-2 shrink-0">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <span>{modAlert.reason || 'Message flagged by AI safety filter.'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setModAlert(null)}
                  className="text-amber-300 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Message Feed */}
            <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-2.5">
              {messages.map((msg) => {
                const isMe = msg.senderId === user.id;
                const isSys = msg.isSystem || msg.system || msg.senderId === 'system';
                const tr = translations[msg.id];
                const isTranslating = Boolean(translatingIds[msg.id]);

                if (isSys) {
                  return (
                    <div key={msg.id} className="text-center">
                      <span className="inline-block rounded-full bg-white/[0.04] border border-white/10 px-3 py-1 text-[11px] text-slate-300">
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
                        gradient: 'from-teal-500/25 to-violet-500/25 border-cyan-400/40',
                      }
                    : null;

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex items-center gap-1.5 mb-0.5 px-1">
                      <span className="text-[10px] font-medium text-slate-400">
                        {isMe ? 'You' : msg.isBot ? 'AI Host' : msg.isGuide ? 'Safety Guide' : 'Stranger'}
                      </span>
                      {msg.isBot && (
                        <span className="px-1.5 py-0.2 rounded bg-amber-500/20 text-[9px] font-bold text-amber-300">
                          AI
                        </span>
                      )}
                    </div>

                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed space-y-2 ${
                        isMe
                          ? 'bg-gradient-to-br from-teal-500/35 to-cyan-500/25 border border-cyan-400/35 text-white rounded-br-sm'
                          : 'bg-white/[0.06] border border-white/10 text-slate-100 rounded-bl-sm'
                      }`}
                    >
                      {msg.media?.type === 'image' && msg.media.dataUrl && (
                        <img
                          src={msg.media.dataUrl}
                          alt={msg.media.label || 'Shared safe image'}
                          className="rounded-xl max-h-44 object-contain border border-white/10"
                        />
                      )}

                      {presetCard && (
                        <div
                          className={`rounded-xl bg-gradient-to-br ${presetCard.gradient} border px-3.5 py-2.5 flex items-center gap-2.5`}
                        >
                          <span className="text-2xl">{presetCard.emoji}</span>
                          <div>
                            <div className="text-xs font-bold text-white">{presetCard.label}</div>
                            <div className="text-[10px] text-cyan-200/80">AI-Verified GIF Card</div>
                          </div>
                        </div>
                      )}

                      {(msg.text || tr?.showTranslated) && (
                        <p>{tr?.showTranslated ? tr.text : msg.text}</p>
                      )}

                      {!isMe && msg.text && (
                        <button
                          type="button"
                          onClick={() => toggleManualTranslate(msg)}
                          disabled={isTranslating}
                          className="inline-flex items-center gap-1 text-[10px] font-medium text-cyan-300 hover:text-cyan-200"
                        >
                          <Languages className="w-3 h-3" />
                          {isTranslating
                            ? 'Translating...'
                            : tr?.showTranslated
                              ? 'Show Original'
                              : `Translate (${targetLang.toUpperCase()})`}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Animated Partner is typing... indicator */}
              {partnerTyping && !partnerLeft && (
                <div className="inline-flex items-center gap-2 rounded-full bg-white/[0.05] border border-white/10 px-3 py-1 text-[11px] text-cyan-200">
                  <span>{isBotRoom ? 'AI Host' : 'Stranger'} is typing</span>
                  <span className="flex gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-bounce" />
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-bounce"
                      style={{ animationDelay: '120ms' }}
                    />
                    <span
                      className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-bounce"
                      style={{ animationDelay: '240ms' }}
                    />
                  </span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Composer Popovers: Emoji Picker & Safe Image/GIF Share */}
            {(emojiOpen || mediaOpen) && (
              <div className="mx-3 mb-2 rounded-2xl bg-[#0B0E14]/95 border border-white/15 p-3 shadow-2xl space-y-2.5 shrink-0">
                {emojiOpen && (
                  <div className="grid grid-cols-8 gap-1">
                    {CHAT_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => setInputText((prev) => `${prev}${em}`)}
                        className="rounded-lg py-1 hover:bg-white/10 text-lg transition"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                )}

                {mediaOpen && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-cyan-300">
                        AI-Moderated Safe GIFs &amp; Images
                      </span>
                      <button
                        type="button"
                        onClick={() => setMediaOpen(false)}
                        className="text-slate-400 hover:text-white"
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
                          className={`rounded-xl bg-gradient-to-br ${card.gradient} border p-2 text-left flex items-center gap-2 hover:brightness-110 transition`}
                        >
                          <span className="text-lg">{card.emoji}</span>
                          <span className="text-[11px] font-semibold text-white truncate">
                            {card.label}
                          </span>
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center justify-between pt-1.5 border-t border-white/10">
                      <span className="text-[10px] text-slate-400">
                        Max 280KB · Auto-scanned
                      </span>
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
                        className="rounded-lg bg-white/10 hover:bg-white/15 px-3 py-1 text-[11px] font-semibold text-white"
                      >
                        {mediaBusy ? 'Scanning...' : 'Upload Image'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Bottom Glass Input Bar */}
            <form
              onSubmit={handleSendMessage}
              className="p-2.5 border-t border-white/10 bg-[#0B0E14]/60 flex items-center gap-1.5 shrink-0"
            >
              <button
                type="button"
                onClick={() => {
                  setEmojiOpen((v) => !v);
                  setMediaOpen(false);
                }}
                title="Emoji Picker"
                className={`p-2 rounded-xl border transition shrink-0 ${
                  emojiOpen
                    ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                    : 'bg-white/[0.04] hover:bg-white/10 border-white/10 text-slate-300'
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
                title="Safe Image / GIF Share (AI-Moderated)"
                className={`p-2 rounded-xl border transition shrink-0 ${
                  mediaOpen
                    ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                    : 'bg-white/[0.04] hover:bg-white/10 border-white/10 text-slate-300'
                }`}
              >
                <ImageIcon className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => setAutoTranslate((v) => !v)}
                title={
                  autoTranslate
                    ? `Auto-Translate ON (${targetLang.toUpperCase()})`
                    : `Auto-Translate OFF (${targetLang.toUpperCase()})`
                }
                className={`px-2 py-2 rounded-xl border text-[11px] font-semibold flex items-center gap-1 transition shrink-0 ${
                  autoTranslate
                    ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                    : 'bg-white/[0.04] hover:bg-white/10 border-white/10 text-slate-300'
                }`}
              >
                <Globe className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{targetLang.toUpperCase()}</span>
              </button>

              <select
                aria-label="Translation language"
                value={targetLang}
                onChange={(e) => {
                  setTargetLang(e.target.value);
                  onUpdatePrefs?.({ language: e.target.value });
                }}
                className="sr-only"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code}>
                    {l.code.toUpperCase()}
                  </option>
                ))}
              </select>

              <input
                type="text"
                disabled={partnerLeft}
                value={inputText}
                onChange={handleInputChange}
                placeholder={
                  partnerLeft ? 'Partner left — click Next Partner' : 'Send a safe message...'
                }
                maxLength={800}
                className="flex-1 min-w-0 rounded-xl bg-white/[0.05] border border-white/10 px-3 py-2 text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400/60 disabled:opacity-50"
              />

              <button
                type="submit"
                disabled={!inputText.trim() || partnerLeft}
                className="glow-cyan-btn disabled:opacity-40 rounded-xl p-2.5 transition shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      <ReportModal
        isOpen={reportOpen}
        onClose={() => setReportOpen(false)}
        apiUrl={apiUrl}
        token={token}
        partner={roomData.partner}
        roomId={roomData.roomId}
        roomType={roomData.roomType}
        recentMessages={messages}
        onSubmitted={() => {
          handleExitRoom();
        }}
      />
    </div>
  );
}
