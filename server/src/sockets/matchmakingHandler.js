const crypto = require('crypto');
const storage = require('../config/storage');
const telemetry = require('../config/telemetry');
const rateLimiter = require('../middleware/rateLimiter');
const {
  MAX_BOT_SESSIONS,
  countActiveBotSessions,
  pickAvailablePersona,
} = require('../config/aiCompanion');

const MATCH_FALLBACK_MS = Number(process.env.MATCH_FALLBACK_MS) || 5000;
const BOT_FALLBACK_MS = Number(process.env.BOT_FALLBACK_MS) || 12000;
const SILENCE_BREAKER_MS = Number(process.env.SILENCE_BREAKER_MS) || 15000;
const QUEUE_RATE_LIMIT = Number(process.env.QUEUE_RATE_LIMIT) || 4;
const QUEUE_RATE_WINDOW_MS = Number(process.env.QUEUE_RATE_WINDOW_MS) || 60000;

const ICEBREAKER_PROMPTS = [
  'What small habit or hobby has brought you calm or joy this week?',
  'If you could learn any skill overnight without effort, what would you pick and why?',
  'What is a movie, song, or book that changed how you look at something?',
  'Describe your ideal weekend morning in three sentences.',
  'What is one piece of advice you would give to someone starting a new chapter?',
];

const INTEREST_ICEBREAKERS = {
  music: 'Icebreaker for you both (Music): What album or track has been on repeat for you lately?',
  tech: 'Icebreaker for you both (Tech): What tool, app, or side project are you excited about right now?',
  movies: 'Icebreaker for you both (Movies): What film could you rewatch any time without getting tired of it?',
  gaming: 'Icebreaker for you both (Gaming): What game world have you spent the most unforgettable hours in?',
  travel: 'Icebreaker for you both (Travel): Which place you have visited—or dream of visiting—tops your list?',
  'deep talks': 'Icebreaker for you both (Deep Talks): What perspective or belief has changed most for you over the last few years?',
  casual: 'Icebreaker for you both (Casual): What has been the best small highlight of your week so far?',
};

function getTailoredSilencePrompt(sharedInterests = []) {
  for (const tag of sharedInterests) {
    const lower = String(tag).trim().toLowerCase();
    for (const [key, prompt] of Object.entries(INTEREST_ICEBREAKERS)) {
      if (lower.includes(key)) return prompt;
    }
  }
  return 'Quiet start! Quick icebreaker: What is one thing you are looking forward to this week?';
}

function createMatchmakingState() {
  return {
    queues: {
      icebreaker: [],
      open: [],
      underage_support: [],
    },
    rooms: new Map(),
    socketToRoom: new Map(),
  };
}

function clearEntryTimers(entry) {
  if (!entry) return;
  if (entry.fallbackTimer) {
    clearTimeout(entry.fallbackTimer);
    entry.fallbackTimer = null;
  }
  if (entry.botWarmupTimer) {
    clearTimeout(entry.botWarmupTimer);
    entry.botWarmupTimer = null;
  }
}

function removeFromAllQueues(state, socketId) {
  for (const queueName of Object.keys(state.queues)) {
    state.queues[queueName] = state.queues[queueName].filter((entry) => {
      if (entry.socketId === socketId) {
        clearEntryTimers(entry);
        return false;
      }
      return true;
    });
  }
}

const VALID_GENDERS = new Set(['man', 'woman', 'non-binary', 'prefer_not_to_say']);
const VALID_SEEKING = new Set(['everyone', 'women', 'men', 'non-binary']);

function normalizeCountryCode(value, fallback = 'GLOBAL') {
  const clean = String(value || '').trim().toUpperCase();
  if (!clean || clean === 'GLOBAL' || clean === 'ALL') return 'GLOBAL';
  if (/^[A-Z]{2}$/.test(clean)) return clean;
  return fallback;
}

function prefMatchesGender(preference = 'everyone', partnerGender = 'prefer_not_to_say') {
  if (!preference || preference === 'everyone') return true;
  if (preference === 'women') return partnerGender === 'woman';
  if (preference === 'men') return partnerGender === 'man';
  if (preference === 'non-binary') return partnerGender === 'non-binary';
  return true;
}

