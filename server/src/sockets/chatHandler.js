const crypto = require('crypto');
const storage = require('../config/storage');
const telemetry = require('../config/telemetry');
const rateLimiter = require('../middleware/rateLimiter');
const { moderateMessage, moderateMedia } = require('../middleware/aiModerator');
const {
  ICEBREAKER_PROMPTS,
  leaveCurrentRoom,
  broadcastPresence,
} = require('./matchmakingHandler');
const {
  TRUTH_OR_DARE_DECK,
  NEVER_HAVE_I_EVER_DECK,
  HOT_SEAT_DECK,
  WOULD_YOU_RATHER_DECK,
  VIBE_CHECK_PROMPTS,
} = require('./gameDefinitions');

const AUTO_COOLDOWN_MS = Number(process.env.AUTO_COOLDOWN_MS) || 10 * 60 * 1000;
const CHAT_RATE_LIMIT = Number(process.env.CHAT_RATE_LIMIT) || 8;
const CHAT_RATE_WINDOW_MS = Number(process.env.CHAT_RATE_WINDOW_MS) || 10000;
const ADULT_CONSENT_TIMEOUT_MS = 20000;
const GAME_INVITE_TIMEOUT_MS = 25000;

const VALID_GAME_IDS = new Set([
  'truth_or_dare',
  'never_have_i_ever',
  'hot_seat',
  'would_you_rather',
  'vibe_check',
]);

function anonymizeLabel(targetUserId, viewerUserId) {
  if (!targetUserId) return 'Stranger';
  if (targetUserId === viewerUserId) return 'You';
  if (targetUserId === 'guide_companion') return 'Youth Safety Guide';
  return 'Stranger';
}

function serializeAdultConsent(room) {
  const c = room?.adultConsent || {};
  return {
    status: c.status || 'locked',
    requesterId: c.requesterId || null,
    expiresAt: c.expiresAt || null,
  };
}

function getRoomDeckTier(room) {
  return room?.adultConsent?.status === 'unlocked' ? 'spicy' : 'standard';
}

function pickRandomItem(list, excludeItem = null) {
  if (!Array.isArray(list) || list.length === 0) return '';
  if (list.length === 1) return list[0];
  const filtered = excludeItem ? list.filter((x) => x !== excludeItem) : list;
  const pool = filtered.length > 0 ? filtered : list;
  return pool[Math.floor(Math.random() * pool.length)];
}

function createChemistryGame(room, gameId, initiatorUserId) {
  const deckTier = getRoomDeckTier(room);
  const partner = room.members.find((m) => m.userId !== initiatorUserId) || room.members[0];

  if (gameId === 'truth_or_dare') {
    return {
      type: 'truth_or_dare',
      deckTier,
      round: 1,
      activePlayerId: initiatorUserId,
      phase: 'spin', // 'spin' | 'card'
      wheelChoice: null, // 'truth' | 'dare'
      spinNonce: 0,
      burnNonce: 0,
      cardText: null,
      turnDeadline: null,
      swapsUsed: {},
      completedCount: 0,
    };
  }

  if (gameId === 'never_have_i_ever') {
    const deck = NEVER_HAVE_I_EVER_DECK[deckTier];
    return {
      type: 'never_have_i_ever',
      deckTier,
      round: 1,
      cardIndex: 0,
      prompt: deck[0],
      votes: {},
      revealed: false,
      bothHad: false,
      sharedSecrets: 0,
    };
  }

  if (gameId === 'hot_seat') {
    const questions = HOT_SEAT_DECK[deckTier][0];
    const now = Date.now();
    return {
      type: 'hot_seat',
      deckTier,
      round: 1,
      deckIndex: 0,
      speakerId: partner ? partner.userId : initiatorUserId,
      questions,
      questionIndex: 0,
      startedAt: now,
      deadline: now + 60000,
      finished: false,
    };
  }

  if (gameId === 'would_you_rather') {
    const deck = WOULD_YOU_RATHER_DECK[deckTier];
    return {
      type: 'would_you_rather',
      deckTier,
      round: 1,
      promptIndex: 0,
      prompt: deck[0],
      votes: {},
      revealed: false,
      matched: null,
      matchedRounds: 0,
      totalRevealed: 0,
      chemistryPct: 0,
    };
  }

  if (gameId === 'vibe_check') {
    const prompts = VIBE_CHECK_PROMPTS[deckTier];
    const now = Date.now();
    return {
      type: 'vibe_check',
      deckTier,
      round: 1,
      promptIndex: 0,
      prompt: prompts[0],
      startedAt: now,
      deadline: now + 30000,
      smiledById: null,
      smiledElapsedMs: null,
      completed: false,
    };
  }

  return null;
}

