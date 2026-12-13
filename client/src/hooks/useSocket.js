import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

const SOCKET_URL = String(
  import.meta.env.VITE_SOCKET_URL ||
    import.meta.env.VITE_SERVER_URL ||
    import.meta.env.VITE_API_URL ||
    'http://localhost:5000'
)
  .trim()
  .replace(/\/+$/, '');

function buildIceServers() {
  const iceServers = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];

  const turnUrl = import.meta.env.VITE_TURN_URL;
  const turnUsername = import.meta.env.VITE_TURN_USERNAME;
  const turnCredential = import.meta.env.VITE_TURN_CREDENTIAL;

  if (turnUrl) {
    iceServers.push({
      urls: turnUrl
        .split(',')
        .map((u) => u.trim())
        .filter(Boolean),
      ...(turnUsername ? { username: turnUsername } : {}),
      ...(turnCredential ? { credential: turnCredential } : {}),
    });
  } else {
    // Free-tier Open Relay fallback for symmetric NAT traversal across networks
    iceServers.push(
      { urls: 'stun:stun.relay.metered.ca:80' },
      {
        urls: 'turn:openrelay.metered.ca:80',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
      {
        urls: 'turn:openrelay.metered.ca:443',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
      {
        urls: 'turn:openrelay.metered.ca:443?transport=tcp',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      }
    );
  }

  return { iceServers };
}

export const DEFAULT_ICE_SERVERS = buildIceServers();

export function useSocket(token, guestId, guestPolicyAccepted) {
  const sessionKey = guestId || token;
  const authRef = useRef({ token, guestId, guestPolicyAccepted });
  useEffect(() => { authRef.current = token ? { token } : { guestId, guestPolicyAccepted }; }, [token, guestId, guestPolicyAccepted]);
  const socketRef = useRef(null);
  const [socket, setSocket] = useState(null);
  const [connected, setConnected] = useState(false);
  const [connectionError, setConnectionError] = useState(null);
  const [presence, setPresence] = useState({
    onlineCount: 0,
    activeRooms: 0,
    queues: { normal: 0, fling: 0 },
  });

  useEffect(() => {
    if (!sessionKey) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setSocket(null);
      setConnected(false);
      return;
    }

    const instance = io(SOCKET_URL, {
      auth: (callback) => callback(authRef.current),
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 5,
    });

    socketRef.current = instance;
    setSocket(instance);

    instance.on('connect', () => {
      setConnected(true);
      setConnectionError(null);
    });

    instance.on('disconnect', () => {
      setConnected(false);
    });

    instance.on('connect_error', (err) => {
      setConnected(false);
      setConnectionError(err.message || 'Socket connection failed');
    });

    instance.on('presence:update', (payload) => {
      if (payload) setPresence(payload);
    });

    instance.on('presence:count', (payload) => {
      if (payload && typeof payload.onlineCount === 'number') {
        setPresence((prev) => ({
          ...prev,
          onlineCount: payload.onlineCount,
          ...(typeof payload.activeRooms === 'number'
            ? { activeRooms: payload.activeRooms }
            : {}),
        }));
      }
    });

    return () => {
      instance.disconnect();
      socketRef.current = null;
      setSocket(null);
      setConnected(false);
    };
  }, [sessionKey]);

  return {
    socket,
    connected,
    connectionError,
    presence,
  };
}

/**
 * Silent receive-only WebRTC observer peer hook for 2-user rooms.
 * Reuses the user's raw capture MediaStream (never calls getUserMedia) and emits
 * zero UI notifications to room participants.
 */
