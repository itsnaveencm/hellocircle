import { useCallback, useEffect, useRef, useState } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, Flame, Loader2, LogOut, Server, Shield, X } from 'lucide-react';

import { useSocket } from './hooks/useSocket';
import { useTelegramWebApp } from './hooks/useTelegramWebApp';
import {
  clearSupabaseSession,
  fetchSupabaseUser,
  hydrateSupabaseProfile,
  isSupabaseConfigured,
  parseSupabaseHashCallback,
  updateSupabaseProfile,
  validateClientEnv,
} from './utils/supabaseClient';
import GuestUpgradeModal from './components/GuestUpgradeModal';
import AuthGate, { LegalPolicyPage } from './components/AuthGate';
import OnboardingCards from './components/OnboardingCards';
import TierSelector from './components/TierSelector';
import TheaterWorkspace from './components/TheaterWorkspace';
import AdminDashboard from './components/AdminDashboard';

const ENV = validateClientEnv();
const API_URL =
  ENV.apiUrl ||
  String(
    import.meta.env.VITE_API_URL || import.meta.env.VITE_SERVER_URL || 'http://localhost:5000'
  )
    .trim()
    .replace(/\/+$/, '');

// Ephemeral tab-only session keys (localStorage is strictly limited to the 4 UI preference keys).
const SESSION_TOKEN_KEY = 'hc_session_token';
const SESSION_USER_ID_KEY = 'hc_session_user_id';
const GUEST_ID_KEY = 'hc_guest_id';
const GUEST_POLICY_KEY = 'hc_guest_policy_accepted';

function readGuestId() {
  try {
    const id = sessionStorage.getItem(GUEST_ID_KEY) || '';
    return /^guest_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id) ? id : '';
  } catch { return ''; }
}
function makeGuest(id) {
  return { id, email: null, isGuest: true, isAdmin: false, age_verified: false, policy_accepted_at: readBoolPref(GUEST_POLICY_KEY) ? new Date().toISOString() : null };
}
function GuestRules({ onAgree, onCancel }) {
  return (
    <div className="h-[100dvh] overflow-y-auto bg-[#000000] flex items-center justify-center p-4">
      <section className="w-full max-w-md amoled-panel p-5 space-y-4">
        <h1 className="font-dot text-lg text-[#C084FC]">NORMAL CHAT RULES &amp; PRIVACY</h1>
        <ul className="space-y-2 text-sm text-[#F4F4F5]">
          <li>Be respectful. No harassment, threats, scams or explicit content.</li>
          <li>Respect consent; camera and microphone are optional.</li>
          <li>Report unsafe behavior. Authorized safety moderators may watch live calls.</li>
          <li>Guest chats, games and session state are ephemeral and held in server RAM, not Supabase.</li>
          <li>Fling 18+ requires Supabase sign-in and adult confirmation.</li>
        </ul>
        <p className="text-xs text-[#8E8A9E]">By agreeing, you accept the Community Rules, Terms and Privacy Policy.</p>
        <a href="/terms" target="_blank" rel="noreferrer" className="text-xs text-[#C084FC]">Terms</a>{' · '}
        <a href="/privacy" target="_blank" rel="noreferrer" className="text-xs text-[#C084FC]">Privacy</a>
        <button type="button" className="w-full btn-accent py-3 text-sm" onClick={onAgree}>Agree &amp; Enter Lobby</button>
        <button type="button" className="w-full amoled-btn py-2 text-xs" onClick={onCancel}>Back</button>
      </section>
    </div>
  );
}

// Allowed localStorage UI preference keys:
const LS_POLICY_KEY = 'hc_policy_accepted';
const LS_AGE_KEY = 'hc_age_verified';
const LS_CAM_KEY = 'hc_preferred_cam';
const LS_MIC_KEY = 'hc_preferred_mic';

function isAdminEmail(email) {
  return String(email || '').trim().toLowerCase() === 'cmnaveeen@gmail.com';
}

function readBoolPref(key, fallback = false) {
  try {
    const val = localStorage.getItem(key);
    if (val === 'true') return true;
    if (val === 'false') return false;
  } catch {
    // ignore storage read error
  }
  return fallback;
}

function writeBoolPref(key, val) {
  try {
    localStorage.setItem(key, val ? 'true' : 'false');
  } catch {
    // ignore storage write error
  }
}

