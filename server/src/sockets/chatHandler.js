const crypto = require('crypto');
const storage = require('../config/storage');
const telemetry = require('../config/telemetry');
const rateLimiter = require('../middleware/rateLimiter');
const { moderateMessage, moderateMedia } = require('../middleware/aiModerator');
const { generateBotReply } = require('../config/aiCompanion');
const {
  ICEBREAKER_PROMPTS,
  leaveCurrentRoom,
  broadcastPresence,
} = require('./matchmakingHandler');

const AUTO_COOLDOWN_MS = Number(process.env.AUTO_COOLDOWN_MS) || 10 * 60 * 1000;
const CHAT_RATE_LIMIT = Number(process.env.CHAT_RATE_LIMIT) || 8;
const CHAT_RATE_WINDOW_MS = Number(process.env.CHAT_RATE_WINDOW_MS) || 10000;
const BOT_REPLY_MIN_MS = Number(process.env.BOT_REPLY_MIN_MS) || 1500;
const BOT_REPLY_MAX_MS = Number(process.env.BOT_REPLY_MAX_MS) || 3000;

const WOULD_YOU_RATHER_PROMPTS = [
  { id: 'wyr_1', question: 'For creative focus, would you rather...', optionA: 'Work from a quiet mountain cabin', optionB: 'Work from a lively city cafe' },
  { id: 'wyr_2', question: 'Would you rather have the ability to...', optionA: 'Speak every language fluently', optionB: 'Play every musical instrument' },
  { id: 'wyr_3', question: 'On a free Sunday morning, would you rather...', optionA: 'Cook a slow brunch from scratch', optionB: 'Take a spontaneous sunrise walk' },
  { id: 'wyr_4', question: 'Would you rather explore...', optionA: 'Deep ocean trenches in a submarine', optionB: 'Orbit Earth in a zero-gravity station' },
  { id: 'wyr_5', question: 'In a great conversation, would you rather...', optionA: 'Debate big future ideas', optionB: 'Swap favorite nostalgic stories' },
];

const EMOJI_CLUE_DECK = [
  { word: 'Sunset', options: ['Sunset', 'Volcano', 'Birthday', 'Waterfall'], sampleEmojis: '🌅🌇✨' },
  { word: 'Coffee', options: ['Coffee', 'Ice Cream', 'Sushi', 'Popcorn'], sampleEmojis: '☕🫘🌞' },
  { word: 'Camping', options: ['Camping', 'Surfing', 'Skiing', 'Bowling'], sampleEmojis: '⛺🔥🌲' },
  { word: 'Movie Night', options: ['Movie Night', 'Concert', 'Museum', 'Road Trip'], sampleEmojis: '🎬🍿🛋️' },
  { word: 'Space', options: ['Space', 'Desert', 'Jungle', 'Arctic'], sampleEmojis: '🚀🪐⭐' },
  { word: 'Rainy Day', options: ['Rainy Day', 'Heatwave', 'Snowman', 'Rainbow'], sampleEmojis: '🌧️☔🍵' },
];

function shuffleWithLieIndex(items, lieIndex) {
  const tagged = items.map((text, idx) => ({ text, isLie: idx === lieIndex }));
  for (let i = tagged.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [tagged[i], tagged[j]] = [tagged[j], tagged[i]];
  }
  return {
    statements: tagged.map((t) => t.text),
    lieIndex: tagged.findIndex((t) => t.isLie),
  };
}

function anonymizeLabel(targetUserId, viewerUserId, isBotOrGuide = false) {
  if (!targetUserId) return 'Stranger';
  if (targetUserId === viewerUserId) return 'You';
  if (
    isBotOrGuide ||
    targetUserId === 'guide_companion' ||
    String(targetUserId).startsWith('bot_')
  ) {
    return 'AI Host';
  }
  return 'Stranger';
}