export function useSilentObserverPeer({
  socket,
  roomId,
  iceServers = DEFAULT_ICE_SERVERS,
  getLocalStream,
  authorized = true,
  authorizationRef,
  onActiveChange,
}) {
  const observerPeersRef = useRef({});
  const pendingIceRef = useRef({});
  const getLocalStreamRef = useRef(getLocalStream);
  const authorizedRef = useRef(authorized);

  useEffect(() => {
    getLocalStreamRef.current = getLocalStream;
  }, [getLocalStream]);

  useEffect(() => {
    authorizedRef.current = authorized;
  }, [authorized]);

  const isAuthorized = useCallback(() => {
    if (authorizationRef) {
      return Boolean(authorizationRef.current || authorizedRef.current);
    }
    return authorizedRef.current !== false;
  }, [authorizationRef]);

  const closeObserverPeer = useCallback(
    (adminSocketId) => {
      const pc = observerPeersRef.current[adminSocketId];
      if (pc) {
        pc.onicecandidate = null;
        pc.ontrack = null;
        pc.close();
        delete observerPeersRef.current[adminSocketId];
        onActiveChange?.(Object.keys(observerPeersRef.current).length > 0);
      }
      delete pendingIceRef.current[adminSocketId];
    },
    [onActiveChange]
  );

  const closeAllObserverPeers = useCallback(() => {
    for (const adminId of Object.keys(observerPeersRef.current)) {
      closeObserverPeer(adminId);
    }
  }, [closeObserverPeer]);

  const negotiateWithObserver = useCallback(
    async (adminSocketId, explicitStream = null) => {
      if (!socket || !roomId || !adminSocketId || !isAuthorized()) return;

      closeObserverPeer(adminSocketId);

      const pc = new RTCPeerConnection(iceServers);
      observerPeersRef.current[adminSocketId] = pc;
      pendingIceRef.current[adminSocketId] = [];

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('webrtc:observer_ice', {
            roomId,
            adminSocketId,
            candidate: event.candidate,
          });
        }
      };

      const stream = explicitStream || getLocalStreamRef.current?.() || null;
      const liveTracks = stream ? stream.getTracks().filter((t) => t.readyState === 'live') : [];
      if (liveTracks.length > 0) {
        liveTracks.forEach((track) => {
          pc.addTrack(track, stream);
        });
      } else {
        pc.addTransceiver('audio', { direction: 'inactive' });
        pc.addTransceiver('video', { direction: 'inactive' });
      }

      onActiveChange?.(liveTracks.length > 0);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (!isAuthorized() || observerPeersRef.current[adminSocketId] !== pc) return;
      socket.emit('webrtc:observer_offer', {
        roomId,
        adminSocketId,
        sdp: offer,
        hasMedia: liveTracks.length > 0,
      });
    },
    [socket, roomId, iceServers, closeObserverPeer, isAuthorized, onActiveChange]
  );

  const syncStreamToObservers = useCallback(
    async (stream) => {
      const adminIds = Object.keys(observerPeersRef.current);
      for (const adminId of adminIds) {
        await negotiateWithObserver(adminId, stream);
      }
    },
    [negotiateWithObserver]
  );

  useEffect(() => {
    if (!socket || !roomId) return undefined;

    const onObserverRequest = ({ roomId: reqRoomId, adminSocketId }) => {
      if (reqRoomId && reqRoomId !== roomId) return;
      if (!adminSocketId) return;
      negotiateWithObserver(adminSocketId).catch(() => {});
    };

    const onObserverAnswer = async ({ roomId: ansRoomId, adminSocketId, sdp }) => {
      if ((ansRoomId && ansRoomId !== roomId) || !adminSocketId || !sdp) return;
      const pc = observerPeersRef.current[adminSocketId];
      if (!pc) return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        const queued = pendingIceRef.current[adminSocketId] || [];
        for (const candidate of queued) {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        }
        pendingIceRef.current[adminSocketId] = [];
      } catch {
        // ignore stale answer
      }
    };

    const onObserverIce = async ({ roomId: iceRoomId, adminSocketId, candidate }) => {
      if ((iceRoomId && iceRoomId !== roomId) || !adminSocketId || !candidate) return;
      const pc = observerPeersRef.current[adminSocketId];
      if (!pc || !pc.remoteDescription) {
        if (!pendingIceRef.current[adminSocketId]) {
          pendingIceRef.current[adminSocketId] = [];
        }
        pendingIceRef.current[adminSocketId].push(candidate);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale ICE
      }
    };

    const onObserverStop = ({ roomId: stopRoomId, adminSocketId } = {}) => {
      if (stopRoomId && stopRoomId !== roomId) return;
      if (adminSocketId) {
        closeObserverPeer(adminSocketId);
      } else {
        closeAllObserverPeers();
      }
    };

    socket.on('webrtc:observer_request', onObserverRequest);
    socket.on('webrtc:observer_answer', onObserverAnswer);
    socket.on('webrtc:observer_ice', onObserverIce);
    socket.on('webrtc:observer_stop', onObserverStop);

    return () => {
      socket.off('webrtc:observer_request', onObserverRequest);
      socket.off('webrtc:observer_answer', onObserverAnswer);
      socket.off('webrtc:observer_ice', onObserverIce);
      socket.off('webrtc:observer_stop', onObserverStop);
      closeAllObserverPeers();
    };
  }, [socket, roomId, negotiateWithObserver, closeObserverPeer, closeAllObserverPeers]);

  useEffect(() => {
    if (authorized === false && !authorizationRef?.current) {
      closeAllObserverPeers();
    }
  }, [authorized, authorizationRef, closeAllObserverPeers]);

  useEffect(() => {
    socket?.on('disconnect', closeAllObserverPeers);
    return () => socket?.off('disconnect', closeAllObserverPeers);
  }, [socket, closeAllObserverPeers]);

  return {
    syncStreamToObservers,
    closeAllObserverPeers,
  };
}

