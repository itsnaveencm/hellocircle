const telemetry = require('../config/telemetry');
const { isAdminUser } = require('../middleware/authMiddleware');

/**
 * WebRTC Peer-to-Peer signaling over Socket.IO.
 * Coordinates SDP offers/answers and ICE candidates (using public Google STUN servers)
 * strictly between two verified members in an eligible adult room, plus silent
 * ADMIN_EMAILS-protected observer relays.
 */
function registerSignalingHandlers(io, socket, state) {
  const safetyAllowed = (id) => {
    const target = io.sockets.sockets.get(id);
    return target?.data.safetyAuthorized === true && !target.user?.isUnderage;
  };
  socket.data.safetyAuthorized = false;
  function revokeSafety() {
    socket.data.safetyAuthorized = false;
    telemetry.updateSessionState(socket.id, { safetyAuthorized: false });
    for (const admin of io.sockets.sockets.values()) {
      if (!isAdminUser(admin.user)) continue;
      admin.data.stopSafetyWatch?.(socket.id);
      const roomId = state.socketToRoom.get(socket.id);
      if (roomId) admin.data.stopSafetyObserve?.(roomId);
    }
    socket.emit('admin:silent-watch:stop', {});
    socket.emit('webrtc:observer_stop', {});
    state.notifyAdmins?.();
  }
  socket.on('session:safety-permission', ({ authorized } = {}, ack) => {
    if (authorized === true && !socket.user?.isUnderage) {
      socket.data.safetyAuthorized = true;
      telemetry.updateSessionState(socket.id, { safetyAuthorized: true });
      state.notifyAdmins?.();
    } else revokeSafety();
    if (typeof ack === 'function') ack({ authorized: socket.data.safetyAuthorized });
  });
  socket.on('disconnecting', revokeSafety);
  function getVerifiedPeer(roomId) {
    if (!roomId) return null;
    const joinedRoomId = state.socketToRoom.get(socket.id);
    if (joinedRoomId !== roomId) return null;
    const room = state.rooms.get(roomId);
    if (!room || room.isSolo || room.type === 'underage_support') return null;
    return room.members.find((m) => m.socketId !== socket.id) || null;
  }

  function isParticipantInObservableRoom(roomId, socketId = socket.id) {
    if (!roomId || !safetyAllowed(socketId)) return null;
    const joinedRoomId = state.socketToRoom.get(socketId);
    if (joinedRoomId !== roomId) return null;
    const room = state.rooms.get(roomId);
    if (!room || room.isSolo || room.type === 'underage_support') return null;
    return room;
  }

  function getAuthorizedObserverSocket(adminSocketId, roomId) {
    if (!adminSocketId || !roomId) return null;
    const adminSocket = io.sockets.sockets.get(adminSocketId);
    if (!adminSocket || !isAdminUser(adminSocket.user)) return null;
    if (!adminSocket.rooms.has(`observe:${roomId}`)) return null;
    return adminSocket;
  }

  socket.on('webrtc:offer', ({ roomId, sdp }) => {
    const peer = getVerifiedPeer(roomId);
    if (!peer || !sdp) return;
    io.to(peer.socketId).emit('webrtc:offer', { roomId, sdp, fromUserId: socket.user.id });
  });

  socket.on('webrtc:answer', ({ roomId, sdp }) => {
    const peer = getVerifiedPeer(roomId);
    if (!peer || !sdp) return;
    io.to(peer.socketId).emit('webrtc:answer', { roomId, sdp, fromUserId: socket.user.id });
  });

  socket.on('webrtc:ice-candidate', ({ roomId, candidate }) => {
    const peer = getVerifiedPeer(roomId);
    if (!peer || !candidate) return;
    io.to(peer.socketId).emit('webrtc:ice-candidate', { roomId, candidate });
  });

  socket.on('webrtc:media-state', ({ roomId, audioEnabled, videoEnabled }) => {
    const updated = telemetry.updateSessionState(socket.id, {
      cameraEnabled: Boolean(videoEnabled),
      micEnabled: Boolean(audioEnabled),
      isPublicCamOn: Boolean(videoEnabled),
      isPublicMicOn: Boolean(audioEnabled),
    });
    const watchRoom = `watch:${socket.id}`;
    if (updated && io.sockets.adapter.rooms.get(watchRoom)?.size > 0) {
      io.to(watchRoom).emit('admin:silent-watch:state', {
        targetSocketId: socket.id,
        session: updated,
      });
    }
    state.notifyAdmins?.();

    const peer = getVerifiedPeer(roomId);
    if (!peer) return;
    io.to(peer.socketId).emit('webrtc:media-state', {
      roomId,
      audioEnabled: Boolean(audioEnabled),
      videoEnabled: Boolean(videoEnabled),
    });
  });

  socket.on('session:presence-state', (payload = {}) => {
    const patch = {};
    if (typeof payload.cameraEnabled === 'boolean') patch.cameraEnabled = payload.cameraEnabled;
    if (typeof payload.micEnabled === 'boolean') patch.micEnabled = payload.micEnabled;
    if (typeof payload.hasHardwareStream === 'boolean') {
      patch.hasHardwareStream = payload.hasHardwareStream;
    }
    if (typeof payload.isPublicCamOn === 'boolean') {
      patch.isPublicCamOn = payload.isPublicCamOn;
    }
    if (typeof payload.isPublicMicOn === 'boolean') {
      patch.isPublicMicOn = payload.isPublicMicOn;
    }
    if (typeof payload.permissionDenied === 'boolean') {
      patch.permissionDenied = payload.permissionDenied;
    }
    const clientState = {};
    if (typeof payload.page === 'string') clientState.page = payload.page.slice(0, 40);
    if (typeof payload.seekingGender === 'string') clientState.seekingGender = payload.seekingGender.slice(0, 24);
    if (typeof payload.seekingCountry === 'string') clientState.seekingCountry = payload.seekingCountry.slice(0, 12);
    if (typeof payload.country === 'string') clientState.country = payload.country.slice(0, 12);
    if (typeof payload.language === 'string') clientState.language = payload.language.slice(0, 10);
    if (Array.isArray(payload.interests)) {
      clientState.interests = payload.interests.slice(0, 8).map((i) => String(i).slice(0, 30));
    }
    if (typeof payload.textOnlyMode === 'boolean') clientState.textOnlyMode = payload.textOnlyMode;
    if (payload.activeGame !== undefined) clientState.activeGame = payload.activeGame;
    patch.clientState = clientState;

    const updated = telemetry.updateSessionState(socket.id, patch);
    if (!updated) return;

    const watchRoom = `watch:${socket.id}`;
    if (io.sockets.adapter.rooms.get(watchRoom)?.size > 0) {
      io.to(watchRoom).emit('admin:silent-watch:state', {
        targetSocketId: socket.id,
        session: updated,
      });
    }
    state.notifyAdmins?.();
  });

  socket.on('webrtc:end-call', ({ roomId }) => {
    const peer = getVerifiedPeer(roomId);
    if (!peer) return;
    io.to(peer.socketId).emit('webrtc:end-call', { roomId });
  });

  // Silent Admin Observer WebRTC relay (strictly ADMIN_EMAILS-protected)
  socket.on('webrtc:observer_offer', ({ roomId, adminSocketId, sdp, hasMedia } = {}) => {
    if (!sdp || !isParticipantInObservableRoom(roomId, socket.id)) return;
    const adminSocket = getAuthorizedObserverSocket(adminSocketId, roomId);
    if (!adminSocket) return;
    adminSocket.emit('webrtc:observer_offer', {
      roomId,
      peerSocketId: socket.id,
      peerUserId: socket.user.id,
      peerAlias: socket.user.alias || socket.user.name,
      sdp,
      hasMedia: Boolean(hasMedia),
      role: 'observer',
    });
  });

  socket.on('webrtc:observer_answer', ({ roomId, peerSocketId, sdp } = {}) => {
    if (!isAdminUser(socket.user) || !sdp || !peerSocketId) return;
    if (!socket.rooms.has(`observe:${roomId}`)) return;
    if (!isParticipantInObservableRoom(roomId, peerSocketId)) return;
    io.to(peerSocketId).emit('webrtc:observer_answer', {
      roomId,
      adminSocketId: socket.id,
      sdp,
      role: 'observer',
    });
  });

  socket.on('webrtc:observer_ice', ({ roomId, adminSocketId, peerSocketId, candidate } = {}) => {
    if (!candidate || !roomId) return;
    if (isAdminUser(socket.user) && peerSocketId) {
      if (!socket.rooms.has(`observe:${roomId}`)) return;
      if (!isParticipantInObservableRoom(roomId, peerSocketId)) return;
      io.to(peerSocketId).emit('webrtc:observer_ice', {
        roomId,
        adminSocketId: socket.id,
        candidate,
        role: 'observer',
      });
      return;
    }

    if (!isParticipantInObservableRoom(roomId, socket.id)) return;
    const adminSocket = getAuthorizedObserverSocket(adminSocketId, roomId);
    if (!adminSocket) return;
    adminSocket.emit('webrtc:observer_ice', {
      roomId,
      peerSocketId: socket.id,
      peerUserId: socket.user.id,
      candidate,
      role: 'observer',
    });
  });

  // Stealth All-User Silent Watch WebRTC relay (strictly ADMIN_EMAILS-protected, works in lobby/queue/room)
  socket.on('admin:silent-watch:answer', ({ watchId, adminSocketId, sdp, hasMedia } = {}) => {
    if (!sdp || !adminSocketId || !watchId || !safetyAllowed(socket.id)) return;
    const adminSocket = io.sockets.sockets.get(adminSocketId);
    if (!adminSocket || !isAdminUser(adminSocket.user)) return;
    if (!adminSocket.rooms.has(`watch:${socket.id}`)) return;
    adminSocket.emit('admin:silent-watch:answer', {
      watchId,
      targetSocketId: socket.id,
      targetUserId: socket.user.id,
      sdp,
      hasMedia: Boolean(hasMedia),
    });
  });

  socket.on('admin:silent-watch:ice', ({ targetSocketId, watchId, adminSocketId, candidate } = {}) => {
    if (!candidate || !watchId) return;
    if (isAdminUser(socket.user) && targetSocketId) {
      if (!safetyAllowed(targetSocketId) || !socket.rooms.has(`watch:${targetSocketId}`)) return;
      io.to(targetSocketId).emit('admin:silent-watch:ice', {
        watchId,
        adminSocketId: socket.id,
        candidate,
      });
      return;
    }

    if (!adminSocketId || !safetyAllowed(socket.id)) return;
    const adminSocket = io.sockets.sockets.get(adminSocketId);
    if (!adminSocket || !isAdminUser(adminSocket.user)) return;
    if (!adminSocket.rooms.has(`watch:${socket.id}`)) return;
    adminSocket.emit('admin:silent-watch:ice', {
      watchId,
      targetSocketId: socket.id,
      targetUserId: socket.user.id,
      candidate,
    });
  });
}

module.exports = {
  registerSignalingHandlers,
};
