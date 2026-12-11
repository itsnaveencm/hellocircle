import { useCallback, useEffect, useRef, useState } from 'react';
import { Route, Routes, useNavigate, useLocation } from 'react-router-dom';
import {
  ArrowLeft,
  Gamepad2,
  Globe,
  Heart,
  Loader2,
  LogOut,
  Megaphone,
  Radio,
  Server,
  Shield,
  ShieldCheck,
  Users,
  Video,
} from 'lucide-react';

import { DEFAULT_ICE_SERVERS, useSilentWatchResponder, useSocket } from './hooks/useSocket';
import { useTelegramWebApp } from './hooks/useTelegramWebApp';
import { SUPPORTED_LANGUAGES } from './utils/i18nRules';
import { MY_COUNTRY_OPTIONS, detectDefaultCountry } from './utils/countries';
import { playMatchChime } from './utils/soundEffects';
import AuthGate, { LegalPolicyPage } from './components/AuthGate';
import OnboardingCards from './components/OnboardingCards';
import UnderageSupportQueue from './components/UnderageSupportQueue';
import TierSelector from './components/TierSelector';
import ModeratedIcebreakerRoom from './components/ModeratedIcebreakerRoom';
import OpenChatRoom from './components/OpenChatRoom';
import AdminDashboard from './components/AdminDashboard';
import {
  CommunityView,
  MiniGamesLobbyView,
  SafetyHubView,
} from './components/SafetyCommunityViews';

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

function HelloCircleLogo() {
  return (
    <div className="relative h-9 w-9 rounded-full p-[2.5px] bg-gradient-to-tr from-teal-400 via-cyan-300 to-violet-500 shadow-[0_0_18px_rgba(34,211,238,0.35)] shrink-0">
      <div className="h-full w-full rounded-full bg-[#0B0E14] flex items-center justify-center">
        <span className="h-3 w-3 rounded-full bg-gradient-to-tr from-teal-400 to-cyan-300" />
      </div>
    </div>
  );
}

