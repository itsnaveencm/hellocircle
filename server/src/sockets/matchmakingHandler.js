const crypto = require('crypto');
const storage = require('../config/storage');
const rateLimiter = require('../middleware/rateLimiter');
const { isAdminUser, resolveUserFromToken } = require('../middleware/authMiddleware');
const { sanitizeUser } = require('../controllers/authController');

const QUEUE_RATE_LIMIT = Number(process.env.QUEUE_RATE_LIMIT) || 30;
const QUEUE_RATE_WINDOW_MS = Number(process.env.QUEUE_RATE_WINDOW_MS) || 60000;

function createMatchmakingState() {
  return {
    // Map<socketId, { socketId, userId, email, mode, status: 'idle'|'queue'|'in-call', roomId, joinedAt, skipCount, camOn, micOn, age_verified, policy_accepted_at, isAdmin }>
    connectedUsers: new Map(),
    // Array<socketId>
    normalQueue: [],
    // Array<socketId>
    flingQueue: [],
    // Map<roomId, { roomId, mode: 'normal'|'fling', users: [socketA, socketB], messages: [], activeGame: null, viewMode: 'cam'|'game', travelRequestFrom: null, adminObservers: Set<adminSocketId>, createdAt }>
    activeRooms: new Map(),
    notifyAdmins: null,
  };
}

function registerConnectedUser(state, socket) {
  const entry = {
    socketId: socket.id,
    userId: socket.user.id,
    email: socket.user.email,
    isGuest: Boolean(socket.user.isGuest),
    displayTag: socket.user.isGuest ? `Guest (${socket.user.id.slice(0, 14)})` : null,
    supabaseAuthenticated: Boolean(socket.user.supabaseAuthenticated),
    mode: 'normal',
    status: 'idle',
    roomId: null,
    joinedAt: Date.now(),
    skipCount: 0,
    camOn: false,
    micOn: false,
    age_verified: Boolean(socket.user.age_verified),
    policy_accepted_at: socket.user.policy_accepted_at || null,
    isAdmin: isAdminUser(socket.user),
  };
  state.connectedUsers.set(socket.id, entry);
  return entry;
}

function removeFromAllQueues(state, socketId) {
  state.normalQueue = state.normalQueue.filter((sid) => sid !== socketId);
  state.flingQueue = state.flingQueue.filter((sid) => sid !== socketId);
  const entry = state.connectedUsers.get(socketId);
  if (entry && entry.status === 'queue') {
    entry.status = 'idle';
  }
}

function findRoomBySocket(state, socketId) {
  const user = state.connectedUsers.get(socketId);
  if (user?.roomId && state.activeRooms.has(user.roomId)) {
    return state.activeRooms.get(user.roomId);
  }
  for (const room of state.activeRooms.values()) {
    if (room.users.includes(socketId)) return room;
  }
  return null;
}

function clearRoomTimers(room) {
  if (!room) return;
  if (room.gameTimer) {
    clearTimeout(room.gameTimer);
    room.gameTimer = null;
  }
  if (room.travelTimer) {
    clearTimeout(room.travelTimer);
    room.travelTimer = null;
  }
}