function syncActiveGameDeckTier(room) {
  if (!room?.game) return false;
  const nextTier = getRoomDeckTier(room);
  if (room.game.deckTier === nextTier) return false;

  const g = room.game;
  g.deckTier = nextTier;

  if (g.type === 'truth_or_dare' && g.phase === 'card' && g.wheelChoice) {
    g.cardText = pickRandomItem(TRUTH_OR_DARE_DECK[nextTier][g.wheelChoice]);
    g.turnDeadline = Date.now() + 25000;
  } else if (g.type === 'never_have_i_ever' && !g.revealed) {
    const deck = NEVER_HAVE_I_EVER_DECK[nextTier];
    g.prompt = deck[g.cardIndex % deck.length];
  } else if (g.type === 'hot_seat') {
    const decks = HOT_SEAT_DECK[nextTier];
    g.questions = decks[(g.deckIndex || 0) % decks.length];
  } else if (g.type === 'would_you_rather' && !g.revealed) {
    const deck = WOULD_YOU_RATHER_DECK[nextTier];
    g.prompt = deck[(g.promptIndex || 0) % deck.length];
  } else if (g.type === 'vibe_check') {
    const prompts = VIBE_CHECK_PROMPTS[nextTier];
    g.prompt = prompts[(g.promptIndex || 0) % prompts.length];
  }
  return true;
}

function sanitizeGameForMember(game, viewerUserId) {
  if (!game) return null;

  if (game.type === 'truth_or_dare') {
    return {
      ...game,
      activePlayerAlias: anonymizeLabel(game.activePlayerId, viewerUserId),
      isMyTurn: game.activePlayerId === viewerUserId,
      mySwapUsed: Boolean(game.swapsUsed?.[viewerUserId]),
    };
  }

  if (game.type === 'never_have_i_ever') {
    const myVote = game.votes?.[viewerUserId] || null;
    const anonymizedVotes = {};
    if (game.revealed) {
      for (const [uid, choice] of Object.entries(game.votes || {})) {
        anonymizedVotes[uid] = {
          choice,
          alias: anonymizeLabel(uid, viewerUserId),
        };
      }
    }
    return {
      ...game,
      myVote,
      votedUserIds: Object.keys(game.votes || {}),
      votes: anonymizedVotes,
    };
  }

  if (game.type === 'hot_seat') {
    return {
      ...game,
      speakerAlias: anonymizeLabel(game.speakerId, viewerUserId),
      isMyHotSeat: game.speakerId === viewerUserId,
    };
  }

  if (game.type === 'would_you_rather') {
    const myVote = game.votes?.[viewerUserId]?.choice || null;
    const anonymizedVotes = {};
    if (game.revealed) {
      for (const [uid, val] of Object.entries(game.votes || {})) {
        anonymizedVotes[uid] = {
          choice: val.choice,
          alias: anonymizeLabel(uid, viewerUserId),
        };
      }
    }
    return {
      ...game,
      myVote,
      votedUserIds: Object.keys(game.votes || {}),
      votes: anonymizedVotes,
    };
  }

  if (game.type === 'vibe_check') {
    return {
      ...game,
      smiledByAlias: game.smiledById ? anonymizeLabel(game.smiledById, viewerUserId) : null,
    };
  }

  return game;
}

function broadcastGameState(io, roomId, room) {
  if (!room) return;
  for (const member of room.members) {
    const payload = sanitizeGameForMember(room.game, member.userId);
    io.to(member.socketId).emit('game:state', { roomId, game: payload });
    const watchRoom = `watch:${member.socketId}`;
    if (io.sockets.adapter.rooms.get(watchRoom)?.size > 0) {
      io.to(watchRoom).emit('admin:silent-watch:state', {
        targetSocketId: member.socketId,
        activeGame: room.game || null,
      });
    }
  }
}

function broadcastAdultConsent(io, roomId, room, extra = {}) {
  if (!room) return;
  io.to(roomId).emit('room:adult-consent:state', {
    roomId,
    ...serializeAdultConsent(room),
    ...extra,
  });
}

