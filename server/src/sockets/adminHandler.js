const config = require('../config/env');
const storage = require('../config/storage');
const telemetry = require('../config/telemetry');
const { isAdminUser } = require('../middleware/authMiddleware');
const { sanitizeUser } = require('../controllers/authController');
const {
  leaveCurrentRoom,
  removeFromAllQueues,
  broadcastPresence,
} = require('./matchmakingHandler');

function mapTierToStatus(tier) {
  if (tier === 'icebreaker') return 'tier1_moderated';
  if (tier === 'open') return 'tier2_open';
  if (tier === 'underage_support') return 'underage_queue';
  return 'lobby';
}

async function buildAdminStatePayload(matchmakingState, io) {
  const [reports, moderationLogs, supportTickets] = await Promise.all([
    storage.listReports('all'),
    storage.listModerationLogs(50),
    storage.listSupportTickets(),
  ]);

  const directory = telemetry.getDirectorySnapshot();
  const onlineUsersRoster = telemetry.getOnlineRosterSnapshot();
  return {
    timestamp: new Date().toISOString(),
    metrics: {
      onlineUsers: io ? io.sockets.sockets.size : directory.filter((u) => u.online).length,
      activeRooms: matchmakingState ? matchmakingState.rooms.size : 0,
      openReports: reports.filter((r) => r.status === 'open').length,
      totalReports: reports.length,
      flaggedEvents: moderationLogs.length,
      queuedUnderage: matchmakingState
        ? matchmakingState.queues.underage_support.length
        : 0,
    },
    directory,
    onlineUsersRoster,
    reports: reports.slice(0, 50),
    moderationLogs: moderationLogs.slice(0, 50),
    supportTickets: supportTickets.slice(0, 25),
  };
}

async function emitAdminStateUpdate(io, matchmakingState) {
  if (!io) return;
  const adminRoom = io.sockets.adapter.rooms.get('admins');
  if (!adminRoom || adminRoom.size === 0) return;
  try {
    const payload = await buildAdminStatePayload(matchmakingState, io);
    io.to('admins').emit('admin:state_update', payload);
    io.to('admins').emit('admin:online-users', {
      users: payload.onlineUsersRoster,
      timestamp: payload.timestamp,
    });
  } catch (err) {
    console.error('[admin telemetry] failed to broadcast state_update:', err.message);
  }
}

function isProtectedAdminTarget(targetDb, live) {
  const email = String(targetDb?.email || live?.email || '').trim().toLowerCase();
  if (email && (storage.isAdminEmailCached(email) || config.adminEmails.includes(email))) {
    return true;
  }
  return isAdminUser(targetDb || live);
}

async function inspectUserSnapshot(userId, matchmakingState) {
  const [dbUser, reports, allLogs] = await Promise.all([
    storage.getUser(userId),
    storage.listReports('all'),
    storage.listModerationLogs(200),
  ]);

  const live = telemetry.getLiveUser(userId);
  const onlineSession = telemetry.getOnlineSessionByUserId(userId) || null;
  if (!dbUser && !live && !onlineSession) return null;

  const activeRoomId = live?.roomId || onlineSession?.roomId || null;
  const room = activeRoomId && matchmakingState ? matchmakingState.rooms.get(activeRoomId) : null;

  let partnerInfo = null;
  if (room) {
    if (room.isSolo) {
      partnerInfo = {
        userId: 'guide_companion',
        alias: room.type === 'underage_support' ? 'Youth Safety Guide' : 'Icebreaker Companion',
        isGuide: true,
      };
    } else {
      const peer = room.members.find((m) => m.userId !== userId);
      if (peer) {
        partnerInfo = {
          userId: peer.userId,
          alias: peer.alias,
          language: peer.language,
          isUnderage: peer.isUnderage,
        };
      }
    }
  } else if (live?.partnerId) {
    partnerInfo = { userId: live.partnerId, alias: live.partnerAlias };
  }

  const userReports = reports.filter(
    (r) => r.reportedUserId === userId || r.reporterId === userId
  );
  const aiLogs = allLogs.filter((l) => l.userId === userId);
  const events = telemetry.getEvents(userId);
  const recentMessages = telemetry.getRecentMessages(userId, activeRoomId);

  const baseLiveState = live || {
    userId,
    name: onlineSession?.name || dbUser?.name,
    alias: dbUser?.alias,
    email: onlineSession?.email || dbUser?.email,
    status: onlineSession?.status || 'lobby',
    online: Boolean(onlineSession),
    warningCount: dbUser?.warnings || 0,
    isSuspended: dbUser?.status === 'banned',
  };

  return {
    profile: dbUser ? sanitizeUser(dbUser) : baseLiveState,
    liveState: {
      ...baseLiveState,
      online: Boolean(baseLiveState.online || onlineSession),
      socketId: onlineSession?.socketId || null,
      hasHardwareStream: Boolean(onlineSession?.hasHardwareStream),
      isPublicCamOn: Boolean(onlineSession?.isPublicCamOn),
      isPublicMicOn: Boolean(onlineSession?.isPublicMicOn),
      permissionDenied: Boolean(onlineSession?.permissionDenied),
    },
    onlineSession,
    roomInfo: room
      ? {
          roomId: room.id,
          type: room.type,
          isSolo: room.isSolo,
          createdAt: room.createdAt,
        }
      : activeRoomId
        ? { roomId: activeRoomId }
        : null,
    partnerInfo,
    events,
    recentMessages,
    aiLogs,
    reports: userReports,
  };
}

