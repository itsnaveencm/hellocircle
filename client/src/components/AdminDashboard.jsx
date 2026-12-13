import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ban,
  Eye,
  EyeOff,
  Mic,
  MicOff,
  Radio,
  RefreshCw,
  Search,
  Shield,
  Terminal,
  UserPlus,
  Users,
  UserX,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DEFAULT_ICE_SERVERS } from '../hooks/useSocket';

const ADMIN_EMAIL = 'cmnaveeen@gmail.com';
const FONT_HEADER = "font-['Space_Mono',ui-monospace,SFMono-Regular,Menlo,monospace]";
const FONT_BODY = "font-['Inter',system-ui,-apple-system,sans-serif]";
const TRANSITION_120 = 'transition-colors duration-[120ms] ease-[cubic-bezier(0.2,0,0,1)]';

function formatDuration(timestamp, nowMs) {
  if (!timestamp) return '00:00';
  const start = typeof timestamp === 'number' ? timestamp : new Date(timestamp).getTime();
  if (!Number.isFinite(start)) return '00:00';
  const totalSec = Math.max(0, Math.floor((nowMs - start) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function normalizeQueueIds(queueList) {
  if (!Array.isArray(queueList)) return [];
  return queueList
    .map((entry) => (typeof entry === 'string' ? entry : entry?.socketId))
    .filter(Boolean);
}

function resolveParticipant(entry, usersBySocketId) {
  if (typeof entry === 'string') {
    return (
      usersBySocketId.get(entry) || {
        socketId: entry,
        userId: entry,
        email: entry,
        camOn: false,
        micOn: false,
      }
    );
  }
  if (entry && typeof entry === 'object') {
    const live = entry.socketId ? usersBySocketId.get(entry.socketId) : null;
    return {
      ...(live || {}),
      ...entry,
    };
  }
  return null;
}

function getStatusDisplay(status) {
  if (status === 'in-call') {
    return {
      label: 'In Call',
      cls: 'border-[#34D399]/50 bg-[#34D399]/10 text-[#34D399]',
      dotCls: 'bg-[#34D399]',
    };
  }
  if (status === 'queue') {
    return {
      label: 'Waiting in Queue',
      cls: 'border-[#C084FC]/50 bg-[#C084FC]/10 text-[#D8B4FE]',
      dotCls: 'bg-[#C084FC]',
    };
  }
  return {
    label: 'Idle',
    cls: 'border-[#1E1B29] bg-[#000000] text-[#D8B4FE]/75',
    dotCls: 'bg-[#D8B4FE]/50',
  };
}

function getModeDisplay(mode) {
  if (mode === 'fling') {
    return {
      label: 'Fling 18+',
      cls: 'border-[#A855F7]/60 bg-[#A855F7]/15 text-[#D8B4FE]',
    };
  }
  if (mode === 'normal') {
    return {
      label: 'Normal',
      cls: 'border-[#C084FC]/50 bg-[#C084FC]/10 text-[#C084FC]',
    };
  }
  return {
    label: 'Lobby',
    cls: 'border-[#1E1B29] bg-[#000000] text-[#D8B4FE]/60',
  };
}

function ObserverVideoFeed({ feed, roleLabel, onToggleMute }) {
  const videoRef = useRef(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = feed?.stream || null;
    if (feed?.stream) {
      el.play?.().catch(() => {});
    }
  }, [feed?.stream]);

  const statusTone =
    feed.status === 'Live'
      ? 'border-[#34D399]/60 bg-[#34D399]/10 text-[#34D399]'
      : feed.status === 'No Media' || feed.status === 'Disconnected'
        ? 'border-[#F43F5E]/50 bg-[#F43F5E]/10 text-[#F43F5E]'
        : 'border-[#C084FC]/50 bg-[#C084FC]/10 text-[#D8B4FE]';

  return (
    <div className="border border-[#1E1B29] bg-[#000000] rounded-[6px] overflow-hidden flex flex-col">
      <div className="px-3 py-2 border-b border-[#1E1B29] bg-[#0C0B10] flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2">
          <span
            className={`${FONT_HEADER} text-[10px] uppercase tracking-[0.12em] px-1.5 py-0.5 rounded-[4px] border border-[#1E1B29] bg-[#000000] text-[#C084FC]`}
          >
            {roleLabel}
          </span>
          <span className="text-xs font-medium text-[#FFFFFF] truncate">
            {feed.peerEmail || feed.peerAlias || feed.peerSocketId}
          </span>
        </div>
        <span
          className={`${FONT_HEADER} text-[10px] uppercase tracking-[0.08em] rounded-[4px] border px-2 py-0.5 shrink-0 ${statusTone}`}
        >
          {feed.status}
        </span>
      </div>

      <div className="relative aspect-video bg-[#000000] flex items-center justify-center">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={feed.muted}
          className="w-full h-full object-cover"
        />
        {!feed.stream && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 bg-[#000000]">
            <VideoOff className="w-5 h-5 text-[#D8B4FE]/40 mb-1.5" />
            <span className={`${FONT_HEADER} text-[11px] uppercase tracking-[0.08em] text-[#D8B4FE]/70`}>
              {feed.status === 'No Media'
                ? 'NO HARDWARE STREAM DETECTED'
                : 'ESTABLISHING RECEIVE-ONLY WEBRTC...'}
            </span>
          </div>
        )}
      </div>

      <div className="px-3 py-2 border-t border-[#1E1B29] bg-[#0C0B10] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] text-[#D8B4FE]/75">
          <span className="inline-flex items-center gap-1">
            {feed.camOn ? (
              <Video className="w-3 h-3 text-[#34D399]" />
            ) : (
              <VideoOff className="w-3 h-3 text-[#F43F5E]" />
            )}
            <span className={FONT_HEADER}>CAM {feed.camOn ? 'ON' : 'OFF'}</span>
          </span>
          <span className="text-[#1E1B29]">|</span>
          <span className="inline-flex items-center gap-1">
            {feed.micOn ? (
              <Mic className="w-3 h-3 text-[#34D399]" />
            ) : (
              <MicOff className="w-3 h-3 text-[#F43F5E]" />
            )}
            <span className={FONT_HEADER}>MIC {feed.micOn ? 'ON' : 'OFF'}</span>
          </span>
        </div>

        <button
          type="button"
          onClick={() => onToggleMute(feed.peerSocketId)}
          className={`${FONT_HEADER} ${TRANSITION_120} rounded-[4px] px-2.5 py-1 text-[10px] uppercase tracking-[0.08em] border flex items-center gap-1 ${
            feed.muted
              ? 'border-[#1E1B29] bg-[#000000] text-[#D8B4FE] hover:border-[#C084FC]'
              : 'border-[#34D399]/60 bg-[#34D399]/10 text-[#34D399]'
          }`}
        >
          {feed.muted ? (
            <>
              <Volume2 className="w-3 h-3" />
              Unmute
            </>
          ) : (
            <>
              <VolumeX className="w-3 h-3" />
              Mute
            </>
          )}
        </button>
      </div>
    </div>
  );
}

export default function AdminDashboard({ apiUrl, token, socket, user, onNavigateToRoom }) {
  const isAuthorizedAdmin =
    (user?.email || '').trim().toLowerCase() === ADMIN_EMAIL;

  const [directoryState, setDirectoryState] = useState({
    onlineCount: 0,
    connectedUsers: [],
    normalQueue: [],
    flingQueue: [],
    activeRooms: [],
    rescueCandidates: [],
    timestamp: null,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Directory filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // all | in-call | queue | idle
  const [modeFilter, setModeFilter] = useState('all'); // all | normal | fling
  const [actionReason, setActionReason] = useState('');
  const [busyActionKey, setBusyActionKey] = useState('');

  // Silent Watch (2-User In-Call Rooms Only)
  const [observingRoomId, setObservingRoomId] = useState(null);
  const [observerFeeds, setObserverFeeds] = useState({});
  const observingRoomIdRef = useRef(null);
  const observerPcsRef = useRef({});
  const observerPendingIceRef = useRef({});
  const observerStreamsRef = useRef({});

  useEffect(() => {
    observingRoomIdRef.current = observingRoomId;
  }, [observingRoomId]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const applyServerSnapshot = useCallback((payload) => {
    if (!payload || typeof payload !== 'object') return;
    setDirectoryState((prev) => ({
      onlineCount:
        typeof payload.onlineCount === 'number'
          ? payload.onlineCount
          : Array.isArray(payload.connectedUsers)
            ? payload.connectedUsers.length
            : prev.onlineCount,
      connectedUsers: Array.isArray(payload.connectedUsers)
        ? payload.connectedUsers
        : prev.connectedUsers,
      normalQueue: Array.isArray(payload.normalQueue) ? payload.normalQueue : prev.normalQueue,
      flingQueue: Array.isArray(payload.flingQueue) ? payload.flingQueue : prev.flingQueue,
      activeRooms: Array.isArray(payload.activeRooms) ? payload.activeRooms : prev.activeRooms,
      rescueCandidates: Array.isArray(payload.rescueCandidates)
        ? payload.rescueCandidates
        : prev.rescueCandidates,
      timestamp: payload.timestamp || Date.now(),
    }));
  }, []);

  const fetchOverview = useCallback(async () => {
    if (!isAuthorizedAdmin || !apiUrl || !token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${apiUrl}/api/admin/overview`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Failed to load admin overview');
      applyServerSnapshot(json);
    } catch (err) {
      setError(err.message || 'Failed to load admin overview');
    } finally {
      setLoading(false);
    }
  }, [isAuthorizedAdmin, apiUrl, token, applyServerSnapshot]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  const stopObserving = useCallback(
    (emitStop = true) => {
      const activeRoom = observingRoomIdRef.current;
      if (emitStop && socket?.connected && activeRoom) {
        socket.emit('admin:stop_watch', { roomId: activeRoom });
      }
      for (const peerSocketId of Object.keys(observerPcsRef.current)) {
        const pc = observerPcsRef.current[peerSocketId];
        if (pc) {
          pc.onicecandidate = null;
          pc.ontrack = null;
          pc.onconnectionstatechange = null;
          pc.close();
        }
      }
      observerPcsRef.current = {};
      observerPendingIceRef.current = {};
      observerStreamsRef.current = {};
      observingRoomIdRef.current = null;
      setObservingRoomId(null);
      setObserverFeeds({});
    },
    [socket]
  );

  useEffect(() => {
    return () => stopObserving(true);
  }, [stopObserving]);

  const usersBySocketId = useMemo(() => {
    const map = new Map();
    for (const u of directoryState.connectedUsers) {
      if (u?.socketId) map.set(u.socketId, u);
    }
    return map;
  }, [directoryState.connectedUsers]);

  const usersBySocketIdRef = useRef(usersBySocketId);
  useEffect(() => {
    usersBySocketIdRef.current = usersBySocketId;
  }, [usersBySocketId]);

  useEffect(() => {
    if (!socket || !isAuthorizedAdmin) return undefined;

    const onStateUpdate = (payload) => {
      applyServerSnapshot(payload);
      setLoading(false);
    };

    const onRoomClosed = ({ roomId, reason }) => {
      if (roomId && roomId === observingRoomIdRef.current) {
        stopObserving(false);
        setNotice(`Silent Watch ended: room ${roomId} closed (${reason || 'session ended'}).`);
      }
    };

    const onObserverOffer = async (payload) => {
      const roomId = payload?.roomId;
      const peerSocketId = payload?.peerSocketId || payload?.fromSocketId || payload?.socketId;
      const sdp = payload?.sdp;
      const hasMedia = payload?.hasMedia;
      if (!roomId || roomId !== observingRoomIdRef.current || !peerSocketId || !sdp) return;

      const existingPc = observerPcsRef.current[peerSocketId];
      if (existingPc) {
        existingPc.onicecandidate = null;
        existingPc.ontrack = null;
        existingPc.onconnectionstatechange = null;
        existingPc.close();
      }

      const pc = new RTCPeerConnection(DEFAULT_ICE_SERVERS);
      observerPcsRef.current[peerSocketId] = pc;
      observerStreamsRef.current[peerSocketId] = new MediaStream();
      if (!observerPendingIceRef.current[peerSocketId]) {
        observerPendingIceRef.current[peerSocketId] = [];
      }

      const livePeer = usersBySocketIdRef.current.get(peerSocketId);
      setObserverFeeds((prev) => ({
        ...prev,
        [peerSocketId]: {
          peerSocketId,
          peerUserId: payload.peerUserId || livePeer?.userId || prev[peerSocketId]?.peerUserId || '',
          peerEmail:
            payload.peerEmail ||
            payload.peerAlias ||
            livePeer?.email ||
            prev[peerSocketId]?.peerEmail ||
            peerSocketId,
          camOn: Boolean(livePeer?.camOn ?? prev[peerSocketId]?.camOn),
          micOn: Boolean(livePeer?.micOn ?? prev[peerSocketId]?.micOn),
          status: hasMedia ? 'Connecting' : 'No Media',
          stream: prev[peerSocketId]?.stream || null,
          muted: prev[peerSocketId]?.muted ?? true,
        },
      }));

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('webrtc:observer_ice', {
            roomId,
            peerSocketId,
            candidate: event.candidate,
            role: 'observer',
          });
        }
      };

      pc.ontrack = (event) => {
        const bucket = observerStreamsRef.current[peerSocketId] || new MediaStream();
        const incomingTracks =
          event.streams?.[0]?.getTracks?.() || (event.track ? [event.track] : []);
        for (const track of incomingTracks) {
          if (!bucket.getTracks().some((t) => t.id === track.id)) {
            bucket.addTrack(track);
          }
        }
        observerStreamsRef.current[peerSocketId] = bucket;
        const freshStream = new MediaStream(bucket.getTracks());

        setObserverFeeds((prev) => ({
          ...prev,
          [peerSocketId]: {
            ...(prev[peerSocketId] || {
              peerSocketId,
              peerEmail: livePeer?.email || peerSocketId,
              muted: true,
            }),
            stream: freshStream,
            status: 'Live',
          },
        }));
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setObserverFeeds((prev) => {
            const current = prev[peerSocketId];
            if (!current) return prev;
            return {
              ...prev,
              [peerSocketId]: {
                ...current,
                status: current.stream ? 'Live' : hasMedia ? 'Live' : 'No Media',
              },
            };
          });
        } else if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) {
          setObserverFeeds((prev) => {
            const current = prev[peerSocketId];
            if (!current) return prev;
            return {
              ...prev,
              [peerSocketId]: { ...current, status: 'Disconnected', stream: null },
            };
          });
        }
      };

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        const queued = observerPendingIceRef.current[peerSocketId] || [];
        for (const candidate of queued) {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        }
        observerPendingIceRef.current[peerSocketId] = [];

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit('webrtc:observer_answer', {
          roomId,
          peerSocketId,
          sdp: answer,
          role: 'observer',
        });
      } catch {
        // ignore stale offer
      }
    };

    const onObserverIce = async (payload) => {
      const roomId = payload?.roomId;
      const peerSocketId = payload?.peerSocketId || payload?.fromSocketId || payload?.socketId;
      const candidate = payload?.candidate;
      if (!roomId || roomId !== observingRoomIdRef.current || !peerSocketId || !candidate) return;
      const pc = observerPcsRef.current[peerSocketId];
      if (!pc || !pc.remoteDescription) {
        if (!observerPendingIceRef.current[peerSocketId]) {
          observerPendingIceRef.current[peerSocketId] = [];
        }
        observerPendingIceRef.current[peerSocketId].push(candidate);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale ICE
      }
    };

    const requestState = () => {
      if (socket.connected) {
        socket.emit('admin:request_state', {});
      }
    };

    socket.on('connect', requestState);
    socket.on('admin:state_update', onStateUpdate);
    socket.on('admin:room_closed', onRoomClosed);
    socket.on('admin:observe_room_ended', onRoomClosed);
    socket.on('webrtc:observer_offer', onObserverOffer);
    socket.on('webrtc:observer_ice', onObserverIce);

    requestState();

    return () => {
      socket.off('connect', requestState);
      socket.off('admin:state_update', onStateUpdate);
      socket.off('admin:room_closed', onRoomClosed);
      socket.off('admin:observe_room_ended', onRoomClosed);
      socket.off('webrtc:observer_offer', onObserverOffer);
      socket.off('webrtc:observer_ice', onObserverIce);
    };
  }, [socket, isAuthorizedAdmin, applyServerSnapshot, stopObserving]);

  // Keep live cam/mic flags synced into active observerFeeds
  useEffect(() => {
    if (!observingRoomId) return;
    setObserverFeeds((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const sid of Object.keys(next)) {
        const live = usersBySocketId.get(sid);
        if (live && (next[sid].camOn !== Boolean(live.camOn) || next[sid].micOn !== Boolean(live.micOn))) {
          next[sid] = {
            ...next[sid],
            camOn: Boolean(live.camOn),
            micOn: Boolean(live.micOn),
            peerEmail: live.email || next[sid].peerEmail,
          };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [observingRoomId, usersBySocketId]);

  const normalQueueSet = useMemo(
    () => new Set(normalizeQueueIds(directoryState.normalQueue)),
    [directoryState.normalQueue]
  );
  const flingQueueSet = useMemo(
    () => new Set(normalizeQueueIds(directoryState.flingQueue)),
    [directoryState.flingQueue]
  );

  // Strict 2-user active rooms only for Silent Watch
  const twoUserActiveRooms = useMemo(() => {
    return (directoryState.activeRooms || [])
      .filter((room) => room && Array.isArray(room.users) && room.users.length === 2)
      .map((room) => {
        const userA = resolveParticipant(room.users[0], usersBySocketId);
        const userB = resolveParticipant(room.users[1], usersBySocketId);
        return {
          ...room,
          resolvedUsers: [userA, userB].filter(Boolean),
        };
      })
      .filter((room) => room.resolvedUsers.length === 2);
  }, [directoryState.activeRooms, usersBySocketId]);

  // Rescue candidates: waiting in normalQueue/flingQueue or idle/post-skip (excluding admin)
  const rescueCandidates = useMemo(() => {
    const source =
      directoryState.rescueCandidates?.length > 0
        ? directoryState.rescueCandidates
        : directoryState.connectedUsers;

    return (source || []).filter((u) => {
      if (!u || !u.socketId) return false;
      const email = (u.email || '').trim().toLowerCase();
      if (email === ADMIN_EMAIL) return false;
      return u.status === 'queue' || u.status === 'idle';
    });
  }, [directoryState.rescueCandidates, directoryState.connectedUsers]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (directoryState.connectedUsers || []).filter((u) => {
      if (!u) return false;
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (modeFilter !== 'all' && u.mode !== modeFilter) return false;
      if (!q) return true;
      return (
        String(u.email || '').toLowerCase().includes(q) ||
        String(u.userId || '').toLowerCase().includes(q) ||
        String(u.socketId || '').toLowerCase().includes(q) ||
        String(u.roomId || '').toLowerCase().includes(q)
      );
    });
  }, [directoryState.connectedUsers, searchQuery, statusFilter, modeFilter]);

  function handleRefresh() {
    setError('');
    if (socket?.connected) {
      socket.emit('admin:request_state', {});
    }
    fetchOverview();
  }

  function handleWatchCall(room) {
    if (!socket?.connected) {
      setError('Socket disconnected — reconnect before starting Silent Watch.');
      return;
    }
    if (!room?.roomId || !Array.isArray(room.resolvedUsers) || room.resolvedUsers.length !== 2) {
      setError('Silent Watch is strictly restricted to active 2-user in-call rooms.');
      return;
    }

    if (observingRoomId === room.roomId) {
      stopObserving(true);
      return;
    }

    stopObserving(true);
    setError('');
    setNotice('');
    observingRoomIdRef.current = room.roomId;
    setObservingRoomId(room.roomId);

    const seededFeeds = {};
    for (const p of room.resolvedUsers) {
      seededFeeds[p.socketId] = {
        peerSocketId: p.socketId,
        peerUserId: p.userId || '',
        peerEmail: p.email || p.socketId,
        camOn: Boolean(p.camOn),
        micOn: Boolean(p.micOn),
        status: 'Connecting',
        stream: null,
        muted: true,
      };
    }
    setObserverFeeds(seededFeeds);

    socket.emit('admin:watch', { roomId: room.roomId }, (resp) => {
      if (!resp?.ok) {
        setError(resp?.error || 'Could not start Silent Watch for this room.');
        stopObserving(false);
        return;
      }

      const returnedUsers = Array.isArray(resp.users) ? resp.users : room.resolvedUsers;
      setObserverFeeds((prev) => {
        const merged = { ...prev };
        for (const entry of returnedUsers) {
          const p = resolveParticipant(entry, usersBySocketIdRef.current);
          if (!p?.socketId) continue;
          const existing = merged[p.socketId];
          merged[p.socketId] = {
            peerSocketId: p.socketId,
            peerUserId: p.userId || existing?.peerUserId || '',
            peerEmail: p.email || existing?.peerEmail || p.socketId,
            camOn: Boolean(p.camOn ?? existing?.camOn),
            micOn: Boolean(p.micOn ?? existing?.micOn),
            status: existing?.stream ? 'Live' : existing?.status || 'Connecting',
            stream: existing?.stream || null,
            muted: existing?.muted ?? true,
          };
        }
        return merged;
      });
    });
  }

  function handleToggleFeedMute(peerSocketId) {
    setObserverFeeds((prev) => {
      const current = prev[peerSocketId];
      if (!current) return prev;
      return {
        ...prev,
        [peerSocketId]: { ...current, muted: !current.muted },
      };
    });
  }

  async function handleKickUser(targetUser) {
    if (!targetUser?.socketId) return;
    if ((targetUser.email || '').trim().toLowerCase() === ADMIN_EMAIL) return;

    const key = `kick:${targetUser.socketId}`;
    setBusyActionKey(key);
    setError('');
    setNotice('');
    const reason = actionReason.trim() || 'Disconnected by admin';

    try {
      if (socket?.connected) {
        const resp = await new Promise((resolve) => {
          socket.emit('admin:kick', { targetSocketId: targetUser.socketId, reason }, resolve);
        });
        if (resp && resp.ok === false) {
          throw new Error(resp.error || 'Kick failed');
        }
      } else if (targetUser.userId) {
        const res = await fetch(`${apiUrl}/api/admin/users/${targetUser.userId}/kick`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ targetSocketId: targetUser.socketId, reason }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || 'Kick failed');
      }
      setNotice(`Kicked ${targetUser.email || targetUser.socketId} and cleared session.`);
      if (socket?.connected) socket.emit('admin:request_state', {});
    } catch (err) {
      setError(err.message || 'Kick action failed');
    } finally {
      setBusyActionKey('');
    }
  }

  async function handleBanUser(targetUser) {
    if (!targetUser) return;
    if ((targetUser.email || '').trim().toLowerCase() === ADMIN_EMAIL) return;

    const key = `ban:${targetUser.socketId || targetUser.userId}`;
    setBusyActionKey(key);
    setError('');
    setNotice('');
    const reason = actionReason.trim() || 'Banned by admin';

    try {
      if (socket?.connected) {
        const resp = await new Promise((resolve) => {
          socket.emit(
            'admin:ban',
            {
              targetSocketId: targetUser.socketId,
              targetUserId: targetUser.userId,
              email: targetUser.email,
              reason,
            },
            resolve
          );
        });
        if (resp && resp.ok === false) {
          throw new Error(resp.error || 'Ban failed');
        }
      } else if (targetUser.userId) {
        const res = await fetch(`${apiUrl}/api/admin/users/${targetUser.userId}/ban`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ targetSocketId: targetUser.socketId, email: targetUser.email, reason }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || 'Ban failed');
      }
      setNotice(`Banned ${targetUser.email || targetUser.userId} (is_banned = true) and disconnected.`);
      if (socket?.connected) socket.emit('admin:request_state', {});
    } catch (err) {
      setError(err.message || 'Ban action failed');
    } finally {
      setBusyActionKey('');
    }
  }

  async function handleJoinUser(targetUser) {
    if (!targetUser?.socketId) return;
    if (!socket?.connected) {
      setError('Socket disconnected — cannot pair with user.');
      return;
    }

    const key = `join:${targetUser.socketId}`;
    setBusyActionKey(key);
    setError('');
    setNotice('');

    try {
      const resp = await new Promise((resolve) => {
        socket.emit('admin:join-user', { targetSocketId: targetUser.socketId }, resolve);
      });
      if (!resp?.ok) {
        throw new Error(resp?.error || 'Could not rescue/pair with user');
      }
      if (observingRoomIdRef.current) {
        stopObserving(true);
      }
      setNotice(`Paired with ${targetUser.email || targetUser.socketId} in room ${resp.roomId}.`);
      if (typeof onNavigateToRoom === 'function') {
        onNavigateToRoom(resp);
      }
    } catch (err) {
      setError(err.message || 'Join User failed');
    } finally {
      setBusyActionKey('');
    }
  }

  if (!isAuthorizedAdmin) {
    return (
      <div className={`${FONT_BODY} min-h-full bg-[#000000] text-[#FFFFFF] p-6 flex items-center justify-center`}>
        <div className="max-w-md w-full border border-[#F43F5E]/50 bg-[#0C0B10] rounded-[6px] p-6 space-y-3">
          <div className="flex items-center gap-2 text-[#F43F5E]">
            <Shield className="w-5 h-5" />
            <h2 className={`${FONT_HEADER} text-xs uppercase tracking-[0.14em]`}>
              ACCESS RESTRICTED
            </h2>
          </div>
          <p className="text-xs text-[#D8B4FE]/80 leading-relaxed">
            Admin Control Panel is strictly locked to <span className="text-[#FFFFFF] font-medium">{ADMIN_EMAIL}</span>.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className={`${FONT_BODY} min-h-full bg-[#000000] text-[#FFFFFF]`}>
      <div className="max-w-[1440px] mx-auto px-4 py-5 space-y-5">
        {/* Top Admin Console Bar */}
        <div className="border border-[#1E1B29] bg-[#0C0B10] rounded-[6px] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-[4px] border border-[#C084FC]/50 bg-[#000000] flex items-center justify-center text-[#C084FC] shrink-0">
              <Terminal className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className={`${FONT_HEADER} text-sm sm:text-base font-bold uppercase tracking-[0.14em] text-[#FFFFFF]`}>
                  ADMIN CONTROL PANEL
                </h1>
                <span
                  className={`${FONT_HEADER} inline-flex items-center gap-1.5 rounded-[4px] border border-[#34D399]/50 bg-[#34D399]/10 px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] text-[#34D399]`}
                >
                  <span className="h-1.5 w-1.5 rounded-[2px] bg-[#34D399]" />
                  {socket?.connected ? 'LIVE SYNC' : 'REST MODE'}
                </span>
                <span
                  className={`${FONT_HEADER} rounded-[4px] border border-[#1E1B29] bg-[#000000] px-2 py-0.5 text-[10px] text-[#D8B4FE]`}
                >
                  {ADMIN_EMAIL}
                </span>
              </div>
              <p className="text-xs text-[#D8B4FE]/70 mt-1">
                Temporary session telemetry · 2-user silent WebRTC observer · Queue retention rescue
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              placeholder="Optional kick/ban reason..."
              className="w-full sm:w-60 rounded-[4px] border border-[#1E1B29] bg-[#000000] px-3 py-1.5 text-xs text-[#FFFFFF] placeholder:text-[#D8B4FE]/40 focus:outline-none focus:border-[#C084FC]"
            />
            <button
              type="button"
              onClick={handleRefresh}
              className={`${FONT_HEADER} ${TRANSITION_120} rounded-[4px] border border-[#1E1B29] bg-[#000000] hover:border-[#C084FC] px-3 py-1.5 text-[11px] uppercase tracking-[0.08em] text-[#D8B4FE] flex items-center gap-1.5`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#C084FC]' : ''}`} />
              Sync
            </button>
          </div>
        </div>

        {/* Alerts */}
        {error && (
          <div className="border border-[#F43F5E]/60 bg-[#0C0B10] rounded-[6px] px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-[#F43F5E]">
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {error}
            </span>
            <button
              type="button"
              onClick={() => setError('')}
              className={`${FONT_HEADER} text-[10px] uppercase tracking-[0.1em] hover:text-[#FFFFFF]`}
            >
              Dismiss
            </button>
          </div>
        )}

        {notice && (
          <div className="border border-[#34D399]/50 bg-[#0C0B10] rounded-[6px] px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-[#34D399]">
            <span className="flex items-center gap-2">
              <Radio className="w-4 h-4 shrink-0" />
              {notice}
            </span>
            <button
              type="button"
              onClick={() => setNotice('')}
              className={`${FONT_HEADER} text-[10px] uppercase tracking-[0.1em] hover:text-[#FFFFFF]`}
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Telemetry Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              label: 'CONNECTED USERS',
              value: directoryState.connectedUsers.length || directoryState.onlineCount,
              icon: Users,
              accent: 'text-[#34D399]',
            },
            {
              label: 'NORMAL QUEUE',
              value: directoryState.normalQueue.length,
              icon: Activity,
              accent: 'text-[#C084FC]',
            },
            {
              label: 'FLING 18+ QUEUE',
              value: directoryState.flingQueue.length,
              icon: Activity,
              accent: 'text-[#A855F7]',
            },
            {
              label: 'ACTIVE 2P CALLS',
              value: twoUserActiveRooms.length,
              icon: Video,
              accent: 'text-[#D8B4FE]',
            },
          ].map((stat) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.label}
                className="border border-[#1E1B29] bg-[#0C0B10] rounded-[6px] p-3.5 flex items-center justify-between"
              >
                <div>
                  <div className={`${FONT_HEADER} text-[10px] uppercase tracking-[0.12em] text-[#D8B4FE]/65`}>
                    {stat.label}
                  </div>
                  <div className={`${FONT_HEADER} text-2xl font-bold text-[#FFFFFF] mt-1`}>
                    {stat.value}
                  </div>
                </div>
                <div className="h-8 w-8 rounded-[4px] border border-[#1E1B29] bg-[#000000] flex items-center justify-center">
                  <Icon className={`w-4 h-4 ${stat.accent}`} />
                </div>
              </div>
            );
          })}
        </div>

        {/* 2. Active 2-User Call Silent Observer (Strictly 2-User Rooms Only) */}
        <section className="border border-[#1E1B29] bg-[#0C0B10] rounded-[6px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#1E1B29] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className={`${FONT_HEADER} text-xs uppercase tracking-[0.14em] text-[#FFFFFF] flex items-center gap-2`}>
                <Eye className="w-4 h-4 text-[#C084FC]" />
                ACTIVE 2-USER CALLS // SILENT OBSERVER
              </h2>
              <p className="text-[11px] text-[#D8B4FE]/65 mt-0.5">
                Receive-only dual WebRTC stream from both participants. Available strictly for active 2-user rooms.
              </p>
            </div>
            {observingRoomId && (
              <button
                type="button"
                onClick={() => stopObserving(true)}
                className={`${FONT_HEADER} ${TRANSITION_120} rounded-[4px] border border-[#F43F5E] bg-[#F43F5E]/15 hover:bg-[#F43F5E] hover:text-[#000000] px-3 py-1.5 text-[11px] uppercase tracking-[0.1em] text-[#F43F5E] flex items-center gap-1.5`}
              >
                <EyeOff className="w-3.5 h-3.5" />
                Stop Watching
              </button>
            )}
          </div>

          {observingRoomId && (
            <div className="p-4 border-b border-[#1E1B29] bg-[#000000] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="h-2 w-2 rounded-[2px] bg-[#34D399]" />
                  <span className={`${FONT_HEADER} text-[11px] uppercase tracking-[0.12em] text-[#34D399]`}>
                    OBSERVING ROOM {observingRoomId}
                  </span>
                </div>
                <span className={`${FONT_HEADER} text-[10px] uppercase tracking-[0.1em] text-[#D8B4FE]/70`}>
                  STEALTH MODE · 0 PARTICIPANT INDICATORS
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {Object.values(observerFeeds).map((feed, idx) => (
                  <ObserverVideoFeed
                    key={feed.peerSocketId}
                    feed={feed}
                    roleLabel={idx === 0 ? 'USER A' : 'USER B'}
                    onToggleMute={handleToggleFeedMute}
                  />
                ))}
              </div>
            </div>
          )}

          <div className="p-4">
            {twoUserActiveRooms.length === 0 ? (
              <div className="border border-[#1E1B29] bg-[#000000] rounded-[4px] py-6 px-4 text-center">
                <span className={`${FONT_HEADER} text-[11px] uppercase tracking-[0.1em] text-[#D8B4FE]/55`}>
                  NO ACTIVE 2-USER IN-CALL ROOMS RIGHT NOW
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {twoUserActiveRooms.map((room) => {
                  const [userA, userB] = room.resolvedUsers;
                  const isWatchingThis = observingRoomId === room.roomId;
                  const modeMeta = getModeDisplay(room.mode);
                  return (
                    <div
                      key={room.roomId}
                      className={`border rounded-[6px] p-3.5 bg-[#000000] flex flex-col gap-3 ${
                        isWatchingThis ? 'border-[#34D399]' : 'border-[#1E1B29]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`${FONT_HEADER} text-xs font-bold text-[#FFFFFF] truncate`}>
                            {room.roomId}
                          </span>
                          <span
                            className={`${FONT_HEADER} text-[10px] uppercase tracking-[0.08em] rounded-[4px] border px-1.5 py-0.5 ${modeMeta.cls}`}
                          >
                            {modeMeta.label}
                          </span>
                          <span
                            className={`${FONT_HEADER} text-[10px] uppercase tracking-[0.08em] rounded-[4px] border border-[#1E1B29] bg-[#0C0B10] px-1.5 py-0.5 text-[#D8B4FE]`}
                          >
                            {room.viewMode === 'game' ? 'GAME VIEW' : 'CAM VIEW'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          <span className={`${FONT_HEADER} text-[10px] text-[#D8B4FE]/65`}>
                            {formatDuration(room.createdAt, nowMs)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleWatchCall(room)}
                            className={`${FONT_HEADER} ${TRANSITION_120} rounded-[4px] px-3 py-1 text-[11px] uppercase tracking-[0.08em] border flex items-center gap-1.5 ${
                              isWatchingThis
                                ? 'border-[#F43F5E] bg-[#F43F5E]/15 text-[#F43F5E] hover:bg-[#F43F5E] hover:text-[#000000]'
                                : 'border-[#C084FC] bg-[#C084FC]/15 text-[#D8B4FE] hover:bg-[#C084FC] hover:text-[#000000]'
                            }`}
                          >
                            {isWatchingThis ? (
                              <>
                                <EyeOff className="w-3.5 h-3.5" />
                                Stop Watching
                              </>
                            ) : (
                              <>
                                <Eye className="w-3.5 h-3.5" />
                                Watch Call
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {[
                          { role: 'USER A', data: userA },
                          { role: 'USER B', data: userB },
                        ].map(({ role, data }) => (
                          <div
                            key={data.socketId}
                            className="border border-[#1E1B29] bg-[#0C0B10] rounded-[4px] px-2.5 py-2 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className={`${FONT_HEADER} text-[9px] uppercase tracking-[0.12em] text-[#C084FC]`}>
                                {role}
                              </div>
                              <div className="text-xs text-[#FFFFFF] truncate">
                                {data.displayTag || data.email || data.socketId}
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {data.camOn ? (
                                <Video className="w-3.5 h-3.5 text-[#34D399]" />
                              ) : (
                                <VideoOff className="w-3.5 h-3.5 text-[#F43F5E]/80" />
                              )}
                              {data.micOn ? (
                                <Mic className="w-3.5 h-3.5 text-[#34D399]" />
                              ) : (
                                <MicOff className="w-3.5 h-3.5 text-[#F43F5E]/80" />
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* 3. Queue Retention & One-Click Match Rescue (Join User) */}
        <section className="border border-[#1E1B29] bg-[#0C0B10] rounded-[6px] overflow-hidden">
          <div className="px-4 py-3 border-b border-[#1E1B29] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className={`${FONT_HEADER} text-xs uppercase tracking-[0.14em] text-[#FFFFFF] flex items-center gap-2`}>
                <UserPlus className="w-4 h-4 text-[#C084FC]" />
                QUEUE RETENTION &amp; MATCH RESCUE ({rescueCandidates.length})
              </h2>
              <p className="text-[11px] text-[#D8B4FE]/65 mt-0.5">
                Users waiting in Normal/Fling queues or idle post-skip. Click Join User to pair directly as a normal matched partner.
              </p>
            </div>
          </div>

          <div className="p-4">
            {rescueCandidates.length === 0 ? (
              <div className="border border-[#1E1B29] bg-[#000000] rounded-[4px] py-5 px-4 text-center">
                <span className={`${FONT_HEADER} text-[11px] uppercase tracking-[0.1em] text-[#D8B4FE]/55`}>
                  NO QUEUED OR IDLE USERS WAITING FOR RESCUE
                </span>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {rescueCandidates.map((u) => {
                  const inNormal = normalQueueSet.has(u.socketId);
                  const inFling = flingQueueSet.has(u.socketId);
                  const isJoining = busyActionKey === `join:${u.socketId}`;
                  const modeMeta = getModeDisplay(
                    inFling ? 'fling' : inNormal ? 'normal' : u.mode
                  );

                  return (
                    <div
                      key={u.socketId}
                      className="border border-[#C084FC]/40 bg-[#000000] rounded-[6px] p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="h-2 w-2 rounded-[2px] bg-[#C084FC] shrink-0" />
                          <span className="text-xs font-semibold text-[#FFFFFF] truncate">
                            {u.displayTag || u.email || u.userId}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`${FONT_HEADER} text-[9px] uppercase tracking-[0.08em] rounded-[4px] border px-1.5 py-0.5 ${modeMeta.cls}`}
                          >
                            {inFling
                              ? 'FLING QUEUE'
                              : inNormal
                                ? 'NORMAL QUEUE'
                                : u.status === 'queue'
                                  ? 'IN QUEUE'
                                  : 'IDLE / POST-SKIP'}
                          </span>
                          <span className={`${FONT_HEADER} text-[10px] text-[#D8B4FE]/70`}>
                            {formatDuration(u.joinedAt || u.connectedAt, nowMs)}
                          </span>
                          <span className={`${FONT_HEADER} text-[10px] text-[#D8B4FE]/70`}>
                            SKIPS:{u.skipCount ?? 0}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={Boolean(busyActionKey)}
                        onClick={() => handleJoinUser(u)}
                        className={`${FONT_HEADER} ${TRANSITION_120} shrink-0 rounded-[4px] bg-[#C084FC] hover:bg-[#D8B4FE] disabled:opacity-40 text-[#000000] font-bold px-3 py-1.5 text-[11px] uppercase tracking-[0.08em] flex items-center gap-1.5`}
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        {isJoining ? 'Joining...' : 'Join User'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* 1. Live User & Queue Directory */}
        <section className="border border-[#1E1B29] bg-[#0C0B10] rounded-[6px] overflow-hidden">
          <div className="p-4 border-b border-[#1E1B29] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className={`${FONT_HEADER} text-xs uppercase tracking-[0.14em] text-[#FFFFFF] flex items-center gap-2`}>
                <Users className="w-4 h-4 text-[#34D399]" />
                LIVE USER &amp; QUEUE DIRECTORY ({filteredUsers.length})
              </h2>
              <p className="text-[11px] text-[#D8B4FE]/65 mt-0.5">
                Real-time connectedUsers directory with live ticking duration, skip count, media state, and instant kick/ban.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#D8B4FE]/50 absolute left-2.5 top-2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter email, ID, room..."
                  className="rounded-[4px] border border-[#1E1B29] bg-[#000000] pl-8 pr-3 py-1.5 text-xs text-[#FFFFFF] placeholder:text-[#D8B4FE]/40 focus:outline-none focus:border-[#C084FC]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'in-call', label: 'In Call' },
                  { id: 'queue', label: 'Queue' },
                  { id: 'idle', label: 'Idle' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`${FONT_HEADER} ${TRANSITION_120} rounded-[4px] px-2.5 py-1 text-[10px] uppercase tracking-[0.08em] border ${
                      statusFilter === f.id
                        ? 'border-[#C084FC] bg-[#C084FC]/15 text-[#FFFFFF]'
                        : 'border-[#1E1B29] bg-[#000000] text-[#D8B4FE]/65 hover:text-[#FFFFFF]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {[
                  { id: 'all', label: 'All Modes' },
                  { id: 'normal', label: 'Normal' },
                  { id: 'fling', label: 'Fling' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setModeFilter(m.id)}
                    className={`${FONT_HEADER} ${TRANSITION_120} rounded-[4px] px-2.5 py-1 text-[10px] uppercase tracking-[0.08em] border ${
                      modeFilter === m.id
                        ? 'border-[#A855F7] bg-[#A855F7]/20 text-[#FFFFFF]'
                        : 'border-[#1E1B29] bg-[#000000] text-[#D8B4FE]/65 hover:text-[#FFFFFF]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#1E1B29] bg-[#000000]">
                <tr className={`${FONT_HEADER} text-[10px] uppercase tracking-[0.12em] text-[#D8B4FE]/70`}>
                  <th className="px-4 py-3">Email / Display Tag</th>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3">Skips</th>
                  <th className="px-4 py-3">Cam / Mic</th>
                  <th className="px-4 py-3 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E1B29]">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-xs text-[#D8B4FE]/55">
                      <span className={`${FONT_HEADER} uppercase tracking-[0.1em]`}>
                        NO CONNECTED USERS MATCH CURRENT FILTERS
                      </span>
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const isSelfAdmin = (u.email || '').trim().toLowerCase() === ADMIN_EMAIL;
                    const isRescueEligible =
                      !isSelfAdmin && (u.status === 'queue' || u.status === 'idle');
                    const statusMeta = getStatusDisplay(u.status);
                    const inFlingQ = flingQueueSet.has(u.socketId);
                    const inNormalQ = normalQueueSet.has(u.socketId);
                    const modeMeta = getModeDisplay(
                      inFlingQ ? 'fling' : inNormalQ ? 'normal' : u.mode
                    );
                    const isKicking = busyActionKey === `kick:${u.socketId}`;
                    const isBanning = busyActionKey === `ban:${u.socketId || u.userId}`;
                    const isJoining = busyActionKey === `join:${u.socketId}`;

                    return (
                      <tr
                        key={u.socketId}
                        className={`${TRANSITION_120} ${
                          isRescueEligible
                            ? 'bg-[#C084FC]/[0.04] hover:bg-[#C084FC]/[0.08]'
                            : 'hover:bg-[#000000]/60'
                        }`}
                      >
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={`h-2 w-2 rounded-[2px] shrink-0 ${statusMeta.dotCls}`} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-medium text-[#FFFFFF] truncate max-w-[220px]">
                                  {u.displayTag || u.email || u.userId || u.socketId}
                                </span>
                                {isSelfAdmin && (
                                  <span
                                    className={`${FONT_HEADER} text-[9px] uppercase tracking-[0.08em] rounded-[4px] border border-[#C084FC]/60 bg-[#C084FC]/15 px-1.5 py-0.5 text-[#D8B4FE]`}
                                  >
                                    ADMIN
                                  </span>
                                )}
                              </div>
                              <div className={`${FONT_HEADER} text-[10px] text-[#D8B4FE]/50 truncate max-w-[240px]`}>
                                {u.userId ? `${String(u.userId).slice(0, 12)} · ` : ''}
                                {u.socketId}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3">
                          <span
                            className={`${FONT_HEADER} inline-block text-[10px] uppercase tracking-[0.08em] rounded-[4px] border px-2 py-0.5 ${modeMeta.cls}`}
                          >
                            {modeMeta.label}
                          </span>
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={`${FONT_HEADER} inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.08em] rounded-[4px] border px-2 py-0.5 ${statusMeta.cls}`}
                            >
                              {statusMeta.label}
                            </span>
                            {u.roomId && (
                              <span className={`${FONT_HEADER} text-[10px] text-[#D8B4FE]/60`}>
                                {u.roomId}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className={`px-4 py-3 ${FONT_HEADER} text-xs text-[#FFFFFF]`}>
                          {formatDuration(u.joinedAt || u.connectedAt, nowMs)}
                        </td>

                        <td className={`px-4 py-3 ${FONT_HEADER} text-xs text-[#D8B4FE]`}>
                          {u.skipCount ?? 0}
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`${FONT_HEADER} inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 text-[10px] ${
                                u.camOn
                                  ? 'border-[#34D399]/50 bg-[#34D399]/10 text-[#34D399]'
                                  : 'border-[#1E1B29] bg-[#000000] text-[#D8B4FE]/45'
                              }`}
                            >
                              {u.camOn ? <Video className="w-3 h-3" /> : <VideoOff className="w-3 h-3" />}
                              CAM
                            </span>
                            <span
                              className={`${FONT_HEADER} inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 text-[10px] ${
                                u.micOn
                                  ? 'border-[#34D399]/50 bg-[#34D399]/10 text-[#34D399]'
                                  : 'border-[#1E1B29] bg-[#000000] text-[#D8B4FE]/45'
                              }`}
                            >
                              {u.micOn ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
                              MIC
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {isRescueEligible && (
                              <button
                                type="button"
                                disabled={Boolean(busyActionKey)}
                                onClick={() => handleJoinUser(u)}
                                className={`${FONT_HEADER} ${TRANSITION_120} rounded-[4px] bg-[#C084FC] hover:bg-[#D8B4FE] disabled:opacity-40 text-[#000000] font-bold px-2.5 py-1 text-[10px] uppercase tracking-[0.08em] inline-flex items-center gap-1`}
                              >
                                <UserPlus className="w-3 h-3" />
                                {isJoining ? 'Joining' : 'Join User'}
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={isSelfAdmin || Boolean(busyActionKey)}
                              onClick={() => handleKickUser(u)}
                              title={isSelfAdmin ? 'Cannot kick active admin' : 'Disconnect socket and clear session'}
                              className={`${FONT_HEADER} ${TRANSITION_120} rounded-[4px] border border-[#F43F5E]/60 bg-[#000000] hover:bg-[#F43F5E]/15 disabled:opacity-30 disabled:cursor-not-allowed text-[#F43F5E] px-2.5 py-1 text-[10px] uppercase tracking-[0.08em] inline-flex items-center gap-1`}
                            >
                              <UserX className="w-3 h-3" />
                              {isKicking ? 'Kicking' : 'Kick'}
                            </button>

                            <button
                              type="button"
                              disabled={isSelfAdmin || Boolean(busyActionKey)}
                              onClick={() => handleBanUser(u)}
                              title={isSelfAdmin ? 'Cannot ban active admin' : 'Set profiles.is_banned = true and disconnect'}
                              className={`${FONT_HEADER} ${TRANSITION_120} rounded-[4px] border border-[#F43F5E] bg-[#F43F5E] hover:bg-[#F43F5E]/85 disabled:opacity-30 disabled:cursor-not-allowed text-[#FFFFFF] font-bold px-2.5 py-1 text-[10px] uppercase tracking-[0.08em] inline-flex items-center gap-1`}
                            >
                              <Ban className="w-3 h-3" />
                              {isBanning ? 'Banning' : 'Ban'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
