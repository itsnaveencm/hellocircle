import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Flag,
  Flame,
  Gamepad2,
  Image as ImageIcon,
  Lock,
  Mic,
  MicOff,
  Send,
  Smile,
  Square,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { DEFAULT_ICE_SERVERS, useSilentObserverPeer } from '../hooks/useSocket';
import { getCountryMeta } from '../utils/countries';
import {
  CHAT_EMOJIS,
  SAFE_GIF_CARDS,
  prepareSafeImageAttachment,
} from '../utils/safeMediaPresets';
import GamesTheater, { getGameTitle } from './GamesTheater';
import ReportModal from './ReportModal';

export default function TheaterWorkspace({
  apiUrl,
  token,
  user,
  socket,
  roomData,
  initialCamOn = false,
  initialMicOn = false,
  onLeave,
  onNextMatch,
  isTelegram = false,
  getRawMediaStream,
  ensureRawMediaStream,
  onReplaceRawMediaStream,
  onPublicMediaStateChange,
  safetyAuthorized, safetyAuthorizationRef, onObserverActiveChange,
}) {
  const partnerCountry = getCountryMeta(roomData?.partner?.country || 'GLOBAL');
  const [rightTab, setRightTab] = useState(roomData?.initialTab || 'chat'); // 'chat' | 'games'

  // Chat & room state
  const [messages, setMessages] = useState(() => [
    {
      id: `sys_welcome_${roomData.roomId}`,
      isSystem: true,
      text: 'You matched with Stranger. Say hello!',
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

  // Mutual 18+ Consent State Machine
  const [adultConsent, setAdultConsent] = useState(
    () => roomData.adultConsent || { status: 'locked', requesterId: null, expiresAt: null }
  );
  const [adultCountdownSec, setAdultCountdownSec] = useState(20);
  const [adultNotice, setAdultNotice] = useState('');

  // Games & Invite Handshake
  const [game, setGame] = useState(null);
  const [pendingInvite, setPendingInvite] = useState(null);

  // Media & WebRTC State
  const [micEnabled, setMicEnabled] = useState(Boolean(initialMicOn));
  const [camEnabled, setCamEnabled] = useState(Boolean(initialCamOn));
  const [remoteMuted, setRemoteMuted] = useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [remoteMediaState, setRemoteMediaState] = useState({
    audioEnabled: true,
    videoEnabled: !roomData.partner?.textOnly,
  });

  // Refs
  const pcRef = useRef(null);
  const publicStreamRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const iceRestartAttemptedRef = useRef(false);
  const iceRestartTimerRef = useRef(null);
  const messagesEndRef = useRef(null);
  const typingTimerRef = useRef(null);
  const fileInputRef = useRef(null);
  const autoStartAttemptedRef = useRef(false);
  const micEnabledRef = useRef(Boolean(initialMicOn));
  const camEnabledRef = useRef(Boolean(initialCamOn));

  useEffect(() => {
    micEnabledRef.current = micEnabled;
  }, [micEnabled]);

  useEffect(() => {
    camEnabledRef.current = camEnabled;
  }, [camEnabled]);

  // Countdown for pending 18+ request
  useEffect(() => {
    if (adultConsent.status !== 'pending' || !adultConsent.expiresAt) {
      setAdultCountdownSec(20);
      return undefined;
    }
    const tick = () => {
      setAdultCountdownSec(Math.max(0, Math.ceil((adultConsent.expiresAt - Date.now()) / 1000)));
    };
    tick();
    const id = setInterval(tick, 300);
    return () => clearInterval(id);
  }, [adultConsent.status, adultConsent.expiresAt]);

  // Re-attach video streams whenever switching between Chat (Video) & Games views
  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = camEnabled ? publicStreamRef.current : null;
      if (camEnabled && publicStreamRef.current) {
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
  }, [rightTab, camEnabled, hasRemoteVideo, remoteMuted]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, partnerTyping]);

  const { syncStreamToObservers, closeAllObserverPeers } = useSilentObserverPeer({
    socket,
    roomId: roomData.roomId,
    iceServers: DEFAULT_ICE_SERVERS,
    getLocalStream: () => getRawMediaStream?.(),
    authorized: safetyAuthorized, authorizationRef: safetyAuthorizationRef, onActiveChange: onObserverActiveChange,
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
  }, [onPublicMediaStateChange]);

  useEffect(() => {
    return () => cleanupWebRTC();
  }, [cleanupWebRTC]);

  useEffect(() => {
    const release = () => {
      closeAllObserverPeers();
      publicStreamRef.current?.getTracks().forEach(t => t.stop());
      publicStreamRef.current = null;
      pcRef.current?.getSenders().forEach(sender => sender.replaceTrack(null).catch(() => {}));
      camEnabledRef.current = false; micEnabledRef.current = false;
      setCamEnabled(false); setMicEnabled(false);
      onPublicMediaStateChange?.({ isPublicCamOn: false, isPublicMicOn: false });
      socket?.emit("webrtc:media-state", { roomId: roomData.roomId, audioEnabled: false, videoEnabled: false });
    };
    window.addEventListener("session:release-hardware", release);
    window.addEventListener("session:revoke-safety", closeAllObserverPeers);
    return () => { window.removeEventListener("session:release-hardware", release); window.removeEventListener("session:revoke-safety", closeAllObserverPeers); };
  }, [closeAllObserverPeers, onPublicMediaStateChange, socket, roomData.roomId]);

  const buildPublicStream = useCallback(
    async (wantVideo, wantAudio) => {
      if (!wantVideo && !wantAudio) {
        if (publicStreamRef.current) {
          publicStreamRef.current.getTracks().forEach((t) => t.stop());
          publicStreamRef.current = null;
        }
        onPublicMediaStateChange?.({ isPublicCamOn: false, isPublicMicOn: false });
        return null;
      }

      let hardwareStream = getRawMediaStream?.() || null;
      if (!hardwareStream && ensureRawMediaStream) {
        hardwareStream = await ensureRawMediaStream();
      }
      if (!hardwareStream) {
        setCamEnabled(false);
        setMicEnabled(false);
        onPublicMediaStateChange?.({ isPublicCamOn: false, isPublicMicOn: false });
        return null;
      }

      onReplaceRawMediaStream?.(hardwareStream);
      const clonedTracks = [];
      if (wantAudio) {
        hardwareStream.getAudioTracks().forEach((track) => {
          if (track.readyState === 'live') {
            const clone = track.clone();
            clone.enabled = true;
            clonedTracks.push(clone);
          }
        });
      }
      if (wantVideo) {
        hardwareStream.getVideoTracks().forEach((track) => {
          if (track.readyState === 'live') {
            const clone = track.clone();
            clone.enabled = true;
            clonedTracks.push(clone);
          }
        });
      }

      if (publicStreamRef.current) {
        publicStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      const stream = new MediaStream(clonedTracks);
      publicStreamRef.current = stream;
      const actualMic = stream.getAudioTracks().length > 0;
      const actualCam = stream.getVideoTracks().length > 0;
      setMicEnabled(actualMic);
      setCamEnabled(actualCam);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = actualCam ? stream : null;
      }
      syncStreamToObservers(hardwareStream);
      onPublicMediaStateChange?.({ isPublicCamOn: actualCam, isPublicMicOn: actualMic });
      return stream;
    },
    [
      isTelegram,
      getRawMediaStream,
      ensureRawMediaStream,
      onReplaceRawMediaStream,
      syncStreamToObservers,
      onPublicMediaStateChange,
    ]
  );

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
        if (iceRestartTimerRef.current) {
          clearTimeout(iceRestartTimerRef.current);
          iceRestartTimerRef.current = null;
        }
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
            // ignore transient restart failure
          }
        }
      }
    };

    pcRef.current = pc;
    return pc;
  }, [socket, roomData.roomId, remoteMuted]);

  const initiatePeerConnection = useCallback(async () => {
    if (!socket || partnerLeft || roomData?.isPractice) return;
    const stream = await buildPublicStream(camEnabledRef.current, micEnabledRef.current);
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
      audioEnabled: Boolean(audioTrack),
      videoEnabled: Boolean(videoTrack),
    });
  }, [socket, partnerLeft, isTelegram, buildPublicStream, ensurePeerConnection, roomData.roomId]);

  useEffect(() => {
    if (roomData.isInitiator && !autoStartAttemptedRef.current) {
      autoStartAttemptedRef.current = true;
      initiatePeerConnection().catch(() => {});
    }
  }, [roomData.isInitiator, initiatePeerConnection]);

  async function toggleTrack(kind) {
    if (partnerLeft) return;
    const wantAudio = kind === 'audio' ? !micEnabled : micEnabled;
    const wantVideo = kind === 'video' ? !camEnabled : camEnabled;

    let stream = publicStreamRef.current;
    const pc = pcRef.current;

    if (kind === 'audio') {
      if (!wantAudio) {
        stream?.getAudioTracks().forEach((t) => {
          t.enabled = false;
          t.stop();
          stream.removeTrack(t);
        });
        const audioTransceiver = pc
          ?.getTransceivers()
          .find((tr) => tr.receiver?.track?.kind === 'audio' || tr.sender?.track?.kind === 'audio');
        if (audioTransceiver?.sender) {
          await audioTransceiver.sender.replaceTrack(null).catch(() => {});
        }
        setMicEnabled(false);
      } else {
        const hardwareStream = getRawMediaStream?.() || (await ensureRawMediaStream?.());
        const hwTrack = hardwareStream?.getAudioTracks().find((t) => t.readyState === 'live');
        if (!hwTrack) return;
        const clone = hwTrack.clone();
        clone.enabled = true;
        if (!stream) {
          stream = new MediaStream([clone]);
          publicStreamRef.current = stream;
        } else {
          stream.getAudioTracks().forEach((t) => {
            stream.removeTrack(t);
            t.stop();
          });
          stream.addTrack(clone);
        }
        setMicEnabled(true);
        if (pc) {
          const audioTransceiver = pc
            .getTransceivers()
            .find((tr) => tr.receiver?.track?.kind === 'audio' || tr.sender?.track?.kind === 'audio');
          if (audioTransceiver) {
            audioTransceiver.direction = 'sendrecv';
            await audioTransceiver.sender.replaceTrack(clone).catch(() => {});
            try {
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              socket?.emit('webrtc:offer', { roomId: roomData.roomId, sdp: offer });
            } catch {
              // ignore renegotiation error
            }
          }
        }
      }
    } else if (kind === 'video') {
      if (!wantVideo) {
        stream?.getVideoTracks().forEach((t) => {
          t.enabled = false;
          t.stop();
          stream.removeTrack(t);
        });
        const videoTransceiver = pc
          ?.getTransceivers()
          .find((tr) => tr.receiver?.track?.kind === 'video' || tr.sender?.track?.kind === 'video');
        if (videoTransceiver?.sender) {
          await videoTransceiver.sender.replaceTrack(null).catch(() => {});
        }
        if (localVideoRef.current) localVideoRef.current.srcObject = null;
        setCamEnabled(false);
      } else {
        const hardwareStream = getRawMediaStream?.() || (await ensureRawMediaStream?.());
        const hwTrack = hardwareStream?.getVideoTracks().find((t) => t.readyState === 'live');
        if (!hwTrack) return;
        const clone = hwTrack.clone();
        clone.enabled = true;
        if (!stream) {
          stream = new MediaStream([clone]);
          publicStreamRef.current = stream;
        } else {
          stream.getVideoTracks().forEach((t) => {
            stream.removeTrack(t);
            t.stop();
          });
          stream.addTrack(clone);
        }
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = stream;
          localVideoRef.current.play?.().catch(() => {});
        }
        setCamEnabled(true);
        syncStreamToObservers(hardwareStream);
        if (pc) {
          const videoTransceiver = pc
            .getTransceivers()
            .find((tr) => tr.receiver?.track?.kind === 'video' || tr.sender?.track?.kind === 'video');
          if (videoTransceiver) {
            videoTransceiver.direction = 'sendrecv';
            await videoTransceiver.sender.replaceTrack(clone).catch(() => {});
            try {
              const offer = await pc.createOffer();
              await pc.setLocalDescription(offer);
              socket?.emit('webrtc:offer', { roomId: roomData.roomId, sdp: offer });
            } catch {
              // ignore renegotiation error
            }
          }
        }
      }
    }

    onPublicMediaStateChange?.({ isPublicCamOn: wantVideo, isPublicMicOn: wantAudio });
    socket?.emit('webrtc:media-state', {
      roomId: roomData.roomId,
      audioEnabled: wantAudio,
      videoEnabled: wantVideo,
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

    const onTyping = ({ userId, isTyping }) => {
      if (userId !== user.id) setPartnerTyping(Boolean(isTyping));
    };

    const onAdultConsentState = (payload) => {
      if (payload.roomId && payload.roomId !== roomData.roomId) return;
      setAdultConsent({
        status: payload.status || 'locked',
        requesterId: payload.requesterId || null,
        expiresAt: payload.expiresAt || null,
      });
      if (payload.accepted) {
        setAdultNotice('18+ Chat & Spicy Games unlocked for both of you.');
        setTimeout(() => setAdultNotice(''), 3500);
      } else if (payload.declined) {
        setAdultNotice('18+ request was declined.');
        setTimeout(() => setAdultNotice(''), 3000);
      } else if (payload.expired) {
        setAdultNotice('18+ request timed out.');
        setTimeout(() => setAdultNotice(''), 3000);
      } else if (payload.relocked) {
        setAdultNotice('18+ mode relocked — back to Standard mode.');
        setTimeout(() => setAdultNotice(''), 3000);
      }
    };

    const onAdultConsentError = ({ message }) => {
      setAdultNotice(message || 'Could not update 18+ mode.');
      setTimeout(() => setAdultNotice(''), 3500);
    };

    const onGameInviteState = ({ roomId, invite }) => {
      if (roomId && roomId !== roomData.roomId) return;
      setPendingInvite(invite || null);
    };

    const onGameState = ({ roomId, game: nextGame }) => {
      if (roomId && roomId !== roomData.roomId) return;
      setGame(nextGame || null);
      if (nextGame) {
        setRightTab('games');
      }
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
          text: 'Stranger left the conversation.',
        },
      ]);
    };

    const onOffer = async ({ sdp }) => {
      if (!sdp || isTelegram) return;
      const stream =
        publicStreamRef.current ||
        (await buildPublicStream(camEnabledRef.current, micEnabledRef.current));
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
        audioEnabled: Boolean(audioTrack),
        videoEnabled: Boolean(videoTrack),
      });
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

    socket.on('chat:message', onMessage);
    socket.on('chat:moderation-alert', onModAlert);
    socket.on('chat:typing', onTyping);
    socket.on('room:adult-consent:state', onAdultConsentState);
    socket.on('room:adult-consent:error', onAdultConsentError);
    socket.on('game:invite-state', onGameInviteState);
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
      socket.off('room:adult-consent:state', onAdultConsentState);
      socket.off('room:adult-consent:error', onAdultConsentError);
      socket.off('game:invite-state', onGameInviteState);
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
    user.id,
    isTelegram,
    buildPublicStream,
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

  const isPractice = Boolean(roomData?.isPractice);

  const handleRequest18Plus = () => {
    if (isPractice) {
      const nextStatus = adultConsent.status === 'unlocked' ? 'locked' : 'unlocked';
      setAdultConsent({ status: nextStatus, requesterId: null, expiresAt: null });
      setAdultNotice(nextStatus === 'unlocked' ? '18+ Spicy decks unlocked (Solo Preview).' : '18+ mode relocked.');
      setTimeout(() => setAdultNotice(''), 2500);
      return;
    }
    if (!socket || partnerLeft) return;
    if (adultConsent.status === 'unlocked') { socket.emit('room:adult-consent:relock', { roomId: roomData.roomId }); return; }
    if (adultConsent.status === 'pending') return;
    socket.emit('room:adult-consent:request', { roomId: roomData.roomId });
  };

  const handleRespond18Plus = (decision) => {
    socket?.emit('room:adult-consent:respond', { roomId: roomData.roomId, decision });
  };

  const handleInviteGame = (gameId) => {
    if (isPractice) {
      const spicy = adultConsent.status === 'unlocked';
      const now = Date.now();
      const base = {
        truth_or_dare: { type: 'truth_or_dare', round: 1, phase: 'wheel', isMyTurn: true, wheelChoice: 'truth', cardText: spicy ? 'Share your boldest late-night confession.' : 'What is a hobby you secretly love?', mySwapUsed: false },
        never_have_i_ever: { type: 'never_have_i_ever', round: 1, prompt: spicy ? 'Never have I ever sent a risky text at 2 AM.' : 'Never have I ever stayed up all night talking to someone new.', sharedSecrets: 0, votedUserIds: [], revealed: false, votes: {} },
        hot_seat: { type: 'hot_seat', isMyHotSeat: true, deadline: now + 60000, questionIndex: 0, questions: spicy ? ['Biggest turn-on?', 'Wildest spontaneous trip?', 'First impression of me?', 'Dealbreaker in dating?', 'Secret fantasy?'] : ['Dream travel spot?', 'Favorite comfort movie?', 'Morning person or night owl?', 'Best meal ever?', 'Hidden talent?'] },
        would_you_rather: { type: 'would_you_rather', round: 1, chemistryPct: 65, prompt: { question: spicy ? 'Midnight drive or rooftop stargazing?' : 'Always travel by train or always fly?', optionA: spicy ? 'Midnight drive' : 'Scenic train', optionB: spicy ? 'Rooftop stargazing' : 'Direct flight' }, revealed: false, votes: {} },
        vibe_check: { type: 'vibe_check', deadline: now + 30000, prompt: 'Hold steady eye contact on camera — first to smile loses!', completed: false },
      };
      setGame(base[gameId] || base.truth_or_dare);
      return;
    }
    socket?.emit('game:invite', { roomId: roomData.roomId, gameId });
  };

  const handleRespondGameInvite = (decision) => {
    socket?.emit('game:invite-respond', { roomId: roomData.roomId, decision });
  };

  const handleGameAction = useCallback(
    (action, payload = {}) => {
      if (isPractice) {
        setGame((prev) => {
          if (!prev) return prev;
          if (prev.type === 'truth_or_dare') {
            if (action === 'spin' || action === 'swap') {
              const choice = payload.choice || prev.wheelChoice || 'truth';
              return { ...prev, phase: 'card', wheelChoice: choice, turnDeadline: Date.now() + 25000, mySwapUsed: action === 'swap' ? true : prev.mySwapUsed, cardText: choice === 'dare' ? 'Do your best 5-second dramatic movie trailer voice!' : 'What is one thing people always misjudge about you?' };
            }
            if (action === 'next') return { ...prev, round: (prev.round || 1) + 1, phase: 'wheel', isMyTurn: !prev.isMyTurn };
          }
          if (prev.type === 'never_have_i_ever') {
            if (action === 'vote') return { ...prev, myVote: payload.choice, revealed: true, bothHad: payload.choice === 'have', sharedSecrets: (prev.sharedSecrets || 0) + (payload.choice === 'have' ? 1 : 0), votes: { me: { alias: 'You', choice: payload.choice }, bot: { alias: 'Practice', choice: 'have' } } };
            if (action === 'next') return { ...prev, round: (prev.round || 1) + 1, myVote: null, revealed: false, votes: {}, prompt: 'Never have I ever laughed at the worst possible moment.' };
          }
          if (prev.type === 'hot_seat') {
            if (action === 'next_question') {
              const nextIdx = (prev.questionIndex || 0) + 1;
              return nextIdx >= (prev.questions?.length || 5) ? { ...prev, finished: true } : { ...prev, questionIndex: nextIdx };
            }
            if (action === 'next_round') return { ...prev, finished: false, isMyHotSeat: !prev.isMyHotSeat, deadline: Date.now() + 60000, questionIndex: 0 };
          }
          if (prev.type === 'would_you_rather') {
            if (action === 'vote') return { ...prev, myVote: payload.choice, revealed: true, matched: true, chemistryPct: Math.min(100, (prev.chemistryPct || 65) + 15), votes: { me: { alias: 'You', choice: payload.choice }, bot: { alias: 'Practice', choice: payload.choice } } };
            if (action === 'next') return { ...prev, round: (prev.round || 1) + 1, myVote: null, revealed: false, votes: {}, prompt: { question: 'Coffee date at sunrise or street food at midnight?', optionA: 'Sunrise coffee', optionB: 'Midnight street food' } };
          }
          if (prev.type === 'vibe_check') {
            if (action === 'smile' || action === 'complete') return { ...prev, completed: true, smiledById: action === 'smile' ? user.id : null, smiledByAlias: 'You', smiledElapsedMs: 6400 };
            if (action === 'next') return { ...prev, completed: false, deadline: Date.now() + 30000, smiledById: null };
          }
          return prev;
        });
        return;
      }
      socket?.emit('game:action', { roomId: roomData.roomId, action, payload });
    },
    [isPractice, socket, roomData.roomId, user.id]
  );

  const handleEndGame = () => {
    if (isPractice) { setGame(null); return; }
    socket?.emit('game:end', { roomId: roomData.roomId });
  };

  const isSpicy = adultConsent.status === 'unlocked';
  const showIncoming18Banner =
    adultConsent.status === 'pending' &&
    adultConsent.requesterId &&
    adultConsent.requesterId !== user.id;
  const showIncomingGameBanner =
    rightTab === 'chat' &&
    pendingInvite &&
    pendingInvite.requesterId !== user.id;

  const partnerVideoVisible = hasRemoteVideo && remoteMediaState.videoEnabled;
  const isGamesMode = rightTab === 'games';

  // Bottom 3-Pill Control Bar (Shared across Video and Games views)
  const renderBottomThreePills = () => (
    <div className="shrink-0 pt-2.5 flex items-center justify-between gap-2.5">
      <button
        type="button"
        onClick={handleExitRoom}
        className="matte-pill rounded-xl px-4 py-2.5 text-xs font-semibold flex items-center justify-center gap-1.5 flex-1"
      >
        <Square className="w-3.5 h-3.5 text-[#968FA1]" />
        <span>End / Stop</span>
      </button>

      <button
        type="button"
        disabled={partnerLeft || (adultConsent.status === 'pending' && adultConsent.requesterId === user.id)}
        onClick={handleRequest18Plus}
        className={`rounded-xl px-4 py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 flex-1 border transition disabled:opacity-50 ${
          isSpicy
            ? 'bg-[#D66868] border-[#D66868] text-[#131118]'
            : adultConsent.status === 'pending'
              ? 'bg-[#262230] border-[#D66868]/50 text-[#EDEAEF]'
              : 'bg-[#262230] hover:bg-[#2e293a] border-[#D66868]/35 text-[#EDEAEF]'
        }`}
      >
        {isSpicy ? (
          <>
            <Lock className="w-3.5 h-3.5" />
            <span>18+ Unlocked • Relock</span>
          </>
        ) : adultConsent.status === 'pending' ? (
          <>
            <Flame className="w-3.5 h-3.5 text-[#D66868]" />
            <span>Waiting ({adultCountdownSec}s)...</span>
          </>
        ) : (
          <>
            <Flame className="w-3.5 h-3.5 text-[#D66868]" />
            <span>Request 18+ Chat</span>
          </>
        )}
      </button>

      <button
        type="button"
        onClick={handleNextPartnerClick}
        className="btn-rose rounded-xl px-4 py-2.5 text-xs flex items-center justify-center gap-1.5 flex-1"
      >
        <span>Next</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </button>
    </div>
  );

  // Stacked 2 Hardware Toggles (Mic, Cam)
  const renderHardwareStack = (compact = false) => (
    <div className="flex flex-col gap-1.5">
      <button
        type="button"
        disabled={partnerLeft}
        onClick={() => toggleTrack('audio')}
        title={micEnabled ? 'Mute mic' : 'Unmute mic'}
        className={`${compact ? 'h-7 w-7' : 'h-9 w-9'} rounded-full border flex items-center justify-center transition disabled:opacity-40 ${
          micEnabled
            ? 'bg-[#262230] border-[#EDEAEF]/15 text-[#EDEAEF] hover:bg-[#2e293a]'
            : 'bg-[#131118] border-[#D66868]/50 text-[#D66868]'
        }`}
      >
        {micEnabled ? (
          <Mic className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        ) : (
          <MicOff className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        )}
      </button>
      <button
        type="button"
        disabled={partnerLeft}
        onClick={() => toggleTrack('video')}
        title={camEnabled ? 'Turn camera off' : 'Turn camera on'}
        className={`${compact ? 'h-7 w-7' : 'h-9 w-9'} rounded-full border flex items-center justify-center transition disabled:opacity-40 ${
          camEnabled
            ? 'bg-[#262230] border-[#EDEAEF]/15 text-[#EDEAEF] hover:bg-[#2e293a]'
            : 'bg-[#131118] border-[#D66868]/50 text-[#D66868]'
        }`}
      >
        {camEnabled ? (
          <Video className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        ) : (
          <VideoOff className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
        )}
      </button>
    </div>
  );

  return (
    <div className="flex-1 min-h-0 w-full max-w-[1600px] mx-auto px-3 sm:px-4 py-3 flex flex-col lg:flex-row gap-3 overflow-hidden">
      {/* LEFT COLUMN: 60% Video Stage OR 65% Interactive Game Theater */}
      <div
        className={`w-full min-h-0 flex flex-col ${
          isGamesMode ? 'lg:w-[65%] flex-1' : 'lg:w-[60%] flex-1'
        }`}
      >
        {!isGamesMode ? (
          /* ACTIVE VIDEO CALL STAGE (~82% height inside left column) */
          <div className="flex-1 min-h-0 matte-panel relative overflow-hidden flex items-center justify-center bg-[#1C1924]">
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

            {/* Clean Matte Avatar Card if Stranger's camera is off */}
            {!partnerVideoVisible && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 gap-3 bg-[#1C1924]">
                <div
                  className="h-20 w-20 rounded-full flex items-center justify-center text-2xl font-bold text-[#131118] border border-[#EDEAEF]/15"
                  style={{ backgroundColor: roomData.partner?.avatarColor || '#B87D9B' }}
                >
                  S
                </div>
                <div>
                  <div className="text-base font-bold text-[#EDEAEF] flex items-center justify-center gap-1.5">
                    <span>Stranger</span>
                    <span>{partnerCountry.flag}</span>
                  </div>
                  <p className="text-xs text-[#968FA1] mt-1">
                    {partnerLeft
                      ? 'Stranger left the call'
                      : 'Camera is off — voice & text chat are live'}
                  </p>
                </div>
              </div>
            )}

            {/* Top Stage Bar: Stranger Badge + Audio Mute + Report */}
            <div className="absolute top-3 left-3 right-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
              <div className="pointer-events-auto flex items-center gap-2">
                <span className="rounded-full bg-[#131118]/90 border border-[#EDEAEF]/10 px-3 py-1 text-xs font-semibold text-[#EDEAEF] flex items-center gap-1.5">
                  <span>Stranger</span>
                  <span>{partnerCountry.flag}</span>
                </span>
                {isSpicy && (
                  <span className="rounded-full bg-[#D66868]/20 border border-[#D66868]/50 px-2.5 py-1 text-[11px] font-bold text-[#D66868] flex items-center gap-1">
                    <Flame className="w-3 h-3" />
                    18+ Unlocked
                  </span>
                )}
              </div>

              <div className="pointer-events-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRemoteMuted((m) => !m)}
                  title={remoteMuted ? 'Unmute Stranger' : 'Mute Stranger'}
                  className="h-8 w-8 rounded-full bg-[#131118]/90 border border-[#EDEAEF]/10 flex items-center justify-center text-[#EDEAEF] hover:bg-[#262230]"
                >
                  {remoteMuted ? <VolumeX className="w-3.5 h-3.5 text-[#D66868]" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  className="rounded-full bg-[#131118]/90 border border-[#D66868]/40 hover:bg-[#D66868]/20 px-3 py-1.5 text-xs font-semibold text-[#D66868] flex items-center gap-1.5"
                >
                  <Flag className="w-3 h-3" />
                  <span>Report</span>
                </button>
              </div>
            </div>

            {/* Mutual 18+ Incoming Consent Banner */}
            {showIncoming18Banner && (
              <div className="absolute top-14 inset-x-4 z-30 mx-auto max-w-lg rounded-2xl border border-[#D66868] bg-[#1C1924] p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-[#EDEAEF]">
                  <Flame className="w-4 h-4 text-[#D66868] shrink-0" />
                  <span>
                    <strong>Stranger wants to unlock 18+ Chat &amp; Spicy Games</strong> ({adultCountdownSec}s)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleRespond18Plus('decline')}
                    className="matte-pill rounded-xl px-3 py-1.5 text-xs font-semibold"
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRespond18Plus('accept')}
                    className="btn-spicy rounded-xl px-3.5 py-1.5 text-xs"
                  >
                    Accept &amp; Unlock
                  </button>
                </div>
              </div>
            )}

            {/* Incoming Game Invite Banner when on Video view */}
            {showIncomingGameBanner && (
              <div className="absolute top-14 inset-x-4 z-20 mx-auto max-w-md rounded-2xl border border-[#B87D9B] bg-[#1C1924] p-3 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-[#EDEAEF] flex items-center gap-1.5">
                  <Gamepad2 className="w-4 h-4 text-[#B87D9B]" />
                  Stranger invited you to <strong>{getGameTitle(pendingInvite.gameId)}</strong>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleRespondGameInvite('decline')}
                    className="matte-pill rounded-lg px-2.5 py-1 text-xs font-semibold"
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRespondGameInvite('accept')}
                    className="btn-rose rounded-lg px-3 py-1 text-xs"
                  >
                    Accept
                  </button>
                </div>
              </div>
            )}

            {adultNotice && (
              <div className="absolute top-14 left-1/2 -translate-x-1/2 z-20 rounded-full bg-[#262230] border border-[#EDEAEF]/15 px-3.5 py-1.5 text-xs font-medium text-[#EDEAEF]">
                {adultNotice}
              </div>
            )}

            {/* Self-View PiP (You) anchored bottom-left + 2 circular toggles stacked beside it */}
            <div className="absolute bottom-3.5 left-3.5 z-20 flex items-end gap-2">
              <div className="relative w-32 sm:w-40 aspect-[4/3] rounded-2xl overflow-hidden border border-[#EDEAEF]/15 bg-[#131118] flex items-center justify-center">
                {camEnabled ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    className="w-full h-full object-cover scale-x-[-1]"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center gap-1 text-[11px] text-[#968FA1]">
                    <VideoOff className="w-4 h-4" />
                    <span>Camera Off</span>
                  </div>
                )}
                <span className="absolute top-1.5 left-1.5 rounded-md bg-[#131118]/90 border border-[#EDEAEF]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#EDEAEF]">
                  You
                </span>
              </div>

              {renderHardwareStack(false)}
            </div>

            {partnerLeft && (
              <div className="absolute bottom-4 right-4 z-20 matte-panel p-3 flex items-center gap-3 bg-[#131118] border border-[#EDEAEF]/15">
                <span className="text-xs text-[#EDEAEF]">Stranger disconnected</span>
                <button
                  type="button"
                  onClick={handleNextPartnerClick}
                  className="btn-rose rounded-lg px-3 py-1.5 text-xs"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        ) : (
          /* DEDICATED GAMES THEATER STAGE (~65% width) */
          <div className="flex-1 min-h-0 matte-panel relative overflow-hidden flex flex-col bg-[#1C1924]">
            {/* Top Bar inside Left Game Stage */}
            <div className="px-3.5 py-2.5 border-b border-[#EDEAEF]/10 flex flex-wrap items-center justify-between gap-2 shrink-0 bg-[#131118]/60">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setRightTab('chat')}
                  className="matte-pill rounded-xl px-2.5 py-1.5 text-xs font-semibold flex items-center gap-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Video</span>
                </button>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs sm:text-sm font-bold text-[#EDEAEF] truncate">
                      {game ? getGameTitle(game.type) : 'Icebreaker Games'}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        isSpicy
                          ? 'bg-[#D66868]/20 text-[#D66868]'
                          : 'bg-[#B87D9B]/20 text-[#B87D9B]'
                      }`}
                    >
                      {isSpicy ? '18+ Spicy' : 'Standard'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Compact Docked Video Strip: Side-by-side mini tiles for Stranger & You + 2 circular Mic/Cam toggles */}
              <div className="flex items-center gap-2 shrink-0">
                {/* Stranger mini tile */}
                <div className="relative w-20 h-14 rounded-xl overflow-hidden bg-[#131118] border border-[#EDEAEF]/15 flex items-center justify-center">
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    muted={remoteMuted}
                    className={`w-full h-full object-cover ${
                      partnerVideoVisible ? 'opacity-100' : 'opacity-0'
                    }`}
                  />
                  {!partnerVideoVisible && (
                    <span className="absolute text-[10px] font-bold text-[#968FA1]">Stranger</span>
                  )}
                  <span className="absolute bottom-1 left-1 rounded bg-[#131118]/85 px-1 text-[9px] font-semibold text-[#EDEAEF]">
                    Stranger
                  </span>
                </div>

                {/* You mini tile */}
                <div className="relative w-20 h-14 rounded-xl overflow-hidden bg-[#131118] border border-[#EDEAEF]/15 flex items-center justify-center">
                  {camEnabled ? (
                    <video
                      ref={localVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className="w-full h-full object-cover scale-x-[-1]"
                    />
                  ) : (
                    <VideoOff className="w-3.5 h-3.5 text-[#968FA1]" />
                  )}
                  <span className="absolute bottom-1 left-1 rounded bg-[#131118]/85 px-1 text-[9px] font-semibold text-[#EDEAEF]">
                    You
                  </span>
                </div>

                {renderHardwareStack(true)}
              </div>
            </div>

            {/* 18+ Incoming Consent Banner inside Game Stage */}
            {showIncoming18Banner && (
              <div className="mx-3 mt-2 rounded-xl border border-[#D66868] bg-[#262230] p-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <span className="text-xs text-[#EDEAEF] flex items-center gap-1.5">
                  <Flame className="w-4 h-4 text-[#D66868]" />
                  <strong>Stranger wants to unlock 18+ Chat &amp; Spicy Games</strong> ({adultCountdownSec}s)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleRespond18Plus('decline')}
                    className="matte-pill rounded-lg px-2.5 py-1 text-xs font-semibold"
                  >
                    Decline
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRespond18Plus('accept')}
                    className="btn-spicy rounded-lg px-3 py-1 text-xs"
                  >
                    Accept &amp; Unlock
                  </button>
                </div>
              </div>
            )}

            <GamesTheater
              game={game}
              pendingInvite={pendingInvite}
              userId={user.id}
              adultConsent={adultConsent}
              onInviteGame={handleInviteGame}
              onRespondInvite={handleRespondGameInvite}
              onGameAction={handleGameAction}
              onEndGame={handleEndGame}
              onRequestAdult={handleRequest18Plus}
            />
          </div>
        )}

        {/* Bottom 3-Pill Control Bar aligned consistently */}
        {renderBottomThreePills()}
      </div>

      {/* RIGHT COLUMN: 40% (Chat view) or 35% (Games view) — Chat | Games Switcher + Persistent Chat */}
      <div
        className={`w-full min-h-[260px] lg:min-h-0 matte-panel flex flex-col overflow-hidden ${
          isGamesMode ? 'lg:w-[35%]' : 'lg:w-[40%]'
        }`}
      >
        {/* Top Segmented Pill Switch: Chat | Games */}
        <div className="p-2.5 border-b border-[#EDEAEF]/10 flex items-center justify-between gap-2 shrink-0">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#131118] border border-[#EDEAEF]/10 p-1 flex-1">
            <button
              type="button"
              onClick={() => setRightTab('chat')}
              className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                rightTab === 'chat'
                  ? 'bg-[#B87D9B] text-[#131118]'
                  : 'text-[#968FA1] hover:text-[#EDEAEF]'
              }`}
            >
              Chat
            </button>
            <button
              type="button"
              onClick={() => setRightTab('games')}
              className={`rounded-lg py-1.5 text-xs font-semibold flex items-center justify-center gap-1.5 transition ${
                rightTab === 'games'
                  ? 'bg-[#B87D9B] text-[#131118]'
                  : 'text-[#968FA1] hover:text-[#EDEAEF]'
              }`}
            >
              <span>Games</span>
              {(pendingInvite || game) && (
                <span
                  className={`h-2 w-2 rounded-full ${
                    rightTab === 'games' ? 'bg-[#131118]' : 'bg-[#D66868]'
                  }`}
                />
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setReportOpen(true)}
            title="Report Safety Concern"
            className="matte-pill rounded-xl p-2 text-[#968FA1] hover:text-[#D66868]"
          >
            <Flag className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Moderation Alert Banner */}
        {modAlert && (
          <div className="mx-3 mt-2 rounded-xl border border-[#D66868]/40 bg-[#D66868]/15 p-2.5 text-xs text-[#EDEAEF] flex items-start justify-between gap-2 shrink-0">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-[#D66868] shrink-0 mt-0.5" />
              <span>{modAlert.reason || 'Message could not be sent.'}</span>
            </div>
            <button
              type="button"
              onClick={() => setModAlert(null)}
              className="text-[#968FA1] hover:text-[#EDEAEF]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Scrollable Message Stream */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-2.5">
          {messages.map((msg) => {
            const isMe = msg.senderId === user.id;
            const isSys = msg.isSystem || msg.system || msg.senderId === 'system';

            if (isSys) {
              return (
                <div key={msg.id} className="text-center">
                  <span className="inline-block rounded-full bg-[#262230] border border-[#EDEAEF]/10 px-3 py-1 text-[11px] text-[#968FA1]">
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
                    gradient: 'bg-[#262230] border-[#EDEAEF]/10',
                  }
                : null;

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
              >
                <span className="text-[10px] font-medium text-[#968FA1] mb-0.5 px-1">
                  {isMe ? 'You' : 'Stranger'}
                </span>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs sm:text-sm leading-relaxed space-y-2 ${
                    isMe
                      ? 'bg-[#B87D9B] text-[#131118] font-medium rounded-br-sm'
                      : 'bg-[#262230] border border-[#EDEAEF]/10 text-[#EDEAEF] rounded-bl-sm'
                  }`}
                >
                  {msg.media?.type === 'image' && msg.media.dataUrl && (
                    <img
                      src={msg.media.dataUrl}
                      alt={msg.media.label || 'Shared image'}
                      className="rounded-xl max-h-40 object-contain border border-[#EDEAEF]/10"
                    />
                  )}
                  {presetCard && (
                    <div
                      className={`rounded-xl ${presetCard.gradient} border px-3 py-2 flex items-center gap-2`}
                    >
                      <span className="text-xl">{presetCard.emoji}</span>
                      <span className="text-xs font-bold text-[#EDEAEF]">{presetCard.label}</span>
                    </div>
                  )}
                  {msg.text && <p>{msg.text}</p>}
                </div>
              </div>
            );
          })}

          {partnerTyping && !partnerLeft && (
            <div className="inline-flex items-center gap-2 rounded-full bg-[#262230] border border-[#EDEAEF]/10 px-3 py-1 text-[11px] text-[#968FA1]">
              <span>Stranger is typing...</span>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Emoji / Media Popover */}
        {(emojiOpen || mediaOpen) && (
          <div className="mx-3 mb-2 rounded-2xl bg-[#131118] border border-[#EDEAEF]/15 p-3 space-y-2 shrink-0">
            {emojiOpen && (
              <div className="grid grid-cols-8 gap-1">
                {CHAT_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setInputText((prev) => `${prev}${em}`)}
                    className="rounded-lg py-1 hover:bg-[#262230] text-lg transition"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            {mediaOpen && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-[#EDEAEF]">
                    Quick Reactions &amp; Images
                  </span>
                  <button
                    type="button"
                    onClick={() => setMediaOpen(false)}
                    className="text-[#968FA1] hover:text-[#EDEAEF]"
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
                      className="rounded-xl bg-[#262230] hover:bg-[#2e293a] border border-[#EDEAEF]/10 p-2 text-left flex items-center gap-2 transition"
                    >
                      <span className="text-lg">{card.emoji}</span>
                      <span className="text-[11px] font-semibold text-[#EDEAEF] truncate">
                        {card.label}
                      </span>
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between pt-1 border-t border-[#EDEAEF]/10">
                  <span className="text-[10px] text-[#968FA1]">Max 280KB</span>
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
                    className="matte-pill rounded-lg px-3 py-1 text-[11px] font-semibold"
                  >
                    {mediaBusy ? 'Scanning...' : 'Upload Image'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Bottom Rounded Composer */}
        <form
          onSubmit={handleSendMessage}
          className="p-2.5 border-t border-[#EDEAEF]/10 bg-[#131118]/60 flex items-center gap-1.5 shrink-0"
        >
          <button
            type="button"
            onClick={() => {
              setEmojiOpen((v) => !v);
              setMediaOpen(false);
            }}
            title="Emoji"
            className={`p-2 rounded-full border transition shrink-0 ${
              emojiOpen
                ? 'bg-[#B87D9B] border-[#B87D9B] text-[#131118]'
                : 'bg-[#262230] hover:bg-[#2e293a] border-[#EDEAEF]/10 text-[#968FA1]'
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
            className={`p-2 rounded-full border transition shrink-0 ${
              mediaOpen
                ? 'bg-[#B87D9B] border-[#B87D9B] text-[#131118]'
                : 'bg-[#262230] hover:bg-[#2e293a] border-[#EDEAEF]/10 text-[#968FA1]'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
          </button>

          <input
            type="text"
            disabled={partnerLeft}
            value={inputText}
            onChange={handleInputChange}
            placeholder={partnerLeft ? 'Stranger left — click Next' : 'Say something nice...'}
            maxLength={800}
            className="flex-1 min-w-0 rounded-full bg-[#262230] border border-[#EDEAEF]/10 px-4 py-2 text-xs sm:text-sm text-[#EDEAEF] placeholder:text-[#968FA1] focus:outline-none focus:border-[#B87D9B] disabled:opacity-50"
          />

          <button
            type="submit"
            disabled={!inputText.trim() || partnerLeft}
            className="btn-rose disabled:opacity-40 rounded-full px-4 py-2 text-xs flex items-center gap-1.5 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send</span>
          </button>
        </form>
      </div>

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
