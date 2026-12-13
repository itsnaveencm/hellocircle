const storage = require('../config/storage');
const { isAdminUser } = require('../middleware/authMiddleware');
const {
  removeFromAllQueues,
  leaveCurrentRoom,
  pairSocketsIntoRoom,
  purgeSocketState,
  broadcastPresence,
} = require('./matchmakingHandler');

function buildAdminStatePayload(io, state) {
  const now = Date.now();
  const connectedUsers = Array.from(state.connectedUsers.values()).sort(
    (a, b) => (b.joinedAt || 0) - (a.joinedAt || 0)
  );

  const mapQueueEntry = (sid) => {
    const u = state.connectedUsers.get(sid);
    if (!u) return null;
    return {
      socketId: u.socketId,
      userId: u.userId,
      email: u.email,
      isGuest: u.isGuest,
      displayTag: u.displayTag,
      mode: u.mode,
      joinedAt: u.joinedAt,
      waitMs: Math.max(0, now - (u.joinedAt || now)),
    };
  };

  const normalQueue = state.normalQueue.map(mapQueueEntry).filter(Boolean);
  const flingQueue = state.flingQueue.map(mapQueueEntry).filter(Boolean);

  const activeRooms = [];
  for (const room of state.activeRooms.values()) {
    if (room.users.length !== 2) continue;
    const users = room.users.map((sid) => state.connectedUsers.get(sid)).filter(Boolean);
    if (users.length !== 2) continue;
    activeRooms.push({
      roomId: room.roomId,
      mode: room.mode,
      viewMode: room.viewMode,
      createdAt: room.createdAt,
      adminObserverCount: room.adminObservers ? room.adminObservers.size : 0,
      users,
    });
  }

  const rescueCandidates = connectedUsers.filter(
    (u) => !u.isAdmin && (u.status === 'queue' || u.status === 'idle')
  );

  return {
    timestamp: new Date(now).toISOString(),
    onlineCount: state.connectedUsers.size,
    connectedUsers,
    normalQueue,
    flingQueue,
    activeRooms,
    rescueCandidates,
  };
}

function emitAdminStateUpdate(io, state) {
  if (!io || !state) return;
  const adminRoom = io.sockets.adapter.rooms.get('admins');
  if (!adminRoom || adminRoom.size === 0) return;
  const payload = buildAdminStatePayload(io, state);
  io.to('admins').emit('admin:state_update', payload);
}

function kickTargetSockets(io, state, { targetSocketId, targetUserId, reason = 'Disconnected by administrator.' }) {
  const targets = [];
  if (targetSocketId) {
    const entry = state.connectedUsers.get(targetSocketId);
    if (entry && entry.isAdmin) {
      return { ok: false, error: 'Cannot kick administrator account.', status: 403 };
    }
    const sock = io.sockets.sockets.get(targetSocketId);
    if (sock) targets.push(sock);
  } else if (targetUserId) {
    for (const [sid, entry] of state.connectedUsers.entries()) {
      if (entry.userId === targetUserId) {
        if (entry.isAdmin) {
          return { ok: false, error: 'Cannot kick administrator account.', status: 403 };
        }
        const sock = io.sockets.sockets.get(sid);
        if (sock) targets.push(sock);
      }
    }
  }

  if (targets.length === 0) {
    return { ok: false, error: 'Target user is not online.', status: 404 };
  }

  for (const targetSocket of targets) {
    targetSocket.emit('admin:kicked', { reason });
    targetSocket.emit('admin:session_terminated', { reason });
    purgeSocketState(io, state, targetSocket, 'Partner disconnected');
    targetSocket.disconnect(true);
  }

  return { ok: true, disconnectedCount: targets.length };
}

