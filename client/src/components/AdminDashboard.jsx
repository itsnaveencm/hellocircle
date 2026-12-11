import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Shield,
  RefreshCw,
  CheckCircle,
  XCircle,
  Ban,
  AlertTriangle,
  Users,
  Activity,
  Search,
  MessageSquare,
  StopCircle,
  Eye,
  EyeOff,
  Video,
  VideoOff,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  HeartHandshake,
  Radio,
  Flag,
  Megaphone,
  Send,
  Download,
  Clock,
  Globe,
  PlugZap,
  X,
} from 'lucide-react';
import { DEFAULT_ICE_SERVERS } from '../hooks/useSocket';

function formatDuration(isoTimestamp, nowMs) {
  if (!isoTimestamp) return '00:00';
  const start = new Date(isoTimestamp).getTime();
  if (!Number.isFinite(start)) return '00:00';
  const totalSec = Math.max(0, Math.floor((nowMs - start) / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

const ROSTER_STATUS_META = {
  lobby: {
    label: 'In Lobby',
    cls: 'bg-slate-800/90 border-white/15 text-slate-200',
  },
  searching: {
    label: 'Searching Queue',
    cls: 'bg-amber-500/20 border-amber-400/40 text-amber-200',
  },
  'in-room': {
    label: 'In Room',
    cls: 'bg-teal-500/20 border-teal-400/40 text-teal-200',
  },
};

function SilentWatchModal({
  watch,
  onClose,
  onToggleMute,
  onModerationAction,
  actionBusy,
}) {
  const videoRef = useRef(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = watch?.stream || null;
    }
  }, [watch?.stream]);

  if (!watch) return null;

  const session = watch.snapshot?.session || watch.session || {};
  const profile = watch.snapshot?.profile || {};
  const clientState = session.clientState || {};
  const recentMessages = watch.snapshot?.recentMessages || [];
  const reports = watch.snapshot?.reports || [];
  const aiLogs = watch.snapshot?.aiLogs || [];
  const statusMeta = ROSTER_STATUS_META[session.status] || ROSTER_STATUS_META.lobby;
  const isProtected = Boolean(session.isProtectedAdmin || profile.role === 'admin');
  const activeGame = watch.snapshot?.activeGame || clientState.activeGame || null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4">
      <div className="w-full max-w-5xl glass-panel-strong border border-white/15 shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-white/10 bg-[#0B0E14]/80 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-full bg-teal-500/20 border border-cyan-400/40 flex items-center justify-center text-cyan-300 shrink-0">
              <Eye className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-white truncate">
                  Silent Watch · {session.name || profile.alias || 'User'}
                </h3>
                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusMeta.cls}`}>
                  {statusMeta.label}
                </span>
                <span className="rounded-full bg-white/5 border border-white/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-200">
                  {session.authProvider === 'telegram' ? 'Telegram' : 'Web'}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    session.isPublicCamOn
                      ? 'bg-teal-500/20 border-teal-400/40 text-teal-200'
                      : 'bg-slate-500/20 border-slate-400/30 text-slate-300'
                  }`}
                >
                  Public Cam: {session.isPublicCamOn ? 'On' : 'Off'}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    session.hasHardwareStream
                      ? 'bg-cyan-500/20 border-cyan-400/40 text-cyan-200'
                      : 'bg-amber-500/15 border-amber-400/30 text-amber-200'
                  }`}
                >
                  {session.hasHardwareStream
                    ? 'Hardware Cam Live'
                    : session.permissionDenied
                    ? 'Cam Denied'
                    : 'No Hardware Cam'}
                </span>
                {isProtected && (
                  <span className="rounded-full bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                    Protected Owner
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                {session.userId} · {session.email} · Stealth receive-only (0 client indicators)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="glass-pill hover:bg-white/10 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-200 flex items-center gap-1.5"
          >
            <X className="w-4 h-4" />
            Close Monitor
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 grid lg:grid-cols-12 gap-5">
          {/* Left: Live Video / Metadata Fallback + Direct Moderation */}
          <div className="lg:col-span-6 space-y-4">
            <div className="rounded-2xl border border-white/10 bg-[#0B0E14] overflow-hidden">
              <div className="px-3.5 py-2 border-b border-white/10 flex items-center justify-between text-[11px]">
                <span className="font-semibold text-cyan-300 flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 animate-pulse" />
                  {watch.streamStatus || 'Connecting...'}
                </span>
                <button
                  type="button"
                  onClick={onToggleMute}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold border flex items-center gap-1 transition ${
                    watch.muted
                      ? 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/10'
                      : 'bg-teal-500/20 border-teal-400/45 text-teal-200'
                  }`}
                >
                  {watch.muted ? (
                    <>
                      <Volume2 className="w-3.5 h-3.5" />
                      Unmute Audio
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-3.5 h-3.5" />
                      Mute Audio
                    </>
                  )}
                </button>
              </div>

              <div className="relative aspect-video bg-[#07090E] flex items-center justify-center">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted={watch.muted}
                  className="w-full h-full object-cover"
                />
                {!watch.stream && (
                  <div className="absolute inset-0 p-5 flex flex-col items-center justify-center text-center space-y-2">
                    <VideoOff className="w-7 h-7 text-slate-500" />
                    <div className="text-xs font-semibold text-slate-200">
                      {session.hasHardwareStream || session.cameraEnabled
                        ? 'Establishing silent WebRTC feed...'
                        : 'No Hardware Camera — Streaming Live Telemetry'}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Page: <span className="text-cyan-300">{clientState.page || session.status}</span>
                      {session.roomId ? ` · Room ${session.roomId}` : ''}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Direct Moderation Controls inside Monitor */}
            <div className="glass-panel p-4 space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Direct Safety Moderation
              </div>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional warning / disconnect / suspension reason..."
                className="w-full rounded-xl bg-[#0B0E14]/90 border border-white/10 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() => onModerationAction(session.userId, 'warn', note)}
                  className="rounded-xl bg-amber-500/20 border border-amber-400/40 hover:bg-amber-500/30 disabled:opacity-40 px-3 py-2 text-xs font-semibold text-amber-200 flex items-center gap-1.5"
                >
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Send Warning
                </button>
                <button
                  type="button"
                  disabled={actionBusy || isProtected}
                  title={isProtected ? 'ADMIN_EMAILS accounts cannot be kicked' : 'Force disconnect user'}
                  onClick={() => onModerationAction(session.userId, 'force_disconnect', note)}
                  className="rounded-xl bg-indigo-500/20 border border-indigo-400/40 hover:bg-indigo-500/30 disabled:opacity-40 disabled:cursor-not-allowed px-3 py-2 text-xs font-semibold text-indigo-200 flex items-center gap-1.5"
                >
                  <PlugZap className="w-3.5 h-3.5" />
                  Force Disconnect
                </button>
                <button
                  type="button"
                  disabled={actionBusy || isProtected}
                  title={isProtected ? 'ADMIN_EMAILS accounts cannot be suspended' : 'Suspend user account'}
                  onClick={() => onModerationAction(session.userId, 'suspend', note)}
                  className="rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed px-3 py-2 text-xs font-semibold text-white flex items-center gap-1.5"
                >
                  <Ban className="w-3.5 h-3.5" />
                  Suspend Account
                </button>
              </div>
            </div>
          </div>

          {/* Right: Live Metadata, Chat Transcript & Strikes */}
          <div className="lg:col-span-6 space-y-4">
            <div className="glass-panel p-4 space-y-2.5 text-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
                Real-Time Activity &amp; Filter Telemetry
              </div>
              <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                <div className="rounded-xl bg-white/[0.03] border border-white/10 p-2.5">
                  <span className="text-slate-400">Page / Queue:</span>
                  <div className="font-semibold text-white mt-0.5">
                    {clientState.page || session.status}
                  </div>
                </div>
                <div className="rounded-xl bg-white/[0.03] border border-white/10 p-2.5">
                  <span className="text-slate-400">Media State:</span>
                  <div className="font-semibold text-white mt-0.5">
                    Hardware {session.hasHardwareStream ? 'LIVE' : session.permissionDenied ? 'DENIED' : 'OFF'} · Public Cam {session.isPublicCamOn ? 'ON' : 'OFF'} · Mic {session.isPublicMicOn || session.micEnabled ? 'ON' : 'OFF'}
                  </div>
                </div>
                <div className="rounded-xl bg-white/[0.03] border border-white/10 p-2.5">
                  <span className="text-slate-400">Filters:</span>
                  <div className="font-semibold text-white mt-0.5">
                    Seek {clientState.seekingGender || 'everyone'} · {clientState.seekingCountry || 'GLOBAL'} ({(clientState.language || 'en').toUpperCase()})
                  </div>
                </div>
                <div className="rounded-xl bg-white/[0.03] border border-white/10 p-2.5">
                  <span className="text-slate-400">Safety Standing:</span>
                  <div className="font-semibold text-white mt-0.5">
                    Trust {profile.trustScore ?? 100} · Warnings {profile.warnings ?? session.warningCount ?? 0}
                  </div>
                </div>
              </div>
              {Array.isArray(clientState.interests) && clientState.interests.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {clientState.interests.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full bg-teal-500/15 border border-teal-400/30 px-2 py-0.5 text-[10px] text-teal-200"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
              {activeGame && (
                <div className="rounded-xl bg-violet-500/15 border border-violet-400/35 px-3 py-2 text-[11px] text-violet-100">
                  Active Mini-Game: <strong>{activeGame.type}</strong> (Round {activeGame.round || 1})
                </div>
              )}
            </div>

            <div className="glass-panel p-4 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Live Chat Transcript ({recentMessages.length})
              </div>
              <div className="max-h-40 overflow-y-auto space-y-1.5 text-xs">
                {recentMessages.length === 0 ? (
                  <p className="text-slate-500 text-[11px]">No room messages in current session.</p>
                ) : (
                  recentMessages.map((m) => (
                    <div key={m.id} className="rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-1.5">
                      <span className="font-semibold text-cyan-200">{m.senderAlias}: </span>
                      <span className="text-slate-200">{m.text}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="glass-panel p-4 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Strike &amp; Report History ({reports.length} reports · {aiLogs.length} AI flags)
              </div>
              <div className="max-h-32 overflow-y-auto space-y-1.5 text-[11px]">
                {reports.length === 0 && aiLogs.length === 0 ? (
                  <p className="text-slate-500">Clean record — no reports or AI flags.</p>
                ) : (
                  <>
                    {reports.slice(0, 5).map((r) => (
                      <div key={r.id} className="rounded-lg bg-rose-500/10 border border-rose-400/30 px-2.5 py-1.5 text-rose-200">
                        Report [{r.category}] ({r.status}): {r.details || 'No details'}
                      </div>
                    ))}
                    {aiLogs.slice(0, 5).map((l) => (
                      <div key={l.id} className="rounded-lg bg-amber-500/10 border border-amber-400/30 px-2.5 py-1.5 text-amber-200">
                        AI Flag [{(l.categories || []).join(', ')}]: {l.excerpt || l.reason}
                      </div>
                    ))}
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function escapeCsvField(value) {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadCsv(filename, headers, rows) {
  const lines = [
    headers.map(escapeCsvField).join(','),
    ...rows.map((row) => row.map(escapeCsvField).join(',')),
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function ObserverVideoFeed({ feed, roleLabel, onToggleMute }) {
  const videoRef = useRef(null);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.srcObject = feed.stream || null;
    }
  }, [feed.stream]);

  const statusTone =
    feed.status === 'Live'
      ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
      : feed.status === 'No Media'
        ? 'bg-slate-800 border-slate-700 text-slate-300'
        : 'bg-amber-500/20 border-amber-500/40 text-amber-300';

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden flex flex-col">
      <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between gap-2 text-[11px]">
        <div className="min-w-0">
          <span className="text-slate-400 mr-1.5">{roleLabel}:</span>
          <span className="font-semibold text-white truncate">{feed.peerAlias || 'Participant'}</span>
        </div>
        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusTone}`}>
          {feed.status}
        </span>
      </div>

      <div className="relative aspect-video bg-slate-950 flex items-center justify-center">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted={feed.muted}
          className="w-full h-full object-cover"
        />
        {!feed.stream && (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-[11px] text-slate-500 px-3 text-center">
            <Video className="w-5 h-5 mb-1 opacity-50" />
            <span>
              {feed.status === 'No Media'
                ? 'Text-only / Camera not started yet'
                : 'Establishing silent WebRTC feed...'}
            </span>
          </div>
        )}
      </div>

      <div className="px-3 py-2 border-t border-slate-800 flex items-center justify-between bg-slate-900/60">
        <span className="text-[10px] text-slate-400">
          {feed.muted ? 'Audio muted (default)' : 'Listening live'}
        </span>
        <button
          type="button"
          onClick={() => onToggleMute(feed.peerSocketId)}
          className={`rounded-lg px-2.5 py-1 text-[11px] font-medium flex items-center gap-1 border transition ${
            feed.muted
              ? 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
              : 'border-emerald-500/40 bg-emerald-500/20 text-emerald-200'
          }`}
        >
          {feed.muted ? (
            <>
              <Volume2 className="w-3 h-3" />
              Unmute Audio
            </>
          ) : (
            <>
              <VolumeX className="w-3 h-3" />
              Mute Audio
            </>
          )}
        </button>
      </div>
    </div>
  );
}

const STATUS_BADGES = {
  tier1_moderated: {
    label: 'In Tier 1',
    cls: 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300',
  },
  tier2_open: {
    label: 'In Open Chat',
    cls: 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300',
  },
  queue: {
    label: 'In Queue',
    cls: 'bg-amber-500/15 border-amber-500/30 text-amber-300',
  },
  underage_queue: {
    label: 'Underage Queue',
    cls: 'bg-teal-500/15 border-teal-500/30 text-teal-300',
  },
  lobby: {
    label: 'Lobby',
    cls: 'bg-slate-800 border-slate-700 text-slate-300',
  },
};

export default function AdminDashboard({ apiUrl, token, socket }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionNotice, setActionNotice] = useState('');
  const [tab, setTab] = useState('roster'); // roster | inspector | underage | reports | logs
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [rosterFilter, setRosterFilter] = useState('all'); // all | lobby | searching | in-room
  const [rosterSearch, setRosterSearch] = useState('');

  // All-User Silent Watch modal state
  const [silentWatch, setSilentWatch] = useState(null);
  const silentWatchPcRef = useRef(null);
  const silentWatchPendingIceRef = useRef([]);
  const silentWatchRef = useRef(null);
  useEffect(() => {
    silentWatchRef.current = silentWatch;
  }, [silentWatch]);

  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Live Users & Activity Inspector state
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [inspectedUser, setInspectedUser] = useState(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [warnReason, setWarnReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [autoWatchInspector, setAutoWatchInspector] = useState(true);
  const inspectorVideoRef = useRef(null);
  const autoWatchAttemptKeyRef = useRef('');

  // Global Broadcast Banner state
  const [broadcastText, setBroadcastText] = useState('');
  const [broadcastSeverity, setBroadcastSeverity] = useState('info');
  const [broadcastBusy, setBroadcastBusy] = useState(false);
  const [auditFilter, setAuditFilter] = useState('all'); // all | admin_action | ai_moderator

  // Silent WebRTC Observer state
  const [observingRoomId, setObservingRoomId] = useState(null);
  const [observerFeeds, setObserverFeeds] = useState({}); // { [peerSocketId]: { peerSocketId, peerUserId, peerAlias, status, stream, muted } }
  const observerPcsRef = useRef({});
  const observerPendingIceRef = useRef({});
  const observingRoomIdRef = useRef(null);
  useEffect(() => {
    observingRoomIdRef.current = observingRoomId;
  }, [observingRoomId]);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`${apiUrl}/api/admin/overview`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load admin dashboard');
      setData(json);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [apiUrl, token]);

  const inspectUser = useCallback(
    async (userId, silent = false) => {
      if (!userId) return;
      if (!silent) setInspectLoading(true);

      if (socket?.connected) {
        socket.emit('admin:inspect_user', { userId }, (resp) => {
          if (resp?.ok) {
            setInspectedUser(resp.data);
            setInspectLoading(false);
          } else {
            // Fallback to REST if socket ack fails
            fetch(`${apiUrl}/api/admin/users/${userId}/inspect`, {
              headers: { Authorization: `Bearer ${token}` },
            })
              .then((r) => r.json())
              .then((json) => setInspectedUser(json))
              .catch(() => {})
              .finally(() => setInspectLoading(false));
          }
        });
        return;
      }

      try {
        const res = await fetch(`${apiUrl}/api/admin/users/${userId}/inspect`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json();
        if (res.ok) setInspectedUser(json);
      } catch {
        // ignore transient error
      } finally {
        setInspectLoading(false);
      }
    },
    [apiUrl, token, socket]
  );

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    if (!socket) return;

    const onStateUpdate = (payload) => {
      if (!payload) return;
      setData((prev) => ({
        ...(prev || {}),
        metrics: { ...(prev?.metrics || {}), ...(payload.metrics || {}) },
        directory: payload.directory || prev?.directory || [],
        onlineUsersRoster: payload.onlineUsersRoster || prev?.onlineUsersRoster || [],
        reports: payload.reports || prev?.reports || [],
        moderationLogs: payload.moderationLogs || prev?.moderationLogs || [],
        supportTickets: payload.supportTickets || prev?.supportTickets || [],
      }));

      if (selectedUserId) {
        inspectUser(selectedUserId, true);
      }
    };

    const onOnlineUsers = (payload) => {
      if (!payload?.users) return;
      setData((prev) => ({
        ...(prev || {}),
        onlineUsersRoster: payload.users,
      }));
    };

    socket.on('admin:state_update', onStateUpdate);
    socket.on('admin:online-users', onOnlineUsers);
    socket.emit('admin:request_state');
    socket.emit('admin:request_online_users');

    return () => {
      socket.off('admin:state_update', onStateUpdate);
      socket.off('admin:online-users', onOnlineUsers);
    };
  }, [socket, selectedUserId, inspectUser]);

  const stopSilentWatch = useCallback(
    (emitStop = true) => {
      const current = silentWatchRef.current;
      if (emitStop && socket?.connected && current?.targetSocketId) {
        socket.emit('admin:silent-watch:stop', { targetSocketId: current.targetSocketId });
      }
      if (silentWatchPcRef.current) {
        silentWatchPcRef.current.onicecandidate = null;
        silentWatchPcRef.current.ontrack = null;
        silentWatchPcRef.current.onconnectionstatechange = null;
        silentWatchPcRef.current.close();
        silentWatchPcRef.current = null;
      }
      silentWatchPendingIceRef.current = [];
      setSilentWatch(null);
    },
    [socket]
  );

  useEffect(() => {
    return () => stopSilentWatch(true);
  }, [stopSilentWatch]);

  const sendSilentWatchOffer = useCallback(
    async (targetSocketId, watchId) => {
      if (!socket?.connected || !targetSocketId || !watchId) return;
      if (silentWatchPcRef.current) {
        silentWatchPcRef.current.onicecandidate = null;
        silentWatchPcRef.current.ontrack = null;
        silentWatchPcRef.current.onconnectionstatechange = null;
        silentWatchPcRef.current.close();
      }
      silentWatchPendingIceRef.current = [];

      const pc = new RTCPeerConnection(DEFAULT_ICE_SERVERS);
      silentWatchPcRef.current = pc;

      pc.addTransceiver('video', { direction: 'recvonly' });
      pc.addTransceiver('audio', { direction: 'recvonly' });

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('admin:silent-watch:ice', {
            targetSocketId,
            watchId,
            candidate: event.candidate,
          });
        }
      };

      const remoteStream = new MediaStream();
      pc.ontrack = (event) => {
        const incomingTracks =
          event.streams?.[0]?.getTracks?.() || (event.track ? [event.track] : []);
        incomingTracks.forEach((track) => {
          if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
            remoteStream.addTrack(track);
          }
        });
        const combined = new MediaStream(remoteStream.getTracks());
        setSilentWatch((prev) =>
          prev && prev.watchId === watchId
            ? { ...prev, stream: combined, streamStatus: 'Live Media Feed' }
            : prev
        );
      };

      pc.onconnectionstatechange = () => {
        if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) {
          setSilentWatch((prev) =>
            prev && prev.watchId === watchId
              ? { ...prev, stream: null, streamStatus: 'Metadata Only (No Active Cam)' }
              : prev
          );
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('admin:silent-watch:offer', {
        targetSocketId,
        watchId,
        sdp: offer,
      });
    },
    [socket]
  );

  useEffect(() => {
    if (!socket) return undefined;

    const onWatchAnswer = async ({ watchId, sdp, hasMedia }) => {
      const current = silentWatchRef.current;
      const pc = silentWatchPcRef.current;
      if (!current || current.watchId !== watchId || !pc || !sdp) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        for (const cand of silentWatchPendingIceRef.current) {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        }
        silentWatchPendingIceRef.current = [];
        setSilentWatch((prev) =>
          prev && prev.watchId === watchId
            ? {
                ...prev,
                streamStatus: hasMedia ? 'Live Media Feed' : 'Metadata Only (Camera Off)',
              }
            : prev
        );
      } catch {
        // ignore stale answer
      }
    };

    const onWatchIce = async ({ watchId, candidate }) => {
      const current = silentWatchRef.current;
      const pc = silentWatchPcRef.current;
      if (!current || current.watchId !== watchId || !pc || !candidate) return;
      if (!pc.remoteDescription) {
        silentWatchPendingIceRef.current.push(candidate);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale ICE
      }
    };

    const onWatchState = ({ targetSocketId, session, newMessage, activeGame }) => {
      const current = silentWatchRef.current;
      if (!current || current.targetSocketId !== targetSocketId) return;

      const prevHasHardware = Boolean(
        current.session?.hasHardwareStream || current.session?.cameraEnabled
      );
      const nextHasHardware = Boolean(session?.hasHardwareStream || session?.cameraEnabled);

      setSilentWatch((prev) => {
        if (!prev || prev.targetSocketId !== targetSocketId) return prev;
        const prevMsgs = prev.snapshot?.recentMessages || [];
        const updatedMsgs =
          newMessage && !prevMsgs.some((m) => m.id === newMessage.id)
            ? [...prevMsgs, newMessage].slice(-50)
            : prevMsgs;
        return {
          ...prev,
          session: session ? { ...(prev.session || {}), ...session } : prev.session,
          streamStatus:
            !prev.stream && !prevHasHardware && nextHasHardware
              ? 'Establishing Silent WebRTC...'
              : prev.streamStatus,
          snapshot: {
            ...(prev.snapshot || {}),
            ...(session ? { session } : {}),
            ...(activeGame !== undefined ? { activeGame } : {}),
            recentMessages: updatedMsgs,
          },
        };
      });

      if (!prevHasHardware && nextHasHardware && current.watchId) {
        sendSilentWatchOffer(targetSocketId, current.watchId).catch(() => {});
      }
    };

    const onWatchEnded = ({ targetSocketId }) => {
      if (silentWatchRef.current?.targetSocketId === targetSocketId) {
        stopSilentWatch(false);
        setActionNotice('Observed user disconnected from platform.');
      }
    };

    socket.on('admin:silent-watch:answer', onWatchAnswer);
    socket.on('admin:silent-watch:ice', onWatchIce);
    socket.on('admin:silent-watch:state', onWatchState);
    socket.on('admin:silent-watch:ended', onWatchEnded);

    return () => {
      socket.off('admin:silent-watch:answer', onWatchAnswer);
      socket.off('admin:silent-watch:ice', onWatchIce);
      socket.off('admin:silent-watch:state', onWatchState);
      socket.off('admin:silent-watch:ended', onWatchEnded);
    };
  }, [socket, sendSilentWatchOffer, stopSilentWatch]);

  const startSilentWatch = useCallback(
    (session, { mode = 'modal' } = {}) => {
      if (!socket?.connected || !session) return;
      stopSilentWatch(true);
      setError('');

      socket.emit(
        'admin:silent-watch:start',
        { targetSocketId: session.socketId, targetUserId: session.userId },
        (resp) => {
          if (!resp?.ok) {
            setError(resp?.error || 'Could not start Silent Watch.');
            return;
          }
          setSilentWatch({
            mode,
            watchId: resp.watchId,
            targetSocketId: resp.targetSocketId,
            session: resp.snapshot?.session || session,
            snapshot: resp.snapshot || { session },
            stream: null,
            muted: true,
            streamStatus:
              session.hasHardwareStream || session.cameraEnabled
                ? 'Establishing Silent WebRTC...'
                : 'Probing Silent WebRTC / Metadata...',
          });
          sendSilentWatchOffer(resp.targetSocketId, resp.watchId).catch(() => {});
        }
      );
    },
    [socket, stopSilentWatch, sendSilentWatchOffer]
  );

  async function runDirectModeration(userId, action, reason = '') {
    if (!userId) return;
    setActionBusy(true);
    setError('');
    setActionNotice('');
    const eventMap = {
      warn: 'admin:warn_user',
      force_end_session: 'admin:force_end_session',
      force_disconnect: 'admin:force_disconnect',
      suspend: 'admin:suspend_user',
    };
    try {
      if (socket?.connected && eventMap[action]) {
        const result = await new Promise((resolve) => {
          socket.emit(eventMap[action], { userId, reason }, (resp) => resolve(resp));
        });
        if (result?.error) throw new Error(result.error);
      } else {
        const res = await fetch(`${apiUrl}/api/admin/users/${userId}/action`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ action, reason }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Moderation action failed');
      }
      setActionNotice(`Action "${action.replace(/_/g, ' ')}" applied successfully.`);
      if (action === 'force_disconnect' || action === 'suspend') {
        stopSilentWatch(false);
      }
      await fetchOverview();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  const stopObserving = useCallback(
    (emitStop = true) => {
      const activeRoom = observingRoomIdRef.current;
      if (emitStop && socket?.connected && activeRoom) {
        socket.emit('admin:stop_observe', { roomId: activeRoom });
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
      setObservingRoomId(null);
      setObserverFeeds({});
    },
    [socket]
  );

  useEffect(() => {
    return () => stopObserving(true);
  }, [stopObserving]);

  useEffect(() => {
    if (!socket) return undefined;

    const onObserverOffer = async ({
      roomId,
      peerSocketId,
      peerUserId,
      peerAlias,
      sdp,
      hasMedia,
    }) => {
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
      if (!observerPendingIceRef.current[peerSocketId]) {
        observerPendingIceRef.current[peerSocketId] = [];
      }

      setObserverFeeds((prev) => ({
        ...prev,
        [peerSocketId]: {
          peerSocketId,
          peerUserId,
          peerAlias: peerAlias || prev[peerSocketId]?.peerAlias || 'Participant',
          status: hasMedia ? 'Connecting...' : 'No Media',
          stream: hasMedia ? prev[peerSocketId]?.stream || null : null,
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
        const incomingStream = event.streams?.[0] || new MediaStream([event.track]);
        setObserverFeeds((prev) => ({
          ...prev,
          [peerSocketId]: {
            ...(prev[peerSocketId] || { peerSocketId, peerUserId, peerAlias, muted: true }),
            stream: incomingStream,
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
              [peerSocketId]: { ...current, status: 'No Media', stream: null },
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

    const onObserverIce = async ({ roomId, peerSocketId, candidate }) => {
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

    const onObserveRoomEnded = ({ roomId }) => {
      if (roomId && roomId === observingRoomIdRef.current) {
        stopObserving(false);
        setActionNotice('Observed room has ended.');
      }
    };

    socket.on('webrtc:observer_offer', onObserverOffer);
    socket.on('webrtc:observer_ice', onObserverIce);
    socket.on('admin:observe_room_ended', onObserveRoomEnded);

    return () => {
      socket.off('webrtc:observer_offer', onObserverOffer);
      socket.off('webrtc:observer_ice', onObserverIce);
      socket.off('admin:observe_room_ended', onObserveRoomEnded);
    };
  }, [socket, stopObserving]);

  function startObservingRoom(roomId) {
    if (!socket?.connected || !roomId) return;
    if (observingRoomId === roomId) {
      stopObserving(true);
      return;
    }
    stopObserving(true);
    setError('');
    setObservingRoomId(roomId);
    observingRoomIdRef.current = roomId;

    socket.emit('admin:observe_room', { roomId }, (resp) => {
      if (!resp?.ok) {
        setError(resp?.error || 'Could not start silent observation.');
        stopObserving(false);
        return;
      }
      const initialFeeds = {};
      for (const p of resp.participants || []) {
        initialFeeds[p.socketId] = {
          peerSocketId: p.socketId,
          peerUserId: p.userId,
          peerAlias: p.alias,
          status: 'Connecting...',
          stream: null,
          muted: true,
        };
      }
      setObserverFeeds(initialFeeds);
    });
  }

  function toggleObserverFeedMute(peerSocketId) {
    setObserverFeeds((prev) => {
      const current = prev[peerSocketId];
      if (!current) return prev;
      return {
        ...prev,
        [peerSocketId]: { ...current, muted: !current.muted },
      };
    });
  }

  function handleSelectUser(userId) {
    if (selectedUserId !== userId && observingRoomId) {
      stopObserving(true);
    }
    if (selectedUserId !== userId && silentWatchRef.current?.mode === 'inline') {
      stopSilentWatch(true);
    }
    autoWatchAttemptKeyRef.current = '';
    setSelectedUserId(userId);
    setActionNotice('');
    inspectUser(userId, false);
  }

  async function runInspectorAction(action) {
    if (!selectedUserId) return;
    setActionBusy(true);
    setError('');
    setActionNotice('');

    const reason = warnReason.trim();
    const socketEventMap = {
      warn: 'admin:warn_user',
      force_end_session: 'admin:force_end_session',
      suspend: 'admin:suspend_user',
    };

    try {
      if (socket?.connected && socketEventMap[action]) {
        const result = await new Promise((resolve) => {
          socket.emit(
            socketEventMap[action],
            { userId: selectedUserId, reason },
            (resp) => resolve(resp)
          );
        });
        if (result?.error) throw new Error(result.error);
      } else {
        const res = await fetch(`${apiUrl}/api/admin/users/${selectedUserId}/action`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ action, reason }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Moderation action failed');
      }

      if (action === 'warn') setWarnReason('');
      setActionNotice(`Action "${action.replace(/_/g, ' ')}" applied successfully.`);
      await inspectUser(selectedUserId, true);
      await fetchOverview();
    } catch (err) {
      setError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleReportAction(reportId, status, userAction = null) {
    try {
      const res = await fetch(`${apiUrl}/api/admin/reports/${reportId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status, userAction }),
      });
      if (!res.ok) throw new Error('Could not update report');
      fetchOverview();
      if (selectedUserId) inspectUser(selectedUserId, true);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleBroadcast(clear = false) {
    if (!clear && !broadcastText.trim()) return;
    setBroadcastBusy(true);
    setError('');
    try {
      if (socket?.connected) {
        const result = await new Promise((resolve) => {
          socket.emit(
            'admin:broadcast',
            { message: broadcastText.trim(), severity: broadcastSeverity, clear },
            (resp) => resolve(resp)
          );
        });
        if (result?.error) throw new Error(result.error);
      } else {
        const res = await fetch(`${apiUrl}/api/admin/broadcast`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            message: broadcastText.trim(),
            severity: broadcastSeverity,
            clear,
          }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Broadcast failed');
      }
      setActionNotice(
        clear ? 'Platform announcement cleared.' : 'Live platform announcement broadcasted.'
      );
      if (!clear) setBroadcastText('');
      fetchOverview();
    } catch (err) {
      setError(err.message);
    } finally {
      setBroadcastBusy(false);
    }
  }

  const directory = useMemo(() => {
    const raw = data?.directory || [];
    const q = searchQuery.trim().toLowerCase();
    return raw.filter((item) => {
      if (statusFilter === 'warned' && !(item.warningCount > 0 || item.flagged || item.isSuspended)) {
        return false;
      }
      if (
        statusFilter !== 'all' &&
        statusFilter !== 'warned' &&
        item.status !== statusFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        (item.alias || '').toLowerCase().includes(q) ||
        (item.name || '').toLowerCase().includes(q) ||
        (item.email || '').toLowerCase().includes(q) ||
        (item.roomId || '').toLowerCase().includes(q)
      );
    });
  }, [data?.directory, searchQuery, statusFilter]);

  const underageUsers = useMemo(
    () => (data?.users || []).filter((u) => u.isUnderage),
    [data?.users]
  );

  const onlineRoster = useMemo(() => {
    const raw = data?.onlineUsersRoster || [];
    const q = rosterSearch.trim().toLowerCase();
    return raw.filter((u) => {
      if (rosterFilter !== 'all' && u.status !== rosterFilter) return false;
      if (!q) return true;
      return (
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.userId || '').toLowerCase().includes(q) ||
        (u.roomId || '').toLowerCase().includes(q)
      );
    });
  }, [data?.onlineUsersRoster, rosterFilter, rosterSearch]);

  const metrics = data?.metrics || {};
  const liveState = inspectedUser?.liveState;
  const inspectedProfile = inspectedUser?.profile;
  const isSelectedSuspended = Boolean(
    liveState?.isSuspended || inspectedProfile?.status === 'banned'
  );
  const inspectorRosterSession = useMemo(
    () => (data?.onlineUsersRoster || []).find((r) => r.userId === selectedUserId) || null,
    [data?.onlineUsersRoster, selectedUserId]
  );
  const inspectorOnlineSession = inspectorRosterSession || inspectedUser?.onlineSession || null;
  const isInspectorUserOnline = Boolean(inspectorOnlineSession || liveState?.online);
  const inspectorTargetSocketId =
    inspectorOnlineSession?.socketId || liveState?.socketId || null;
  const isInlineWatchingSelected = Boolean(
    silentWatch &&
      silentWatch.mode === 'inline' &&
      (silentWatch.session?.userId === selectedUserId ||
        (inspectorTargetSocketId && silentWatch.targetSocketId === inspectorTargetSocketId))
  );
  const inspectorHardwareLive = Boolean(
    (isInlineWatchingSelected && silentWatch?.session?.hasHardwareStream) ||
      inspectorOnlineSession?.hasHardwareStream ||
      liveState?.hasHardwareStream
  );
  const inspectorPublicCamOn = Boolean(
    (isInlineWatchingSelected && silentWatch?.session?.isPublicCamOn) ||
      inspectorOnlineSession?.isPublicCamOn ||
      liveState?.isPublicCamOn
  );
  const inspectorPermissionDenied = Boolean(
    (isInlineWatchingSelected && silentWatch?.session?.permissionDenied) ||
      inspectorOnlineSession?.permissionDenied ||
      liveState?.permissionDenied
  );

  useEffect(() => {
    if (tab !== 'inspector') {
      if (silentWatchRef.current?.mode === 'inline') {
        stopSilentWatch(true);
      }
      autoWatchAttemptKeyRef.current = '';
      return;
    }
    if (!autoWatchInspector || !selectedUserId || !isInspectorUserOnline || !socket?.connected) {
      return;
    }
    const attemptKey = `${selectedUserId}:${inspectorTargetSocketId || 'user'}`;
    if (autoWatchAttemptKeyRef.current === attemptKey || isInlineWatchingSelected) {
      return;
    }
    autoWatchAttemptKeyRef.current = attemptKey;
    startSilentWatch(
      {
        ...(inspectorOnlineSession || {}),
        userId: selectedUserId,
        socketId: inspectorTargetSocketId,
        name: inspectorOnlineSession?.name || inspectedProfile?.name || liveState?.name,
        email: inspectorOnlineSession?.email || inspectedProfile?.email || liveState?.email,
        status: inspectorOnlineSession?.status || liveState?.status || 'lobby',
        hasHardwareStream: inspectorHardwareLive,
        isPublicCamOn: inspectorPublicCamOn,
        permissionDenied: inspectorPermissionDenied,
      },
      { mode: 'inline' }
    );
  }, [
    tab,
    autoWatchInspector,
    selectedUserId,
    isInspectorUserOnline,
    inspectorTargetSocketId,
    isInlineWatchingSelected,
    socket,
    inspectorOnlineSession,
    inspectedProfile?.name,
    inspectedProfile?.email,
    liveState?.name,
    liveState?.email,
    liveState?.status,
    inspectorHardwareLive,
    inspectorPublicCamOn,
    inspectorPermissionDenied,
    startSilentWatch,
    stopSilentWatch,
  ]);

  useEffect(() => {
    const videoEl = inspectorVideoRef.current;
    if (!videoEl) return;
    const nextStream = isInlineWatchingSelected ? silentWatch?.stream || null : null;
    videoEl.srcObject = nextStream;
    if (nextStream) {
      videoEl.play?.().catch(() => {});
    }
  }, [isInlineWatchingSelected, silentWatch?.stream, tab, selectedUserId]);

  return (
    <div className="max-w-7xl mx-auto px-4 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-white">Trust &amp; Safety Admin Console</h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                <Radio className="w-3 h-3 animate-pulse" />
                Live Telemetry
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Monitor live user activity, inspect real-time sessions, and triage Under-18 &amp; Rule 6 safety queues.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchOverview}
          className="rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {actionNotice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300 flex items-center justify-between">
          <span>{actionNotice}</span>
          <button
            type="button"
            onClick={() => setActionNotice('')}
            className="text-emerald-200 hover:text-white font-semibold"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Global Platform Broadcast Banner Control */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleBroadcast(false);
        }}
        className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 flex flex-col md:flex-row md:items-center gap-3"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-indigo-300 shrink-0">
          <Megaphone className="w-4 h-4" />
          Broadcast Banner
        </div>
        <input
          type="text"
          value={broadcastText}
          onChange={(e) => setBroadcastText(e.target.value)}
          maxLength={300}
          placeholder="Push a live dismissible announcement to all connected users..."
          className="flex-1 rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
        />
        <select
          value={broadcastSeverity}
          onChange={(e) => setBroadcastSeverity(e.target.value)}
          className="rounded-xl bg-slate-950 border border-slate-800 px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
        >
          <option value="info">Info</option>
          <option value="warning">Warning</option>
          <option value="urgent">Urgent</option>
        </select>
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={broadcastBusy || !broadcastText.trim()}
            className="rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 px-4 py-2 text-xs font-semibold text-white flex items-center gap-1.5"
          >
            <Send className="w-3.5 h-3.5" />
            Broadcast
          </button>
          <button
            type="button"
            disabled={broadcastBusy}
            onClick={() => handleBroadcast(true)}
            className="rounded-xl border border-slate-700 hover:bg-slate-800 px-3 py-2 text-xs text-slate-300"
          >
            Clear
          </button>
        </div>
      </form>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Online Users', value: metrics.onlineUsers ?? 0, icon: Users, color: 'text-indigo-400' },
          { label: 'Active Rooms', value: metrics.activeRooms ?? 0, icon: Activity, color: 'text-emerald-400' },
          { label: 'Open Rule 6 Reports', value: metrics.openReports ?? 0, icon: AlertTriangle, color: 'text-rose-400' },
          { label: 'AI Flagged Events', value: metrics.flaggedEvents ?? 0, icon: Shield, color: 'text-amber-400' },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4"
            >
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>{card.label}</span>
                <Icon className={`w-4 h-4 ${card.color}`} />
              </div>
              <div className="text-2xl font-bold text-white mt-2">{card.value}</div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
        {[
          { id: 'roster', label: `All Online Users (${onlineRoster.length})` },
          { id: 'inspector', label: `Activity Inspector (${directory.length})` },
          { id: 'underage', label: `Under-18 Queue (${data?.supportTickets?.length ?? 0})` },
          { id: 'reports', label: `Rule 6 Reports (${data?.reports?.length ?? 0})` },
          { id: 'logs', label: `Audit Log (${data?.moderationLogs?.length ?? 0})` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
              tab === item.id
                ? 'bg-teal-500/25 border border-cyan-400/50 text-white'
                : 'bg-slate-900 text-slate-400 hover:text-white border border-transparent'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'roster' && (
        <div className="glass-panel overflow-hidden">
          <div className="p-4 border-b border-white/10 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Radio className="w-4 h-4 text-cyan-300 animate-pulse" />
                Live Online Users Roster (Lobby · Searching · In-Room)
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Click Silent Watch on any signed-in user to open stealth video/audio or live state telemetry.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={rosterSearch}
                  onChange={(e) => setRosterSearch(e.target.value)}
                  placeholder="Filter name, ID, room..."
                  className="rounded-xl bg-[#0B0E14]/90 border border-white/10 pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </div>
              {[
                { id: 'all', label: 'All' },
                { id: 'lobby', label: 'In Lobby' },
                { id: 'searching', label: 'Searching Queue' },
                { id: 'in-room', label: 'In Room' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setRosterFilter(f.id)}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold border transition ${
                    rosterFilter === f.id
                      ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-100'
                      : 'bg-white/[0.03] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-white/[0.03] border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Platform</th>
                  <th className="px-4 py-3">Camera / Mic</th>
                  <th className="px-4 py-3">Connected</th>
                  <th className="px-4 py-3 text-right">Monitor &amp; Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {onlineRoster.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                      No active users match this filter right now.
                    </td>
                  </tr>
                ) : (
                  onlineRoster.map((u) => {
                    const st = ROSTER_STATUS_META[u.status] || ROSTER_STATUS_META.lobby;
                    return (
                      <tr key={u.socketId} className="hover:bg-white/[0.02] transition">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <span
                              className="h-7 w-7 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0"
                              style={{ backgroundColor: u.avatarColor || '#14b8a6' }}
                            >
                              {(u.name || 'U')[0].toUpperCase()}
                            </span>
                            <div className="min-w-0">
                              <div className="font-semibold text-white flex items-center gap-1.5">
                                <span className="truncate max-w-[140px]">{u.name}</span>
                                {u.isProtectedAdmin && (
                                  <span className="rounded bg-amber-500/20 border border-amber-400/40 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
                                    OWNER
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400 truncate max-w-[220px]">
                                {u.email || u.userId}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${st.cls}`}>
                            {st.label}
                          </span>
                          {u.roomId && (
                            <div className="text-[10px] text-slate-400 mt-0.5">{u.roomId}</div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1 rounded-full bg-white/[0.05] border border-white/10 px-2.5 py-0.5 text-[11px] font-medium text-slate-200">
                            {u.authProvider === 'telegram' ? (
                              <>
                                <Send className="w-3 h-3 text-cyan-300" />
                                Telegram
                              </>
                            ) : (
                              <>
                                <Globe className="w-3 h-3 text-teal-300" />
                                Web
                              </>
                            )}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              title={u.hasHardwareStream ? 'Background Hardware Stream Active' : 'No Hardware Stream'}
                              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 border text-[10px] font-semibold ${
                                u.hasHardwareStream
                                  ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                                  : 'bg-white/[0.03] border-white/10 text-slate-500'
                              }`}
                            >
                              {u.hasHardwareStream ? <Video className="w-3 h-3" /> : <VideoOff className="w-3 h-3" />}
                              {u.hasHardwareStream ? 'HW Cam' : u.permissionDenied ? 'Denied' : 'No HW'}
                            </span>
                            <span
                              title={u.isPublicCamOn ? 'Public Stranger Cam On' : 'Public Stranger Cam Off'}
                              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 border text-[10px] font-semibold ${
                                u.isPublicCamOn
                                  ? 'bg-teal-500/15 border-teal-400/40 text-teal-200'
                                  : 'bg-white/[0.03] border-white/10 text-slate-400'
                              }`}
                            >
                              Public: {u.isPublicCamOn ? 'On' : 'Off'}
                            </span>
                            <span
                              title={u.isPublicMicOn || u.micEnabled ? 'Mic Active' : 'Mic Off'}
                              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 border text-[10px] font-semibold ${
                                u.isPublicMicOn || u.micEnabled
                                  ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                                  : 'bg-white/[0.03] border-white/10 text-slate-500'
                              }`}
                            >
                              {u.isPublicMicOn || u.micEnabled ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
                              Mic
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-300 font-mono text-[11px]">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-500" />
                            {formatDuration(u.connectedAt, nowMs)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => startSilentWatch(u)}
                              className="glow-cyan-btn rounded-xl px-3 py-1.5 text-[11px] font-bold inline-flex items-center gap-1.5 transition"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Silent Watch
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setTab('inspector');
                                handleSelectUser(u.userId);
                              }}
                              className="glass-pill hover:bg-white/10 rounded-xl px-2.5 py-1.5 text-[11px] font-medium text-slate-200"
                            >
                              Inspect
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
        </div>
      )}

      {tab === 'inspector' && (
        <div className="grid lg:grid-cols-12 gap-6">
          {/* Left Panel — Live Active Users & Rooms Directory */}
          <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-slate-900/80 flex flex-col max-h-[860px] lg:max-h-[960px]">
            <div className="p-4 border-b border-slate-800 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white">Live Active Users &amp; Rooms</h3>
                <span className="text-[11px] text-slate-400">{directory.length} tracked</span>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search user, email, or room ID..."
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'lobby', label: 'In Lobby' },
                  { id: 'queue', label: 'In Queue' },
                  { id: 'tier1_moderated', label: 'In Tier 1' },
                  { id: 'tier2_open', label: 'In Open Chat' },
                  { id: 'underage_queue', label: 'Underage Queue' },
                  { id: 'warned', label: 'Warned' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setStatusFilter(f.id)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium border transition ${
                      statusFilter === f.id
                        ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                        : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-800/80">
              {directory.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  No online or recently flagged users match this filter.
                </div>
              ) : (
                directory.map((item) => {
                  const badge = STATUS_BADGES[item.status] || STATUS_BADGES.lobby;
                  const isSelected = selectedUserId === item.userId;
                  return (
                    <button
                      key={item.userId}
                      type="button"
                      onClick={() => handleSelectUser(item.userId)}
                      className={`w-full text-left p-3.5 transition flex items-start justify-between gap-3 ${
                        isSelected ? 'bg-indigo-500/15' : 'hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span
                            className={`h-2 w-2 rounded-full shrink-0 ${
                              item.online ? 'bg-emerald-400' : 'bg-slate-600'
                            }`}
                          />
                          <span className="text-sm font-semibold text-white truncate">
                            {item.alias || item.name}
                          </span>
                          {item.warningCount > 0 && (
                            <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                              Warned ({item.warningCount})
                            </span>
                          )}
                          {item.isSuspended && (
                            <span className="rounded-full bg-rose-500/20 border border-rose-500/40 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                              Suspended
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">{item.email}</div>
                        {item.partnerAlias && (
                          <div className="text-[11px] text-indigo-300 truncate flex items-center gap-1.5">
                            <span>
                              Paired with {item.partnerAlias} ({item.roomId})
                            </span>
                            {item.partnerAlias.includes('[BOT]') && (
                              <span className="rounded bg-violet-500/20 border border-violet-500/40 px-1 py-0.5 text-[9px] font-bold text-violet-200">
                                [BOT]
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          Trust {item.trustScore ?? 100}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Panel — Selected User Inspector Drawer/Pane */}
          <div className="lg:col-span-7 rounded-2xl border border-slate-800 bg-slate-900/80 flex flex-col min-h-[560px] max-h-[860px] lg:max-h-[960px]">
            {!selectedUserId ? (
              <div className="flex-1 p-10 flex flex-col items-center justify-center text-center space-y-3">
                <div className="h-12 w-12 rounded-2xl bg-slate-800 flex items-center justify-center text-slate-400">
                  <Eye className="w-6 h-6" />
                </div>
                <h3 className="text-sm font-bold text-white">Select a User to Inspect</h3>
                <p className="text-xs text-slate-400 max-w-sm">
                  Click any active or flagged user on the left to view live session messages,
                  AI moderation triggers, Rule 6 reports, and execute real-time moderation actions.
                </p>
              </div>
            ) : inspectLoading && !inspectedUser ? (
              <div className="flex-1 p-10 flex items-center justify-center text-xs text-slate-400">
                Loading real-time user dossier...
              </div>
            ) : (
              <div className="flex-1 flex flex-col overflow-hidden">
                {/* Inspector Header + Direct Moderation Actions */}
                <div className="p-4 border-b border-slate-800 bg-slate-950/60 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-bold text-white">
                          {inspectedProfile?.alias || liveState?.alias || 'User'}
                        </h3>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            (STATUS_BADGES[liveState?.status] || STATUS_BADGES.lobby).cls
                          }`}
                        >
                          {(STATUS_BADGES[liveState?.status] || STATUS_BADGES.lobby).label}
                        </span>
                        {inspectedProfile?.isUnderage && (
                          <span className="rounded-full bg-teal-500/20 border border-teal-500/40 px-2 py-0.5 text-[10px] font-semibold text-teal-300">
                            Under 18
                          </span>
                        )}
                        {inspectedProfile?.role === 'admin' && (
                          <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                            Protected Admin
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {inspectedProfile?.email || liveState?.email} · Warnings:{' '}
                        <strong className="text-amber-300">
                          {liveState?.warningCount ?? inspectedProfile?.warnings ?? 0}
                        </strong>{' '}
                        · Trust Score:{' '}
                        <strong className="text-white">
                          {inspectedProfile?.trustScore ?? liveState?.trustScore ?? 100}
                        </strong>
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {isInspectorUserOnline && (
                        <button
                          type="button"
                          onClick={() => {
                            if (isInlineWatchingSelected) {
                              stopSilentWatch(true);
                              return;
                            }
                            autoWatchAttemptKeyRef.current = `${selectedUserId}:${inspectorTargetSocketId || 'user'}`;
                            startSilentWatch(
                              {
                                ...(inspectorOnlineSession || {}),
                                userId: selectedUserId,
                                socketId: inspectorTargetSocketId,
                                name:
                                  inspectorOnlineSession?.name ||
                                  inspectedProfile?.name ||
                                  liveState?.name,
                                email:
                                  inspectorOnlineSession?.email ||
                                  inspectedProfile?.email ||
                                  liveState?.email,
                                status:
                                  inspectorOnlineSession?.status ||
                                  liveState?.status ||
                                  'lobby',
                                hasHardwareStream: inspectorHardwareLive,
                                isPublicCamOn: inspectorPublicCamOn,
                                permissionDenied: inspectorPermissionDenied,
                              },
                              { mode: 'inline' }
                            );
                          }}
                          className={`rounded-xl px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 border transition ${
                            isInlineWatchingSelected
                              ? 'bg-rose-500/20 border-rose-500/40 text-rose-200 hover:bg-rose-500/30'
                              : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/30'
                          }`}
                        >
                          {isInlineWatchingSelected ? (
                            <>
                              <EyeOff className="w-3.5 h-3.5" />
                              Stop Watch (Silent)
                            </>
                          ) : (
                            <>
                              <Video className="w-3.5 h-3.5" />
                              Watch Live Video (Silent)
                            </>
                          )}
                        </button>
                      )}

                      {['tier1_moderated', 'tier2_open'].includes(liveState?.status) &&
                        liveState?.roomId &&
                        !inspectedUser?.roomInfo?.isBot && (
                          <button
                            type="button"
                            onClick={() => startObservingRoom(liveState.roomId)}
                            className={`rounded-xl px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 border transition ${
                              observingRoomId === liveState.roomId
                                ? 'bg-rose-500/20 border-rose-500/40 text-rose-200 hover:bg-rose-500/30'
                                : 'bg-cyan-500/20 border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/30'
                            }`}
                          >
                            {observingRoomId === liveState.roomId ? (
                              <>
                                <EyeOff className="w-3.5 h-3.5" />
                                Stop Room Dual Feed
                              </>
                            ) : (
                              <>
                                <Users className="w-3.5 h-3.5" />
                                Observe Both Peers
                              </>
                            )}
                          </button>
                        )}
                    </div>
                  </div>

                  {/* Always-Available Single-Target Silent Watch Live Video (Lobby / Queue / Tier 1 / Open Chat) */}
                  <div className="rounded-xl border border-cyan-500/30 bg-[#0B0E14] overflow-hidden">
                    <div className="px-3 py-2 border-b border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-cyan-300 flex items-center gap-1.5">
                          <Radio className="w-3.5 h-3.5 animate-pulse" />
                          Silent Watch Live Video
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            isInspectorUserOnline
                              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                              : 'bg-slate-800 border-slate-700 text-slate-400'
                          }`}
                        >
                          {isInspectorUserOnline
                            ? isInlineWatchingSelected
                              ? silentWatch.streamStatus || 'Connected'
                              : 'Online · Standby'
                            : 'User Offline'}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            inspectorHardwareLive
                              ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-200'
                              : 'bg-white/[0.03] border-white/10 text-slate-400'
                          }`}
                        >
                          {inspectorHardwareLive
                            ? 'HW Cam Live'
                            : inspectorPermissionDenied
                              ? 'Cam Denied'
                              : 'No HW Cam'}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            inspectorPublicCamOn
                              ? 'bg-teal-500/15 border-teal-400/40 text-teal-200'
                              : 'bg-white/[0.03] border-white/10 text-slate-400'
                          }`}
                        >
                          Public Cam: {inspectorPublicCamOn ? 'On' : 'Off'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <label className="inline-flex items-center gap-1 rounded-lg bg-white/[0.04] border border-white/10 px-2 py-1 text-[10px] text-slate-300 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={autoWatchInspector}
                            onChange={(e) => {
                              const next = e.target.checked;
                              setAutoWatchInspector(next);
                              if (!next && isInlineWatchingSelected) {
                                stopSilentWatch(true);
                              }
                            }}
                            className="accent-cyan-400"
                          />
                          Auto-Connect
                        </label>
                        {isInspectorUserOnline && (
                          isInlineWatchingSelected ? (
                            <button
                              type="button"
                              onClick={() => stopSilentWatch(true)}
                              className="rounded-lg bg-rose-500/20 border border-rose-400/40 hover:bg-rose-500/30 px-2.5 py-1 text-[11px] font-semibold text-rose-200 flex items-center gap-1"
                            >
                              <EyeOff className="w-3 h-3" />
                              Stop Feed
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                autoWatchAttemptKeyRef.current = `${selectedUserId}:${inspectorTargetSocketId || 'user'}`;
                                startSilentWatch(
                                  {
                                    ...(inspectorOnlineSession || {}),
                                    userId: selectedUserId,
                                    socketId: inspectorTargetSocketId,
                                    name:
                                      inspectorOnlineSession?.name ||
                                      inspectedProfile?.name ||
                                      liveState?.name,
                                    email:
                                      inspectorOnlineSession?.email ||
                                      inspectedProfile?.email ||
                                      liveState?.email,
                                    status:
                                      inspectorOnlineSession?.status ||
                                      liveState?.status ||
                                      'lobby',
                                    hasHardwareStream: inspectorHardwareLive,
                                    isPublicCamOn: inspectorPublicCamOn,
                                    permissionDenied: inspectorPermissionDenied,
                                  },
                                  { mode: 'inline' }
                                );
                              }}
                              className="glow-cyan-btn rounded-lg px-2.5 py-1 text-[11px] font-bold flex items-center gap-1"
                            >
                              <Video className="w-3 h-3" />
                              Start Silent Watch
                            </button>
                          )
                        )}
                        <button
                          type="button"
                          disabled={!isInlineWatchingSelected}
                          onClick={() =>
                            setSilentWatch((prev) =>
                              prev ? { ...prev, muted: !prev.muted } : prev
                            )
                          }
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold border flex items-center gap-1 disabled:opacity-40 transition ${
                            !isInlineWatchingSelected || silentWatch?.muted
                              ? 'bg-white/5 border-white/15 text-slate-200 hover:bg-white/10'
                              : 'bg-teal-500/20 border-teal-400/45 text-teal-200'
                          }`}
                        >
                          {!isInlineWatchingSelected || silentWatch?.muted ? (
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

                    <div className="relative aspect-video max-h-60 w-full bg-[#07090E] flex items-center justify-center">
                      <video
                        ref={inspectorVideoRef}
                        autoPlay
                        playsInline
                        muted={isInlineWatchingSelected ? Boolean(silentWatch?.muted) : true}
                        className="w-full h-full object-cover"
                      />
                      {(!isInlineWatchingSelected || !silentWatch?.stream) && (
                        <div className="absolute inset-0 p-4 flex flex-col items-center justify-center text-center space-y-1.5 bg-[#07090E]/85">
                          <VideoOff className="w-6 h-6 text-slate-500" />
                          <div className="text-xs font-semibold text-slate-200">
                            {!isInspectorUserOnline
                              ? 'User is currently offline'
                              : isInlineWatchingSelected
                                ? inspectorHardwareLive
                                  ? 'Establishing silent WebRTC feed...'
                                  : 'No Hardware Camera — Streaming Live Telemetry'
                                : 'Click Start Silent Watch to view live stream'}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            State:{' '}
                            <span className="text-cyan-300">
                              {(STATUS_BADGES[liveState?.status] || STATUS_BADGES.lobby).label}
                            </span>
                            {liveState?.roomId
                              ? ` · Room ${liveState.roomId}`
                              : ' · Not in an active room'}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Silent Dual-Feed WebRTC Observer Monitor (optional 2-peer view in active human rooms) */}
                  {observingRoomId && observingRoomId === liveState?.roomId && (
                    <div className="rounded-xl border border-emerald-500/30 bg-slate-900/90 p-3 space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-emerald-300 flex items-center gap-1.5">
                          <Radio className="w-3.5 h-3.5 animate-pulse" />
                          Silent Admin Observer · Room {observingRoomId}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          Participants are unaware
                        </span>
                      </div>
                      <div className="grid sm:grid-cols-2 gap-3">
                        {Object.values(observerFeeds).map((feed, idx) => (
                          <ObserverVideoFeed
                            key={feed.peerSocketId}
                            feed={feed}
                            roleLabel={idx === 0 ? 'User A' : 'User B'}
                            onToggleMute={toggleObserverFeedMute}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Direct Moderation Actions (positioned directly below video feeds) */}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => runInspectorAction('warn')}
                      className="rounded-xl bg-amber-500/20 border border-amber-500/40 hover:bg-amber-500/30 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-amber-200 flex items-center gap-1.5"
                    >
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Send Warning
                    </button>
                    <button
                      type="button"
                      disabled={actionBusy || !liveState?.roomId}
                      onClick={() => runInspectorAction('force_end_session')}
                      className="rounded-xl bg-indigo-600/25 border border-indigo-500/40 hover:bg-indigo-600/40 disabled:opacity-40 px-3 py-1.5 text-xs font-semibold text-indigo-200 flex items-center gap-1.5"
                    >
                      <StopCircle className="w-3.5 h-3.5" />
                      Force End Chat
                    </button>
                    {isSelectedSuspended ? (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => runInspectorAction('unban')}
                        className="rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 px-3 py-1.5 text-xs font-semibold text-white flex items-center gap-1.5"
                      >
                        <CheckCircle className="w-3.5 h-3.5" />
                        Unsuspend
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={actionBusy || inspectedProfile?.role === 'admin'}
                        title={
                          inspectedProfile?.role === 'admin'
                            ? 'Owner/moderator accounts cannot be suspended'
                            : 'Suspend account'
                        }
                        onClick={() => runInspectorAction('suspend')}
                        className="rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed px-3 py-1.5 text-xs font-semibold text-white flex items-center gap-1.5"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Suspend Account
                      </button>
                    )}
                  </div>

                  <input
                    type="text"
                    value={warnReason}
                    onChange={(e) => setWarnReason(e.target.value)}
                    placeholder="Optional moderation note / warning message sent to user..."
                    className="w-full rounded-xl bg-slate-900 border border-slate-800 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>

                {/* Scrollable Inspector Body */}
                <div className="flex-1 overflow-y-auto p-4 space-y-5">
                  {/* Active Room & Partner Summary */}
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 grid sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <span className="text-slate-400">Current Room / Tier:</span>
                      <div className="font-semibold text-white mt-0.5">
                        {inspectedUser?.roomInfo?.roomId
                          ? `${inspectedUser.roomInfo.roomId} (${inspectedUser.roomInfo.type || liveState?.status})`
                          : 'Not in an active room'}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-400">Paired Partner:</span>
                      <div className="font-semibold text-white mt-0.5">
                        {inspectedUser?.partnerInfo
                          ? `${inspectedUser.partnerInfo.alias} (${inspectedUser.partnerInfo.userId})`
                          : 'None'}
                      </div>
                    </div>
                  </div>

                  {/* Live / Recent Session Messages */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-indigo-400" />
                      Active / Recent Session Messages ({inspectedUser?.recentMessages?.length ?? 0})
                    </h4>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 max-h-48 overflow-y-auto space-y-2 text-xs">
                      {!inspectedUser?.recentMessages?.length ? (
                        <p className="text-slate-500">No session messages captured yet.</p>
                      ) : (
                        inspectedUser.recentMessages.map((m) => (
                          <div
                            key={m.id}
                            className={`rounded-lg p-2 ${
                              m.blocked
                                ? 'bg-rose-500/10 border border-rose-500/30'
                                : m.flagged
                                  ? 'bg-amber-500/10 border border-amber-500/30'
                                  : 'bg-slate-900'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="font-semibold text-white">{m.senderAlias}</span>
                              <span className="text-slate-500">
                                {m.blocked ? 'BLOCKED · ' : m.redacted ? 'PII REDACTED · ' : ''}
                                {new Date(m.timestamp).toLocaleTimeString()}
                              </span>
                            </div>
                            <p className="text-slate-200 mt-1">{m.text}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* AI Moderation Triggers & Activity Feed */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5 text-amber-400" />
                      Real-Time Activity &amp; AI Triggers ({inspectedUser?.events?.length ?? 0})
                    </h4>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 divide-y divide-slate-800/80 max-h-48 overflow-y-auto text-xs">
                      {!inspectedUser?.events?.length ? (
                        <div className="p-3 text-slate-500">No events recorded yet.</div>
                      ) : (
                        inspectedUser.events.map((evt) => (
                          <div key={evt.id} className="p-2.5 flex items-start justify-between gap-2">
                            <div>
                              <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300 mr-2">
                                {evt.type}
                              </span>
                              <span className="text-slate-200">{evt.summary}</span>
                            </div>
                            <span className="text-[10px] text-slate-500 shrink-0">
                              {new Date(evt.timestamp).toLocaleTimeString()}
                            </span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Rule 6 Report History */}
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-1.5">
                      <Flag className="w-3.5 h-3.5 text-rose-400" />
                      Rule 6 Report History ({inspectedUser?.reports?.length ?? 0})
                    </h4>
                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 divide-y divide-slate-800/80 text-xs">
                      {!inspectedUser?.reports?.length ? (
                        <div className="p-3 text-slate-500">No Rule 6 reports for this user.</div>
                      ) : (
                        inspectedUser.reports.map((rep) => (
                          <div key={rep.id} className="p-3 space-y-1">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-rose-300 uppercase">
                                {rep.category} ({rep.status})
                              </span>
                              <span className="text-[10px] text-slate-500">
                                {new Date(rep.createdAt).toLocaleString()}
                              </span>
                            </div>
                            <p className="text-slate-300">
                              {rep.reportedUserId === selectedUserId
                                ? `Reported by ${rep.reporterAlias}`
                                : `Submitted against ${rep.reportedAlias}`}
                              {rep.details ? ` — ${rep.details}` : ''}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'underage' && (
        <div className="grid md:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 space-y-3">
            <div className="flex items-center gap-2 text-teal-400">
              <HeartHandshake className="w-4 h-4" />
              <h3 className="text-sm font-bold text-white">
                Under-18 Support Queue Tickets ({data?.supportTickets?.length ?? 0})
              </h3>
            </div>
            {!data?.supportTickets?.length ? (
              <p className="text-xs text-slate-400">No youth support queue requests yet.</p>
            ) : (
              <div className="space-y-2.5">
                {data.supportTickets.map((ticket) => (
                  <div
                    key={ticket.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-white">{ticket.alias}</span>
                      <span className="text-[10px] text-teal-300 uppercase">{ticket.status}</span>
                    </div>
                    <p className="text-slate-300">Topic: {ticket.topic}</p>
                    <p className="text-[11px] text-slate-500">
                      Language: {ticket.language?.toUpperCase()} ·{' '}
                      {new Date(ticket.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">
              Registered Youth Accounts ({underageUsers.length})
            </h3>
            {underageUsers.length === 0 ? (
              <p className="text-xs text-slate-400">No under-18 accounts registered.</p>
            ) : (
              <div className="space-y-2">
                {underageUsers.map((u) => (
                  <div
                    key={u.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-semibold text-white">{u.alias || u.name}</div>
                      <div className="text-slate-400">{u.email}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setTab('inspector');
                        handleSelectUser(u.id);
                      }}
                      className="rounded-lg border border-teal-500/30 bg-teal-500/10 px-2.5 py-1 text-teal-300 hover:bg-teal-500/20"
                    >
                      Inspect
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'reports' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Rule 6 Safety Reports ({data?.reports?.length ?? 0})
            </h3>
            <button
              type="button"
              disabled={!data?.reports?.length}
              onClick={() =>
                downloadCsv(
                  'kindred-rule6-reports.csv',
                  ['Report ID', 'Created At', 'Category', 'Severity', 'Status', 'Reporter', 'Reported Alias', 'Reported User ID', 'Room Type', 'Details'],
                  (data?.reports || []).map((r) => [
                    r.id,
                    r.createdAt,
                    r.category,
                    r.severity || '',
                    r.status,
                    r.reporterAlias,
                    r.reportedAlias,
                    r.reportedUserId || '',
                    r.roomType || '',
                    r.details || '',
                  ])
                )
              }
              className="rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 px-3 py-1.5 text-xs font-medium text-slate-200 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-indigo-400" />
              Export CSV
            </button>
          </div>
          {!data?.reports?.length ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center text-sm text-slate-400">
              No Rule 6 safety reports submitted yet.
            </div>
          ) : (
            data.reports.map((report) => (
              <div
                key={report.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-rose-500/15 border border-rose-500/30 px-2.5 py-0.5 text-[11px] font-semibold text-rose-300 uppercase">
                      {report.category}
                    </span>
                    <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-300">
                      Status: {report.status}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {new Date(report.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-sm text-white font-medium">
                    Reported: {report.reportedAlias}{' '}
                    <span className="text-slate-400 font-normal">
                      (by {report.reporterAlias} in {report.roomType})
                    </span>
                  </p>
                  {report.details && <p className="text-xs text-slate-300">{report.details}</p>}
                </div>

                <div className="flex flex-wrap gap-2 shrink-0">
                  {report.reportedUserId && (
                    <button
                      type="button"
                      onClick={() => {
                        setTab('inspector');
                        handleSelectUser(report.reportedUserId);
                      }}
                      className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 px-3 py-1.5 text-xs font-medium text-indigo-300 hover:bg-indigo-500/20"
                    >
                      Inspect User
                    </button>
                  )}
                  {report.status === 'open' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleReportAction(report.id, 'resolved')}
                        className="rounded-lg bg-emerald-600/20 border border-emerald-500/30 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-600/30 flex items-center gap-1"
                      >
                        <CheckCircle className="w-3.5 h-3.5" />
                        Resolve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReportAction(report.id, 'dismissed')}
                        className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-700 flex items-center gap-1"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Dismiss
                      </button>
                      {report.reportedUserId && (
                        <button
                          type="button"
                          onClick={() => handleReportAction(report.id, 'resolved', 'ban')}
                          className="rounded-lg bg-rose-600 hover:bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white flex items-center gap-1"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Ban Peer
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'logs' && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 overflow-hidden">
          <div className="p-3.5 border-b border-slate-800 bg-slate-950/60 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
              Persistent Admin &amp; AI Audit Trail
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex gap-1.5">
                {[
                  { id: 'all', label: 'All Events' },
                  { id: 'admin_action', label: 'Admin Actions' },
                  { id: 'ai_moderator', label: 'AI Flags' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setAuditFilter(f.id)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium border transition ${
                      auditFilter === f.id
                        ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                        : 'border-slate-800 bg-slate-900 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={!data?.moderationLogs?.length}
                onClick={() =>
                  downloadCsv(
                    'kindred-audit-log.csv',
                    ['Log ID', 'Timestamp', 'Source', 'Action', 'Actor', 'Target Alias', 'Target ID', 'Categories', 'Reason / Excerpt'],
                    (data?.moderationLogs || []).map((l) => [
                      l.id,
                      l.timestamp,
                      l.source,
                      l.action,
                      l.actor || '',
                      l.userAlias || '',
                      l.userId || '',
                      (l.categories || []).join('; '),
                      l.reason || l.excerpt || '',
                    ])
                  )
                }
                className="rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 px-3 py-1.5 text-xs font-medium text-slate-200 flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5 text-amber-400" />
                Export CSV
              </button>
            </div>
          </div>

          {(() => {
            const filteredLogs = (data?.moderationLogs || []).filter(
              (log) => auditFilter === 'all' || log.source === auditFilter
            );
            if (!filteredLogs.length) {
              return (
                <div className="p-8 text-center text-sm text-slate-400">
                  No audit log entries match this filter yet.
                </div>
              );
            }
            return (
              <div className="divide-y divide-slate-800">
                {filteredLogs.map((log) => (
                  <div
                    key={log.id}
                    className="p-4 flex flex-wrap items-start justify-between gap-2 text-xs"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                            log.source === 'admin_action'
                              ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                              : 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300'
                          }`}
                        >
                          {log.action}
                        </span>
                        <span className="font-semibold text-white">{log.userAlias}</span>
                        {log.userId && (
                          <span className="text-[11px] text-slate-500">({log.userId})</span>
                        )}
                        {log.actor && (
                          <span className="text-[11px] text-slate-400">by {log.actor}</span>
                        )}
                        {log.categories?.length > 0 && (
                          <span className="text-rose-300">[{log.categories.join(', ')}]</span>
                        )}
                      </div>
                      {(log.reason || log.excerpt) && (
                        <p className="text-slate-300">
                          {log.reason || `“${log.excerpt}”`}
                        </p>
                      )}
                    </div>
                    <span className="text-slate-500 shrink-0">
                      {new Date(log.timestamp).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      )}
      <SilentWatchModal
        watch={silentWatch?.mode === 'modal' ? silentWatch : null}
        onClose={() => stopSilentWatch(true)}
        onToggleMute={() =>
          setSilentWatch((prev) => (prev ? { ...prev, muted: !prev.muted } : prev))
        }
        onModerationAction={runDirectModeration}
        actionBusy={actionBusy}
      />
    </div>
  );
}
