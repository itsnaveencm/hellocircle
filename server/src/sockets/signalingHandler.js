const { isAdminUser } = require('../middleware/authMiddleware');
const { findRoomBySocket } = require('./matchmakingHandler');

/**
 * WebRTC Peer-to-Peer signaling over Socket.IO + silent 2-user admin observer relay.
 * Participants receive zero UI notifications or media from admin observers.
 */
function registerSignalingHandlers(io, socket, state) {
  function getVerifiedPeerSocketId(roomId) {
    if (!roomId) return null;
    const room = state.activeRooms.get(roomId);
    if (!room || !room.users.includes(socket.id)) return null;
    return room.users.find((sid) => sid !== socket.id) || null;
  }

  function getObservableRoomForParticipant(roomId, participantSocketId) {
    if (!roomId || !participantSocketId) return null;
    const room = state.activeRooms.get(roomId);
    if (!room || room.users.length !== 2 || !room.users.includes(participantSocketId)) {
      return null;
    }
    return room;
  }

  function getAuthorizedObserverSocket(adminSocketId, room) {
    if (!adminSocketId || !room) return null;
    if (!room.adminObservers || !room.adminObservers.has(adminSocketId)) return null;
    const adminSocket = io.sockets.sockets.get(adminSocketId);
    if (!adminSocket || !isAdminUser(adminSocket.user)) return null;
    return adminSocket;
  }

  socket.on('webrtc:offer', ({ roomId, sdp } = {}) => {
    const peerSocketId = getVerifiedPeerSocketId(roomId);
    if (!peerSocketId || !sdp) return;
    io.to(peerSocketId).emit('webrtc:offer', {
      roomId,
      sdp,
      fromSocketId: socket.id,
      fromUserId: socket.user.id,
    });
  });

  socket.on('webrtc:answer', ({ roomId, sdp } = {}) => {
    const peerSocketId = getVerifiedPeerSocketId(roomId);
    if (!peerSocketId || !sdp) return;
    io.to(peerSocketId).emit('webrtc:answer', {
      roomId,
      sdp,
      fromSocketId: socket.id,
      fromUserId: socket.user.id,
    });
  });

  socket.on('webrtc:ice-candidate', ({ roomId, candidate } = {}) => {
    const peerSocketId = getVerifiedPeerSocketId(roomId);
    if (!peerSocketId || !candidate) return;
    io.to(peerSocketId).emit('webrtc:ice-candidate', {
      roomId,
      candidate,
      fromSocketId: socket.id,
    });
  });

  socket.on('webrtc:media-state', ({ roomId, audioEnabled, videoEnabled } = {}) => {
    const entry = state.connectedUsers.get(socket.id);
    if (entry) {
      if (typeof videoEnabled === 'boolean') entry.camOn = videoEnabled;
      if (typeof audioEnabled === 'boolean') entry.micOn = audioEnabled;
    }

    const peerSocketId = getVerifiedPeerSocketId(roomId);
    if (peerSocketId) {
      io.to(peerSocketId).emit('webrtc:media-state', {
        roomId,
        audioEnabled: Boolean(audioEnabled),
        videoEnabled: Boolean(videoEnabled),
      });
    }
    state.notifyAdmins?.();
  });

  socket.on('webrtc:end-call', ({ roomId } = {}) => {
    const peerSocketId = getVerifiedPeerSocketId(roomId);
    if (!peerSocketId) return;
    io.to(peerSocketId).emit('webrtc:end-call', { roomId });
  });

  // Silent 2-User Call Observer WebRTC signaling (strictly cmnaveeen@gmail.com ONLY)
  socket.on('webrtc:observer_offer', ({ roomId, adminSocketId, sdp, hasMedia } = {}) => {
    const room = getObservableRoomForParticipant(roomId, socket.id);
    if (!room || !sdp) return;
    const adminSocket = getAuthorizedObserverSocket(adminSocketId, room);
    if (!adminSocket) return;

    adminSocket.emit('webrtc:observer_offer', {
      roomId,
      peerSocketId: socket.id,
      peerUserId: socket.user.id,
      sdp,
      hasMedia: Boolean(hasMedia),
      role: 'observer',
    });
  });

  socket.on('webrtc:observer_answer', ({ roomId, peerSocketId, sdp } = {}) => {
    if (!isAdminUser(socket.user) || !sdp || !peerSocketId) return;
    const room = getObservableRoomForParticipant(roomId, peerSocketId);
    if (!room || !room.adminObservers?.has(socket.id)) return;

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
      const room = getObservableRoomForParticipant(roomId, peerSocketId);
      if (!room || !room.adminObservers?.has(socket.id)) return;
      io.to(peerSocketId).emit('webrtc:observer_ice', {
        roomId,
        adminSocketId: socket.id,
        candidate,
        role: 'observer',
      });
      return;
    }

    const room = getObservableRoomForParticipant(roomId, socket.id);
    if (!room) return;
    const adminSocket = getAuthorizedObserverSocket(adminSocketId, room);
    if (!adminSocket) return;

    adminSocket.emit('webrtc:observer_ice', {
      roomId,
      peerSocketId: socket.id,
      peerUserId: socket.user.id,
      candidate,
      role: 'observer',
    });
  });

  socket.on('disconnect', () => {
    const room = findRoomBySocket(state, socket.id);
    if (room && room.adminObservers?.has(socket.id)) {
      room.adminObservers.delete(socket.id);
    }
  });
}

module.exports = {
  registerSignalingHandlers,
};