async function banTargetUser(io, state, { targetSocketId, targetUserId, email, reason = 'Account banned by administrator.' }) {
  let resolvedUserId = targetUserId || null;
  let resolvedEmail = email ? String(email).trim().toLowerCase() : null;

  if (targetSocketId) {
    const entry = state.connectedUsers.get(targetSocketId);
    if (entry) {
      resolvedUserId = resolvedUserId || entry.userId;
      resolvedEmail = resolvedEmail || entry.email;
    }
  }

  if (resolvedUserId && !resolvedEmail) {
    for (const entry of state.connectedUsers.values()) {
      if (entry.userId === resolvedUserId) {
        resolvedEmail = entry.email;
        break;
      }
    }
  }

  if (storage.isAdminEmail(resolvedEmail)) {
    return { ok: false, error: 'Cannot ban administrator account.', status: 403 };
  }

  if (!resolvedUserId && !resolvedEmail) {
    return { ok: false, error: 'Target userId, socketId, or email is required.', status: 400 };
  }

  const guestTarget = typeof resolvedUserId === 'string' && resolvedUserId.startsWith('guest_');
  let updated = null;
  try {
    if (!guestTarget) updated = await storage.setBanStatus({ userId: resolvedUserId, email: resolvedEmail, isBanned: true });
  } catch { return { ok: false, error: 'Could not save the account restriction. Please try again.', status: 503 }; }

  for (const [sid, entry] of Array.from(state.connectedUsers.entries())) {
    const matchesId = resolvedUserId && entry.userId === resolvedUserId;
    const matchesEmail = resolvedEmail && entry.email === resolvedEmail;
    if (matchesId || matchesEmail || (targetSocketId && sid === targetSocketId)) {
      const targetSocket = io.sockets.sockets.get(sid);
      if (targetSocket) {
        targetSocket.emit('admin:banned', { reason });
        targetSocket.emit('admin:account_suspended', { reason });
        purgeSocketState(io, state, targetSocket, 'Partner disconnected');
        targetSocket.disconnect(true);
      }
    }
  }

  emitAdminStateUpdate(io, state);
  return { ok: true, user: updated };
}