function isGenderCompatible(candidateA, candidateB) {
  return (
    prefMatchesGender(candidateA.seekingGender, candidateB.gender) &&
    prefMatchesGender(candidateB.seekingGender, candidateA.gender)
  );
}

function prefMatchesCountry(seekingCountry = 'GLOBAL', partnerCountry = 'GLOBAL') {
  if (!seekingCountry || seekingCountry === 'GLOBAL') return true;
  if (!partnerCountry || partnerCountry === 'GLOBAL') return false;
  return seekingCountry === partnerCountry;
}

function isCountryCompatible(candidateA, candidateB) {
  return (
    prefMatchesCountry(candidateA.seekingCountry, candidateB.country) &&
    prefMatchesCountry(candidateB.seekingCountry, candidateA.country)
  );
}

function canPair(candidateA, candidateB) {
  if (candidateA.userId === candidateB.userId && candidateA.socketId === candidateB.socketId) {
    return false;
  }
  // Never mix underage and 18+ users
  if (Boolean(candidateA.isUnderage) !== Boolean(candidateB.isUnderage)) {
    return false;
  }
  if (!isGenderCompatible(candidateA, candidateB)) {
    return false;
  }
  if (!isCountryCompatible(candidateA, candidateB)) {
    return false;
  }
  const aBlocked = candidateA.blockedUserIds || [];
  const bBlocked = candidateB.blockedUserIds || [];
  if (aBlocked.includes(candidateB.userId) || bBlocked.includes(candidateA.userId)) {
    return false;
  }
  return true;
}

function scoreMatch(candidateA, candidateB) {
  let score = 0;
  if (candidateA.language && candidateA.language === candidateB.language) {
    score += 5;
  }
  if (
    candidateA.country &&
    candidateA.country !== 'GLOBAL' &&
    candidateA.country === candidateB.country
  ) {
    score += 4;
  }
  const aFavs = candidateA.favoriteUserIds || [];
  const bFavs = candidateB.favoriteUserIds || [];
  if (aFavs.includes(candidateB.userId) || bFavs.includes(candidateA.userId)) {
    score += 8;
  }
  const listA = (candidateA.interests || []).map((i) => String(i).trim().toLowerCase()).filter(Boolean);
  const listB = (candidateB.interests || []).map((i) => String(i).trim().toLowerCase()).filter(Boolean);
  const setA = new Set(listA);
  for (const interest of listB) {
    if (setA.has(interest)) {
      score += 3;
    } else if (listA.some((a) => a.includes(interest) || interest.includes(a))) {
      score += 1;
    }
  }
  return score;
}