function leaveCurrentRoom(io, state, socketOrId, reason = 'partner_left') {
  const socketId = typeof socketOrId === 'string' ? socketOrId : socketOrId?.id;
  if (!socketId) return null;

  const room = findRoomBySocket(state, socketId);
  const callerEntry = state.connectedUsers.get(socketId);
  if (callerEntry) {
    callerEntry.status = 'idle';
    callerEntry.roomId = null;
  }

  if (!room) return null;

  const roomId = room.roomId;
  clearRoomTimers(room);

  // Immediately clear ephemeral room state
  if (Array.isArray(room.messages)) {
    room.messages.length = 0;
  }
  room.messages = [];
  room.activeGame = null;
  room.travelRequestFrom = null;

  const callerSocket = io.sockets.sockets.get(socketId);
  if (callerSocket) {
    callerSocket.leave(roomId);
  }

  const partnerMsg = reason === 'skipped' ? 'Partner skipped' : 'Partner disconnected';

  for (const peerSocketId of room.users) {
    if (peerSocketId === socketId) continue;
    const peerEntry = state.connectedUsers.get(peerSocketId);
    if (peerEntry) {
      peerEntry.status = 'idle';
      peerEntry.roomId = null;
    }
    const peerSocket = io.sockets.sockets.get(peerSocketId);
    if (peerSocket) {
      peerSocket.leave(roomId);
      peerSocket.emit('matchmaking:partner-left', {
        roomId,
        reason,
        message: partnerMsg,
      });
    }
  }

  if (room.adminObservers && room.adminObservers.size > 0) {
    for (const adminSocketId of room.adminObservers) {
      const adminSocket = io.sockets.sockets.get(adminSocketId);
      if (adminSocket) {
        adminSocket.leave(`observe:${roomId}`);
        adminSocket.emit('admin:room_closed', { roomId, reason });
        adminSocket.emit('admin:observe_room_ended', { roomId, reason });
      }
    }
    room.adminObservers.clear();
  }

  state.activeRooms.delete(roomId);
  return roomId;
}

function buildPartnerSummary(entry) {
  return {
    socketId: entry.socketId,
    userId: entry.userId,
    camOn: Boolean(entry.camOn),
    micOn: Boolean(entry.micOn),
    age_verified: Boolean(entry.age_verified),
  };
}

function pairSocketsIntoRoom(io, state, socketAId, socketBId, mode = 'normal') {
  const socketA = io.sockets.sockets.get(socketAId);
  const socketB = io.sockets.sockets.get(socketBId);
  const userA = state.connectedUsers.get(socketAId);
  const userB = state.connectedUsers.get(socketBId);

  if (!socketA || !socketB || !userA || !userB) {
    return null;
  }

  if (mode === 'fling' && [socketA, socketB].some(s => s.user.isGuest || !s.user.supabaseAuthenticated || !s.user.age_verified)) return null;
  removeFromAllQueues(state, socketAId);
  removeFromAllQueues(state, socketBId);

  const resolvedMode = mode === 'fling' ? 'fling' : 'normal';
  const roomId = `room_${crypto.randomUUID().slice(0, 10)}`;

  const room = {
    roomId,
    mode: resolvedMode,
    users: [socketAId, socketBId],
    messages: [],
    activeGame: null,
    viewMode: 'cam',
    travelRequestFrom: null,
    adminObservers: new Set(),
    createdAt: Date.now(),
    gameTimer: null,
    travelTimer: null,
  };

  state.activeRooms.set(roomId, room);

  userA.status = 'in-call';
  userA.mode = resolvedMode;
  userA.roomId = roomId;

  userB.status = 'in-call';
  userB.mode = resolvedMode;
  userB.roomId = roomId;

  if (resolvedMode === 'fling') {
    userA.camOn = false;
    userA.micOn = false;
    userB.camOn = false;
    userB.micOn = false;
  }

  socketA.join(roomId);
  socketB.join(roomId);

  socketA.emit('matchmaking:matched', {
    roomId,
    mode: resolvedMode,
    viewMode: 'cam',
    isInitiator: true,
    mySocketId: socketAId,
    partner: buildPartnerSummary(userB),
  });

  socketB.emit('matchmaking:matched', {
    roomId,
    mode: resolvedMode,
    viewMode: 'cam',
    isInitiator: false,
    mySocketId: socketBId,
    partner: buildPartnerSummary(userA),
  });

  broadcastPresence(io, state);
  state.notifyAdmins?.();
  return room;
}

function broadcastPresence(io, state) {
  const onlineCount = state.connectedUsers.size;
  const activeRooms = state.activeRooms.size;
  io.emit('presence:count', { onlineCount, activeRooms });
  io.emit('presence:update', {
    onlineCount,
    activeRooms,
    queues: {
      normal: state.normalQueue.length,
      fling: state.flingQueue.length,
    },
  });
}