async function executeAdminModerationAction({
  io,
  matchmakingState,
  targetUserId,
  action,
  reason = '',
  actorEmail = 'admin',
}) {
  const targetDb = await storage.getUser(targetUserId);
  const live = telemetry.getLiveUser(targetUserId);
  if (!targetDb && !live) {
    return { error: 'User not found', status: 404 };
  }

  const targetAlias = targetDb?.alias || targetDb?.name || live?.alias || 'User';
  const targetSocketIds = telemetry.getSocketIds(targetUserId);

  if (action === 'warn') {
    const nextWarnings = (targetDb?.warnings ?? live?.warningCount ?? 0) + 1;
    const nextTrust = Math.max(0, (targetDb?.trustScore ?? live?.trustScore ?? 100) - 15);
    const updatedUser = targetDb
      ? await storage.upsertUser({
          id: targetUserId,
          warnings: nextWarnings,
          trustScore: nextTrust,
        })
      : null;

    telemetry.updateUserStatus(targetUserId, {
      warningCount: nextWarnings,
      trustScore: nextTrust,
    });
    const cleanReason =
      String(reason || '').trim() ||
      'An administrator issued a formal community safety warning.';

    telemetry.recordEvent(targetUserId, {
      type: 'admin_warning',
      severity: 'high',
      summary: `Admin warning issued by ${actorEmail}: ${cleanReason}`,
      meta: { warningCount: nextWarnings, actorEmail },
    });

    await storage.addModerationLog({
      source: 'admin_action',
      action: 'warn',
      userId: targetUserId,
      userAlias: targetAlias,
      actor: actorEmail,
      reason: cleanReason,
    });

    for (const sid of targetSocketIds) {
      const targetSocket = io.sockets.sockets.get(sid);
      if (targetSocket) {
        targetSocket.emit('admin:warning_received', {
          reason: cleanReason,
          warningCount: nextWarnings,
          timestamp: new Date().toISOString(),
        });
      }
    }

    await emitAdminStateUpdate(io, matchmakingState);
    return { ok: true, user: updatedUser ? sanitizeUser(updatedUser) : telemetry.getLiveUser(targetUserId) };
  }

  if (action === 'force_end_session') {
    if (isProtectedAdminTarget(targetDb, live)) {
      return {
        error: 'Owner/moderator accounts cannot be kicked or terminated',
        status: 403,
      };
    }
    const cleanReason =
      String(reason || '').trim() || 'Your active chat session was ended by a safety moderator.';

    for (const sid of targetSocketIds) {
      const targetSocket = io.sockets.sockets.get(sid);
      if (targetSocket) {
        removeFromAllQueues(matchmakingState, sid);
        leaveCurrentRoom(io, matchmakingState, targetSocket, 'moderator_ended');
        targetSocket.emit('admin:session_terminated', {
          reason: cleanReason,
          timestamp: new Date().toISOString(),
        });
      }
    }

    telemetry.updateUserStatus(targetUserId, {
      status: 'lobby',
      roomId: null,
      partnerId: null,
      partnerAlias: null,
    });

    telemetry.recordEvent(targetUserId, {
      type: 'admin_force_ended',
      severity: 'high',
      summary: `Active session force-ended by ${actorEmail}: ${cleanReason}`,
      meta: { actorEmail },
    });

    await storage.addModerationLog({
      source: 'admin_action',
      action: 'force_end',
      userId: targetUserId,
      userAlias: targetAlias,
      actor: actorEmail,
      reason: cleanReason,
    });

    broadcastPresence(io, matchmakingState);
    await emitAdminStateUpdate(io, matchmakingState);
    return { ok: true, user: telemetry.getLiveUser(targetUserId) };
  }

  if (action === 'force_disconnect') {
    if (isProtectedAdminTarget(targetDb, live)) {
      return {
        error: 'Owner/moderator accounts cannot be disconnected or kicked',
        status: 403,
      };
    }

    const cleanReason =
      String(reason || '').trim() || 'Your session was disconnected by Trust & Safety moderation.';

    for (const sid of targetSocketIds) {
      const targetSocket = io.sockets.sockets.get(sid);
      if (targetSocket) {
        removeFromAllQueues(matchmakingState, sid);
        leaveCurrentRoom(io, matchmakingState, targetSocket, 'moderator_disconnected');
        targetSocket.emit('admin:session_terminated', {
          reason: cleanReason,
          timestamp: new Date().toISOString(),
        });
        targetSocket.disconnect(true);
      }
    }

    telemetry.updateUserStatus(targetUserId, {
      online: false,
      socketId: null,
      status: 'lobby',
      roomId: null,
      partnerId: null,
      partnerAlias: null,
    });

    telemetry.recordEvent(targetUserId, {
      type: 'admin_force_disconnected',
      severity: 'high',
      summary: `Force-disconnected by ${actorEmail}: ${cleanReason}`,
      meta: { actorEmail },
    });

    await storage.addModerationLog({
      source: 'admin_action',
      action: 'force_disconnect',
      userId: targetUserId,
      userAlias: targetAlias,
      actor: actorEmail,
      reason: cleanReason,
    });

    broadcastPresence(io, matchmakingState);
    await emitAdminStateUpdate(io, matchmakingState);
    return { ok: true, user: telemetry.getLiveUser(targetUserId) };
  }

  if (action === 'ban' || action === 'suspend') {
    if (isProtectedAdminTarget(targetDb, live)) {
      return {
        error: 'Owner/moderator accounts cannot be suspended',
        status: 403,
      };
    }

    const cleanReason =
      String(reason || '').trim() || 'Account suspended by Trust & Safety moderation.';

    const updatedUser = targetDb
      ? await storage.upsertUser({
          id: targetUserId,
          status: 'banned',
          trustScore: 0,
        })
      : null;

    for (const sid of targetSocketIds) {
      const targetSocket = io.sockets.sockets.get(sid);
      if (targetSocket) {
        removeFromAllQueues(matchmakingState, sid);
        leaveCurrentRoom(io, matchmakingState, targetSocket, 'moderator_suspended');
        targetSocket.emit('admin:account_suspended', {
          reason: cleanReason,
          timestamp: new Date().toISOString(),
        });
        targetSocket.disconnect(true);
      }
    }

    telemetry.updateUserStatus(targetUserId, {
      isSuspended: true,
      trustScore: 0,
      online: false,
      status: 'lobby',
      roomId: null,
      partnerId: null,
      partnerAlias: null,
    });

    telemetry.recordEvent(targetUserId, {
      type: 'admin_suspended',
      severity: 'critical',
      summary: `Account suspended by ${actorEmail}: ${cleanReason}`,
      meta: { actorEmail },
    });

    await storage.addModerationLog({
      source: 'admin_action',
      action: 'suspend',
      userId: targetUserId,
      userAlias: targetAlias,
      actor: actorEmail,
      reason: cleanReason,
    });

    broadcastPresence(io, matchmakingState);
    await emitAdminStateUpdate(io, matchmakingState);
    return { ok: true, user: updatedUser ? sanitizeUser(updatedUser) : telemetry.getLiveUser(targetUserId) };
  }

  if (action === 'unban') {
    const updatedUser = targetDb
      ? await storage.upsertUser({
          id: targetUserId,
          status: 'active',
          trustScore: Math.max(50, targetDb.trustScore || 60),
        })
      : null;

    telemetry.updateUserStatus(targetUserId, {
      isSuspended: false,
      trustScore: updatedUser?.trustScore ?? 60,
    });

    telemetry.recordEvent(targetUserId, {
      type: 'admin_unsuspended',
      severity: 'info',
      summary: `Account unsuspended by ${actorEmail}`,
      meta: { actorEmail },
    });

    await storage.addModerationLog({
      source: 'admin_action',
      action: 'unsuspend',
      userId: targetUserId,
      userAlias: targetAlias,
      actor: actorEmail,
      reason: 'Admin lifted suspension',
    });

    await emitAdminStateUpdate(io, matchmakingState);
    return { ok: true, user: updatedUser ? sanitizeUser(updatedUser) : telemetry.getLiveUser(targetUserId) };
  }

  return { error: 'Unsupported moderation action', status: 400 };
}