function decodeTokenUserId(jwtToken) {
  if (!jwtToken || typeof jwtToken !== 'string') return null;
  const parts = jwtToken.split('.');
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (base64.length % 4)) % 4;
    const jsonStr = atob(base64 + '='.repeat(padLen));
    const payload = JSON.parse(jsonStr);
    return payload?.userId ? String(payload.userId) : payload?.sub ? String(payload.sub) : null;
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
  // Remove any legacy non-preference localStorage keys if left over from older builds.
  try {
    localStorage.removeItem('kindred_session_token');
    localStorage.removeItem('kindred_session_user_id');
    localStorage.removeItem('kindred_lobby_prefs');
  } catch {
    // ignore
  }

  const hashSession = parseSupabaseHashCallback();
  if (hashSession?.access_token) {
    const upgradeChannel = new URLSearchParams(window.location.search).get('hc_guest_upgrade');
    if (upgradeChannel && /^hc-upgrade-[0-9a-f-]+$/i.test(upgradeChannel)) {
      const channel = new BroadcastChannel(upgradeChannel);
      channel.postMessage({ token: hashSession.access_token });
      channel.close();
      clearSupabaseSession();
      window.close();
      return '';
    }
    try {
      sessionStorage.setItem(SESSION_TOKEN_KEY, hashSession.access_token);
    } catch {
      // ignore
    }
    return hashSession.access_token;
  }

  let storedToken = '';
  try {
    storedToken = sessionStorage.getItem(SESSION_TOKEN_KEY) || '';
  } catch {
    storedToken = '';
  }
  if (!storedToken) return '';

  const tgInitData =
    typeof window !== 'undefined' && typeof window.Telegram?.WebApp?.initData === 'string'
      ? window.Telegram.WebApp.initData.trim()
      : '';

  if (tgInitData) {
    const expectedTgId = getExpectedTelegramUserId();
    const tokenUserId = decodeTokenUserId(storedToken);
    let storedUserId = '';
    try {
      storedUserId = sessionStorage.getItem(SESSION_USER_ID_KEY) || '';
    } catch {
      storedUserId = '';
    }

    if (
      !expectedTgId ||
      !tokenUserId ||
      tokenUserId !== expectedTgId ||
      (storedUserId && storedUserId !== expectedTgId)
    ) {
      try {
        sessionStorage.removeItem(SESSION_TOKEN_KEY);
        sessionStorage.removeItem(SESSION_USER_ID_KEY);
      } catch {
        // ignore
      }
      return '';
    }
  }
  return storedToken;
}

function clearStoredSession() {
  try {
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
    sessionStorage.removeItem(SESSION_USER_ID_KEY);
  } catch {
    // ignore
  }
  clearSupabaseSession();
}