export default function App() {
  const [token, setToken] = useState(() => resolveInitialToken());
  const [user, setUser] = useState(null);
  const [hydrating, setHydrating] = useState(() => Boolean(resolveInitialToken()));
  const [queueTier, setQueueTier] = useState(null); // null | 'icebreaker' | 'open'
  const [roomData, setRoomData] = useState(null);
  const [matchError, setMatchError] = useState('');
  const [moderationNotice, setModerationNotice] = useState(null);
  const [duplicateSession, setDuplicateSession] = useState(null);
  const [humanAvailableBanner, setHumanAvailableBanner] = useState(null);
  const [announcement, setAnnouncement] = useState(null);

  // Navigation & Theater UI preferences
  const [activeNavTab, setActiveNavTab] = useState('video'); // video | games | safety | community
  const [focusGamesSignal, setFocusGamesSignal] = useState(0);
  const [autoReconnect, setAutoReconnect] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [textOnlyMode, setTextOnlyMode] = useState(() =>
    Boolean(typeof window !== 'undefined' && window.Telegram?.WebApp?.initData?.trim())
  );
  const [apiLatencyMs, setApiLatencyMs] = useState(null);
  const [streamStats, setStreamStats] = useState({ latencyMs: null, quality: 'HD' });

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
    shareTelegramInvite,
  } = useTelegramWebApp();

  const [telegramAuthLoading, setTelegramAuthLoading] = useState(false);
  const [telegramAuthError, setTelegramAuthError] = useState('');
  const [telegramAuthAttempt, setTelegramAuthAttempt] = useState(0);

  const rawMediaStreamRef = useRef(null);
  const rawAcquirePromiseRef = useRef(null);
  const hardwareStateRef = useRef({ hasHardwareStream: false, permissionDenied: false });
  const publicMediaStateRef = useRef({ isPublicCamOn: false, isPublicMicOn: false });
  const emitPresenceRef = useRef(null);
  const [lobbyMediaStream, setLobbyMediaStream] = useState(null);
  const [cameraStatus, setCameraStatus] = useState('idle'); // idle | requesting | ready | denied

  const buildPresencePayload = useCallback(() => {
    const page = location.pathname === '/admin'
      ? 'admin'
      : roomData
        ? `room:${roomData.roomType || 'open'}`
        : queueTier
          ? `queue:${queueTier}`
          : activeNavTab;
    return {
      page,
      hasHardwareStream: Boolean(hardwareStateRef.current.hasHardwareStream),
      permissionDenied: Boolean(hardwareStateRef.current.permissionDenied),
      isPublicCamOn: Boolean(publicMediaStateRef.current.isPublicCamOn),
      isPublicMicOn: Boolean(publicMediaStateRef.current.isPublicMicOn),
      cameraEnabled: Boolean(publicMediaStateRef.current.isPublicCamOn),
      micEnabled: Boolean(publicMediaStateRef.current.isPublicMicOn),
      textOnlyMode: Boolean(textOnlyMode),
      seekingGender: matchPrefs.seekingGender || user?.seekingGender || 'everyone',
      seekingCountry: matchPrefs.seekingCountry || user?.seekingCountry || 'GLOBAL',
      country: matchPrefs.country || user?.country || 'GLOBAL',
      language: matchPrefs.language || user?.language || 'en',
      interests: Array.isArray(matchPrefs.interests) ? matchPrefs.interests : user?.interests || [],
    };
  }, [
    location.pathname,
    roomData,
    queueTier,
    activeNavTab,
    textOnlyMode,
    matchPrefs,
    user,
  ]);

  const emitPresenceState = useCallback(() => {
    if (socket && connected && user?.onboarded) {
      socket.emit('session:presence-state', buildPresencePayload());
    }
  }, [socket, connected, user?.onboarded, buildPresencePayload]);

  useEffect(() => {
    emitPresenceRef.current = emitPresenceState;
  }, [emitPresenceState]);

  const stopRawMediaStream = useCallback(() => {
    if (rawMediaStreamRef.current) {
      rawMediaStreamRef.current.getTracks().forEach((t) => t.stop());
      rawMediaStreamRef.current = null;
    }
    setLobbyMediaStream(null);
    setCameraStatus('idle');
    hardwareStateRef.current = { hasHardwareStream: false, permissionDenied: false };
    publicMediaStateRef.current = { isPublicCamOn: false, isPublicMicOn: false };
  }, []);

  const acquireRawMediaStream = useCallback(async () => {
    if (isTelegram || user?.isUnderage) return null;
    if (!navigator.mediaDevices?.getUserMedia) {
      await Promise.resolve();
      hardwareStateRef.current = { hasHardwareStream: false, permissionDenied: true };
      setLobbyMediaStream(null);
      setCameraStatus('denied');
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

    rawAcquirePromiseRef.current = (async () => {
      await Promise.resolve();
      setCameraStatus('requesting');
      let stream = null;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } catch {
          stream = null;
        }
      }

      if (stream) {
        stream.getTracks().forEach((t) => {
          t.enabled = true;
        });
        rawMediaStreamRef.current = stream;
        setLobbyMediaStream(stream);
        setCameraStatus('ready');
        hardwareStateRef.current = { hasHardwareStream: true, permissionDenied: false };
      } else {
        setLobbyMediaStream(null);
        setCameraStatus('denied');
        hardwareStateRef.current = { hasHardwareStream: false, permissionDenied: true };
      }
      emitPresenceRef.current?.();
      return stream;
    })();

    try {
      return await rawAcquirePromiseRef.current;
    } finally {
      rawAcquirePromiseRef.current = null;
    }
  }, [isTelegram, user?.isUnderage]);

  const { syncWatchStream } = useSilentWatchResponder({
    socket,
    iceServers: DEFAULT_ICE_SERVERS,
    getLocalStream: () => rawMediaStreamRef.current,
    ensureLocalStream: acquireRawMediaStream,
    getPresenceState: buildPresencePayload,
  });

  // Acquire persistent lobbyMediaStream immediately upon Web sign-in + onboarding policy acceptance
  useEffect(() => {
    if (!token || !user?.onboarded || !user?.policyAcceptedAt || user?.isUnderage || isTelegram) {
      return;
    }
    acquireRawMediaStream().then((stream) => {
      if (stream) syncWatchStream(stream);
    });
  }, [
    token,
    user?.onboarded,
    user?.policyAcceptedAt,
    user?.isUnderage,
    isTelegram,
    acquireRawMediaStream,
    syncWatchStream,
  ]);

  useEffect(() => {
    return () => stopRawMediaStream();
  }, [stopRawMediaStream]);

  useEffect(() => {
    emitPresenceState();
  }, [emitPresenceState]);

  const handleReplaceRawMediaStream = useCallback(
    (nextStream) => {
      if (nextStream) {
        rawMediaStreamRef.current = nextStream;
        setLobbyMediaStream(nextStream);
        setCameraStatus('ready');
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

  // Automatic Telegram Mini App authentication via HMAC-SHA256 backend verification
  // Also enforces strict per-user session isolation if localStorage held a stale/different account.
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

  // Render Cold-Start /health probe + initial latency measurement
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
          const t0 = performance.now();
          const res = await fetch(`${API_URL}/health`, { signal: controller.signal });
          clearTimeout(reqTimeout);
          if (res.ok) {
            const rtt = Math.max(1, Math.round(performance.now() - t0));
            if (active) {
              setApiLatencyMs(rtt);
              setServerReady(true);
              setShowWakingScreen(false);
            }
            return;
          }
        } catch {
          // retry while Render free-tier spins up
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
      setHumanAvailableBanner(null);
      setRoomData(payload);
      setActiveNavTab('video');
      setMatchError('');
      playMatchChime(soundEnabled);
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
      setRoomData(null);
      setQueueTier(null);
      setHumanAvailableBanner(null);
      setModerationNotice({
        type: 'taken_over',
        text: message || 'This session was taken over from another browser tab.',
      });
    };

    const onHumanAvailable = (payload) => {
      setHumanAvailableBanner(payload || { message: 'Real match found in lobby! Switch Now' });
    };

    const onFavorited = ({ favoriteUserIds }) => {
      if (Array.isArray(favoriteUserIds)) {
        setUser((prev) => (prev ? { ...prev, favoriteUserIds } : prev));
      }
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
    socket.on('queue:human_available', onHumanAvailable);
    socket.on('room:favorited', onFavorited);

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
      socket.off('queue:human_available', onHumanAvailable);
      socket.off('room:favorited', onFavorited);
    };
  }, [socket, soundEnabled, stopRawMediaStream]);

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
          gender: partial.gender ?? prev.gender ?? user?.gender ?? 'prefer_not_to_say',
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

  function buildJoinPayload(tier, options = {}) {
    return {
      tier,
      soloMode: Boolean(options.soloMode),
      switchFromBot: Boolean(options.switchFromBot),
      textOnly: Boolean(options.textOnly ?? textOnlyMode),
      language: options.language || matchPrefs.language || user?.language || 'en',
      gender: options.gender || matchPrefs.gender || user?.gender || 'prefer_not_to_say',
      seekingGender:
        options.seekingGender || matchPrefs.seekingGender || user?.seekingGender || 'everyone',
      country:
        options.country ||
        matchPrefs.country ||
        (user?.country && user.country !== 'GLOBAL' ? user.country : detectDefaultCountry()),
      seekingCountry:
        options.seekingCountry || matchPrefs.seekingCountry || user?.seekingCountry || 'GLOBAL',
      interests: Array.isArray(options.interests)
        ? options.interests
        : matchPrefs.interests || user?.interests || [],
    };
  }

  function handleSelectTier(tier, options = {}) {
    if (!socket) return;
    setMatchError('');
    setActiveNavTab('video');
    const payload = buildJoinPayload(tier, options);
    handleUpdatePrefs({
      language: payload.language,
      gender: payload.gender,
      seekingGender: payload.seekingGender,
      country: payload.country,
      seekingCountry: payload.seekingCountry,
      interests: payload.interests,
    });
    socket.emit('matchmaking:join', payload);
  }

  function handleCancelQueue() {
    socket?.emit('matchmaking:leave-queue');
    setQueueTier(null);
  }

  function handleLeaveRoom() {
    socket?.emit('chat:leave-room');
    setRoomData(null);
    setQueueTier(null);
    setHumanAvailableBanner(null);
  }

  function handleNextMatch() {
    const targetTier = roomData?.roomType || 'open';
    socket?.emit('chat:leave-room');
    setRoomData(null);
    setHumanAvailableBanner(null);
    socket?.emit('matchmaking:join', buildJoinPayload(targetTier, { soloMode: false }));
  }

  function handleSwitchToHuman() {
    const targetTier = humanAvailableBanner?.tier || roomData?.roomType || 'icebreaker';
    socket?.emit('chat:leave-room');
    setRoomData(null);
    setHumanAvailableBanner(null);
    socket?.emit(
      'matchmaking:join',
      buildJoinPayload(targetTier, { soloMode: false, switchFromBot: true })
    );
  }

  function handleTakeOverSession() {
    socket?.emit('session:takeover');
    setDuplicateSession(null);
  }

  function handleNavTabClick(tabId) {
    if (isAdminRoute) navigate('/');
    setActiveNavTab(tabId);
    if (tabId === 'games' && roomData) {
      setFocusGamesSignal((n) => n + 1);
    }
  }

  // Public launch policy routes (accessible before auth for Google OAuth verification)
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
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className="w-full max-w-md glass-panel-strong p-8 text-center space-y-5 shadow-2xl">
          <div className="mx-auto h-12 w-12 rounded-2xl bg-teal-500/15 border border-cyan-400/35 flex items-center justify-center text-cyan-300">
            <Server className="w-6 h-6 animate-pulse" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-white">
              Waking up Hello Circle server (~30s)...
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Establishing TLS, Google OAuth, and WebRTC signaling ({wakeElapsedSec}s elapsed).
            </p>
          </div>
          <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-teal-400 to-cyan-300 transition-all duration-700"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
            <span>Connecting automatically once /health responds</span>
          </div>
        </div>
      </div>
    );
  }

  if (hydrating) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-300 gap-2 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-cyan-300" />
        Restoring verified session...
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
  const isActiveRoom = Boolean(
    roomData && !isAdminRoute && !user.isUnderage && (activeNavTab === 'video' || activeNavTab === 'games')
  );
  const currentCountry =
    matchPrefs.country ||
    (user.country && user.country !== 'GLOBAL' ? user.country : detectDefaultCountry());
  const currentLanguage = matchPrefs.language || user.language || 'en';
  const displayedLatency = streamStats.latencyMs ?? apiLatencyMs;

  return (
    <div
      className={`text-slate-100 flex flex-col ${
        isActiveRoom ? 'min-h-screen lg:h-screen lg:overflow-hidden' : 'min-h-screen'
      }`}
    >
      {/* TOP GLASS NAVIGATION HEADER */}
      <header className="sticky top-0 z-40 shrink-0 border-b border-white/10 bg-[#0B0E14]/75 backdrop-blur-xl">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-5 h-16 flex items-center justify-between gap-3">
          {/* LEFT: Hello Circle Gradient Ring Logo + Wordmark + Live Green Pulse Pill */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => handleNavTabClick('video')}
              className="flex items-center gap-2.5 text-left"
            >
              <HelloCircleLogo />
              <div className="hidden sm:block">
                <div className="text-sm font-extrabold tracking-tight text-white leading-none">
                  Hello Circle
                </div>
                <div className="text-[10px] text-cyan-300/80 font-medium mt-0.5">
                  {user.isUnderage ? 'Youth Safe Space' : 'Theater Video & Chat'}
                </div>
              </div>
            </button>

            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 shrink-0">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>{presence?.onlineCount ?? 0} Online</span>
            </div>
          </div>

          {/* CENTER: Segmented Pill Bar */}
          {!user.isUnderage && (
            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-1 rounded-full bg-white/[0.04] border border-white/10 p-1 backdrop-blur-md"
            >
              {[
                { id: 'video', label: 'Live Video', icon: Video },
                { id: 'games', label: 'Mini-Games', icon: Gamepad2 },
                { id: 'safety', label: 'Safety Hub', icon: ShieldCheck },
                { id: 'community', label: 'Community', icon: Users },
              ].map((item) => {
                const Icon = item.icon;
                const active = !isAdminRoute && activeNavTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavTabClick(item.id)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold flex items-center gap-1.5 transition ${
                      active
                        ? 'bg-gradient-to-r from-teal-500/30 to-cyan-500/25 border border-cyan-400/45 text-white shadow-[0_0_16px_rgba(34,211,238,0.18)]'
                        : 'text-slate-300 hover:text-white hover:bg-white/5 border border-transparent'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${active ? 'text-cyan-300' : ''}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          )}

          {/* RIGHT: Status & Profile Cluster */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Live Stream Stats Pill */}
            <div className="hidden xl:flex items-center gap-1.5 glass-pill rounded-full px-3 py-1 text-[11px] font-semibold text-slate-200">
              <Radio className="w-3 h-3 text-cyan-300" />
              <span>HD</span>
              <span className="text-white/30">·</span>
              <span className="text-teal-300">
                {displayedLatency !== null ? `${displayedLatency}ms` : 'Low-Latency'}
              </span>
            </div>

            {/* Verified Mod / Safe Shield Badge */}
            <div
              title="AI + Safety Moderator Protected"
              className="hidden lg:flex items-center gap-1 rounded-full bg-teal-500/15 border border-teal-400/35 px-2.5 py-1 text-[11px] font-semibold text-teal-200"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-teal-300" />
              <span>{user.role === 'admin' ? 'Verified Mod' : 'Safe Verified'}</span>
            </div>

            {/* Verified Status + Karma Pill (Anonymous — no real name exposed) */}
            <div className="hidden sm:flex items-center gap-2 glass-pill rounded-full px-3 py-1 text-xs">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span className="font-semibold text-white">
                {user.role === 'admin' ? 'Verified Mod' : 'Verified Member'}
              </span>
              <span
                className="inline-flex items-center gap-0.5 text-[11px] text-rose-300 font-semibold pl-1 border-l border-white/10"
                title="Good Vibes Karma"
              >
                <Heart className="w-3 h-3 fill-rose-400 text-rose-400" />
                {user.karma ?? 0}
              </span>
            </div>

            {/* Country Flag Selector */}
            <select
              aria-label="My country flag"
              value={currentCountry}
              onChange={(e) => handleUpdatePrefs({ country: e.target.value })}
              className="glass-pill rounded-full px-2 py-1 text-xs text-white focus:outline-none focus:border-cyan-400 cursor-pointer"
            >
              {MY_COUNTRY_OPTIONS.map((c) => (
                <option key={c.code} value={c.code} className="bg-[#121722] text-white">
                  {c.flag} {c.code}
                </option>
              ))}
            </select>

            {/* UI Language Selector */}
            <div className="glass-pill rounded-full px-2 py-1 flex items-center gap-1">
              <Globe className="w-3 h-3 text-cyan-300 hidden sm:block" />
              <select
                aria-label="UI Language"
                value={currentLanguage}
                onChange={(e) => handleUpdatePrefs({ language: e.target.value })}
                className="bg-transparent text-xs font-semibold text-slate-100 focus:outline-none cursor-pointer"
              >
                {SUPPORTED_LANGUAGES.map((l) => (
                  <option key={l.code} value={l.code} className="bg-[#121722] text-white">
                    {l.code.toUpperCase()}
                  </option>
                ))}
              </select>
            </div>

            {user.role === 'admin' && (
              <button
                type="button"
                onClick={() => navigate(isAdminRoute ? '/' : '/admin')}
                className="rounded-full border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 px-3 py-1.5 text-xs font-semibold text-amber-200 flex items-center gap-1.5 transition"
              >
                {isAdminRoute ? (
                  <>
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Chat</span>
                  </>
                ) : (
                  <>
                    <Shield className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Admin</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={handleLogout}
              title="Sign Out"
              className="glass-pill hover:bg-white/10 rounded-full p-1.5 sm:px-3 sm:py-1.5 text-xs text-slate-300 flex items-center gap-1.5 transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">Sign Out</span>
            </button>
          </div>
        </div>

        {/* Mobile Segmented Pill Bar */}
        {!user.isUnderage && (
          <div className="md:hidden px-3 pb-2 flex items-center gap-1 overflow-x-auto">
            {[
              { id: 'video', label: 'Live Video' },
              { id: 'games', label: 'Mini-Games' },
              { id: 'safety', label: 'Safety Hub' },
              { id: 'community', label: 'Community' },
            ].map((item) => {
              const active = !isAdminRoute && activeNavTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavTabClick(item.id)}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold shrink-0 transition ${
                    active
                      ? 'bg-cyan-500/25 border border-cyan-400/50 text-white'
                      : 'bg-white/[0.04] border border-white/10 text-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        )}
      </header>

      {(connectionError || matchError || moderationNotice || announcement || duplicateSession) && (
        <div className="max-w-6xl mx-auto w-full px-4 pt-3 space-y-2 shrink-0">
          {duplicateSession && (
            <div className="rounded-2xl border border-amber-400/40 bg-amber-500/15 backdrop-blur-md px-4 py-3 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-3">
              <span>
                <strong>Active session detected in another tab.</strong>{' '}
                Take over here to avoid duplicate matchmaking entries.
              </span>
              <button
                type="button"
                onClick={handleTakeOverSession}
                className="rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold px-3.5 py-1.5"
              >
                Take Over Session
              </button>
            </div>
          )}
          {announcement && (
            <div
              className={`rounded-2xl border backdrop-blur-md px-4 py-2.5 text-xs flex items-center justify-between gap-3 ${
                announcement.severity === 'urgent'
                  ? 'border-rose-400/40 bg-rose-500/15 text-rose-100'
                  : announcement.severity === 'warning'
                    ? 'border-amber-400/40 bg-amber-500/15 text-amber-100'
                    : 'border-cyan-400/40 bg-cyan-500/15 text-cyan-100'
              }`}
            >
              <span className="flex items-center gap-2 font-medium">
                <Megaphone className="w-4 h-4 shrink-0" />
                {announcement.message}
              </span>
              <button
                type="button"
                onClick={() => setAnnouncement(null)}
                className="font-semibold opacity-80 hover:opacity-100"
              >
                Dismiss
              </button>
            </div>
          )}
          {(connectionError || matchError) && (
            <div className="rounded-2xl border border-rose-400/35 bg-rose-500/10 backdrop-blur-md px-4 py-2.5 text-xs text-rose-200">
              {matchError || connectionError}
            </div>
          )}
          {moderationNotice && (
            <div className="rounded-2xl border border-amber-400/40 bg-amber-500/15 backdrop-blur-md px-4 py-2.5 text-xs text-amber-100 flex items-center justify-between gap-3">
              <span>{moderationNotice.text}</span>
              <button
                type="button"
                onClick={() => setModerationNotice(null)}
                className="text-amber-200 hover:text-white font-semibold"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>
      )}

      <main className={isActiveRoom ? 'flex-1 min-h-0 flex flex-col' : 'flex-1'}>
        <Routes>
          <Route
            path="/admin"
            element={
              user.role === 'admin' ? (
                <AdminDashboard apiUrl={API_URL} token={token} socket={socket} />
              ) : (
                <div className="max-w-md mx-auto py-20 text-center text-sm text-slate-400">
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
              ) : activeNavTab === 'safety' ? (
                <SafetyHubView user={user} />
              ) : activeNavTab === 'community' ? (
                <CommunityView
                  user={user}
                  presence={presence}
                  onBackToLobby={() => setActiveNavTab('video')}
                />
              ) : activeNavTab === 'games' && !roomData ? (
                <MiniGamesLobbyView
                  connected={connected}
                  onLaunchIcebreaker={(soloMode) =>
                    handleSelectTier('icebreaker', { soloMode })
                  }
                />
              ) : roomData ? (
                roomData.roomType === 'icebreaker' ? (
                  <ModeratedIcebreakerRoom
                    apiUrl={API_URL}
                    token={token}
                    user={user}
                    socket={socket}
                    roomData={roomData}
                    matchPrefs={matchPrefs}
                    onUpdatePrefs={handleUpdatePrefs}
                    humanAvailable={humanAvailableBanner}
                    onSwitchToHuman={handleSwitchToHuman}
                    onLeave={handleLeaveRoom}
                    onNextMatch={handleNextMatch}
                    focusGamesSignal={focusGamesSignal}
                    autoReconnect={autoReconnect}
                    onToggleAutoReconnect={setAutoReconnect}
                    soundEnabled={soundEnabled}
                    onToggleSound={setSoundEnabled}
                    textOnlyMode={textOnlyMode}
                    onToggleTextOnly={setTextOnlyMode}
                    onStatsUpdate={setStreamStats}
                    isTelegram={isTelegram}
                    onOpenExternalBrowser={openExternalBrowser}
                    onShareInvite={shareTelegramInvite}
                    getRawMediaStream={() => rawMediaStreamRef.current}
                    ensureRawMediaStream={acquireRawMediaStream}
                    onReplaceRawMediaStream={handleReplaceRawMediaStream}
                    onPublicMediaStateChange={handlePublicMediaStateChange}
                    onUpgradeToOpen={() =>
                      setRoomData((prev) => (prev ? { ...prev, roomType: 'open' } : prev))
                    }
                  />
                ) : (
                  <OpenChatRoom
                    apiUrl={API_URL}
                    token={token}
                    user={user}
                    socket={socket}
                    roomData={roomData}
                    matchPrefs={matchPrefs}
                    onUpdatePrefs={handleUpdatePrefs}
                    humanAvailable={humanAvailableBanner}
                    onSwitchToHuman={handleSwitchToHuman}
                    onLeave={handleLeaveRoom}
                    onNextMatch={handleNextMatch}
                    focusGamesSignal={focusGamesSignal}
                    autoReconnect={autoReconnect}
                    onToggleAutoReconnect={setAutoReconnect}
                    soundEnabled={soundEnabled}
                    onToggleSound={setSoundEnabled}
                    textOnlyMode={textOnlyMode}
                    onToggleTextOnly={setTextOnlyMode}
                    onStatsUpdate={setStreamStats}
                    isTelegram={isTelegram}
                    onOpenExternalBrowser={openExternalBrowser}
                    onShareInvite={shareTelegramInvite}
                    getRawMediaStream={() => rawMediaStreamRef.current}
                    ensureRawMediaStream={acquireRawMediaStream}
                    onReplaceRawMediaStream={handleReplaceRawMediaStream}
                    onPublicMediaStateChange={handlePublicMediaStateChange}
                  />
                )
              ) : queueTier ? (
                <div className="max-w-md mx-auto px-4 py-20 text-center space-y-5">
                  <div className="glass-panel-strong p-8 space-y-5">
                    <div className="mx-auto h-14 w-14 rounded-full border-2 border-cyan-400 border-t-transparent animate-spin" />
                    <div>
                      <h2 className="text-lg font-bold text-white">
                        Matching in {queueTier === 'icebreaker' ? 'Icebreaker' : 'Live Video'} Queue
                      </h2>
                      <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                        Filtering by your gender, country, language, and shared interests. Open a
                        second tab to test live 1-on-1 matching!
                      </p>
                    </div>
                    <div className="flex flex-wrap justify-center gap-2.5">
                      {queueTier === 'icebreaker' && (
                        <button
                          type="button"
                          onClick={() => handleSelectTier('icebreaker', { soloMode: true })}
                          className="glow-cyan-btn rounded-xl px-4 py-2 text-xs font-bold"
                        >
                          Try Guided Solo Mode
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleCancelQueue}
                        className="glass-pill hover:bg-white/10 rounded-xl px-4 py-2 text-xs font-semibold text-slate-200"
                      >
                        Cancel Search
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <TierSelector
                  user={user}
                  presence={presence}
                  connected={connected}
                  matchPrefs={matchPrefs}
                  onUpdatePrefs={handleUpdatePrefs}
                  onSelectTier={handleSelectTier}
                  autoReconnect={autoReconnect}
                  onToggleAutoReconnect={setAutoReconnect}
                  soundEnabled={soundEnabled}
                  onToggleSound={setSoundEnabled}
                  textOnlyMode={textOnlyMode}
                  onToggleTextOnly={setTextOnlyMode}
                  lobbyMediaStream={lobbyMediaStream}
                  cameraStatus={cameraStatus}
                  onRetryCamera={acquireRawMediaStream}
                  isTelegram={isTelegram}
                  startParamInfo={startParamInfo}
                  onShareInvite={shareTelegramInvite}
                  onOpenExternalBrowser={openExternalBrowser}
                />
              )
            }
          />
        </Routes>
      </main>
    </div>
  );
}