function registerAdminHandlers(io, socket, matchmakingState) {
  if (!isAdminUser(socket.user)) return;

  const observedRooms = new Set();
  const watchedTargets = new Map(); // targetSocketId -> watchId

  function stopSilentWatchTarget(targetSocketId) {
    if (!targetSocketId || !watchedTargets.has(targetSocketId)) return;
    const watchId = watchedTargets.get(targetSocketId);
    watchedTargets.delete(targetSocketId);
    socket.leave(`watch:${targetSocketId}`);
    socket.emit('admin:silent-watch:ended', { targetSocketId });
    const targetSocket = io.sockets.sockets.get(targetSocketId);
    if (targetSocket) {
      targetSocket.emit('admin:silent-watch:stop', {
        watchId,
        targetSocketId,
      });
    }
  }

  function stopObservingRoom(roomId) {
    if (!roomId || !observedRooms.has(roomId)) return;
    observedRooms.delete(roomId);
    socket.leave(`observe:${roomId}`);
    socket.emit("admin:observe_room_ended", { roomId });
    const room = matchmakingState.rooms.get(roomId);
    const targetAliases = room ? room.members.map((m) => m.alias).join(' & ') : roomId;
    if (room) {
      for (const member of room.members) {
        io.to(member.socketId).emit('webrtc:observer_stop', {
          roomId,
          adminSocketId: socket.id,
        });
      }
    }
    storage
      .addModerationLog({
        source: 'admin_action',
        action: 'silent_observe_stop',
        userId: roomId,
        userAlias: targetAliases,
        actor: socket.user.email,
        reason: `Stopped silent observation of room ${roomId}`,
      })
      .then(() => emitAdminStateUpdate(io, matchmakingState))
      .catch(() => {});
  }

  socket.data.stopSafetyWatch = stopSilentWatchTarget;
  socket.data.stopSafetyObserve = stopObservingRoom;
  socket.join('admins');
  emitAdminStateUpdate(io, matchmakingState);

  socket.on('admin:observe_room', async ({ roomId } = {}, ack) => {
    if (!isAdminUser(socket.user)) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Forbidden' });
      return;
    }
    const room = roomId ? matchmakingState.rooms.get(roomId) : null;
    if (!room || room.isSolo || room.type === 'underage_support') {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Room is unavailable for live observation.' });
      }
      return;
    }

    // Verify every participant has recorded Terms & Privacy Policy acceptance (policyAcceptedAt)
    for (const member of room.members) {
      const memberRecord = await storage.getUser(member.userId);
      if (!memberRecord?.policyAcceptedAt) {
        if (typeof ack === 'function') {
          ack({
            ok: false,
            error: 'Live observation requires all participants to have accepted the Privacy Policy & Terms.',
          });
        }
        return;
      }
    }

    // Stop observing any previous rooms before joining this room
    for (const prevRoomId of Array.from(observedRooms)) {
      if (prevRoomId !== roomId) stopObservingRoom(prevRoomId);
    }

    if (room.members.some(member => io.sockets.sockets.get(member.socketId)?.data.safetyAuthorized !== true)) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Every participant must authorize safety monitoring.' });
      return;
    }
    observedRooms.add(roomId);
    socket.join(`observe:${roomId}`);

    for (const member of room.members) {
      io.to(member.socketId).emit('webrtc:observer_request', {
        roomId,
        adminSocketId: socket.id,
      });
    }

    await storage.addModerationLog({
      source: 'admin_action',
      action: 'silent_observe_start',
      userId: roomId,
      userAlias: room.members.map((m) => m.alias).join(' & '),
      actor: socket.user.email,
      reason: `Started silent observation of ${room.type} room ${roomId}`,
    });
    emitAdminStateUpdate(io, matchmakingState);

    if (typeof ack === 'function') {
      ack({
        ok: true,
        roomId,
        roomType: room.type,
        participants: room.members.map((m) => ({
          socketId: m.socketId,
          userId: m.userId,
          alias: m.alias,
        })),
      });
    }
  });

  socket.on('admin:stop_observe', ({ roomId } = {}, ack) => {
    if (!isAdminUser(socket.user)) return;
    if (roomId) {
      stopObservingRoom(roomId);
    } else {
      for (const activeId of Array.from(observedRooms)) {
        stopObservingRoom(activeId);
      }
    }
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('disconnect', () => {
    for (const activeId of Array.from(observedRooms)) {
      stopObservingRoom(activeId);
    }
    for (const targetSid of Array.from(watchedTargets.keys())) {
      stopSilentWatchTarget(targetSid);
    }
  });

  socket.on('admin:request_online_users', (ack) => {
    if (!isAdminUser(socket.user)) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Forbidden' });
      return;
    }
    const users = telemetry.getOnlineRosterSnapshot();
    if (typeof ack === 'function') {
      ack({ ok: true, users });
    } else {
      socket.emit('admin:online-users', { users, timestamp: new Date().toISOString() });
    }
  });

  socket.on('admin:silent-watch:start', async ({ targetSocketId, targetUserId } = {}, ack) => {
    if (!isAdminUser(socket.user)) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Forbidden' });
      return;
    }

    let resolvedSocketId = targetSocketId;
    if (!resolvedSocketId && targetUserId) {
      resolvedSocketId =
        telemetry.getOnlineSessionByUserId(targetUserId)?.socketId ||
        telemetry.getSocketIds(targetUserId)[0] ||
        null;
    }

    const targetSocket = resolvedSocketId ? io.sockets.sockets.get(resolvedSocketId) : null;
    if (!targetSocket) {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Target user session is offline.' });
      }
      return;
    }

    if (targetSocket.data.safetyAuthorized !== true || targetSocket.user?.isUnderage) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Safety monitoring is not authorized.' });
      return;
    }
    for (const prevSid of Array.from(watchedTargets.keys())) {
      if (prevSid !== resolvedSocketId) stopSilentWatchTarget(prevSid);
    }

    const watchId = `${socket.id}:${resolvedSocketId}`;
    watchedTargets.set(resolvedSocketId, watchId);
    socket.join(`watch:${resolvedSocketId}`);

    const session = telemetry.getOnlineSession(resolvedSocketId);
    const resolvedUserId = session?.userId || targetSocket.user?.id || targetUserId;
    const snapshot = resolvedUserId
      ? await inspectUserSnapshot(resolvedUserId, matchmakingState)
      : null;

    await storage.addModerationLog({
      source: 'admin_action',
      action: 'silent_watch_start',
      userId: resolvedUserId || resolvedSocketId,
      userAlias: session?.name || targetSocket.user?.alias || targetSocket.user?.name || 'User',
      actor: socket.user.email,
      reason: `Started silent watch (${session?.status || 'lobby'})`,
    });
    emitAdminStateUpdate(io, matchmakingState);

    if (typeof ack === 'function') {
      ack({
        ok: true,
        watchId,
        targetSocketId: resolvedSocketId,
        snapshot: {
          session,
          ...(snapshot || {}),
        },
      });
    }
  });

  socket.on('admin:silent-watch:offer', ({ targetSocketId, watchId, sdp } = {}) => {
    if (!isAdminUser(socket.user) || !targetSocketId || !watchId || !sdp) return;
    if (!socket.rooms.has(`watch:${targetSocketId}`)) return;
    const targetSocket = io.sockets.sockets.get(targetSocketId);
    if (!targetSocket || !targetSocket.data.safetyAuthorized || watchedTargets.get(targetSocketId) !== watchId) return;
    targetSocket.emit('admin:silent-watch:offer', {
      watchId,
      adminSocketId: socket.id,
      sdp,
    });
  });

  socket.on('admin:silent-watch:stop', ({ targetSocketId } = {}, ack) => {
    if (!isAdminUser(socket.user)) return;
    if (targetSocketId) {
      stopSilentWatchTarget(targetSocketId);
    } else {
      for (const sid of Array.from(watchedTargets.keys())) {
        stopSilentWatchTarget(sid);
      }
    }
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('admin:request_state', async (ack) => {
    if (!isAdminUser(socket.user)) return;
    const payload = await buildAdminStatePayload(matchmakingState, io);
    if (typeof ack === 'function') {
      ack({ ok: true, data: payload });
    } else {
      socket.emit('admin:state_update', payload);
    }
  });

  socket.on('admin:inspect_user', async ({ userId } = {}, ack) => {
    if (!isAdminUser(socket.user)) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Forbidden' });
      return;
    }
    if (!userId) {
      if (typeof ack === 'function') ack({ ok: false, error: 'userId is required' });
      return;
    }
    const snapshot = await inspectUserSnapshot(userId, matchmakingState);
    if (!snapshot) {
      if (typeof ack === 'function') ack({ ok: false, error: 'User not found' });
      return;
    }
    if (typeof ack === 'function') {
      ack({ ok: true, data: snapshot });
    } else {
      socket.emit('admin:user_inspected', snapshot);
    }
  });

  socket.on('admin:warn_user', async ({ userId, reason } = {}, ack) => {
    if (!isAdminUser(socket.user)) return;
    const result = await executeAdminModerationAction({
      io,
      matchmakingState,
      targetUserId: userId,
      action: 'warn',
      reason,
      actorEmail: socket.user.email,
    });
    if (typeof ack === 'function') ack(result);
  });

  socket.on('admin:force_end_session', async ({ userId, reason } = {}, ack) => {
    if (!isAdminUser(socket.user)) return;
    const result = await executeAdminModerationAction({
      io,
      matchmakingState,
      targetUserId: userId,
      action: 'force_end_session',
      reason,
      actorEmail: socket.user.email,
    });
    if (typeof ack === 'function') ack(result);
  });

  socket.on('admin:force_disconnect', async ({ userId, reason } = {}, ack) => {
    if (!isAdminUser(socket.user)) return;
    const result = await executeAdminModerationAction({
      io,
      matchmakingState,
      targetUserId: userId,
      action: 'force_disconnect',
      reason,
      actorEmail: socket.user.email,
    });
    if (typeof ack === 'function') ack(result);
  });

  socket.on('admin:suspend_user', async ({ userId, reason } = {}, ack) => {
    if (!isAdminUser(socket.user)) return;
    const result = await executeAdminModerationAction({
      io,
      matchmakingState,
      targetUserId: userId,
      action: 'suspend',
      reason,
      actorEmail: socket.user.email,
    });
    if (typeof ack === 'function') ack(result);
  });

  socket.on('admin:broadcast', async ({ message = '', severity = 'info', clear = false } = {}, ack) => {
    if (!isAdminUser(socket.user)) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Forbidden' });
      return;
    }
    const result = await executeBroadcast({
      io,
      matchmakingState,
      message,
      severity,
      clear,
      actorEmail: socket.user.email,
    });
    if (typeof ack === 'function') ack(result);
  });
}