async function pairQueuedUsers(io, state, requestedTier, partner, entry) {
  clearEntryTimers(partner);
  clearEntryTimers(entry);

  const partnerSocket = io.sockets.sockets.get(partner.socketId);
  const entrySocket = io.sockets.sockets.get(entry.socketId);
  if (!partnerSocket || !entrySocket) {
    if (entrySocket) state.queues[requestedTier].push(entry);
    if (partnerSocket) state.queues[requestedTier].push(partner);
    return false;
  }

  const roomId = `room_${crypto.randomUUID().slice(0, 10)}`;
  const sharedInterests = (entry.interests || []).filter((i) => {
    const lowerI = String(i).trim().toLowerCase();
    return (partner.interests || []).some((p) => {
      const lowerP = String(p).trim().toLowerCase();
      return lowerI === lowerP || lowerI.includes(lowerP) || lowerP.includes(lowerI);
    });
  });

  const room = {
    id: roomId,
    type: requestedTier,
    isSolo: false,
    members: [partner, entry],
    promptIndex: 0,
    upgradeConsent: new Set(),
    hasMessages: false,
    sharedInterests,
    silenceTimer: null,
    createdAt: Date.now(),
  };

  if (requestedTier === 'icebreaker') {
    room.silenceTimer = setTimeout(() => {
      if (!state.rooms.has(roomId) || room.hasMessages) return;
      io.to(roomId).emit('chat:message', {
        id: `sys_silence_${Date.now()}`,
        roomId,
        system: true,
        isSilenceBreaker: true,
        text: getTailoredSilencePrompt(sharedInterests),
        timestamp: new Date().toISOString(),
      });
    }, SILENCE_BREAKER_MS);
  }

  state.rooms.set(roomId, room);
  state.socketToRoom.set(partner.socketId, roomId);
  state.socketToRoom.set(entry.socketId, roomId);
  partnerSocket.join(roomId);
  entrySocket.join(roomId);

  await storage.incrementStat('totalMatches', 1);

  const matchedStatus =
    requestedTier === 'icebreaker'
      ? 'tier1_moderated'
      : requestedTier === 'open'
        ? 'tier2_open'
        : 'underage_queue';

  telemetry.updateUserStatus(partner.userId, {
    status: matchedStatus,
    roomId,
    partnerId: entry.userId,
    partnerAlias: entry.alias,
  });
  telemetry.updateUserStatus(entry.userId, {
    status: matchedStatus,
    roomId,
    partnerId: partner.userId,
    partnerAlias: partner.alias,
  });
  telemetry.recordEvent(partner.userId, {
    type: 'room_joined',
    summary: `Matched in ${requestedTier} with ${entry.alias}`,
    meta: { roomId, tier: requestedTier, partnerId: entry.userId },
  });
  telemetry.recordEvent(entry.userId, {
    type: 'room_joined',
    summary: `Matched in ${requestedTier} with ${partner.alias}`,
    meta: { roomId, tier: requestedTier, partnerId: partner.userId },
  });
  state.notifyAdmins?.();

  const webrtcAllowed = requestedTier !== 'underage_support';

  partnerSocket.emit('matchmaking:matched', {
    roomId,
    roomType: requestedTier,
    isSolo: false,
    isInitiator: true,
    webrtcAllowed,
    currentPrompt: ICEBREAKER_PROMPTS[0],
    sharedInterests,
    partner: {
      userId: entry.userId,
      alias: 'Stranger',
      partnerAlias: 'Stranger',
      avatarColor: entry.avatarColor,
      language: entry.language,
      country: entry.country,
      karma: entry.karma ?? 0,
      textOnly: Boolean(entry.textOnly),
      interests: entry.interests,
      isVerified: true,
    },
  });

  entrySocket.emit('matchmaking:matched', {
    roomId,
    roomType: requestedTier,
    isSolo: false,
    isInitiator: false,
    webrtcAllowed,
    currentPrompt: ICEBREAKER_PROMPTS[0],
    sharedInterests,
    partner: {
      userId: partner.userId,
      alias: 'Stranger',
      partnerAlias: 'Stranger',
      avatarColor: partner.avatarColor,
      language: partner.language,
      country: partner.country,
      karma: partner.karma ?? 0,
      textOnly: Boolean(partner.textOnly),
      interests: partner.interests,
      isVerified: true,
    },
  });

  broadcastPresence(io, state);
  return true;
}

function leaveCurrentRoom(io, state, socket, reason = 'partner_left') {
  const roomId = state.socketToRoom.get(socket.id);
  if (!roomId) return;

  const room = state.rooms.get(roomId);
  state.socketToRoom.delete(socket.id);
  socket.leave(roomId);

  telemetry.updateUserStatus(socket.user.id, {
    status: 'lobby',
    roomId: null,
    partnerId: null,
    partnerAlias: null,
  });
  telemetry.recordEvent(socket.user.id, {
    type: 'room_left',
    summary: `Left room ${roomId} (${reason})`,
    meta: { roomId, reason },
  });

  if (!room) return;
  if (room.silenceTimer) {
    clearTimeout(room.silenceTimer);
    room.silenceTimer = null;
  }

  const remaining = room.members.filter((m) => m.socketId !== socket.id);
  room.members = remaining;

  for (const peer of remaining) {
    io.to(peer.socketId).emit('matchmaking:partner-left', {
      roomId,
      reason,
      alias: 'Stranger',
    });
    state.socketToRoom.delete(peer.socketId);
    const peerSocket = io.sockets.sockets.get(peer.socketId);
    if (peerSocket) peerSocket.leave(roomId);

    telemetry.updateUserStatus(peer.userId, {
      status: 'lobby',
      roomId: null,
      partnerId: null,
      partnerAlias: null,
    });
    telemetry.recordEvent(peer.userId, {
      type: 'room_left',
      summary: `Peer disconnected from room ${roomId}`,
      meta: { roomId, reason },
    });
  }

  state.rooms.delete(roomId);
  io.to(`observe:${roomId}`).emit('admin:observe_room_ended', { roomId, reason });
  state.notifyAdmins?.();
}