async function enqueueOrMatch(io, state, socket, requestedMode) {
  if (requestedMode === 'fling' && (socket.user.isGuest || !socket.user.supabaseAuthenticated)) return socket.emit('matchmaking:error', { code: 'SIGN_IN_REQUIRED', message: 'Sign in & verify 18+ to unlock Fling.' });
  const freshUser = socket.user.isGuest ? socket.user : { ...((await storage.getUser(socket.user.id)) || socket.user), supabaseAuthenticated: socket.user.supabaseAuthenticated };
  if (!socket.connected) return;
  socket.user = freshUser;

  if (freshUser.is_banned) {
    socket.emit('admin:banned', { reason: 'Account is banned.' });
    socket.disconnect(true);
    return;
  }

  const userEntry = state.connectedUsers.get(socket.id) || registerConnectedUser(state, socket);
  userEntry.age_verified = Boolean(freshUser.age_verified);
  userEntry.policy_accepted_at = freshUser.policy_accepted_at || null;

  if (!freshUser.policy_accepted_at) {
    return socket.emit('matchmaking:error', {
      code: 'POLICY_REQUIRED',
      message: 'Please accept the Community Rules & Terms of Service before matching.',
    });
  }

  const mode = requestedMode === 'fling' ? 'fling' : 'normal';
  if (mode === 'fling' && !freshUser.age_verified) {
    return socket.emit('matchmaking:error', {
      code: 'AGE_VERIFICATION_REQUIRED',
      message: 'Fling (18+) requires 18+ age verification.',
    });
  }

  const rate = rateLimiter.check('queue_join', freshUser.id, QUEUE_RATE_LIMIT, QUEUE_RATE_WINDOW_MS);
  if (!rate.allowed) {
    return socket.emit('matchmaking:error', {
      code: 'RATE_LIMIT',
      message: 'Too many queue requests. Please wait a moment.',
    });
  }

  leaveCurrentRoom(io, state, socket, 'switched_queue');
  removeFromAllQueues(state, socket.id);

  userEntry.mode = mode;
  const queue = mode === 'fling' ? state.flingQueue : state.normalQueue;

  // Prune stale disconnected sockets from queue
  while (queue.length > 0 && !io.sockets.sockets.has(queue[0])) {
    queue.shift();
  }

  const matchIdx = queue.findIndex((candSid) => {
    if (candSid === socket.id) return false;
    const candSocket = io.sockets.sockets.get(candSid);
    const candEntry = state.connectedUsers.get(candSid);
    if (!candSocket || !candEntry) return false;
    if (candEntry.userId === freshUser.id) return false;
    if (mode === 'fling' && (candEntry.isGuest || !candEntry.supabaseAuthenticated || !candEntry.age_verified)) return false;
    return true;
  });

  if (matchIdx !== -1) {
    const partnerSid = queue.splice(matchIdx, 1)[0];
    const room = pairSocketsIntoRoom(io, state, partnerSid, socket.id, mode);
    if (room) return;
  }

  queue.push(socket.id);
  userEntry.status = 'queue';
  userEntry.roomId = null;

  socket.emit('matchmaking:queued', {
    mode,
    position: queue.length,
  });

  broadcastPresence(io, state);
  state.notifyAdmins?.();
}

function purgeSocketState(io, state, socket, reason = 'Partner disconnected') {
  if (!socket) return;
  removeFromAllQueues(state, socket.id);
  leaveCurrentRoom(io, state, socket, reason);
  state.connectedUsers.delete(socket.id);
  if (socket.user?.isGuest) {
    for (const key of rateLimiter.buckets.keys()) if (key.endsWith(':' + socket.user.id)) rateLimiter.buckets.delete(key);
  }
  broadcastPresence(io, state);
  state.notifyAdmins?.();
}