function AgeConfirmModal({ open, busy, error, onConfirm, onClose }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 bg-[#000000]/90 flex items-center justify-center p-4">
      <div className="w-full max-w-md amoled-panel p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-[#1E1B29] pb-3">
          <div className="flex items-center gap-2">
            <Flame className="w-4 h-4 text-[#A855F7]" />
            <h2 className="font-dot text-sm text-[#F4F4F5]">FLING 18+ CONFIRMATION</h2>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="text-[#8E8A9E] hover:text-[#F4F4F5] transition-snap"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-[#8E8A9E] leading-relaxed">
          Fling 18+ is strictly for consenting adults aged 18 or older. Camera and microphone start
          OFF by default when paired. Confirming saves your 18+ status to your profile.
        </p>

        {error && (
          <div className="rounded-[4px] border border-[#F43F5E] bg-[#000000] px-3 py-2 text-xs text-[#F43F5E]">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#1E1B29]">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="amoled-btn px-3.5 py-2 text-xs font-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="btn-fling px-4 py-2 text-xs disabled:opacity-50"
          >
            {busy ? 'Confirming...' : 'I am 18+ — Unlock Fling'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [token, setToken] = useState(() => resolveInitialToken());
  const [guestId, setGuestId] = useState(() => token ? '' : readGuestId());
  const [guestAccepted, setGuestAccepted] = useState(() => readBoolPref(GUEST_POLICY_KEY));
  const [user, setUser] = useState(() => guestId ? makeGuest(guestId) : null);
  const [hydrating, setHydrating] = useState(() => Boolean(token));
  const inPlaceUpgradeRef = useRef(null);
  const guestQueuedRef = useRef(false);
  const [upgradeAction, setUpgradeAction] = useState(null);
  const [authError, setAuthError] = useState('');

  const [activeMode, setActiveMode] = useState('normal'); // 'normal' | 'fling'
  const [queueMode, setQueueMode] = useState(null); // null | 'normal' | 'fling'
  const [roomData, setRoomData] = useState(null);
  const [matchError, setMatchError] = useState('');
  const [noticeBanner, setNoticeBanner] = useState('');

  const [ageModalOpen, setAgeModalOpen] = useState(false);
  const [ageConfirmBusy, setAgeConfirmBusy] = useState(false);
  const [ageConfirmError, setAgeConfirmError] = useState('');

  const [serverReady, setServerReady] = useState(false);
  const [showWakingScreen, setShowWakingScreen] = useState(false);
  const [wakeElapsedSec, setWakeElapsedSec] = useState(0);

  const navigate = useNavigate();
  const location = useLocation();
  const { socket, connected, connectionError, presence } = useSocket(token, guestAccepted ? guestId : '', guestAccepted);
  const { isTelegram, initData, tgUser, openExternalBrowser } = useTelegramWebApp();

  const [telegramAuthLoading, setTelegramAuthLoading] = useState(false);
  const [telegramAuthError, setTelegramAuthError] = useState('');
  const [telegramAuthAttempt, setTelegramAuthAttempt] = useState(0);

  // Media hardware management
  const rawMediaStreamRef = useRef(null);
  const mediaGenerationRef = useRef(0);
  const rawAcquirePromiseRef = useRef(null);
  const safetyAuthorizedRef = useRef(false);
  const [safetyAuthorized, setSafetyAuthorized] = useState(false);
  const [, setObserverActive] = useState(false);

  const [lobbyMediaStream, setLobbyMediaStream] = useState(null);
  const [lobbyCamOn, setLobbyCamOn] = useState(() => readBoolPref(LS_CAM_KEY, false));
  const [lobbyMicOn, setLobbyMicOn] = useState(() => readBoolPref(LS_MIC_KEY, false));

  useEffect(() => {
    const accepted = Boolean(
      user?.isGuest ? guestAccepted : (user?.policy_accepted_at || user?.policyAcceptedAt || readBoolPref(LS_POLICY_KEY, false))
    );
    safetyAuthorizedRef.current = accepted;
    setSafetyAuthorized(accepted);
  }, [user?.policy_accepted_at, user?.policyAcceptedAt, user?.isGuest, guestAccepted]);

  const stopRawMediaStream = useCallback(() => {
    mediaGenerationRef.current++;
    window.dispatchEvent(new Event('session:release-hardware'));
    if (rawMediaStreamRef.current) {
      rawMediaStreamRef.current.getTracks().forEach((t) => t.stop());
      rawMediaStreamRef.current = null;
    }
    setLobbyMediaStream(null);
  }, []);

  const acquireRawMediaStream = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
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
        stream.getTracks().forEach((t) => {
          t.enabled = true;
        });
        rawMediaStreamRef.current = stream;
        setLobbyMediaStream(stream);
      }
      return stream;
    })();

    try {
      return await rawAcquirePromiseRef.current;
    } finally {
      rawAcquirePromiseRef.current = null;
    }
  }, []);

  const stopRawRef = useRef(stopRawMediaStream);
  stopRawRef.current = stopRawMediaStream;
  useEffect(() => () => stopRawRef.current(), []);

  // Acquire preview stream automatically if user preferred cam or mic on
  useEffect(() => {
    if (!user || (user.isGuest ? !guestAccepted : !(user.policy_accepted_at || user.policyAcceptedAt || readBoolPref(LS_POLICY_KEY, false)))) {
      return;
    }
    if ((lobbyCamOn || lobbyMicOn) && !rawMediaStreamRef.current) {
      acquireRawMediaStream().then((stream) => {
        if (!stream) {
          setLobbyCamOn(false);
          setLobbyMicOn(false);
          writeBoolPref(LS_CAM_KEY, false);
          writeBoolPref(LS_MIC_KEY, false);
        }
      });
    }
  }, [user, guestAccepted, lobbyCamOn, lobbyMicOn, acquireRawMediaStream]);

  const handleToggleLobbyCam = useCallback(async () => {
    if (lobbyCamOn) {
      setLobbyCamOn(false);
      writeBoolPref(LS_CAM_KEY, false);
      return;
    }
    const stream = rawMediaStreamRef.current || (await acquireRawMediaStream());
    const hasVid = Boolean(stream?.getVideoTracks?.().some((t) => t.readyState === 'live'));
    setLobbyCamOn(hasVid);
    writeBoolPref(LS_CAM_KEY, hasVid);
  }, [lobbyCamOn, acquireRawMediaStream]);

  const handleToggleLobbyMic = useCallback(async () => {
    if (lobbyMicOn) {
      setLobbyMicOn(false);
      writeBoolPref(LS_MIC_KEY, false);
      return;
    }
    const stream = rawMediaStreamRef.current || (await acquireRawMediaStream());
    const hasAud = Boolean(stream?.getAudioTracks?.().some((t) => t.readyState === 'live'));
    setLobbyMicOn(hasAud);
    writeBoolPref(LS_MIC_KEY, hasAud);
  }, [lobbyMicOn, acquireRawMediaStream]);

  const getRawMediaStream = useCallback(() => rawMediaStreamRef.current, []);
  const handleReplaceRawMediaStream = useCallback((nextStream) => {
    if (nextStream) {
      rawMediaStreamRef.current = nextStream;
      setLobbyMediaStream(nextStream);
    }
  }, []);

  const handlePublicMediaStateChange = useCallback(() => {
    // Public cam/mic state is synced inside TheaterWorkspace via webrtc:media-state.
  }, []);

  // Telegram Mini App automatic auth
  useEffect(() => {
    if (!isTelegram || !initData || guestId) return undefined;

    const expectedTgId = tgUser?.id ? `tg_${String(tgUser.id)}` : getExpectedTelegramUserId();
    const currentTokenUserId = decodeTokenUserId(token);

    if (token && (!expectedTgId || !currentTokenUserId || currentTokenUserId !== expectedTgId)) {
      clearStoredSession();
      setToken('');
      setUser(null);
      setRoomData(null);
      setQueueMode(null);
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
        if (data.user?.is_banned) {
          throw new Error('Account restricted for violating community terms.');
        }
        if (active) {
          if (expectedTgId && data.user?.id !== expectedTgId) {
            throw new Error('Telegram session identity mismatch detected.');
          }
          sessionStorage.setItem(SESSION_TOKEN_KEY, data.token);
          if (data.user?.id) sessionStorage.setItem(SESSION_USER_ID_KEY, data.user.id);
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
  }, [isTelegram, initData, tgUser?.id, token, telegramAuthAttempt, guestId]);

  // Server /health probe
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

  // Hydrate authenticated user + Supabase profile on boot/token change
  useEffect(() => {
    if (inPlaceUpgradeRef.current === token) { setHydrating(false); return; }
    if (!token) {
      setHydrating(false);
      return;
    }
    let active = true;
    setHydrating(true);

    (async () => {
      try {
        if (isSupabaseConfigured()) {
          const sbUser = await fetchSupabaseUser(token).catch(() => null);
          if (sbUser?.id) {
            await hydrateSupabaseProfile(sbUser, token);
          }
        }

        const res = await fetch(`${API_URL}/api/auth/me`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json().catch(() => ({}));
        if (res.status === 403 || data.user?.is_banned) {
          throw new Error(data.error || 'Account restricted for violating community terms.');
        }
        if (!res.ok) {
          throw new Error(data.error || 'Session expired');
        }
        if (!active) return;

        const expectedTgId = isTelegram ? getExpectedTelegramUserId() : null;
        if (isTelegram && (!expectedTgId || data.user?.id !== expectedTgId)) {
          clearStoredSession();
          setToken('');
          setUser(null);
          return;
        }
        if (data.user?.id) {
          try {
            sessionStorage.setItem(SESSION_USER_ID_KEY, data.user.id);
          } catch {
            // ignore
          }
        }
        if (data.user?.age_verified) {
          writeBoolPref(LS_AGE_KEY, true);
        }
        if (data.user?.policy_accepted_at || data.user?.policyAcceptedAt) {
          writeBoolPref(LS_POLICY_KEY, true);
        }
        setUser(data.user);
        setAuthError('');
      } catch (err) {
        if (!active) return;
        clearStoredSession();
        setToken('');
        setUser(null);
        if (err.message && !err.message.includes('Session expired')) {
          setAuthError(err.message);
        }
      } finally {
        if (active) setHydrating(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [token, isTelegram]);

  // If browser has hc_policy_accepted cached while user.policy_accepted_at is null, sync it silently
  useEffect(() => {
    if (!user || !token) return;
    if (!user.policy_accepted_at && !user.policyAcceptedAt && readBoolPref(LS_POLICY_KEY, false)) {
      const cachedAge = readBoolPref(LS_AGE_KEY, false);
      fetch(`${API_URL}/api/auth/onboarding`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          acceptedPolicy: true,
          ageVerified: Boolean(user.age_verified || cachedAge),
        }),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.user) setUser(data.user);
        })
        .catch(() => {});
    }
  }, [user, token]);

  // Handle banned socket connect error
  useEffect(() => {
    if (!connectionError) return;
    const msg = String(connectionError).toLowerCase();
    if (msg.includes('banned') || msg.includes('forbidden')) {
      sessionStorage.removeItem(GUEST_ID_KEY);
      setGuestId('');
      stopRawMediaStream();
      clearStoredSession();
      setToken('');
      setUser(null);
      setRoomData(null);
      setQueueMode(null);
      setAuthError('Account restricted for violating community terms.');
    }
  }, [connectionError, stopRawMediaStream]);

  // Socket matchmaking, travel & moderation listeners
  useEffect(() => {
    if (!socket) return;

    const onQueued = ({ mode }) => {
      setQueueMode(mode || 'normal');
      setMatchError('');
    };

    const onQueueLeft = () => {
      setQueueMode(null);
    };

    const onMatched = (payload) => {
      setQueueMode(null);
      setRoomData(payload);
      if (payload?.mode) {
        setActiveMode(payload.mode);
      }
      setMatchError('');
      if (location.pathname === '/admin') {
        navigate('/');
      }
    };

    const onMatchError = (payload) => {
      setQueueMode(null);
      setMatchError(payload?.message || 'Matchmaking error');
      if (payload?.code === 'AGE_VERIFICATION_REQUIRED') {
        setAgeModalOpen(true);
      }
    };

    const onTravelAccepted = (payload) => {
      setActiveMode('fling');
      setRoomData((prev) =>
        prev
          ? {
              ...prev,
              mode: payload?.mode || 'fling',
              viewMode: payload?.viewMode || 'cam',
            }
          : prev
      );
    };

    const onKicked = ({ reason } = {}) => {
      stopRawMediaStream();
      setRoomData(null);
      setQueueMode(null);
      setNoticeBanner(reason || 'Your session was disconnected by moderation.');
    };

    const onBanned = ({ reason } = {}) => {
      sessionStorage.removeItem(GUEST_ID_KEY);
      setGuestId('');
      stopRawMediaStream();
      clearStoredSession();
      setToken('');
      setUser(null);
      setRoomData(null);
      setQueueMode(null);
      setAuthError(reason || 'Account restricted for violating community terms.');
    };

    socket.on('matchmaking:queued', onQueued);
    socket.on('matchmaking:queue-left', onQueueLeft);
    socket.on('matchmaking:matched', onMatched);
    socket.on('matchmaking:error', onMatchError);
    socket.on('room:travel:accepted', onTravelAccepted);
    socket.on('admin:kicked', onKicked);
    socket.on('admin:session_terminated', onKicked);
    socket.on('admin:banned', onBanned);
    socket.on('admin:account_suspended', onBanned);

    return () => {
      socket.off('matchmaking:queued', onQueued);
      socket.off('matchmaking:queue-left', onQueueLeft);
      socket.off('matchmaking:matched', onMatched);
      socket.off('matchmaking:error', onMatchError);
      socket.off('room:travel:accepted', onTravelAccepted);
      socket.off('admin:kicked', onKicked);
      socket.off('admin:session_terminated', onKicked);
      socket.off('admin:banned', onBanned);
      socket.off('admin:account_suspended', onBanned);
    };
  }, [socket, location.pathname, navigate, stopRawMediaStream]);

  useEffect(() => {
    if (!guestId || !guestAccepted || !user?.isGuest || !connected || !socket) return;
    if (!guestQueuedRef.current) {
      guestQueuedRef.current = true;
      setQueueMode('normal');
      socket.emit('matchmaking:join', { mode: 'normal' });
    }
  }, [guestId, guestAccepted, user?.isGuest, connected, socket]);
  useEffect(() => {
    if (!connected && guestId) { guestQueuedRef.current = false; setRoomData(null); setQueueMode(null); }
  }, [connected, guestId]);

  function startGuest() {
    if (new URLSearchParams(window.location.search).has('hc_guest_upgrade')) return;
    const id = readGuestId() || `guest_${crypto.randomUUID()}`;
    sessionStorage.setItem(GUEST_ID_KEY, id);
    setGuestId(id);
    setUser(makeGuest(id));
    setActiveMode('normal');
    navigate('/');
  }

  function acceptGuestRules() {
    writeBoolPref(GUEST_POLICY_KEY, true);
    setGuestAccepted(true);
    setUser(prev => ({ ...prev, policy_accepted_at: new Date().toISOString() }));
  }

  function resetGuest() {
    guestQueuedRef.current = false;
    sessionStorage.removeItem(GUEST_ID_KEY);
    setGuestId('');
    setUpgradeAction(null);
  }

  const handleAuthenticated = useCallback((newToken, authenticatedUser) => {
    try {
      sessionStorage.setItem(SESSION_TOKEN_KEY, newToken);
      if (authenticatedUser?.id) {
        sessionStorage.setItem(SESSION_USER_ID_KEY, authenticatedUser.id);
      }
    } catch {
      // ignore
    }
    setAuthError('');
    setActiveMode('normal');
    setToken(newToken);
    setUser(authenticatedUser);
  }, []);

  const completeGuestUpgrade = async (newToken) => {
    if (!socket?.connected || !socket || !user?.isGuest) throw new Error('Your guest session disconnected.');
    const response = await socket.timeout(15000).emitWithAck('session:upgrade', { token: newToken, ageVerified: true });
    if (!response?.ok) throw new Error(response?.error || 'Could not upgrade guest session.');
    // Keep the guest connection key until logout; reconnect uses the new token.
    inPlaceUpgradeRef.current = newToken;
    sessionStorage.setItem(SESSION_TOKEN_KEY, newToken);
    sessionStorage.setItem(SESSION_USER_ID_KEY, response.user.id);
    sessionStorage.removeItem(GUEST_ID_KEY);
    writeBoolPref(LS_POLICY_KEY, true);
    writeBoolPref(LS_AGE_KEY, true);
    setToken(newToken);
    setUser(response.user);
    const action = upgradeAction;
    setUpgradeAction(null);
    if (action?.roomId === roomData?.roomId && action?.kind === 'accept') {
      socket.emit('room:travel:respond', { roomId: action.roomId, decision: 'accept' });
      setNoticeBanner('Signed in & verified. If the travel invite has expired, ask your partner to send it again.');
    } else if (action?.roomId === roomData?.roomId && action?.kind === 'request') {
      socket.emit('room:travel:request', { roomId: action.roomId });
    } else if (!roomData) {
      if (queueMode) socket.emit('matchmaking:leave-queue');
      setQueueMode(null);
      setActiveMode('fling');
    } else {
      setNoticeBanner('Fling unlocked. Your current Normal Chat room is still connected.');
    }
  };

  function handleLogout() {
    socket?.emit('chat:leave-room');
    socket?.emit('matchmaking:leave-queue');
    stopRawMediaStream();
    clearStoredSession();
    resetGuest();
    inPlaceUpgradeRef.current = null;
    setToken('');
    setUser(null);
    setRoomData(null);
    setQueueMode(null);
    setActiveMode('normal');
    navigate('/');
  }

  const handleVerifyAge18 = useCallback(async () => {
    setAgeConfirmBusy(true);
    setAgeConfirmError('');
    try {
      const res = await fetch(`${API_URL}/api/auth/age-verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ ageVerified: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not confirm age');
      }

      if (isSupabaseConfigured() && user?.id && token) {
        await updateSupabaseProfile(user.id, { age_verified: true }, token).catch(() => {});
      }

      writeBoolPref(LS_AGE_KEY, true);
      if (!data.user?.age_verified) throw new Error('Age verification was not saved.');
      setUser((prev) => ({ ...(prev || {}), ...(data.user || {}), age_verified: true }));
      setAgeModalOpen(false);
      return { age_verified: true, user: data.user };
    } catch (err) {
      setAgeConfirmError(err.message || 'Age verification failed');
      throw err;
    } finally {
      setAgeConfirmBusy(false);
    }
  }, [token, user?.id]);

  function handleSelectModeTab(targetMode) {
    if (targetMode === 'fling' && user?.isGuest) { setUpgradeAction({ kind: 'tab' }); return; }
    if (targetMode === 'fling' && !user?.supabaseAuthenticated) { setNoticeBanner('Sign in with Supabase & verify 18+ to unlock Fling.'); return; }
    if (location.pathname === '/admin') {
      navigate('/');
    }
    if (targetMode === 'fling' && !user?.age_verified) {
      setAgeConfirmError('');
      setAgeModalOpen(true);
      return;
    }
    if (queueMode && queueMode !== targetMode) {
      socket?.emit('matchmaking:leave-queue');
      setQueueMode(null);
    }
    if (roomData && (roomData.mode || activeMode) !== targetMode) {
      socket?.emit('chat:leave-room');
      setRoomData(null);
    }
    setActiveMode(targetMode);
  }

  function handleStartMatch(modeOverride) {
    if (!socket) return;
    const mode = modeOverride || activeMode;
    if (mode === 'fling' && user?.isGuest) { setUpgradeAction({ kind: 'tab' }); return; }
    if (mode === 'fling' && !user?.supabaseAuthenticated) { setNoticeBanner('Sign in with Supabase & verify 18+ to unlock Fling.'); return; }
    if (mode === 'fling' && !user?.age_verified) {
      setAgeConfirmError('');
      setAgeModalOpen(true);
      return;
    }
    setMatchError('');
    setQueueMode(mode);
    socket.emit('matchmaking:join', { mode });
  }

  function handleCancelQueue() {
    socket?.emit('matchmaking:leave-queue');
    setQueueMode(null);
  }

  function handleLeaveRoom() {
    socket?.emit('chat:leave-room');
    setRoomData(null);
    setQueueMode(null);
  }

  function handleNextMatch() {
    const mode = roomData?.mode || activeMode;
    socket?.emit('matchmaking:skip');
    setRoomData(null);
    setQueueMode(mode);
  }

  // Public legal routes
  if (location.pathname === '/privacy') {
    return <LegalPolicyPage policyKey="privacy" />;
  }
  if (location.pathname === '/terms') {
    return <LegalPolicyPage policyKey="terms" />;
  }
  if (location.pathname === '/safety') {
    return <LegalPolicyPage policyKey="safety" />;
  }

  if (!serverReady && showWakingScreen && token && !guestId) {
    const progressPct = Math.min(95, Math.max(12, Math.round((wakeElapsedSec / 30) * 100)));
    return (
      <div className="h-[100dvh] overflow-hidden bg-[#000000] flex items-center justify-center px-4">
        <div className="w-full max-w-md amoled-panel p-6 text-center space-y-4">
          <div className="mx-auto h-10 w-10 rounded-[6px] bg-[#000000] border border-[#1E1B29] flex items-center justify-center text-[#C084FC]">
            <Server className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <h2 className="font-dot text-sm text-[#F4F4F5]">
              WAKING SERVER ({wakeElapsedSec}S)
            </h2>
            <p className="text-xs text-[#8E8A9E]">Connecting to Hello Circle...</p>
          </div>
          <div className="w-full h-1.5 rounded-[2px] bg-[#1E1B29] overflow-hidden">
            <div
              className="h-full bg-[#C084FC] transition-all duration-700"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>
    );
  }

  if (hydrating) {
    return (
      <div className="h-[100dvh] overflow-hidden bg-[#000000] flex items-center justify-center text-[#8E8A9E] gap-2.5 text-xs font-tech">
        <Loader2 className="w-4 h-4 animate-spin text-[#C084FC]" />
        <span>RESTORING SESSION...</span>
      </div>
    );
  }

  if (guestId && !guestAccepted && !token) return <GuestRules onAgree={acceptGuestRules} onCancel={() => { resetGuest(); setUser(null); }} />;
  if ((!token && !guestId) || !user || user.is_banned) {
    return (
      <AuthGate
        apiUrl={API_URL}
        onAuthenticated={handleAuthenticated}
        onGuestEntry={startGuest}
        isTelegram={isTelegram}
        telegramAuthLoading={telegramAuthLoading}
        telegramAuthError={telegramAuthError}
        onRetryTelegramAuth={() => setTelegramAuthAttempt((n) => n + 1)}
        onOpenExternalBrowser={openExternalBrowser}
        externalError={
          user?.is_banned
            ? 'Account restricted for violating community terms.'
            : authError
        }
      />
    );
  }

  const hasAcceptedPolicy = Boolean(
    user.isGuest ? guestAccepted : (user.policy_accepted_at || user.policyAcceptedAt || readBoolPref(LS_POLICY_KEY, false))
  );
  safetyAuthorizedRef.current = hasAcceptedPolicy;

  if (!hasAcceptedPolicy) {
    return (
      <OnboardingCards
        apiUrl={API_URL}
        token={token}
        user={user}
        onCompleted={(updatedUser) => setUser(updatedUser)}
      />
    );
  }

  const userIsAdmin = !user.isGuest && user.supabaseAuthenticated && user.isAdmin && isAdminEmail(user.email);
  const isAdminRoute = location.pathname === '/admin';
  const currentRoomMode = roomData?.mode || activeMode;

  return (
    <div
      className={`bg-[#000000] text-[#F4F4F5] flex flex-col ${
        isAdminRoute ? 'min-h-[100dvh]' : 'h-[100dvh] overflow-hidden'
      }`}
    >
      {/* FIXED 48px TOP BAR */}
      <header className="h-12 shrink-0 border-b border-[#1E1B29] bg-[#000000] px-3 sm:px-4 flex items-center justify-between gap-2">
        {/* Left: Brand + Live Online Badge */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="font-dot text-xs sm:text-sm text-[#F4F4F5] tracking-wider whitespace-nowrap"
          >
            HELLO CIRCLE
          </button>

          <span className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#0C0B10] border border-[#1E1B29] px-2 py-0.5 font-tech text-[10px] text-[#F4F4F5] whitespace-nowrap">
            <span className="h-1.5 w-1.5 rounded-full bg-[#34D399]" />
            <span>{presence?.onlineCount ?? 0} ONLINE</span>
          </span>
        </div>

        {/* Center/Right: Segmented Switcher + Logout */}
        <div className="flex items-center gap-2 shrink-0">
          <nav
            aria-label="Mode switcher"
            className="flex items-center rounded-[4px] bg-[#0C0B10] border border-[#1E1B29] p-0.5"
          >
            <button
              type="button"
              onClick={() => handleSelectModeTab('normal')}
              className={`rounded-[4px] px-2.5 py-1 font-dot text-[10px] sm:text-[11px] transition-snap ${
                !isAdminRoute && activeMode === 'normal'
                  ? 'bg-[rgba(192,132,252,0.14)] text-[#C084FC] border border-[#C084FC]'
                  : 'text-[#8E8A9E] hover:text-[#F4F4F5] border border-transparent'
              }`}
            >
              Normal Chat
            </button>

            <button
              type="button"
              onClick={() => handleSelectModeTab('fling')}
              className={`rounded-[4px] px-2.5 py-1 font-dot text-[10px] sm:text-[11px] transition-snap ${
                !isAdminRoute && activeMode === 'fling'
                  ? 'bg-[#A855F7]/20 text-[#D8B4FE] border border-[#A855F7]'
                  : 'text-[#8E8A9E] hover:text-[#F4F4F5] border border-transparent'
              }`}
            >
              Fling 18+
            </button>

            {userIsAdmin && (
              <button
                type="button"
                onClick={() => navigate(isAdminRoute ? '/' : '/admin')}
                className={`rounded-[4px] px-2.5 py-1 font-dot text-[10px] sm:text-[11px] flex items-center gap-1 transition-snap ${
                  isAdminRoute
                    ? 'bg-[rgba(192,132,252,0.14)] text-[#C084FC] border border-[#C084FC]'
                    : 'text-[#8E8A9E] hover:text-[#F4F4F5] border border-transparent'
                }`}
              >
                <Shield className="w-3 h-3" />
                <span>Admin</span>
              </button>
            )}
          </nav>

          <button
            type="button"
            onClick={handleLogout}
            title="Sign Out"
            className="rounded-[4px] bg-[#0C0B10] border border-[#1E1B29] hover:border-[#F43F5E] hover:text-[#F43F5E] px-2.5 py-1.5 text-[11px] font-tech text-[#8E8A9E] flex items-center gap-1.5 transition-snap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden md:inline">EXIT</span>
          </button>
        </div>
      </header>

      {(connectionError || matchError || noticeBanner) && (
        <div className="max-w-[1440px] mx-auto w-full px-3 sm:px-4 pt-2 space-y-1.5 shrink-0">
          {(connectionError || matchError) && (
            <div className="rounded-[4px] border border-[#F43F5E] bg-[#0C0B10] px-3 py-2 text-xs text-[#F43F5E] flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                {matchError || connectionError}
              </span>
              {matchError && (
                <button
                  type="button"
                  onClick={() => setMatchError('')}
                  className="text-[#8E8A9E] hover:text-[#F4F4F5]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
          {noticeBanner && (
            <div className="rounded-[4px] border border-[#C084FC] bg-[#0C0B10] px-3 py-2 text-xs text-[#F4F4F5] flex items-center justify-between gap-2">
              <span>{noticeBanner}</span>
              <button
                type="button"
                onClick={() => setNoticeBanner('')}
                className="text-[#8E8A9E] hover:text-[#F4F4F5] font-tech text-[11px]"
              >
                DISMISS
              </button>
            </div>
          )}
        </div>
      )}

      <main className={isAdminRoute ? 'flex-1' : 'flex-1 min-h-0 flex flex-col overflow-hidden'}>
        <Routes>
          <Route
            path="/admin"
            element={
              userIsAdmin ? (
                <AdminDashboard
                  apiUrl={API_URL}
                  token={token}
                  socket={socket}
                  user={user}
                  onNavigateToRoom={() => navigate('/')}
                />
              ) : (
                <div className="max-w-md mx-auto py-20 text-center font-tech text-xs text-[#8E8A9E]">
                  UNAUTHORIZED // ADMIN ACCESS RESTRICTED
                </div>
              )
            }
          />
          <Route
            path="*"
            element={
              roomData ? (
                <TheaterWorkspace
                  apiUrl={API_URL}
                  token={token}
                  user={user}
                  socket={socket}
                  roomData={roomData}
                  mode={currentRoomMode}
                  initialCamOn={currentRoomMode === 'fling' ? false : lobbyCamOn}
                  initialMicOn={currentRoomMode === 'fling' ? false : lobbyMicOn}
                  onLeave={handleLeaveRoom}
                  onNextMatch={handleNextMatch}
                  onModeChange={(nextMode) => {
                    setActiveMode(nextMode);
                    setRoomData((prev) => (prev ? { ...prev, mode: nextMode } : prev));
                  }}
                  onVerifyAge18={handleVerifyAge18}
                  onGuestUpgrade={(kind) => setUpgradeAction({ kind, roomId: roomData.roomId })}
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
                  activeMode={activeMode}
                  connected={connected}
                  presence={presence}
                  onStartMatch={handleStartMatch}
                  onCancelQueue={handleCancelQueue}
                  isSearching={Boolean(queueMode)}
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

      {upgradeAction && <GuestUpgradeModal onClose={() => setUpgradeAction(null)} onUpgrade={completeGuestUpgrade} />}
      <AgeConfirmModal
        open={ageModalOpen}
        busy={ageConfirmBusy}
        error={ageConfirmError}
        onClose={() => setAgeModalOpen(false)}
        onConfirm={async () => {
          await handleVerifyAge18();
          setActiveMode('fling');
          if (location.pathname === '/admin') navigate('/');
        }}
      />
    </div>
  );
}
