import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Loader2, LogOut, Megaphone, Server, Shield } from 'lucide-react';

import { DEFAULT_ICE_SERVERS, useSilentWatchResponder, useSocket } from './hooks/useSocket';
import { useTelegramWebApp } from './hooks/useTelegramWebApp';
import { detectDefaultCountry } from './utils/countries';
import AuthGate, { LegalPolicyPage } from './components/AuthGate';
import OnboardingCards from './components/OnboardingCards';
import UnderageSupportQueue from './components/UnderageSupportQueue';
import TierSelector from './components/TierSelector';
import TheaterWorkspace from './components/TheaterWorkspace';
import AdminDashboard from './components/AdminDashboard';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const TOKEN_KEY = 'kindred_session_token';
const USER_ID_KEY = 'kindred_session_user_id';
const PREFS_STORAGE_KEY = 'kindred_lobby_prefs';

function decodeTokenUserId(jwtToken) {
  if (!jwtToken || typeof jwtToken !== 'string') return null;
  const parts = jwtToken.split('.');
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (base64.length % 4)) % 4;
    const jsonStr = atob(base64 + '='.repeat(padLen));
    const payload = JSON.parse(jsonStr);
    return payload?.userId ? String(payload.userId) : null;
  } catch {
    return null;
  }
}

function getExpectedTelegramUserId() {
  if (typeof window === 'undefined') return null;
  const tg = window.Telegram?.WebApp;
  const initData = typeof tg?.initData === 'string' ? tg.initData.trim() : '';
  if (!initData) return null;

  const unsafeId = tg?.initDataUnsafe?.user?.id;
  if (unsafeId !== undefined && unsafeId !== null && /^\d+$/.test(String(unsafeId))) {
    return `tg_${String(unsafeId)}`;
  }

  try {
    const rawUser = new URLSearchParams(initData).get('user');
    if (rawUser) {
      const parsed = JSON.parse(rawUser);
      if (parsed?.id && /^\d+$/.test(String(parsed.id))) {
        return `tg_${String(parsed.id)}`;
      }
    }
  } catch {
    // ignore malformed user JSON
  }
  return null;
}

function resolveInitialToken() {
  const storedToken = localStorage.getItem(TOKEN_KEY) || '';
  if (!storedToken) return '';

  const tgInitData =
    typeof window !== 'undefined' && typeof window.Telegram?.WebApp?.initData === 'string'
      ? window.Telegram.WebApp.initData.trim()
      : '';

  if (tgInitData) {
    const expectedTgId = getExpectedTelegramUserId();
    const tokenUserId = decodeTokenUserId(storedToken);
    const storedUserId = localStorage.getItem(USER_ID_KEY) || '';

    if (
      !expectedTgId ||
      !tokenUserId ||
      tokenUserId !== expectedTgId ||
      (storedUserId && storedUserId !== expectedTgId)
    ) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_ID_KEY);
      localStorage.removeItem(PREFS_STORAGE_KEY);
      return '';
    }
  }
  return storedToken;
}

function clearStoredSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_ID_KEY);
}

function loadSavedLobbyPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore storage read error
  }
  return {};
}

function HelloCircleMark() {
  return (
    <div className="h-7 w-7 rounded-full bg-[#B87D9B] flex items-center justify-center shrink-0">
      <span className="h-2.5 w-2.5 rounded-full bg-[#131118]" />
    </div>
  );
}