async function executeBroadcast({
  io,
  matchmakingState,
  message = '',
  severity = 'info',
  clear = false,
  actorEmail = 'admin',
}) {
  const cleanMessage = String(message || '').trim().slice(0, 300);
  if (clear || !cleanMessage) {
    if (matchmakingState) matchmakingState.activeAnnouncement = null;
    io.emit('platform:announcement', null);
    await storage.addModerationLog({
      source: 'admin_action',
      action: 'broadcast',
      userId: 'all_users',
      userAlias: 'Global Platform',
      actor: actorEmail,
      reason: 'Cleared active platform announcement',
    });
    await emitAdminStateUpdate(io, matchmakingState);
    return { ok: true, announcement: null };
  }

  const announcement = {
    id: `ann_${Date.now()}`,
    message: cleanMessage,
    severity: ['info', 'warning', 'urgent'].includes(severity) ? severity : 'info',
    actor: actorEmail,
    timestamp: new Date().toISOString(),
  };

  if (matchmakingState) matchmakingState.activeAnnouncement = announcement;
  io.emit('platform:announcement', announcement);

  await storage.addModerationLog({
    source: 'admin_action',
    action: 'broadcast',
    userId: 'all_users',
    userAlias: 'Global Platform',
    actor: actorEmail,
    reason: cleanMessage,
  });
  await emitAdminStateUpdate(io, matchmakingState);
  return { ok: true, announcement };
}

module.exports = {
  isAdminUser,
  mapTierToStatus,
  buildAdminStatePayload,
  emitAdminStateUpdate,
  inspectUserSnapshot,
  executeAdminModerationAction,
  executeBroadcast,
  registerAdminHandlers,
};