function broadcastPresence(io, state) {
  const onlineCount = io.sockets.sockets.size;
  const activeRooms = state.rooms.size;
  io.emit('presence:count', { onlineCount, activeRooms });
  io.emit('presence:update', {
    onlineCount,
    activeRooms,
    queues: {
      icebreaker: state.queues.icebreaker.length,
      open: state.queues.open.length,
      underage_support: state.queues.underage_support.length,
    },
  });
}

function findActiveSessionForUser(state, userId, excludeSocketId) {
  if (!userId) return null;
  for (const [tier, queue] of Object.entries(state.queues)) {
    const queued = queue.find((e) => e.userId === userId && e.socketId !== excludeSocketId);
    if (queued) {
      return { socketId: queued.socketId, inQueue: true, inRoom: false, tier };
    }
  }
  for (const [sid, roomId] of state.socketToRoom.entries()) {
    if (sid === excludeSocketId) continue;
    const room = state.rooms.get(roomId);
    if (room && room.members.some((m) => m.userId === userId && m.socketId === sid)) {
      return { socketId: sid, inQueue: false, inRoom: true, tier: room.type, roomId };
    }
  }
  return null;
}

function takeoverUserSession(io, state, newSocket) {
  const userId = newSocket.user.id;
  const otherSocketIds = telemetry
    .getSocketIds(userId)
    .filter((sid) => sid !== newSocket.id);

  // Also scan queues/rooms directly in case a socket just disconnected or raced
  for (const queue of Object.values(state.queues)) {
    for (const entry of queue) {
      if (entry.userId === userId && entry.socketId !== newSocket.id && !otherSocketIds.includes(entry.socketId)) {
        otherSocketIds.push(entry.socketId);
      }
    }
  }

  for (const sid of otherSocketIds) {
    removeFromAllQueues(state, sid);
    const oldSocket = io.sockets.sockets.get(sid);
    if (oldSocket) {
      leaveCurrentRoom(io, state, oldSocket, 'session_taken_over');
      oldSocket.emit('session:taken_over', {
        message: 'This session was taken over from another browser tab.',
      });
    }
  }

  telemetry.updateUserStatus(userId, {
    socketId: newSocket.id,
    status: 'lobby',
    roomId: null,
    partnerId: null,
    partnerAlias: null,
  });
  broadcastPresence(io, state);
  state.notifyAdmins?.();
}