function sanitizeGameForMember(game, viewerUserId) {
  if (!game) return null;
  if (game.type === 'two_truths') {
    return {
      ...game,
      authorAlias: game.authorId ? anonymizeLabel(game.authorId, viewerUserId) : null,
      guessedBy: game.guessedById
        ? anonymizeLabel(game.guessedById, viewerUserId)
        : game.guessedBy
          ? 'Stranger'
          : null,
      lieIndex: game.revealed ? game.lieIndex : null,
    };
  }
  if (game.type === 'would_you_rather') {
    const myVote = game.votes?.[viewerUserId]?.choice || null;
    const voteValues = Object.values(game.votes || {}).map((v) => v.choice);
    const matched = game.revealed && voteValues.length >= 2 ? voteValues[0] === voteValues[1] : null;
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
      matched,
    };
  }
  if (game.type === 'emoji_clue') {
    const isClueGiver = game.clueGiverId === viewerUserId;
    return {
      ...game,
      clueGiverAlias: anonymizeLabel(game.clueGiverId, viewerUserId),
      guesserAlias: anonymizeLabel(game.guesserId, viewerUserId),
      secretWord: isClueGiver || game.revealed ? game.secretWord : null,
    };
  }
  return game;
}

function broadcastGameState(io, roomId, room) {
  if (!room) return;
  for (const member of room.members) {
    const payload = sanitizeGameForMember(room.game, member.userId);
    io.to(member.socketId).emit('game:state', { roomId, game: payload });
    io.to(member.socketId).emit('icebreaker:activity-state', { roomId, activity: payload });
    const watchRoom = `watch:${member.socketId}`;
    if (io.sockets.adapter.rooms.get(watchRoom)?.size > 0) {
      io.to(watchRoom).emit('admin:silent-watch:state', {
        targetSocketId: member.socketId,
        activeGame: room.game || null,
      });
    }
  }
}