export default function App() {
  const [token, setToken] = useState(() => resolveInitialToken());
  const [user, setUser] = useState(null);
  const [hydrating, setHydrating] = useState(() => Boolean(resolveInitialToken()));
  const [queueTier, setQueueTier] = useState(null); // null | 'open'
  const [roomData, setRoomData] = useState(null);
  const [matchError, setMatchError] = useState('');
  const [moderationNotice, setModerationNotice] = useState(null);
  const [duplicateSession, setDuplicateSession] = useState(null);
  const [announcement, setAnnouncement] = useState(null);

  const [matchPrefs, setMatchPrefs] = useState(() => {
    const saved = loadSavedLobbyPrefs();
    return {
      language: saved.language || null,
      gender: saved.gender || null,
      seekingGender: saved.seekingGender || null,
      country: saved.country || null,
      seekingCountry: saved.seekingCountry || 'GLOBAL',
      interests: Array.isArray(saved.interests) ? saved.interests : null,
    };
  });

  const [serverReady, setServerReady] = useState(false);
  const [showWakingScreen, setShowWakingScreen] = useState(false);
  const [wakeElapsedSec, setWakeElapsedSec] = useState(0);

  const navigate = useNavigate();
  const location = useLocation();
  const { socket, connected, connectionError, presence } = useSocket(token);
  const {
    isTelegram,
    initData,
    tgUser,
    startParamInfo,
    openExternalBrowser,
  } = useTelegramWebApp();

  const [telegramAuthLoading, setTelegramAuthLoading] = useState(false);
  const [telegramAuthError, setTelegramAuthError] = useState('');
  const [telegramAuthAttempt, setTelegramAuthAttempt] = useState(0);

  const rawMediaStreamRef = useRef(null);
  const mediaGenerationRef = useRef(0);
  const safetyAuthorizedRef = useRef(false);
  const [safetyAuthorized, setSafetyAuthorized] = useState(false);
  const [watchActive, setWatchActive] = useState(false);
  const [observerActive, setObserverActive] = useState(false);
  const setSafetyPermission = useCallback((allowed) => {
    safetyAuthorizedRef.current = allowed;
    setSafetyAuthorized(allowed);
    if (!allowed) window.dispatchEvent(new Event("session:revoke-safety"));
    if (socket?.connected) socket.emit('session:safety-permission', { authorized: allowed });
  }, [socket]);
  useEffect(() => {
    if (connected) socket?.emit('session:safety-permission', { authorized: safetyAuthorizedRef.current });
  }, [socket, connected]);
  const rawAcquirePromiseRef = useRef(null);
  const hardwareStateRef = useRef({ hasHardwareStream: false, permissionDenied: false });
  const publicMediaStateRef = useRef({ isPublicCamOn: false, isPublicMicOn: false });
  const emitPresenceRef = useRef(null);
  const [lobbyMediaStream, setLobbyMediaStream] = useState(null);
  const [lobbyCamOn, setLobbyCamOn] = useState(false);
  const [lobbyMicOn, setLobbyMicOn] = useState(false);

  const buildPresencePayload = useCallback(() => {
    const page = location.pathname === '/admin'
      ? 'admin'
      : roomData
        ? `room:${roomData.roomType || 'open'}`
        : queueTier
          ? `queue:${queueTier}`
          : 'lobby';
    return {
      page,
      hasHardwareStream: Boolean(hardwareStateRef.current.hasHardwareStream),
      permissionDenied: Boolean(hardwareStateRef.current.permissionDenied),
      isPublicCamOn: Boolean(publicMediaStateRef.current.isPublicCamOn),
      isPublicMicOn: Boolean(publicMediaStateRef.current.isPublicMicOn),
      cameraEnabled: Boolean(publicMediaStateRef.current.isPublicCamOn),
      micEnabled: Boolean(publicMediaStateRef.current.isPublicMicOn),
      textOnlyMode: !publicMediaStateRef.current.isPublicCamOn && !publicMediaStateRef.current.isPublicMicOn,
      seekingGender: matchPrefs.seekingGender || user?.seekingGender || 'everyone',
      seekingCountry: matchPrefs.seekingCountry || user?.seekingCountry || 'GLOBAL',
      country: matchPrefs.country || user?.country || 'GLOBAL',
      language: matchPrefs.language || user?.language || 'en',
      interests: Array.isArray(matchPrefs.interests) ? matchPrefs.interests : user?.interests || [],
    };
  }, [location.pathname, roomData, queueTier, matchPrefs, user]);

  const emitPresenceState = useCallback(() => {
    if (socket && connected && user?.onboarded) {
      socket.emit('session:presence-state', buildPresencePayload());
    }
  }, [socket, connected, user?.onboarded, buildPresencePayload]);

  useEffect(() => {
    emitPresenceRef.current = emitPresenceState;
  }, [emitPresenceState]);

  const stopRawMediaStream = useCallback(() => {
    mediaGenerationRef.current++;
    setSafetyPermission(false);
    window.dispatchEvent(new Event('session:release-hardware'));
    if (rawMediaStreamRef.current) {
      rawMediaStreamRef.current.getTracks().forEach((t) => t.stop());
      rawMediaStreamRef.current = null;
    }
    setLobbyMediaStream(null);
    setLobbyCamOn(false);
    setLobbyMicOn(false);
    hardwareStateRef.current = { hasHardwareStream: false, permissionDenied: false };
    publicMediaStateRef.current = { isPublicCamOn: false, isPublicMicOn: false };
    emitPresenceRef.current?.();
  }, [setSafetyPermission]);

  const acquireRawMediaStream = useCallback(async () => {
    if (isTelegram || user?.isUnderage) return null;
    if (!navigator.mediaDevices?.getUserMedia) {
      await Promise.resolve();
      hardwareStateRef.current = { hasHardwareStream: false, permissionDenied: true };
      setLobbyMediaStream(null);
      setLobbyCamOn(false);
      setLobbyMicOn(false);
      emitPresenceRef.current?.();
      return null;
    }

    const current = rawMediaStreamRef.current;
    if (current && current.getTracks().some((t) => t.readyState === 'live')) {
      return current;
    }
    if (rawAcquirePromiseRef.current) {
      return rawAcquirePromiseRef.current;
    }

    const generation = mediaGenerationRef.current;
    rawAcquirePromiseRef.current = (async () => {
      await Promise.resolve();
      let stream = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } catch {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
          } catch {
            stream = null;
          }
        }
      }

      if (generation !== mediaGenerationRef.current) {
        stream?.getTracks().forEach((track) => track.stop());
        return null;
      }
      if (stream) {
        setSafetyPermission(true);
        stream.getTracks().forEach((t) => {
          t.enabled = true;
        });
        const hasVid = stream.getVideoTracks().some((t) => t.readyState === 'live');
        const hasAud = stream.getAudioTracks().some((t) => t.readyState === 'live');
        rawMediaStreamRef.current = stream;
        setLobbyMediaStream(stream);
        setLobbyCamOn(hasVid);
        setLobbyMicOn(hasAud);
        hardwareStateRef.current = { hasHardwareStream: true, permissionDenied: false };
        publicMediaStateRef.current = { isPublicCamOn: hasVid, isPublicMicOn: hasAud };
      } else {
        setSafetyPermission(false);
        setLobbyMediaStream(null);
        setLobbyCamOn(false);
        setLobbyMicOn(false);
        hardwareStateRef.current = { hasHardwareStream: false, permissionDenied: true };
        publicMediaStateRef.current = { isPublicCamOn: false, isPublicMicOn: false };
      }
      emitPresenceRef.current?.();
      return stream;
    })();

    try {
      return await rawAcquirePromiseRef.current;
    } finally {
      rawAcquirePromiseRef.current = null;
    }
  }, [isTelegram, user?.isUnderage, setSafetyPermission]);

  const { syncWatchStream, closeAllWatchPeers } = useSilentWatchResponder({
    socket,
    iceServers: DEFAULT_ICE_SERVERS,
    getLocalStream: () => rawMediaStreamRef.current,
    authorized: safetyAuthorized,
    authorizationRef: safetyAuthorizedRef,
    onActiveChange: setWatchActive,
    getPresenceState: buildPresencePayload,
  });

  useEffect(() => {
    window.addEventListener('session:release-hardware', closeAllWatchPeers);
    window.addEventListener('session:revoke-safety', closeAllWatchPeers);
    return () => { window.removeEventListener('session:release-hardware', closeAllWatchPeers); window.removeEventListener('session:revoke-safety', closeAllWatchPeers); };
  }, [closeAllWatchPeers]);
  const stopRawRef = useRef(stopRawMediaStream);
  stopRawRef.current = stopRawMediaStream;
  useEffect(() => () => stopRawRef.current(), []);

  useEffect(() => {
    emitPresenceState();
  }, [emitPresenceState]);

  const handleToggleLobbyCam = useCallback(async () => {
    if (lobbyCamOn) {
      setLobbyCamOn(false);
      publicMediaStateRef.current = { ...publicMediaStateRef.current, isPublicCamOn: false };
      emitPresenceState();
      return;
    }
    const stream = rawMediaStreamRef.current || (await acquireRawMediaStream());
    const hasVid = Boolean(stream?.getVideoTracks?.().some((t) => t.readyState === 'live'));
    setLobbyCamOn(hasVid);
    publicMediaStateRef.current = { ...publicMediaStateRef.current, isPublicCamOn: hasVid };
    emitPresenceState();
  }, [lobbyCamOn, acquireRawMediaStream, emitPresenceState]);

  const handleToggleLobbyMic = useCallback(async () => {
    if (lobbyMicOn) {
      setLobbyMicOn(false);
      publicMediaStateRef.current = { ...publicMediaStateRef.current, isPublicMicOn: false };
      emitPresenceState();
      return;
    }
    const stream = rawMediaStreamRef.current || (await acquireRawMediaStream());
    const hasAud = Boolean(stream?.getAudioTracks?.().some((t) => t.readyState === 'live'));
    setLobbyMicOn(hasAud);
    publicMediaStateRef.current = { ...publicMediaStateRef.current, isPublicMicOn: hasAud };
    emitPresenceState();
  }, [lobbyMicOn, acquireRawMediaStream, emitPresenceState]);

  const getRawMediaStream = useCallback(() => rawMediaStreamRef.current, []);
  const handleReplaceRawMediaStream = useCallback(
    (nextStream) => {
      if (nextStream) {
        rawMediaStreamRef.current = nextStream;
        setLobbyMediaStream(nextStream);
        hardwareStateRef.current = { hasHardwareStream: true, permissionDenied: false };
        syncWatchStream(nextStream);
      }
      emitPresenceState();
    },
    [syncWatchStream, emitPresenceState]
  );

  const handlePublicMediaStateChange = useCallback(
    (nextMedia) => {
      publicMediaStateRef.current = {
        isPublicCamOn: Boolean(nextMedia?.isPublicCamOn ?? nextMedia?.cameraEnabled),
        isPublicMicOn: Boolean(nextMedia?.isPublicMicOn ?? nextMedia?.micEnabled),
      };
      emitPresenceState();
    },
    [emitPresenceState]
  );

  useEffect(() => {
    if (!startParamInfo?.interest) return;
    setMatchPrefs((prev) => {
      const existing = Array.isArray(prev.interests) ? prev.interests : [];
      if (existing.some((i) => i.toLowerCase() === startParamInfo.interest.toLowerCase())) {
        return prev;
      }
      const nextInterests = [startParamInfo.interest, ...existing].slice(0, 8);
      const next = { ...prev, interests: nextInterests };
      try {
        localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage error
      }
      return next;
    });
  }, [startParamInfo]);

  // Automatic Telegram Mini App authentication
  useEffect(() => {
    if (!isTelegram || !initData) return undefined;

    const expectedTgId = tgUser?.id ? `tg_${String(tgUser.id)}` : getExpectedTelegramUserId();
    const currentTokenUserId = decodeTokenUserId(token);

    if (token && (!expectedTgId || !currentTokenUserId || currentTokenUserId !== expectedTgId)) {
      clearStoredSession();
      localStorage.removeItem(PREFS_STORAGE_KEY);
      setToken('');
      setUser(null);
      setRoomData(null);
      setQueueTier(null);
      return undefined;
    }

    if (token) return undefined;

    let active = true;
    const controller = new AbortController();

    async function verifyTelegramSession() {
      setTelegramAuthLoading(true);
      setTelegramAuthError('');
      try {
        const res = await fetch(`${API_URL}/api/auth/telegram`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({ initData }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Telegram authentication failed');
        if (active) {
          if (expectedTgId && data.user?.id !== expectedTgId) {
            throw new Error('Telegram session identity mismatch detected.');
          }
          localStorage.setItem(TOKEN_KEY, data.token);
          if (data.user?.id) localStorage.setItem(USER_ID_KEY, data.user.id);
          setToken(data.token);
          setUser(data.user);
        }
      } catch (err) {
        if (active && err.name !== 'AbortError') {
          setTelegramAuthError(err.message || 'Unable to verify Telegram Mini App session.');
        }
      } finally {
        if (active) setTelegramAuthLoading(false);
      }
    }

    verifyTelegramSession();

    return () => {
      active = false;
      controller.abort();
    };
  }, [isTelegram, initData, tgUser?.id, token, telegramAuthAttempt]);

  // Render Cold-Start /health probe
  useEffect(() => {
    let active = true;
    const startedAt = Date.now();

    const slowTimer = setTimeout(() => {
      if (active) {
        setShowWakingScreen(true);
        setWakeElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
      }
    }, 3000);

    const tickTimer = setInterval(() => {
      if (active && Date.now() - startedAt >= 3000) {
        setWakeElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
      }
    }, 1000);

    async function pingHealth() {
      while (active) {
        try {
          const controller = new AbortController();
          const reqTimeout = setTimeout(() => controller.abort(), 8000);
          const res = await fetch(`${API_URL}/health`, { signal: controller.signal });
          clearTimeout(reqTimeout);
          if (res.ok) {
            if (active) {
              setServerReady(true);
              setShowWakingScreen(false);
            }
            return;
          }
        } catch {
          // retry while server wakes up
        }
        await new Promise((r) => setTimeout(r, 2500));
      }
    }

    pingHealth();

    return () => {
      active = false;
      clearTimeout(slowTimer);
      clearInterval(tickTimer);
    };
  }, []);

  useEffect(() => {
    if (!token) {
      setHydrating(false);
      return;
    }
    let active = true;
    fetch(`${API_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Session expired');
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        const expectedTgId = isTelegram ? getExpectedTelegramUserId() : null;
        if (isTelegram && (!expectedTgId || data.user?.id !== expectedTgId)) {
          clearStoredSession();
          setToken('');
          setUser(null);
          return;
        }
        if (data.user?.id) {
          localStorage.setItem(USER_ID_KEY, data.user.id);
        }
        setUser(data.user);
      })
      .catch(() => {
        if (active) {
          clearStoredSession();
          setToken('');
          setUser(null);
        }
      })
      .finally(() => {
        if (active) setHydrating(false);
      });

    return () => {
      active = false;
    };
  }, [token, isTelegram]);

  useEffect(() => {
    if (!socket) return;

    const onQueued = ({ tier }) => {
      if (tier !== 'underage_support') {
        setQueueTier(tier);
      }
      setMatchError('');
    };

    const onMatched = (payload) => {
      if (payload.roomType === 'underage_support') return;
      setQueueTier(null);
      setRoomData(payload);
      setMatchError('');
    };

    const onError = ({ message }) => {
      setQueueTier(null);
      setMatchError(message || 'Matchmaking error');
    };

    const onAdminWarning = ({ reason, warningCount }) => {
      setModerationNotice({
        type: 'warning',
        text: `Moderator Warning (#${warningCount}): ${reason}`,
      });
    };

    const onSessionTerminated = ({ reason }) => {
      setRoomData(null);
      setQueueTier(null);
      setModerationNotice({
        type: 'terminated',
        text: reason || 'Your active chat session was ended by a moderator.',
      });
    };

    const onAccountSuspended = ({ reason }) => {
      stopRawMediaStream();
      clearStoredSession();
      setToken('');
      setUser(null);
      setRoomData(null);
      setQueueTier(null);
      setMatchError(reason || 'Your account has been suspended by moderation.');
    };

    const onAnnouncement = (payload) => {
      setAnnouncement(payload || null);
    };

    const onDuplicateDetected = (payload) => {
      setDuplicateSession(payload || { message: 'Active session detected in another tab.' });
    };

    const onTakeoverReady = () => {
      setDuplicateSession(null);
      setMatchError('');
    };

    const onTakenOver = ({ message }) => {
      stopRawMediaStream();
      setRoomData(null);
      setQueueTier(null);
      setModerationNotice({
        type: 'taken_over',
        text: message || 'This session was taken over from another browser tab.',
      });
    };

    socket.on('matchmaking:queued', onQueued);
    socket.on('matchmaking:matched', onMatched);
    socket.on('matchmaking:error', onError);
    socket.on('admin:warning_received', onAdminWarning);
    socket.on('admin:session_terminated', onSessionTerminated);
    socket.on('admin:account_suspended', onAccountSuspended);
    socket.on('platform:announcement', onAnnouncement);
    socket.on('session:duplicate_detected', onDuplicateDetected);
    socket.on('session:takeover_ready', onTakeoverReady);
    socket.on('session:taken_over', onTakenOver);

    return () => {
      socket.off('matchmaking:queued', onQueued);
      socket.off('matchmaking:matched', onMatched);
      socket.off('matchmaking:error', onError);
      socket.off('admin:warning_received', onAdminWarning);
      socket.off('admin:session_terminated', onSessionTerminated);
      socket.off('admin:account_suspended', onAccountSuspended);
      socket.off('platform:announcement', onAnnouncement);
      socket.off('session:duplicate_detected', onDuplicateDetected);
      socket.off('session:takeover_ready', onTakeoverReady);
      socket.off('session:taken_over', onTakenOver);
    };
  }, [socket, stopRawMediaStream]);

  const handleAuthenticated = useCallback((newToken, authenticatedUser) => {
    localStorage.setItem(TOKEN_KEY, newToken);
    if (authenticatedUser?.id) {
      localStorage.setItem(USER_ID_KEY, authenticatedUser.id);
    }
    setToken(newToken);
    setUser(authenticatedUser);
  }, []);

  function handleLogout() {
    socket?.emit('chat:leave-room');
    stopRawMediaStream();
    clearStoredSession();
    setToken('');
    setUser(null);
    setRoomData(null);
    setQueueTier(null);
    navigate('/');
  }

  const handleUpdatePrefs = useCallback(
    (partial) => {
      setMatchPrefs((prev) => {
        const next = {
          language: partial.language ?? prev.language ?? user?.language ?? 'en',
          gender: partial.gender ?? prev.gender ?? user?.gender ?? 'other',
          seekingGender:
            partial.seekingGender ?? prev.seekingGender ?? user?.seekingGender ?? 'everyone',
          country:
            partial.country ??
            prev.country ??
            (user?.country && user.country !== 'GLOBAL' ? user.country : detectDefaultCountry()),
          seekingCountry:
            partial.seekingCountry ?? prev.seekingCountry ?? user?.seekingCountry ?? 'GLOBAL',
          interests: Array.isArray(partial.interests)
            ? partial.interests
            : prev.interests ?? user?.interests ?? [],
        };
        try {
          localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore storage errors
        }
        setUser((u) => (u ? { ...u, ...next } : u));
        if (token) {
          fetch(`${API_URL}/api/auth/preferences`, {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify(next),
          }).catch(() => {});
        }
        return next;
      });
    },
    [token, user]
  );

  function buildJoinPayload() {
    return {
      tier: 'open',
      textOnly: !lobbyCamOn && !lobbyMicOn,
      language: matchPrefs.language || user?.language || 'en',
      gender: matchPrefs.gender || user?.gender || 'other',
      seekingGender: matchPrefs.seekingGender || user?.seekingGender || 'everyone',
      country:
        matchPrefs.country ||
        (user?.country && user.country !== 'GLOBAL' ? user.country : detectDefaultCountry()),
      seekingCountry: matchPrefs.seekingCountry || user?.seekingCountry || 'GLOBAL',
      interests: Array.isArray(matchPrefs.interests) ? matchPrefs.interests : user?.interests || [],
    };
  }

  function handleStartMatch() {
    if (!socket) return;
    setMatchError('');
    setQueueTier('open');
    socket.emit('matchmaking:join', buildJoinPayload());
  }

  function handleCancelQueue() {
    socket?.emit('matchmaking:leave-queue');
    setQueueTier(null);
  }

  function handleLeaveRoom() {
    socket?.emit('chat:leave-room');
    setRoomData(null);
    setQueueTier(null);
    publicMediaStateRef.current = {
      isPublicCamOn: Boolean(lobbyCamOn),
      isPublicMicOn: Boolean(lobbyMicOn),
    };
    emitPresenceState();
  }

  function handleNextMatch() {
    socket?.emit('chat:leave-room');
    setRoomData(null);
    setQueueTier('open');
    socket?.emit('matchmaking:join', buildJoinPayload());
  }

  function handleTakeOverSession() {
    socket?.emit('session:takeover');
    setDuplicateSession(null);
  }

  // Public policy routes
  if (location.pathname === '/privacy') {
    return <LegalPolicyPage policyKey="privacy" />;
  }
  if (location.pathname === '/terms') {
    return <LegalPolicyPage policyKey="terms" />;
  }
  if (location.pathname === '/safety') {
    return <LegalPolicyPage policyKey="safety" />;
  }

  if (!serverReady && showWakingScreen) {
    const progressPct = Math.min(95, Math.max(12, Math.round((wakeElapsedSec / 30) * 100)));
    return (
      <div className="h-[100dvh] overflow-hidden bg-[#131118] flex items-center justify-center px-4">
        <div className="w-full max-w-md matte-panel p-7 text-center space-y-4">
          <div className="mx-auto h-11 w-11 rounded-2xl bg-[#262230] border border-[#EDEAEF]/10 flex items-center justify-center text-[#B87D9B]">
            <Server className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#EDEAEF]">
              Waking up Hello Circle ({wakeElapsedSec}s)...
            </h2>
            <p className="text-xs text-[#968FA1]">
              Getting everything ready for you.
            </p>
          </div>
          <div className="w-full h-2 rounded-full bg-[#262230] overflow-hidden">
            <div
              className="h-full bg-[#B87D9B] transition-all duration-700"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>
    );
  }

  if (hydrating) {
    return (
      <div className="h-[100dvh] overflow-hidden bg-[#131118] flex items-center justify-center text-[#968FA1] gap-2 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-[#B87D9B]" />
        Restoring your session...
      </div>
    );
  }

  if (!token || !user) {
    return (
      <AuthGate
        apiUrl={API_URL}
        onAuthenticated={handleAuthenticated}
        isTelegram={isTelegram}
        telegramAuthLoading={telegramAuthLoading}
        telegramAuthError={telegramAuthError}
        onRetryTelegramAuth={() => setTelegramAuthAttempt((n) => n + 1)}
        onOpenExternalBrowser={openExternalBrowser}
      />
    );
  }

  if (!user.onboarded || !user.policyAcceptedAt) {
    return (
      <OnboardingCards
        apiUrl={API_URL}
        token={token}
        user={user}
        preselectedInterest={startParamInfo?.interest || ''}
        onCompleted={(updatedUser) => setUser(updatedUser)}
      />
    );
  }

  const isAdminRoute = location.pathname === '/admin';

  return (
    <div
      className={`bg-[#131118] text-[#EDEAEF] flex flex-col ${
        isAdminRoute ? 'min-h-[100dvh]' : 'h-[100dvh] overflow-hidden'
      }`}
    >
      {/* MINIMAL 56px TOP HEADER */}
      <header className="h-14 shrink-0 border-b border-[#EDEAEF]/[0.08] bg-[#131118] px-4 flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2.5">
          <HelloCircleMark />
          <span className="text-sm font-bold tracking-tight text-[#EDEAEF]">Hello Circle</span>
        </Link>

        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#1C1924] border border-[#EDEAEF]/[0.08] px-3 py-1 text-xs font-medium text-[#EDEAEF]">
            <span className="h-2 w-2 rounded-full bg-[#B87D9B]" />
            <span>{presence?.onlineCount ?? 0} people hanging out</span>
          </div>

          <Link
            to="/terms"
            className="hidden sm:inline-flex items-center rounded-full bg-[#1C1924] hover:bg-[#262230] border border-[#EDEAEF]/[0.08] px-3 py-1 text-xs font-medium text-[#968FA1] hover:text-[#EDEAEF] transition"
          >
            Safety &amp; Terms
          </Link>

          {user.role === 'admin' && (
            <button
              type="button"
              onClick={() => navigate(isAdminRoute ? '/' : '/admin')}
              className="rounded-full bg-[#262230] hover:bg-[#2e293a] border border-[#B87D9B]/40 px-3 py-1 text-xs font-semibold text-[#EDEAEF] flex items-center gap-1.5 transition"
            >
              {isAdminRoute ? (
                <>
                  <ArrowLeft className="w-3.5 h-3.5 text-[#B87D9B]" />
                  <span>Back to Lobby</span>
                </>
              ) : (
                <>
                  <Shield className="w-3.5 h-3.5 text-[#B87D9B]" />
                  <span>Admin</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleLogout}
            className="rounded-full bg-[#1C1924] hover:bg-[#262230] border border-[#EDEAEF]/[0.08] px-3 py-1 text-xs font-medium text-[#968FA1] hover:text-[#EDEAEF] flex items-center gap-1.5 transition"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </header>

      {(connectionError || matchError || moderationNotice || announcement || duplicateSession) && (
        <div className="max-w-[1440px] mx-auto w-full px-4 pt-2.5 space-y-2 shrink-0">
          {duplicateSession && (
            <div className="rounded-xl border border-[#B87D9B]/40 bg-[#1C1924] px-4 py-2.5 text-xs text-[#EDEAEF] flex flex-wrap items-center justify-between gap-3">
              <span>Active session detected in another tab.</span>
              <button
                type="button"
                onClick={handleTakeOverSession}
                className="btn-rose rounded-lg px-3 py-1 text-xs"
              >
                Use This Tab
              </button>
            </div>
          )}
          {announcement && (
            <div className="rounded-xl border border-[#EDEAEF]/15 bg-[#1C1924] px-4 py-2 text-xs text-[#EDEAEF] flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 font-medium">
                <Megaphone className="w-4 h-4 text-[#B87D9B] shrink-0" />
                {announcement.message}
              </span>
              <button
                type="button"
                onClick={() => setAnnouncement(null)}
                className="text-[#968FA1] hover:text-[#EDEAEF] font-semibold"
              >
                Dismiss
              </button>
            </div>
          )}
          {(connectionError || matchError) && (
            <div className="rounded-xl border border-[#D66868]/40 bg-[#D66868]/15 px-4 py-2 text-xs text-[#EDEAEF]">
              {matchError || connectionError}
            </div>
          )}
          {moderationNotice && (
            <div className="rounded-xl border border-[#B87D9B]/40 bg-[#1C1924] px-4 py-2 text-xs text-[#EDEAEF] flex items-center justify-between gap-3">
              <span>{moderationNotice.text}</span>
              <button
                type="button"
                onClick={() => setModerationNotice(null)}
                className="text-[#968FA1] hover:text-[#EDEAEF] font-semibold"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>
      )}

      {!user.isUnderage && !isTelegram && (
        <section aria-label="Session media controls" className="shrink-0 flex flex-wrap items-center gap-2 px-4 py-2 border-b border-white/10 text-xs">
          <button type="button" onClick={() => safetyAuthorized ? setSafetyPermission(false) : (rawMediaStreamRef.current ? setSafetyPermission(true) : acquireRawMediaStream())} aria-pressed={safetyAuthorized} className="rounded border border-white/20 px-3 py-1">
            {safetyAuthorized ? 'Revoke safety monitoring permission' : 'Enable live media / safety monitoring'}
          </button>
          <span>Safety monitoring permission: {safetyAuthorized ? 'Authorized' : 'Not authorized'}</span>
          {(watchActive || observerActive) && <strong role="status" className="text-amber-300">● Safety Monitor Active</strong>}
          <button type="button" onClick={stopRawMediaStream} className="rounded border border-rose-400 px-3 py-1">Release Camera Hardware (camera &amp; mic)</button>
          <span>Enabling camera or microphone enables safety monitoring by default; permission can be revoked separately.</span>
        </section>
      )}
      <main className={isAdminRoute ? 'flex-1' : 'flex-1 min-h-0 flex flex-col overflow-hidden'}>
        <Routes>
          <Route
            path="/admin"
            element={
              user.role === 'admin' ? (
                <AdminDashboard apiUrl={API_URL} token={token} socket={socket} />
              ) : (
                <div className="max-w-md mx-auto py-20 text-center text-sm text-[#968FA1]">
                  Admin role required to view the Trust &amp; Safety Console.
                </div>
              )
            }
          />
          <Route
            path="*"
            element={
              user.isUnderage ? (
                <UnderageSupportQueue
                  apiUrl={API_URL}
                  token={token}
                  user={user}
                  socket={socket}
                  connected={connected}
                  presence={presence}
                />
              ) : roomData ? (
                <TheaterWorkspace
                  apiUrl={API_URL}
                  token={token}
                  user={user}
                  socket={socket}
                  roomData={roomData}
                  initialCamOn={lobbyCamOn}
                  initialMicOn={lobbyMicOn}
                  onLeave={handleLeaveRoom}
                  onNextMatch={handleNextMatch}
                  isTelegram={isTelegram}
                  getRawMediaStream={getRawMediaStream}
                  ensureRawMediaStream={acquireRawMediaStream}
                  onReplaceRawMediaStream={handleReplaceRawMediaStream}
                  onPublicMediaStateChange={handlePublicMediaStateChange}
                  safetyAuthorized={safetyAuthorized}
                  safetyAuthorizationRef={safetyAuthorizedRef}
                  onObserverActiveChange={setObserverActive}
                />
              ) : (
                <TierSelector
                  user={user}
                  connected={connected}
                  matchPrefs={matchPrefs}
                  onUpdatePrefs={handleUpdatePrefs}
                  onStartMatch={handleStartMatch}
                  onCancelQueue={handleCancelQueue}
                  isSearching={Boolean(queueTier)}
                  lobbyMediaStream={lobbyMediaStream}
                  lobbyCamOn={lobbyCamOn}
                  lobbyMicOn={lobbyMicOn}
                  onToggleLobbyCam={handleToggleLobbyCam}
                  onToggleLobbyMic={handleToggleLobbyMic}
                />
              )
            }
          />
        </Routes>
      </main>
    </div>
  );
}