function generateGuideReply(roomType, userText) {
  const lower = userText.toLowerCase();
  if (roomType === 'underage_support') {
    if (lower.includes('stress') || lower.includes('anxious') || lower.includes('school')) {
      return 'Thank you for sharing that. School and social pressure can feel heavy—taking one small step at a time helps. What is one thing within your control today?';
    }
    return 'I hear you. This is a calm, moderated space—feel free to share at your own pace, or explore the verified youth resources listed on the side.';
  }
  return 'Thanks for sharing! That is a thoughtful perspective.';
}

function registerChatHandlers(io, socket, state) {
  socket.on('chat:message', async ({ roomId, text, media } = {}) => {
    const activeRoomId = state.socketToRoom.get(socket.id);
    if (!roomId || activeRoomId !== roomId) {
      return socket.emit('chat:error', { message: 'You are not connected to this chat room.' });
    }

    const rate = rateLimiter.check(
      'chat_message',
      socket.user.id,
      CHAT_RATE_LIMIT,
      CHAT_RATE_WINDOW_MS
    );
    if (!rate.allowed) {
      return socket.emit('chat:moderation-alert', {
        roomId,
        action: 'rate_limit',
        severity: 'medium',
        categories: ['rate_limit'],
        reason: `Slow down — maximum ${CHAT_RATE_LIMIT} messages per ${Math.round(
          CHAT_RATE_WINDOW_MS / 1000
        )} seconds.`,
      });
    }

    const room = state.rooms.get(roomId);
    if (!room) return;

    room.hasMessages = true;
    if (room.silenceTimer) {
      clearTimeout(room.silenceTimer);
      room.silenceTimer = null;
    }

    const adultUnlocked = room.adultConsent?.status === 'unlocked' && !room.members.some((m) => m.isUnderage);

    let sanitizedMedia = null;
    if (media) {
      const mediaCheck = moderateMedia(media, {
        roomType: room.type,
        isUnderage: Boolean(socket.user.isUnderage),
      });
      if (!mediaCheck.allowed) {
        await storage.incrementStat('blockedMessages', 1);
        await storage.addModerationLog({
          source: 'ai_moderator',
          roomId,
          roomType: room.type,
          userId: socket.user.id,
          userAlias: socket.user.alias || socket.user.name,
          action: mediaCheck.action,
          severity: mediaCheck.severity,
          categories: mediaCheck.categories,
          excerpt: `[Media blocked: ${String(media.label || media.type || '').slice(0, 80)}]`,
        });
        state.notifyAdmins?.();
        return socket.emit('chat:moderation-alert', {
          roomId,
          action: mediaCheck.action,
          severity: mediaCheck.severity,
          categories: mediaCheck.categories,
          reason: mediaCheck.reason,
        });
      }
      sanitizedMedia = mediaCheck.sanitizedMedia;
    }

    const rawText = String(text || '').trim();
    const moderation =
      rawText || !sanitizedMedia
        ? moderateMessage(rawText, {
            roomType: room.type,
            isUnderage: Boolean(socket.user.isUnderage),
            adultUnlocked,
          })
        : {
            allowed: true,
            action: 'allow',
            severity: 'none',
            categories: [],
            reason: null,
            sanitizedText: '',
            supportResources: null,
          };

    await storage.incrementStat('totalMessages', 1);

    if (moderation.categories.length > 0) {
      await storage.addModerationLog({
        source: 'ai_moderator',
        roomId,
        roomType: room.type,
        userId: socket.user.id,
        userAlias: socket.user.alias || socket.user.name,
        action: moderation.action,
        severity: moderation.severity,
        categories: moderation.categories,
        excerpt: String(text || '').slice(0, 140),
      });

      telemetry.recordEvent(socket.user.id, {
        type: 'ai_flag',
        severity: moderation.severity,
        summary: `Safety Filter ${moderation.action} [${moderation.categories.join(', ')}]`,
        meta: {
          roomId,
          roomType: room.type,
          action: moderation.action,
          categories: moderation.categories,
          excerpt: String(text || '').slice(0, 140),
        },
      });
      if (!moderation.allowed) {
        const live = telemetry.getLiveUser(socket.user.id);
        const nextWarnCount = (live?.warningCount ?? 0) + 1;
        telemetry.updateUserStatus(socket.user.id, { warningCount: nextWarnCount });
      }
      state.notifyAdmins?.();

      // Auto-Cooldown Escalation: 3 safety flags within a single Tier 1 session
      if (room.type === 'icebreaker') {
        if (!room.aiFlagCounts) room.aiFlagCounts = new Map();
        const nextFlags = (room.aiFlagCounts.get(socket.user.id) || 0) + 1;
        room.aiFlagCounts.set(socket.user.id, nextFlags);

        if (nextFlags >= 3) {
          const cooldownUntil = Date.now() + AUTO_COOLDOWN_MS;
          await storage.upsertUser({
            id: socket.user.id,
            cooldownUntil,
            trustScore: Math.max(0, (socket.user.trustScore ?? 100) - 20),
          });
          await storage.addModerationLog({
            source: 'ai_moderator',
            action: 'auto_cooldown',
            roomId,
            roomType: room.type,
            userId: socket.user.id,
            userAlias: socket.user.alias || socket.user.name,
            severity: 'high',
            categories: ['auto_cooldown'],
            reason: `Auto-ended session and applied 10-minute cooldown after ${nextFlags} safety flags.`,
          });
          telemetry.recordEvent(socket.user.id, {
            type: 'auto_cooldown',
            severity: 'high',
            summary: `Auto-cooldown (10m) triggered after ${nextFlags} safety flags in room ${roomId}`,
            meta: { roomId, cooldownUntil },
          });
          telemetry.updateUserStatus(socket.user.id, {
            cooldownUntil,
            trustScore: Math.max(0, (socket.user.trustScore ?? 100) - 20),
          });

          leaveCurrentRoom(io, state, socket, 'auto_cooldown');
          broadcastPresence(io, state);
          state.notifyAdmins?.();

          socket.emit('admin:session_terminated', {
            reason:
              'Your session was automatically ended after repeated safety flags. A 10-minute queue cooldown is active.',
            cooldownUntil,
            timestamp: new Date().toISOString(),
          });
          return;
        }
      }
    }

    if (!moderation.allowed) {
      await storage.incrementStat('blockedMessages', 1);
      telemetry.recordMessage(socket.user.id, {
        id: `blocked_${crypto.randomUUID().slice(0, 8)}`,
        roomId,
        roomType: room.type,
        senderId: socket.user.id,
        senderAlias: socket.user.alias || socket.user.name,
        text: String(text || '').slice(0, 300),
        flagged: true,
        blocked: true,
        categories: moderation.categories,
        timestamp: new Date().toISOString(),
      });
      socket.emit('chat:moderation-alert', {
        roomId,
        action: moderation.action,
        severity: moderation.severity,
        categories: moderation.categories,
        reason: moderation.reason,
        supportResources: moderation.supportResources,
      });
      return;
    }

    if (moderation.action === 'warn') {
      socket.emit('chat:moderation-alert', {
        roomId,
        action: 'warn',
        severity: moderation.severity,
        categories: moderation.categories,
        reason: moderation.reason,
      });
    }

    const adminMessageRecord = {
      id: `msg_${crypto.randomUUID().slice(0, 10)}`,
      roomId,
      senderId: socket.user.id,
      senderAlias: socket.user.alias || socket.user.name,
      senderColor: socket.user.avatarColor || '#B87D9B',
      text: moderation.sanitizedText,
      media: sanitizedMedia,
      redacted: moderation.categories.includes('pii_redacted'),
      timestamp: new Date().toISOString(),
    };

    const publicMessagePayload = {
      ...adminMessageRecord,
      senderAlias: 'Stranger',
    };

    for (const member of room.members) {
      telemetry.recordMessage(member.userId, {
        ...adminMessageRecord,
        text:
          adminMessageRecord.text ||
          (sanitizedMedia ? `[${sanitizedMedia.type}: ${sanitizedMedia.label}]` : ''),
        roomType: room.type,
        flagged: moderation.categories.length > 0,
      });
    }

    io.to(roomId).emit('chat:message', publicMessagePayload);

    for (const member of room.members) {
      const watchRoom = `watch:${member.socketId}`;
      if (io.sockets.adapter.rooms.get(watchRoom)?.size > 0) {
        io.to(watchRoom).emit('admin:silent-watch:state', {
          targetSocketId: member.socketId,
          newMessage: adminMessageRecord,
        });
      }
    }

    if (room.isSolo && room.type === 'underage_support') {
      setTimeout(() => {
        if (!state.rooms.has(roomId)) return;
        io.to(roomId).emit('chat:message', {
          id: `msg_${crypto.randomUUID().slice(0, 10)}`,
          roomId,
          senderId: 'guide_companion',
          senderAlias: 'Youth Safety Guide',
          senderColor: '#B87D9B',
          text: generateGuideReply(room.type, moderation.sanitizedText),
          isGuide: true,
          timestamp: new Date().toISOString(),
        });
      }, 450);
    }
  });

  socket.on('chat:typing', ({ roomId, isTyping } = {}) => {
    const activeRoomId = state.socketToRoom.get(socket.id);
    if (!roomId || activeRoomId !== roomId) return;
    socket.to(roomId).emit('chat:typing', {
      roomId,
      userId: socket.user.id,
      alias: 'Stranger',
      isTyping: Boolean(isTyping),
    });
  });

  socket.on('icebreaker:next-prompt', ({ roomId } = {}) => {
    const activeRoomId = state.socketToRoom.get(socket.id);
    if (!roomId || activeRoomId !== roomId) return;
    const room = state.rooms.get(roomId);
    if (!room || !['icebreaker', 'open'].includes(room.type)) return;

    room.promptIndex = (room.promptIndex + 1) % ICEBREAKER_PROMPTS.length;
    io.to(roomId).emit('icebreaker:prompt-updated', {
      roomId,
      prompt: ICEBREAKER_PROMPTS[room.promptIndex],
      promptIndex: room.promptIndex,
      requestedBy: 'Stranger',
    });
  });

  // Server-enforced Mutual 18+ Permission State Machine
  socket.on('room:adult-consent:request', ({ roomId } = {}) => {
    const activeRoomId = state.socketToRoom.get(socket.id);
    if (!roomId || activeRoomId !== roomId) return;
    const room = state.rooms.get(roomId);
    if (!room || room.isSolo || room.type === 'underage_support') return;

    const allAdults =
      room.members.length === 2 && room.members.every((m) => !m.isUnderage);
    if (!allAdults) {
      socket.emit('room:adult-consent:error', {
        roomId,
        message: '18+ Chat & Spicy Games require two verified 18+ participants.',
      });
      return;
    }

    if (room.adultConsent?.status === 'unlocked') {
      broadcastAdultConsent(io, roomId, room);
      return;
    }

    if (room.adultConsent?.status === 'pending') {
      broadcastAdultConsent(io, roomId, room);
      return;
    }

    if (room.adultConsent?.timer) {
      clearTimeout(room.adultConsent.timer);
    }

    const expiresAt = Date.now() + ADULT_CONSENT_TIMEOUT_MS;
    const timer = setTimeout(() => {
      const currentRoom = state.rooms.get(roomId);
      if (!currentRoom || currentRoom.adultConsent?.status !== 'pending') return;
      currentRoom.adultConsent = {
        status: 'locked',
        requesterId: null,
        expiresAt: null,
        timer: null,
      };
      broadcastAdultConsent(io, roomId, currentRoom, { expired: true });
    }, ADULT_CONSENT_TIMEOUT_MS);

    room.adultConsent = {
      status: 'pending',
      requesterId: socket.user.id,
      expiresAt,
      timer,
    };
    broadcastAdultConsent(io, roomId, room);
  });

  socket.on('room:adult-consent:respond', ({ roomId, decision } = {}) => {
    const activeRoomId = state.socketToRoom.get(socket.id);
    if (!roomId || activeRoomId !== roomId) return;
    const room = state.rooms.get(roomId);
    if (!room || room.isSolo || room.type === 'underage_support') return;
    if (room.adultConsent?.status !== 'pending') return;
    if (room.adultConsent.requesterId === socket.user.id) return;

    if (room.adultConsent.timer) {
      clearTimeout(room.adultConsent.timer);
      room.adultConsent.timer = null;
    }

    if (decision === 'accept') {
      const allAdults =
        room.members.length === 2 && room.members.every((m) => !m.isUnderage);
      if (!allAdults) {
        room.adultConsent = { status: 'locked', requesterId: null, expiresAt: null, timer: null };
        broadcastAdultConsent(io, roomId, room, { declined: true });
        return;
      }

      room.adultConsent = {
        status: 'unlocked',
        requesterId: room.adultConsent.requesterId,
        expiresAt: null,
        timer: null,
      };
      for (const member of room.members) {
        telemetry.recordEvent(member.userId, {
          type: 'adult_mode_unlocked',
          summary: `Mutual 18+ Chat & Spicy Games unlocked (${roomId})`,
          meta: { roomId },
        });
      }
      if (syncActiveGameDeckTier(room)) {
        broadcastGameState(io, roomId, room);
      }
      broadcastAdultConsent(io, roomId, room, { accepted: true });
      state.notifyAdmins?.();
    } else {
      room.adultConsent = {
        status: 'locked',
        requesterId: null,
        expiresAt: null,
        timer: null,
      };
      broadcastAdultConsent(io, roomId, room, { declined: true });
    }
  });

  socket.on('room:adult-consent:relock', ({ roomId } = {}) => {
    const activeRoomId = state.socketToRoom.get(socket.id);
    if (!roomId || activeRoomId !== roomId) return;
    const room = state.rooms.get(roomId);
    if (!room) return;

    if (room.adultConsent?.timer) {
      clearTimeout(room.adultConsent.timer);
    }
    room.adultConsent = {
      status: 'locked',
      requesterId: null,
      expiresAt: null,
      timer: null,
    };
    if (syncActiveGameDeckTier(room)) {
      broadcastGameState(io, roomId, room);
    }
    broadcastAdultConsent(io, roomId, room, { relocked: true });
  });

  // Mutual 1-Tap Game Invite Handshake
  socket.on('game:invite', ({ roomId, gameId } = {}) => {
    const activeRoomId = state.socketToRoom.get(socket.id);
    if (!roomId || activeRoomId !== roomId) return;
    const room = state.rooms.get(roomId);
    if (!room || room.isSolo || !['icebreaker', 'open'].includes(room.type)) return;
    if (!VALID_GAME_IDS.has(gameId)) return;

    if (room.pendingGameInvite?.timer) {
      clearTimeout(room.pendingGameInvite.timer);
    }

    const expiresAt = Date.now() + GAME_INVITE_TIMEOUT_MS;
    const timer = setTimeout(() => {
      const currentRoom = state.rooms.get(roomId);
      if (!currentRoom || !currentRoom.pendingGameInvite) return;
      currentRoom.pendingGameInvite = null;
      io.to(roomId).emit('game:invite-state', { roomId, invite: null, expired: true });
    }, GAME_INVITE_TIMEOUT_MS);

    room.pendingGameInvite = {
      gameId,
      requesterId: socket.user.id,
      expiresAt,
      timer,
    };

    io.to(roomId).emit('game:invite-state', {
      roomId,
      invite: {
        gameId,
        requesterId: socket.user.id,
        expiresAt,
      },
    });
  });

  socket.on('game:invite-respond', ({ roomId, decision } = {}) => {
    const activeRoomId = state.socketToRoom.get(socket.id);
    if (!roomId || activeRoomId !== roomId) return;
    const room = state.rooms.get(roomId);
    if (!room || !room.pendingGameInvite) return;

    const invite = room.pendingGameInvite;

    if (decision === 'cancel') {
      if (invite.requesterId !== socket.user.id) return;
      if (invite.timer) clearTimeout(invite.timer);
      room.pendingGameInvite = null;
      io.to(roomId).emit('game:invite-state', { roomId, invite: null, cancelled: true });
      return;
    }

    if (invite.requesterId === socket.user.id) return;

    if (invite.timer) clearTimeout(invite.timer);
    room.pendingGameInvite = null;

    if (decision === 'accept') {
      io.to(roomId).emit('game:invite-state', { roomId, invite: null, accepted: true });
      const nextGame = createChemistryGame(room, invite.gameId, invite.requesterId);
      if (nextGame) {
        room.game = nextGame;
        broadcastGameState(io, roomId, room);
      }
    } else {
      io.to(roomId).emit('game:invite-state', { roomId, invite: null, declined: true });
    }
  });

  // 5-Game Interactive Chemistry Suite actions
  socket.on('game:action', ({ roomId, action, payload = {} } = {}) => {
    const activeRoomId = state.socketToRoom.get(socket.id);
    if (!roomId || activeRoomId !== roomId) return;
    const room = state.rooms.get(roomId);
    if (!room || !['icebreaker', 'open'].includes(room.type) || !room.game) return;

    const game = room.game;
    const deckTier = getRoomDeckTier(room);
    game.deckTier = deckTier;
    const partner = room.members.find((m) => m.userId !== socket.user.id);

    if (game.type === 'truth_or_dare') {
      if (action === 'spin') {
        const chosen = ['truth', 'dare'].includes(payload.choice)
          ? payload.choice
          : Math.random() < 0.5
            ? 'truth'
            : 'dare';
        const deck = TRUTH_OR_DARE_DECK[deckTier][chosen];
        game.phase = 'card';
        game.wheelChoice = chosen;
        game.spinNonce = Date.now();
        game.cardText = pickRandomItem(deck, game.cardText);
        game.turnDeadline = Date.now() + 25000;
        broadcastGameState(io, roomId, room);
        return;
      }

      if (action === 'swap') {
        if (game.phase !== 'card' || !game.wheelChoice) return;
        if (game.swapsUsed?.[socket.user.id]) return;
        if (!game.swapsUsed) game.swapsUsed = {};
        game.swapsUsed[socket.user.id] = true;
        game.burnNonce = Date.now();
        const deck = TRUTH_OR_DARE_DECK[deckTier][game.wheelChoice];
        game.cardText = pickRandomItem(deck, game.cardText);
        game.turnDeadline = Date.now() + 25000;
        broadcastGameState(io, roomId, room);
        return;
      }

      if (action === 'next') {
        game.round += 1;
        game.completedCount = (game.completedCount || 0) + 1;
        game.activePlayerId = partner ? partner.userId : socket.user.id;
        game.phase = 'spin';
        game.wheelChoice = null;
        game.cardText = null;
        game.turnDeadline = null;
        broadcastGameState(io, roomId, room);
        return;
      }
    }

    if (game.type === 'never_have_i_ever') {
      if (action === 'vote') {
        if (game.revealed || !['have', 'never'].includes(payload.choice)) return;
        if (!game.votes) game.votes = {};
        game.votes[socket.user.id] = payload.choice;
        const voteEntries = Object.values(game.votes);
        if (voteEntries.length >= 2) {
          game.revealed = true;
          game.bothHad = voteEntries[0] === 'have' && voteEntries[1] === 'have';
          if (game.bothHad) {
            game.sharedSecrets = (game.sharedSecrets || 0) + 1;
          }
        }
        broadcastGameState(io, roomId, room);
        return;
      }

      if (action === 'next') {
        const deck = NEVER_HAVE_I_EVER_DECK[deckTier];
        game.round += 1;
        game.cardIndex = ((game.cardIndex || 0) + 1) % deck.length;
        game.prompt = deck[game.cardIndex];
        game.votes = {};
        game.revealed = false;
        game.bothHad = false;
        broadcastGameState(io, roomId, room);
        return;
      }
    }

    if (game.type === 'hot_seat') {
      if (action === 'next_question') {
        if (game.finished) return;
        if (game.questionIndex < (game.questions?.length || 5) - 1) {
          game.questionIndex += 1;
        } else {
          game.finished = true;
        }
        broadcastGameState(io, roomId, room);
        return;
      }

      if (action === 'next_round') {
        const decks = HOT_SEAT_DECK[deckTier];
        const nextIdx = ((game.deckIndex || 0) + 1) % decks.length;
        const nextSpeaker = room.members.find((m) => m.userId !== game.speakerId);
        const now = Date.now();
        game.round += 1;
        game.deckIndex = nextIdx;
        game.speakerId = nextSpeaker ? nextSpeaker.userId : socket.user.id;
        game.questions = decks[nextIdx];
        game.questionIndex = 0;
        game.startedAt = now;
        game.deadline = now + 60000;
        game.finished = false;
        broadcastGameState(io, roomId, room);
        return;
      }
    }

    if (game.type === 'would_you_rather') {
      if (action === 'vote') {
        if (game.revealed || !['A', 'B'].includes(payload.choice)) return;
        if (!game.votes) game.votes = {};
        game.votes[socket.user.id] = { choice: payload.choice };
        const vals = Object.values(game.votes).map((v) => v.choice);
        if (vals.length >= 2) {
          game.revealed = true;
          game.totalRevealed = (game.totalRevealed || 0) + 1;
          game.matched = vals[0] === vals[1];
          if (game.matched) {
            game.matchedRounds = (game.matchedRounds || 0) + 1;
          }
          game.chemistryPct = Math.round((game.matchedRounds / game.totalRevealed) * 100);
        }
        broadcastGameState(io, roomId, room);
        return;
      }

      if (action === 'next') {
        const deck = WOULD_YOU_RATHER_DECK[deckTier];
        game.round += 1;
        game.promptIndex = ((game.promptIndex || 0) + 1) % deck.length;
        game.prompt = deck[game.promptIndex];
        game.votes = {};
        game.revealed = false;
        game.matched = null;
        broadcastGameState(io, roomId, room);
        return;
      }
    }

    if (game.type === 'vibe_check') {
      if (action === 'smile') {
        if (game.completed || game.smiledById) return;
        game.smiledById = socket.user.id;
        game.smiledElapsedMs = Math.max(0, Date.now() - (game.startedAt || Date.now()));
        game.completed = true;
        broadcastGameState(io, roomId, room);
        return;
      }

      if (action === 'complete') {
        if (game.completed) return;
        game.completed = true;
        broadcastGameState(io, roomId, room);
        return;
      }

      if (action === 'next') {
        const prompts = VIBE_CHECK_PROMPTS[deckTier];
        const nextIdx = ((game.promptIndex || 0) + 1) % prompts.length;
        const now = Date.now();
        game.round += 1;
        game.promptIndex = nextIdx;
        game.prompt = prompts[nextIdx];
        game.startedAt = now;
        game.deadline = now + 30000;
        game.smiledById = null;
        game.smiledElapsedMs = null;
        game.completed = false;
        broadcastGameState(io, roomId, room);
      }
    }
  });

  socket.on('game:end', ({ roomId } = {}) => {
    const activeRoomId = state.socketToRoom.get(socket.id);
    if (!roomId || activeRoomId !== roomId) return;
    const room = state.rooms.get(roomId);
    if (!room) return;
    room.game = null;
    broadcastGameState(io, roomId, room);
  });

  socket.on('room:like', async ({ roomId } = {}) => {
    const activeRoomId = state.socketToRoom.get(socket.id);
    if (!roomId || activeRoomId !== roomId) return;
    const room = state.rooms.get(roomId);
    if (!room || room.isSolo) return;

    if (!room.likesBy) room.likesBy = new Set();
    if (room.likesBy.has(socket.user.id)) return;

    const rate = rateLimiter.check('room_like', socket.user.id, 15, 60000);
    if (!rate.allowed) return;

    room.likesBy.add(socket.user.id);

    const peer = room.members.find((m) => m.userId !== socket.user.id);
    if (!peer) return;

    const targetDb = await storage.getUser(peer.userId);
    const nextKarma = (targetDb?.karma ?? peer.karma ?? 0) + 1;
    if (targetDb) {
      await storage.upsertUser({ id: peer.userId, karma: nextKarma });
    }
    peer.karma = nextKarma;
    telemetry.updateUserStatus(peer.userId, { karma: nextKarma });
    telemetry.recordEvent(peer.userId, {
      type: 'good_vibes',
      summary: `Received Good Vibes ♥ from ${socket.user.alias || socket.user.name}`,
      meta: { roomId, karma: nextKarma },
    });

    io.to(roomId).emit('room:liked', {
      roomId,
      fromUserId: socket.user.id,
      fromAlias: 'Stranger',
      targetUserId: peer.userId,
      targetKarma: nextKarma,
    });
  });

  socket.on('room:favorite', async ({ roomId } = {}) => {
    const activeRoomId = state.socketToRoom.get(socket.id);
    if (!roomId || activeRoomId !== roomId) return;
    const room = state.rooms.get(roomId);
    if (!room || room.isSolo || socket.user.isUnderage) return;

    const peer = room.members.find((m) => m.userId !== socket.user.id);
    if (!peer) return;

    const me = (await storage.getUser(socket.user.id)) || socket.user;
    const favs = new Set(me.favoriteUserIds || []);
    let favorited = false;
    if (favs.has(peer.userId)) {
      favs.delete(peer.userId);
      favorited = false;
    } else {
      favs.add(peer.userId);
      favorited = true;
    }
    const nextFavs = Array.from(favs).slice(-50);
    await storage.upsertUser({ id: socket.user.id, favoriteUserIds: nextFavs });
    socket.user.favoriteUserIds = nextFavs;

    socket.emit('room:favorited', {
      roomId,
      targetUserId: peer.userId,
      favorited,
      favoriteUserIds: nextFavs,
    });
  });

  socket.on('chat:leave-room', () => {
    leaveCurrentRoom(io, state, socket, 'left_room');
    broadcastPresence(io, state);
  });
}

module.exports = {
  registerChatHandlers,
};