/**
 * Authorized safety monitoring responder for any authenticated user session
 * (Lobby, Searching Queue, or Active Room). Attaches the user's existing local
 * MediaStream tracks (never calls getUserMedia) and reports active monitoring status.
 */
export function useSilentWatchResponder({
  socket,
  iceServers = DEFAULT_ICE_SERVERS,
  getLocalStream,
  authorized, authorizationRef, onActiveChange,
  getPresenceState,
}) {
  const watchPeersRef = useRef({});
  const pendingIceRef = useRef({});
  const getLocalStreamRef = useRef(getLocalStream);
  const getPresenceStateRef = useRef(getPresenceState);

  useEffect(() => {
    getLocalStreamRef.current = getLocalStream;
  }, [getLocalStream]);


  useEffect(() => {
    getPresenceStateRef.current = getPresenceState;
  }, [getPresenceState]);

  const closeWatchPeer = useCallback((watchId) => {
    const entry = watchPeersRef.current[watchId];
    if (entry?.pc) {
      entry.pc.onicecandidate = null;
      entry.pc.close();
    }
    delete watchPeersRef.current[watchId];
    onActiveChange(Object.values(watchPeersRef.current).some(entry => entry.hasMedia));
    delete pendingIceRef.current[watchId];
  }, [onActiveChange]);

  const closeAllWatchPeers = useCallback(() => {
    for (const watchId of Object.keys(watchPeersRef.current)) {
      closeWatchPeer(watchId);
    }
  }, [closeWatchPeer]);

  const syncWatchStream = useCallback(async (stream) => {
    if (!authorizationRef.current) return;
    for (const entry of Object.values(watchPeersRef.current)) {
      const pc = entry?.pc;
      if (!pc) continue;
      try {
        for (const transceiver of pc.getTransceivers()) {
          const kind = transceiver.receiver?.track?.kind || transceiver.sender?.track?.kind;
          if (!kind) continue;
          const track =
            kind === 'audio'
              ? stream?.getAudioTracks?.()[0] || null
              : stream?.getVideoTracks?.()[0] || null;
          if (transceiver.direction === 'sendonly') {
            await transceiver.sender.replaceTrack(track);
          }
        }
      } catch {
        // ignore transient replaceTrack error; admin renegotiation handles inactive->active
      }
    }
  }, [authorizationRef]);

  useEffect(() => {
    if (!socket) return undefined;

    const onWatchOffer = async ({ watchId, adminSocketId, sdp }) => {
      if (!watchId || !adminSocketId || !sdp || !authorizationRef.current) return;
      closeWatchPeer(watchId);

      const pc = new RTCPeerConnection(iceServers);
      watchPeersRef.current[watchId] = { pc, adminSocketId };
      pendingIceRef.current[watchId] = [];

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit('admin:silent-watch:ice', {
            watchId,
            adminSocketId,
            candidate: event.candidate,
          });
        }
      };

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        if (!authorizationRef.current || watchPeersRef.current[watchId]?.pc !== pc) return;
        const stream = getLocalStreamRef.current?.() || null;
        let hasMedia = false;

        for (const transceiver of pc.getTransceivers()) {
          const kind = transceiver.receiver?.track?.kind;
          const track =
            kind === 'audio'
              ? stream?.getAudioTracks?.().find((t) => t.readyState === 'live') || null
              : kind === 'video'
                ? stream?.getVideoTracks?.().find((t) => t.readyState === 'live') || null
                : null;
          if (track) {
            track.enabled = true;
            transceiver.direction = 'sendonly';
            await transceiver.sender.replaceTrack(track);
            hasMedia = true;
          } else {
            transceiver.direction = 'inactive';
          }
        }

        const queued = pendingIceRef.current[watchId] || [];
        for (const cand of queued) {
          await pc.addIceCandidate(new RTCIceCandidate(cand));
        }
        pendingIceRef.current[watchId] = [];

        if (!authorizationRef.current || watchPeersRef.current[watchId]?.pc !== pc) return;
        watchPeersRef.current[watchId].hasMedia = hasMedia;
        onActiveChange(Object.values(watchPeersRef.current).some(entry => entry.hasMedia));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        if (!authorizationRef.current || watchPeersRef.current[watchId]?.pc !== pc) return;
        socket.emit('admin:silent-watch:answer', {
          watchId,
          adminSocketId,
          sdp: answer,
          hasMedia,
        });

        const presenceSnapshot = getPresenceStateRef.current?.();
        if (presenceSnapshot) {
          socket.emit('session:presence-state', presenceSnapshot);
        }
      } catch {
        closeWatchPeer(watchId);
      }
    };

    const onWatchIce = async ({ watchId, candidate }) => {
      if (!watchId || !candidate || !authorizationRef.current) return;
      const entry = watchPeersRef.current[watchId];
      const pc = entry?.pc;
      if (!pc || !pc.remoteDescription) {
        if (!pendingIceRef.current[watchId]) {
          pendingIceRef.current[watchId] = [];
        }
        pendingIceRef.current[watchId].push(candidate);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // ignore stale ICE
      }
    };

    const onWatchStop = ({ watchId } = {}) => {
      if (watchId) {
        closeWatchPeer(watchId);
      } else {
        closeAllWatchPeers();
      }
    };

    socket.on('disconnect', closeAllWatchPeers);
    socket.on('admin:silent-watch:offer', onWatchOffer);
    socket.on('admin:silent-watch:ice', onWatchIce);
    socket.on('admin:silent-watch:stop', onWatchStop);

    return () => {
      socket.off('disconnect', closeAllWatchPeers);
      socket.off('admin:silent-watch:offer', onWatchOffer);
      socket.off('admin:silent-watch:ice', onWatchIce);
      socket.off('admin:silent-watch:stop', onWatchStop);
      closeAllWatchPeers();
    };
  }, [socket, iceServers, closeWatchPeer, closeAllWatchPeers, authorizationRef, onActiveChange]);

  useEffect(() => { if (!authorized) closeAllWatchPeers(); }, [authorized, closeAllWatchPeers]);
  return {
    syncWatchStream,
    closeAllWatchPeers,
  };
}