function generateGuideReply(roomType, userText) {
  const lower = userText.toLowerCase();
  if (roomType === 'underage_support') {
    if (lower.includes('stress') || lower.includes('anxious') || lower.includes('school')) {
      return 'Thank you for sharing that. School and social pressure can feel heavy—taking one small step at a time helps. What is one thing within your control today?';
    }
    return 'I hear you. This is a calm, moderated space—feel free to share at your own pace, or explore the verified youth resources listed on the side.';
  }
  return 'Thanks for sharing! That is a thoughtful perspective. What part of that experience stood out most to you?';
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
        summary: `AI Moderator ${moderation.action} [${moderation.categories.join(', ')}]`,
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

      // Auto-Cooldown Escalation: 3 AI moderation flags within a single Tier 1 session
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
            reason: `Auto-ended Tier 1 session and applied 10-minute cooldown after ${nextFlags} AI moderation flags.`,
          });
          telemetry.recordEvent(socket.user.id, {
            type: 'auto_cooldown',
            severity: 'high',
            summary: `Auto-cooldown (10m) triggered after ${nextFlags} AI flags in Tier 1 room ${roomId}`,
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
              'Your Tier 1 session was automatically ended after 3 AI moderation flags. A 10-minute queue cooldown is active.',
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
      senderColor: socket.user.avatarColor || '#6366f1',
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

    if (room.isBot && room.botPersona) {
      const persona = room.botPersona;
      if (!room.recentHistory) room.recentHistory = [];
      room.recentHistory.push(adminMessageRecord);
      if (room.recentHistory.length > 10) room.recentHistory.shift();

      const delayMs =
        BOT_REPLY_MIN_MS +
        Math.floor(Math.random() * Math.max(100, BOT_REPLY_MAX_MS - BOT_REPLY_MIN_MS));

      setTimeout(() => {
        if (!state.rooms.has(roomId)) return;
        io.to(roomId).emit('chat:typing', {
          roomId,
          userId: persona.userId,
          alias: persona.alias,
          isTyping: true,
        });
      }, Math.min(350, delayMs));

      setTimeout(async () => {
        if (!state.rooms.has(roomId)) return;
        const replyText = await generateBotReply(
          persona,
          moderation.sanitizedText,
          room.recentHistory
        );
        if (!state.rooms.has(roomId)) return;

        io.to(roomId).emit('chat:typing', {
          roomId,
          userId: persona.userId,
          alias: persona.alias,
          isTyping: false,
        });

        const botPayload = {
          id: `msg_${crypto.randomUUID().slice(0, 10)}`,
          roomId,
          senderId: persona.userId,
          senderAlias: persona.alias,
          senderColor: persona.avatarColor,
          text: replyText,
          isBot: true,
          timestamp: new Date().toISOString(),
        };
        room.recentHistory.push(botPayload);
        if (room.recentHistory.length > 10) room.recentHistory.shift();
        telemetry.recordMessage(socket.user.id, { ...botPayload, roomType: room.type });
        io.to(roomId).emit('chat:message', botPayload);
        for (const member of room.members) {
          const watchRoom = `watch:${member.socketId}`;
          if (io.sockets.adapter.rooms.get(watchRoom)?.size > 0) {
            io.to(watchRoom).emit('admin:silent-watch:state', {
              targetSocketId: member.socketId,
              newMessage: botPayload,
            });
          }
        }
      }, delayMs);
    } else if (room.isSolo) {
      setTimeout(() => {
        if (!state.rooms.has(roomId)) return;
        io.to(roomId).emit('chat:message', {
          id: `msg_${crypto.randomUUID().slice(0, 10)}`,
          roomId,
          senderId: 'guide_companion',
          senderAlias: room.type === 'underage_support' ? 'Youth Safety Guide' : 'Icebreaker Companion',
          senderColor: '#10b981',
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

  socket.on('icebreaker:consent-upgrade', ({ roomId } = {}) => {
    const activeRoomId = state.socketToRoom.get(socket.id);
    if (!roomId || activeRoomId !== roomId) return;
    const room = state.rooms.get(roomId);
    if (!room || room.type !== 'icebreaker' || room.isSolo) return;
    if (room.members.some((m) => m.isUnderage)) return;

    room.upgradeConsent.add(socket.user.id);
    io.to(roomId).emit('icebreaker:upgrade-status', {
      roomId,
      consentedUserIds: Array.from(room.upgradeConsent),
    });

    if (room.upgradeConsent.size >= 2) {
      room.type = 'open';
      for (const member of room.members) {
        telemetry.updateUserStatus(member.userId, { status: 'tier2_open' });
        telemetry.recordEvent(member.userId, {
          type: 'tier_escalated',
          summary: `Graduated from Tier 1 Icebreaker to Tier 2 Open Chat (${roomId})`,
          meta: { roomId },
        });
      }
      state.notifyAdmins?.();
      io.to(roomId).emit('icebreaker:upgraded', {
        roomId,
        roomType: 'open',
      });
    }
  });

  function createGameState(room, type, initiatorUserId, prevScores = {}) {
    const scores = { ...prevScores };
    for (const member of room.members) {
      if (typeof scores[member.userId] !== 'number') scores[member.userId] = 0;
    }
    if (room.isBot && room.botPersona && typeof scores[room.botPersona.userId] !== 'number') {
      scores[room.botPersona.userId] = 0;
    } else if (room.isSolo && typeof scores.guide_companion !== 'number') {
      scores.guide_companion = 0;
    }

    if (type === 'two_truths') {
      return {
        type: 'two_truths',
        round: 1,
        authorId: null,
        authorAlias: null,
        statements: [],
        lieIndex: null,
        guessIndex: null,
        guessedBy: null,
        revealed: false,
        correct: null,
        scores,
      };
    }

    if (type === 'would_you_rather') {
      return {
        type: 'would_you_rather',
        round: 1,
        promptIndex: 0,
        prompt: WOULD_YOU_RATHER_PROMPTS[0],
        votes: {},
        revealed: false,
        scores,
      };
    }

    if (type === 'emoji_clue') {
      const card = EMOJI_CLUE_DECK[0];
      const guesser = room.members.find((m) => m.userId !== initiatorUserId);
      const botOrGuideId = room.isBot && room.botPersona ? room.botPersona.userId : 'guide_companion';
      const botOrGuideAlias =
        room.isBot && room.botPersona ? room.botPersona.alias : 'Icebreaker Companion';
      return {
        type: 'emoji_clue',
        round: 1,
        deckIndex: 0,
        clueGiverId: initiatorUserId,
        clueGiverAlias: 'Stranger',
        guesserId: guesser ? guesser.userId : botOrGuideId,
        guesserAlias: guesser ? 'Stranger' : botOrGuideAlias,
        secretWord: card.word,
        options: card.options,
        emojis: '',
        guess: null,
        revealed: false,
        correct: null,
        turnDeadline: Date.now() + 30000,
        scores,
      };
    }

    return null;
  }

  function handleGameStart({ roomId, gameType, activityType } = {}) {
    const activeRoomId = state.socketToRoom.get(socket.id);
    if (!roomId || activeRoomId !== roomId) return;
    const room = state.rooms.get(roomId);
    if (!room || !['icebreaker', 'open'].includes(room.type)) return;

    const requested = gameType || activityType || null;
    if (!requested) {
      room.game = null;
      broadcastGameState(io, roomId, room);
      return;
    }

    const nextGame = createGameState(room, requested, socket.user.id);
    if (!nextGame) return;
    room.game = nextGame;
    broadcastGameState(io, roomId, room);
  }

  function handleGameSubmit({ roomId, payload = {} } = {}) {
    const activeRoomId = state.socketToRoom.get(socket.id);
    if (!roomId || activeRoomId !== roomId) return;
    const room = state.rooms.get(roomId);
    if (!room || !['icebreaker', 'open'].includes(room.type) || !room.game) return;
    const game = room.game;

    if (game.type === 'two_truths') {
      const rawStatements = Array.isArray(payload.statements)
        ? payload.statements
        : [payload.truth1, payload.truth2, payload.lie].filter(Boolean);
      const rawLieIdx = Array.isArray(payload.statements) ? Number(payload.lieIndex) : 2;
      if (rawStatements.length !== 3 || ![0, 1, 2].includes(rawLieIdx)) return;

      const clean = [];
      for (const stmt of rawStatements) {
        const mod = moderateMessage(stmt, {
          roomType: 'icebreaker',
          isUnderage: Boolean(socket.user.isUnderage),
        });
        if (!mod.allowed) {
          socket.emit('chat:moderation-alert', {
            roomId,
            action: mod.action,
            severity: mod.severity,
            categories: mod.categories,
            reason: mod.reason,
          });
          return;
        }
        clean.push(mod.sanitizedText);
      }

      const shuffled = shuffleWithLieIndex(clean, rawLieIdx);
      game.authorId = socket.user.id;
      game.authorAlias = 'Stranger';
      game.statements = shuffled.statements;
      game.lieIndex = shuffled.lieIndex;
      game.guessIndex = null;
      game.guessedBy = null;
      game.guessedById = null;
      game.revealed = false;
      game.correct = null;

      broadcastGameState(io, roomId, room);

      if (room.isSolo || room.isBot) {
        setTimeout(() => {
          if (!state.rooms.has(roomId) || room.game !== game || game.revealed) return;
          const guessIdx = Math.floor(Math.random() * 3);
          const aiId = room.isBot && room.botPersona ? room.botPersona.userId : 'guide_companion';
          const aiAlias =
            room.isBot && room.botPersona ? room.botPersona.alias : 'Icebreaker Companion';
          game.guessIndex = guessIdx;
          game.guessedById = aiId;
          game.guessedBy = aiAlias;
          game.revealed = true;
          game.correct = guessIdx === game.lieIndex;
          if (game.correct) {
            game.scores[aiId] = (game.scores[aiId] || 0) + 1;
          } else {
            game.scores[game.authorId] = (game.scores[game.authorId] || 0) + 1;
          }
          broadcastGameState(io, roomId, room);
        }, 900);
      }
      return;
    }

    if (game.type === 'emoji_clue') {
      if (game.clueGiverId !== socket.user.id && !room.isSolo && !room.isBot) return;
      const cleanEmojis = String(payload.emojis || '').trim().slice(0, 24);
      if (!cleanEmojis) return;
      const mod = moderateMessage(cleanEmojis, {
        roomType: 'icebreaker',
        isUnderage: Boolean(socket.user.isUnderage),
      });
      if (!mod.allowed) {
        socket.emit('chat:moderation-alert', {
          roomId,
          action: mod.action,
          severity: mod.severity,
          categories: mod.categories,
          reason: mod.reason,
        });
        return;
      }

      game.emojis = mod.sanitizedText;
      game.turnDeadline = Date.now() + 30000;
      broadcastGameState(io, roomId, room);

      if (
        (room.isSolo && game.guesserId === 'guide_companion') ||
        (room.isBot && room.botPersona && game.guesserId === room.botPersona.userId)
      ) {
        const aiId = room.isBot && room.botPersona ? room.botPersona.userId : 'guide_companion';
        setTimeout(() => {
          if (!state.rooms.has(roomId) || room.game !== game || game.revealed) return;
          game.guess = game.secretWord;
          game.revealed = true;
          game.correct = true;
          game.scores[game.clueGiverId] = (game.scores[game.clueGiverId] || 0) + 1;
          game.scores[aiId] = (game.scores[aiId] || 0) + 1;
          broadcastGameState(io, roomId, room);
        }, 1200);
      }
    }
  }

  function handleGameVote({ roomId, payload = {} } = {}) {
    const activeRoomId = state.socketToRoom.get(socket.id);
    if (!roomId || activeRoomId !== roomId) return;
    const room = state.rooms.get(roomId);
    if (!room || !['icebreaker', 'open'].includes(room.type) || !room.game) return;
    const game = room.game;

    if (game.type === 'two_truths') {
      if (game.revealed || game.statements.length !== 3) return;
      if (game.authorId === socket.user.id && !room.isSolo) return;
      const guessIdx = Number(payload.guessIndex);
      if (![0, 1, 2].includes(guessIdx)) return;

      game.guessIndex = guessIdx;
      game.guessedById = socket.user.id;
      game.guessedBy = 'Stranger';
      game.revealed = true;
      game.correct = guessIdx === game.lieIndex;
      if (game.correct) {
        game.scores[socket.user.id] = (game.scores[socket.user.id] || 0) + 1;
      } else if (game.authorId) {
        game.scores[game.authorId] = (game.scores[game.authorId] || 0) + 1;
      }
      broadcastGameState(io, roomId, room);
      return;
    }

    if (game.type === 'would_you_rather') {
      if (game.revealed || !['A', 'B'].includes(payload.choice)) return;
      game.votes[socket.user.id] = {
        choice: payload.choice,
        alias: 'Stranger',
      };
      if (room.isSolo || room.isBot) {
        const aiId = room.isBot && room.botPersona ? room.botPersona.userId : 'guide_companion';
        const aiAlias =
          room.isBot && room.botPersona ? room.botPersona.alias : 'Icebreaker Companion';
        const botChoice = Math.random() < 0.5 ? 'A' : 'B';
        game.votes[aiId] = {
          choice: botChoice,
          alias: aiAlias,
        };
      }
      if (Object.keys(game.votes).length >= 2) {
        game.revealed = true;
        const vals = Object.values(game.votes).map((v) => v.choice);
        if (vals[0] === vals[1]) {
          for (const uid of Object.keys(game.votes)) {
            game.scores[uid] = (game.scores[uid] || 0) + 1;
          }
        }
      }
      broadcastGameState(io, roomId, room);
      return;
    }

    if (game.type === 'emoji_clue') {
      if (game.revealed || !game.emojis) return;
      if (game.guesserId !== socket.user.id && !room.isSolo && !room.isBot) return;
      const guessText = String(payload.guess || '').trim();
      if (!guessText) return;

      game.guess = guessText;
      game.revealed = true;
      game.correct = guessText.toLowerCase() === game.secretWord.toLowerCase();
      if (game.correct) {
        game.scores[socket.user.id] = (game.scores[socket.user.id] || 0) + 1;
        if (game.clueGiverId) {
          game.scores[game.clueGiverId] = (game.scores[game.clueGiverId] || 0) + 1;
        }
      }
      broadcastGameState(io, roomId, room);
    }
  }

  function handleGameNextRound({ roomId } = {}) {
    const activeRoomId = state.socketToRoom.get(socket.id);
    if (!roomId || activeRoomId !== roomId) return;
    const room = state.rooms.get(roomId);
    if (!room || !['icebreaker', 'open'].includes(room.type) || !room.game) return;
    const game = room.game;

    if (game.type === 'two_truths') {
      game.round += 1;
      game.authorId = null;
      game.authorAlias = null;
      game.statements = [];
      game.lieIndex = null;
      game.guessIndex = null;
      game.guessedBy = null;
      game.guessedById = null;
      game.revealed = false;
      game.correct = null;
      broadcastGameState(io, roomId, room);
      return;
    }

    if (game.type === 'would_you_rather') {
      game.round += 1;
      game.promptIndex = (game.promptIndex + 1) % WOULD_YOU_RATHER_PROMPTS.length;
      game.prompt = WOULD_YOU_RATHER_PROMPTS[game.promptIndex];
      game.votes = {};
      game.revealed = false;
      broadcastGameState(io, roomId, room);
      return;
    }

    if (game.type === 'emoji_clue') {
      game.round += 1;
      game.deckIndex = (game.deckIndex + 1) % EMOJI_CLUE_DECK.length;
      const card = EMOJI_CLUE_DECK[game.deckIndex];
      const nextClueGiverId = game.guesserId;
      const nextGuesserId = game.clueGiverId;

      const clueMember = room.members.find((m) => m.userId === nextClueGiverId);
      const guessMember = room.members.find((m) => m.userId === nextGuesserId);
      const aiId = room.isBot && room.botPersona ? room.botPersona.userId : 'guide_companion';
      const aiAlias =
        room.isBot && room.botPersona ? room.botPersona.alias : 'Icebreaker Companion';

      game.clueGiverId = nextClueGiverId;
      game.clueGiverAlias = clueMember ? 'Stranger' : aiAlias;
      game.guesserId = nextGuesserId;
      game.guesserAlias = guessMember ? 'Stranger' : aiAlias;
      game.secretWord = card.word;
      game.options = card.options;
      game.emojis =
        (room.isSolo || room.isBot) && nextClueGiverId === aiId ? card.sampleEmojis : '';
      game.guess = null;
      game.revealed = false;
      game.correct = null;
      game.turnDeadline = Date.now() + 30000;
      broadcastGameState(io, roomId, room);
    }
  }

  socket.on('game:start', handleGameStart);
  socket.on('game:submit', handleGameSubmit);
  socket.on('game:vote', handleGameVote);
  socket.on('game:next_round', handleGameNextRound);
  socket.on('game:end', ({ roomId } = {}) => handleGameStart({ roomId, gameType: null }));

  // Backward-compatible aliases
  socket.on('icebreaker:activity-start', handleGameStart);
  socket.on('icebreaker:activity-action', ({ roomId, payload = {} } = {}) => {
    if (['submit_statements', 'submit_emojis'].includes(payload.action)) {
      return handleGameSubmit({ roomId, payload });
    }
    if (['guess', 'vote'].includes(payload.action)) {
      return handleGameVote({ roomId, payload });
    }
    if (['next_round', 'next_prompt'].includes(payload.action)) {
      return handleGameNextRound({ roomId });
    }
  });

  socket.on('room:like', async ({ roomId } = {}) => {
    const activeRoomId = state.socketToRoom.get(socket.id);
    if (!roomId || activeRoomId !== roomId) return;
    const room = state.rooms.get(roomId);
    if (!room) return;

    if (!room.likesBy) room.likesBy = new Set();
    if (room.likesBy.has(socket.user.id)) return;

    const rate = rateLimiter.check('room_like', socket.user.id, 15, 60000);
    if (!rate.allowed) return;

    room.likesBy.add(socket.user.id);

    if (room.isBot && room.botPersona) {
      io.to(roomId).emit('room:liked', {
        roomId,
        fromUserId: socket.user.id,
        fromAlias: 'Stranger',
        targetUserId: room.botPersona.userId,
        targetKarma: 100,
      });
      return;
    }

    if (room.isSolo) return;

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
    if (!room || room.isSolo || room.isBot || socket.user.isUnderage) return;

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