function registerMatchmakingHandlers(io, socket, state) {
  // Upgrade the existing transport, keeping the Normal room and peer connections intact.
  let upgrading = false;
  socket.on('session:upgrade', async ({ token, ageVerified } = {}, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    if (!socket.user.isGuest || upgrading || ageVerified !== true) return reply({ ok: false, error: 'Guest session and explicit 18+ confirmation required.' });
    upgrading = true;
    try {
      const user = await resolveUserFromToken(token);
      if (!user?.supabaseAuthenticated || user.is_banned || !socket.connected) return reply({ ok: false, error: 'Please sign in with a confirmed account.' });
      if ([...state.connectedUsers.values()].some(entry => entry.socketId !== socket.id && entry.userId === user.id)) return reply({ ok: false, error: 'Close your other active account session first.' });
      const updated = await storage.upsertUser({ id: user.id, email: user.email, policy_accepted_at: user.policy_accepted_at || socket.user.policy_accepted_at, age_verified: true });
      if (!socket.connected || !updated || updated.is_banned || !updated.age_verified || !updated.policy_accepted_at) return reply({ ok: false, error: 'Upgrade could not be completed.' });
      const oldGuestId = socket.user.id;
      socket.user = { ...updated, supabaseAuthenticated: true, isGuest: false };
      const entry = state.connectedUsers.get(socket.id);
      if (!entry) return reply({ ok: false, error: 'Session disconnected.' });
      Object.assign(entry, { userId: updated.id, email: updated.email, isGuest: false, displayTag: null, supabaseAuthenticated: true, age_verified: true, policy_accepted_at: updated.policy_accepted_at, isAdmin: isAdminUser(socket.user) });
      for (const key of rateLimiter.buckets.keys()) if (key.endsWith(':' + oldGuestId)) rateLimiter.buckets.delete(key);
      if (entry.isAdmin) socket.join('admins');
      state.notifyAdmins?.();
      reply({ ok: true, user: sanitizeUser(socket.user) });
    } catch {
      reply({ ok: false, error: 'Sign-in upgrade failed. Your Normal Chat session is unchanged.' });
    } finally { upgrading = false; }
  });

  socket.on('matchmaking:join', async (payload = {}) => {
    try {
      const requestedMode =
        payload.mode === 'fling' || payload.tier === 'fling' ? 'fling' : 'normal';
      await enqueueOrMatch(io, state, socket, requestedMode);
    } catch {
      socket.emit('matchmaking:error', { message: 'Matchmaking error occurred.' });
    }
  });

  socket.on('matchmaking:skip', async (payload = {}) => {
    try {
      if (payload.mode === 'fling' && (socket.user.isGuest || !socket.user.supabaseAuthenticated)) return socket.emit('matchmaking:error', { code: 'SIGN_IN_REQUIRED', message: 'Sign in & verify 18+ to unlock Fling.' });
      const userEntry = state.connectedUsers.get(socket.id);
      if (userEntry) {
        userEntry.skipCount = (userEntry.skipCount || 0) + 1;
      }
      removeFromAllQueues(state, socket.id);
      leaveCurrentRoom(io, state, socket, 'skipped');
      const nextMode =
        payload.mode === 'fling' || payload.mode === 'normal'
          ? payload.mode
          : userEntry?.mode || 'normal';
      await enqueueOrMatch(io, state, socket, nextMode);
    } catch {
      socket.emit('matchmaking:error', { message: 'Skip failed.' });
    }
  });

  socket.on('matchmaking:leave-queue', () => {
    removeFromAllQueues(state, socket.id);
    const userEntry = state.connectedUsers.get(socket.id);
    if (userEntry && userEntry.status === 'queue') {
      userEntry.status = 'idle';
    }
    socket.emit('matchmaking:queue-left', {});
    broadcastPresence(io, state);
    state.notifyAdmins?.();
  });

  socket.on('disconnect', () => {
    purgeSocketState(io, state, socket, 'Partner disconnected');
  });
}

module.exports = {
  createMatchmakingState,
  registerConnectedUser,
  removeFromAllQueues,
  findRoomBySocket,
  clearRoomTimers,
  leaveCurrentRoom,
  pairSocketsIntoRoom,
  broadcastPresence,
  purgeSocketState,
  registerMatchmakingHandlers,
};