function registerMatchmakingHandlers(io, socket, state) {
  socket.on('session:takeover', () => {
    takeoverUserSession(io, state, socket);
    socket.emit('session:takeover_ready', { ok: true });
  });

  socket.on('matchmaking:join', async (payload = {}) => {
    try {
      const freshUser = (await storage.getUser(socket.user.id)) || socket.user;
      socket.user = freshUser;

      if (!freshUser.onboarded || !freshUser.policyAcceptedAt) {
        return socket.emit('matchmaking:error', {
          message:
            'Please complete onboarding and accept the Terms of Service & Privacy Policy first.',
        });
      }

      if (freshUser.cooldownUntil && freshUser.cooldownUntil > Date.now()) {
        const remainingSec = Math.ceil((freshUser.cooldownUntil - Date.now()) / 1000);
        const mins = Math.ceil(remainingSec / 60);
        return socket.emit('matchmaking:error', {
          message: `Queue cooldown active (${mins} min remaining) due to repeated AI moderation flags.`,
          cooldownUntil: freshUser.cooldownUntil,
        });
      }

      if (payload.takeOver) {
        takeoverUserSession(io, state, socket);
      } else {
        const activeOther = findActiveSessionForUser(state, freshUser.id, socket.id);
        if (activeOther) {
          return socket.emit('session:duplicate_detected', {
            message: 'Active session detected in another tab.',
            ...activeOther,
          });
        }
      }

      if (!payload.switchFromBot) {
        const queueRate = rateLimiter.check(
          'queue_join',
          freshUser.id,
          QUEUE_RATE_LIMIT,
          QUEUE_RATE_WINDOW_MS
        );
        if (!queueRate.allowed) {
          return socket.emit('matchmaking:error', {
            message: `Too many queue joins (max ${QUEUE_RATE_LIMIT}/min). Please wait a moment.`,
          });
        }
      }

      let requestedTier = payload.tier || 'icebreaker';
      if (!['icebreaker', 'open', 'underage_support'].includes(requestedTier)) {
        return socket.emit('matchmaking:error', { message: 'Invalid chat tier requested.' });
      }

      // Enforce strict age isolation
      if (freshUser.isUnderage && requestedTier !== 'underage_support') {
        return socket.emit('matchmaking:error', {
          message: 'Youth safety policy restricts underage accounts to the moderated support queue.',
        });
      }
      if (!freshUser.isUnderage && requestedTier === 'underage_support') {
        return socket.emit('matchmaking:error', {
          message: 'Underage support queue is exclusively reserved for youth users.',
        });
      }

      leaveCurrentRoom(io, state, socket, 'switched_queue');
      removeFromAllQueues(state, socket.id);

      const rawGender = String(payload.gender || freshUser.gender || 'prefer_not_to_say').toLowerCase();
      const rawSeeking = String(payload.seekingGender || freshUser.seekingGender || 'everyone').toLowerCase();
      const resolvedCountry = normalizeCountryCode(payload.country ?? freshUser.country, 'GLOBAL');
      const resolvedSeekingCountry = normalizeCountryCode(
        payload.seekingCountry ?? freshUser.seekingCountry,
        'GLOBAL'
      );

      const entry = {
        socketId: socket.id,
        userId: freshUser.id,
        alias: freshUser.alias || freshUser.name,
        avatarColor: freshUser.avatarColor || '#6366f1',
        language: payload.language || freshUser.language || 'en',
        country: resolvedCountry,
        seekingCountry: resolvedSeekingCountry,
        karma: freshUser.karma ?? 0,
        textOnly: Boolean(payload.textOnly),
        gender: VALID_GENDERS.has(rawGender) ? rawGender : 'prefer_not_to_say',
        seekingGender: VALID_SEEKING.has(rawSeeking) ? rawSeeking : 'everyone',
        interests: Array.isArray(payload.interests) ? payload.interests : freshUser.interests || [],
        isUnderage: Boolean(freshUser.isUnderage),
        blockedUserIds: freshUser.blockedUserIds || [],
        favoriteUserIds: freshUser.favoriteUserIds || [],
        topic: payload.topic || null,
        joinedAt: Date.now(),
      };

      // Solo guided reflection / practice room option for single-user testing or quiet reflection
      if (payload.soloMode) {
        const roomId = `solo_${crypto.randomUUID().slice(0, 8)}`;
        const room = {
          id: roomId,
          type: requestedTier,
          isSolo: true,
          members: [entry],
          promptIndex: 0,
          upgradeConsent: new Set(),
          createdAt: Date.now(),
        };
        state.rooms.set(roomId, room);
        state.socketToRoom.set(socket.id, roomId);
        socket.join(roomId);

        const soloStatus =
          requestedTier === 'icebreaker'
            ? 'tier1_moderated'
            : requestedTier === 'open'
              ? 'tier2_open'
              : 'underage_queue';

        telemetry.updateUserStatus(entry.userId, {
          status: soloStatus,
          roomId,
          partnerId: 'guide_companion',
          partnerAlias:
            requestedTier === 'underage_support'
              ? 'Youth Safety Guide'
              : 'Icebreaker Companion',
        });
        telemetry.recordEvent(entry.userId, {
          type: 'room_joined',
          summary: `Joined solo ${requestedTier} session (${roomId})`,
          meta: { roomId, tier: requestedTier, solo: true },
        });
        state.notifyAdmins?.();

        socket.emit('matchmaking:matched', {
          roomId,
          roomType: requestedTier,
          isSolo: true,
          isInitiator: true,
          webrtcAllowed: false,
          currentPrompt: ICEBREAKER_PROMPTS[0],
          partner: {
            userId: 'guide_companion',
            alias: requestedTier === 'underage_support' ? 'Youth Safety Guide' : 'Icebreaker Companion',
            avatarColor: '#10b981',
            language: entry.language,
            interests: ['Mindful Dialogue', 'Safe Space'],
            isGuide: true,
          },
        });
        broadcastPresence(io, state);
        return;
      }

      const queue = state.queues[requestedTier];
      let bestIndex = -1;
      let bestScore = 0;

      // Pass 1: weighted match (shared interest tag or preferred language)
      for (let i = 0; i < queue.length; i += 1) {
        if (!canPair(entry, queue[i])) continue;
        const score = scoreMatch(entry, queue[i]);
        if (score > bestScore) {
          bestScore = score;
          bestIndex = i;
        }
      }

      // Pass 2: if no tag/language match, pair immediately if a compatible peer already waited >= 5s
      if (bestIndex === -1) {
        const now = Date.now();
        bestIndex = queue.findIndex(
          (cand) => canPair(entry, cand) && now - cand.joinedAt >= MATCH_FALLBACK_MS
        );
      }

      if (bestIndex !== -1) {
        const partner = queue.splice(bestIndex, 1)[0];
        const paired = await pairQueuedUsers(io, state, requestedTier, partner, entry);
        if (!paired) {
          socket.emit('matchmaking:queued', {
            tier: requestedTier,
            position: queue.length,
          });
        }
      } else {
        entry.fallbackTimer = setTimeout(() => {
          const q = state.queues[requestedTier];
          const selfIdx = q.findIndex((e) => e.socketId === entry.socketId);
          if (selfIdx === -1) return;
          const partnerIdx = q.findIndex((cand, idx) => idx !== selfIdx && canPair(entry, cand));
          if (partnerIdx === -1) return;

          const partner = q[partnerIdx];
          q.splice(Math.max(selfIdx, partnerIdx), 1);
          q.splice(Math.min(selfIdx, partnerIdx), 1);
          pairQueuedUsers(io, state, requestedTier, partner, entry).catch(() => {});
        }, MATCH_FALLBACK_MS);

        // 12-Second AI Warm-Up Companion fallback (18+ only, hard-capped at MAX_BOT_SESSIONS = 2)
        if (!entry.isUnderage && (requestedTier === 'icebreaker' || requestedTier === 'open')) {
          entry.botWarmupTimer = setTimeout(() => {
            const q = state.queues[requestedTier];
            const selfIdx = q.findIndex((e) => e.socketId === entry.socketId);
            if (selfIdx === -1) return;
            if (countActiveBotSessions(state) >= MAX_BOT_SESSIONS) return;

            const targetSocket = io.sockets.sockets.get(entry.socketId);
            if (!targetSocket) return;

            q.splice(selfIdx, 1);
            clearEntryTimers(entry);

            const persona = pickAvailablePersona(state, entry.interests);
            const botRoomId = `bot_${crypto.randomUUID().slice(0, 8)}`;
            const botRoom = {
              id: botRoomId,
              type: requestedTier,
              isSolo: false,
              isBot: true,
              botPersona: persona,
              members: [entry],
              promptIndex: 0,
              upgradeConsent: new Set(),
              hasMessages: false,
              recentHistory: [],
              createdAt: Date.now(),
            };

            state.rooms.set(botRoomId, botRoom);
            state.socketToRoom.set(entry.socketId, botRoomId);
            targetSocket.join(botRoomId);

            const botStatus = requestedTier === 'icebreaker' ? 'tier1_moderated' : 'tier2_open';
            telemetry.updateUserStatus(entry.userId, {
              status: botStatus,
              roomId: botRoomId,
              partnerId: persona.userId,
              partnerAlias: persona.alias,
            });
            telemetry.recordEvent(entry.userId, {
              type: 'room_joined',
              summary: `Paired with AI Warm-Up Host ${persona.alias} (${botRoomId})`,
              meta: { roomId: botRoomId, tier: requestedTier, isBot: true },
            });
            state.notifyAdmins?.();
            broadcastPresence(io, state);

            targetSocket.emit('matchmaking:matched', {
              roomId: botRoomId,
              roomType: requestedTier,
              isSolo: false,
              isBot: true,
              isInitiator: true,
              webrtcAllowed: false,
              currentPrompt: ICEBREAKER_PROMPTS[0],
              partner: {
                userId: persona.userId,
                alias: persona.alias,
                displayName: persona.displayName,
                roleTitle: persona.roleTitle,
                avatarColor: persona.avatarColor,
                language: persona.language,
                country: 'GLOBAL',
                karma: 99,
                interests: persona.interests,
                isBot: true,
              },
            });

            setTimeout(() => {
              if (!state.rooms.has(botRoomId)) return;
              const greetingMsg = {
                id: `msg_${crypto.randomUUID().slice(0, 10)}`,
                roomId: botRoomId,
                senderId: persona.userId,
                senderAlias: persona.alias,
                senderColor: persona.avatarColor,
                text: persona.greeting,
                isBot: true,
                timestamp: new Date().toISOString(),
              };
              botRoom.recentHistory.push(greetingMsg);
              io.to(botRoomId).emit('chat:message', greetingMsg);
            }, 800);
          }, BOT_FALLBACK_MS);
        }

        queue.push(entry);

        // Notify any compatible user currently in a bot room that a real human just arrived!
        for (const activeRoom of state.rooms.values()) {
          if (!activeRoom.isBot || activeRoom.members.length !== 1) continue;
          const botRoomHuman = activeRoom.members[0];
          if (canPair(entry, botRoomHuman)) {
            io.to(botRoomHuman.socketId).emit('queue:human_available', {
              roomId: activeRoom.id,
              tier: requestedTier,
              waitingAlias: 'Stranger',
              message: 'Real match found in lobby! Switch Now',
            });
          }
        }

        const queueStatus = requestedTier === 'underage_support' ? 'underage_queue' : 'queue';
        telemetry.updateUserStatus(entry.userId, {
          status: queueStatus,
          roomId: null,
          partnerId: null,
          partnerAlias: null,
        });
        telemetry.recordEvent(entry.userId, {
          type: 'queue_joined',
          summary: `Entered ${requestedTier} matchmaking queue`,
          meta: { tier: requestedTier },
        });
        state.notifyAdmins?.();
        socket.emit('matchmaking:queued', {
          tier: requestedTier,
          position: queue.length,
        });
      }

      broadcastPresence(io, state);
    } catch (err) {
      socket.emit('matchmaking:error', { message: 'Matchmaking error occurred.' });
    }
  });

  socket.on('matchmaking:leave-queue', () => {
    removeFromAllQueues(state, socket.id);
    telemetry.updateUserStatus(socket.user.id, {
      status: 'lobby',
      roomId: null,
      partnerId: null,
      partnerAlias: null,
    });
    telemetry.recordEvent(socket.user.id, {
      type: 'queue_left',
      summary: 'Left matchmaking queue',
    });
    socket.emit('matchmaking:queue-left');
    broadcastPresence(io, state);
    state.notifyAdmins?.();
  });

  socket.on('disconnect', () => {
    removeFromAllQueues(state, socket.id);
    leaveCurrentRoom(io, state, socket, 'disconnected');
    io.to(`watch:${socket.id}`).emit('admin:silent-watch:ended', {
      targetSocketId: socket.id,
      reason: 'target_disconnected',
    });
    telemetry.unregisterConnection(socket.user.id, socket.id);
    broadcastPresence(io, state);
    state.notifyAdmins?.();
  });
}

module.exports = {
  ICEBREAKER_PROMPTS,
  createMatchmakingState,
  leaveCurrentRoom,
  removeFromAllQueues,
  broadcastPresence,
  findActiveSessionForUser,
  takeoverUserSession,
  registerMatchmakingHandlers,
};