function registerAdminHandlers(io, socket, state) {
  const rejectForbidden = (ack) => {
    if (typeof ack === 'function') ack({ ok: false, error: 'Forbidden: admin access required.' });
  };

  const stopWatchingRoom = (roomId) => {
    if (!roomId) return;
    socket.leave(`observe:${roomId}`);
    const room = state.activeRooms.get(roomId);
    if (room && room.adminObservers?.has(socket.id)) {
      room.adminObservers.delete(socket.id);
      for (const peerSocketId of room.users) {
        io.to(peerSocketId).emit('webrtc:observer_stop', {
          roomId,
          adminSocketId: socket.id,
        });
      }
    }
    socket.emit('admin:observe_room_ended', { roomId });
  };

  const stopAllWatchedRooms = () => {
    for (const room of state.activeRooms.values()) {
      if (room.adminObservers?.has(socket.id)) {
        stopWatchingRoom(room.roomId);
      }
    }
  };

  if (isAdminUser(socket.user)) {
    socket.join('admins');
    socket.emit('admin:state_update', buildAdminStatePayload(io, state));
  }

  socket.on('admin:request_state', (payloadOrAck, maybeAck) => {
    const ack = typeof payloadOrAck === 'function' ? payloadOrAck : maybeAck;
    if (!isAdminUser(socket.user)) return rejectForbidden(ack);
    const payload = buildAdminStatePayload(io, state);
    if (typeof ack === 'function') {
      ack({ ok: true, data: payload });
    } else {
      socket.emit('admin:state_update', payload);
    }
  });

  socket.on('admin:kick', ({ targetSocketId, targetUserId, reason } = {}, ack) => {
    if (!isAdminUser(socket.user)) return rejectForbidden(ack);
    if (targetSocketId && targetSocketId === socket.id) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Cannot kick yourself.' });
      return;
    }
    const result = kickTargetSockets(io, state, { targetSocketId, targetUserId, reason });
    emitAdminStateUpdate(io, state);
    if (typeof ack === 'function') ack(result);
  });

  socket.on('admin:ban', async ({ targetSocketId, targetUserId, email, reason } = {}, ack) => {
    if (!isAdminUser(socket.user)) return rejectForbidden(ack);
    const result = await banTargetUser(io, state, { targetSocketId, targetUserId, email, reason });
    if (typeof ack === 'function') ack(result);
  });

  socket.on('admin:watch', ({ roomId } = {}, ack) => {
    if (!isAdminUser(socket.user)) return rejectForbidden(ack);
    const room = roomId ? state.activeRooms.get(roomId) : null;

    // Strictly 2-user in-call rooms ONLY — reject solo/lobby/queue!
    if (!room || room.users.length !== 2) {
      if (typeof ack === 'function') {
        ack({
          ok: false,
          error: 'Silent watch is available ONLY on active 2-user in-call rooms.',
        });
      }
      return;
    }

    const activePeers = room.users
      .map((sid) => ({ sid, sock: io.sockets.sockets.get(sid), entry: state.connectedUsers.get(sid) }))
      .filter((p) => p.sock && p.entry && p.entry.status === 'in-call');

    if (activePeers.length !== 2) {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Both participants must be actively in-call.' });
      }
      return;
    }

    // Stop watching any other rooms first
    for (const r of state.activeRooms.values()) {
      if (r.roomId !== roomId && r.adminObservers?.has(socket.id)) {
        stopWatchingRoom(r.roomId);
      }
    }

    room.adminObservers.add(socket.id);
    socket.join(`observe:${roomId}`);

    for (const peerSocketId of room.users) {
      io.to(peerSocketId).emit('webrtc:observer_request', {
        roomId,
        adminSocketId: socket.id,
      });
    }

    emitAdminStateUpdate(io, state);

    if (typeof ack === 'function') {
      ack({
        ok: true,
        roomId,
        mode: room.mode,
        users: activePeers.map((p) => p.entry),
      });
    }
  });

  const handleStopWatch = ({ roomId } = {}, ack) => {
    if (!isAdminUser(socket.user)) return rejectForbidden(ack);
    if (roomId) {
      stopWatchingRoom(roomId);
    } else {
      stopAllWatchedRooms();
    }
    emitAdminStateUpdate(io, state);
    if (typeof ack === 'function') ack({ ok: true });
  };

  socket.on('admin:stop_watch', handleStopWatch);
  socket.on('admin:stop-watch', handleStopWatch);

  socket.on('admin:join-user', ({ targetSocketId, targetUserId, mode } = {}, ack) => {
    if (!isAdminUser(socket.user)) return rejectForbidden(ack);

    let targetEntry = targetSocketId ? state.connectedUsers.get(targetSocketId) : null;
    if (!targetEntry && targetUserId) {
      for (const entry of state.connectedUsers.values()) {
        if (entry.userId === targetUserId) {
          targetEntry = entry;
          break;
        }
      }
    }

    if (!targetEntry || targetEntry.socketId === socket.id) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Target user not found.' });
      return;
    }

    if (targetEntry.status !== 'queue' && targetEntry.status !== 'idle') {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'User is already in an active call.' });
      }
      return;
    }

    const targetSocket = io.sockets.sockets.get(targetEntry.socketId);
    if (!targetSocket) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Target socket disconnected.' });
      return;
    }

    stopAllWatchedRooms();
    removeFromAllQueues(state, socket.id);
    leaveCurrentRoom(io, state, socket, 'admin_joined_user');

    let resolvedMode = 'normal';
    if (!targetEntry.isGuest && targetEntry.status === 'queue' && targetEntry.mode === 'fling') {
      resolvedMode = 'fling';
    } else if (!targetEntry.isGuest && mode === 'fling' && targetEntry.age_verified) {
      resolvedMode = 'fling';
    }

    removeFromAllQueues(state, targetEntry.socketId);

    const room = pairSocketsIntoRoom(io, state, targetEntry.socketId, socket.id, resolvedMode);
    if (!room) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Failed to pair with user.' });
      return;
    }

    broadcastPresence(io, state);
    emitAdminStateUpdate(io, state);

    if (typeof ack === 'function') {
      ack({
        ok: true,
        roomId: room.roomId,
        mode: room.mode,
        targetSocketId: targetEntry.socketId,
      });
    }
  });

  socket.on('disconnect', () => {
    if (isAdminUser(socket.user)) {
      stopAllWatchedRooms();
      emitAdminStateUpdate(io, state);
    }
  });
}

module.exports = {
  buildAdminStatePayload,
  emitAdminStateUpdate,
  kickTargetSockets,
  banTargetUser,
  registerAdminHandlers,
};
