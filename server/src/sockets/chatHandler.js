const crypto = require('crypto');
const storage = require('../config/storage');
const rateLimiter = require('../middleware/rateLimiter');
const { moderateMessage, moderateMedia } = require('../middleware/aiModerator');
const {
  findRoomBySocket,
  leaveCurrentRoom,
  broadcastPresence,
} = require('./matchmakingHandler');
const {
  TRUTH_OR_DARE_DECK,
  WOULD_YOU_RATHER_DECK,
  NEVER_HAVE_I_EVER_DECK,
  KISS_MARRY_SKIP_ARCHETYPES,
  HOT_SEAT_QUESTIONS,
  HOT_SEAT_PENALTIES,
} = require('./gameDefinitions');

const CHAT_RATE_LIMIT = Number(process.env.CHAT_RATE_LIMIT) || 10;
const CHAT_RATE_WINDOW_MS = Number(process.env.CHAT_RATE_WINDOW_MS) || 10000;
const TRAVEL_TIMEOUT_MS = 30000;
const HOT_SEAT_QUESTION_MS = 10000;
const TRUTH_CARD_TIMEOUT_MS = 30000;

const VALID_GAME_IDS = new Set([
  'truth_or_dare',
  'would_you_rather',
  'never_have_i_ever',
  'kiss_marry_skip',
  'hot_seat',
]);

function pickRandom(list, exclude = null) {
  if (!Array.isArray(list) || list.length === 0) return null;
  const pool = exclude ? list.filter((item) => item !== exclude) : list;
  const source = pool.length > 0 ? pool : list;
  return source[Math.floor(Math.random() * source.length)];
}

function drawUnique(list, count = 3) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, count);
}

function getPartnerSocketId(room, socketId) {
  return room.users.find((sid) => sid !== socketId) || socketId;
}

function clearGameTimer(room) {
  if (room?.gameTimer) {
    clearTimeout(room.gameTimer);
    room.gameTimer = null;
  }
}

function scheduleHotSeatTimer(io, state, roomId, expectedRound, expectedQIdx) {
  const room = state.activeRooms.get(roomId);
  if (!room) return;
  clearGameTimer(room);
  room.gameTimer = setTimeout(() => {
    const currentRoom = state.activeRooms.get(roomId);
    const g = currentRoom?.activeGame;
    if (
      !currentRoom ||
      !g ||
      g.type !== 'hot_seat' ||
      g.phase !== 'question' ||
      g.round !== expectedRound ||
      g.questionIndex !== expectedQIdx
    ) {
      return;
    }
    g.answers[g.questionIndex] = {
      question: g.questions?.[g.questionIndex] || '',
      answer: null,
      status: 'timeout',
    };
    g.phase = 'penalty';
    g.deadline = null;
    g.penaltyCard = pickRandom(HOT_SEAT_PENALTIES);
    broadcastGameState(io, currentRoom);
  }, HOT_SEAT_QUESTION_MS + 250);
}

function createInitialGameState(room, gameId, initiatorSocketId) {
  const [userA, userB] = room.users;
  const partnerSocketId = getPartnerSocketId(room, initiatorSocketId);

  if (gameId === 'truth_or_dare') {
    return {
      type: 'truth_or_dare',
      round: 1,
      phase: 'choose', // 'choose' | 'truth_card' | 'fallback_dare' | 'write_dare' | 'custom_dare' | 'resolved'
      chooserSocketId: initiatorSocketId,
      writerSocketId: partnerSocketId,
      choices: {},
      selectedMode: null,
      cardText: null,
      customDareText: null,
      deadline: null,
    };
  }

  if (gameId === 'would_you_rather') {
    return {
      type: 'would_you_rather',
      round: 1,
      phase: 'pick', // 'pick' | 'reveal' | 'followup' | 'followup_answered'
      leadSocketId: initiatorSocketId,
      promptIndex: 0,
      prompt: WOULD_YOU_RATHER_DECK[0],
      picks: {},
      matched: null,
      clash: false,
      followUpUnlocked: false,
      followUpOwnerSocketId: null,
      followUpQuestion: null,
      followUpAnswer: null,
      matchedRounds: 0,
      totalRevealed: 0,
      chemistryPct: 0,
    };
  }

  if (gameId === 'never_have_i_ever') {
    return {
      type: 'never_have_i_ever',
      round: 1,
      phase: 'statement', // 'statement' | 'mini_dare_write' | 'mini_dare_active'
      cardIndex: 0,
      prompt: NEVER_HAVE_I_EVER_DECK[0],
      hearts: {
        [userA]: 3,
        [userB]: 3,
      },
      votes: {},
      revealed: false,
      confessionPromptFor: {},
      confessions: {},
      miniDareForSocketId: null,
      miniDareWriterSocketId: null,
      miniDareText: null,
    };
  }

  if (gameId === 'kiss_marry_skip') {
    return {
      type: 'kiss_marry_skip',
      round: 1,
      phase: 'setup', // 'setup' | 'assign' | 'reveal'
      setupReady: {},
      cardsForPlayer: {},
      assignments: {},
    };
  }

  if (gameId === 'hot_seat') {
    return {
      type: 'hot_seat',
      round: 1,
      phase: 'question', // 'question' | 'penalty' | 'round_complete'
      hotSeatSocketId: partnerSocketId,
      questions: drawUnique(HOT_SEAT_QUESTIONS, 3),
      questionIndex: 0,
      deadline: Date.now() + HOT_SEAT_QUESTION_MS,
      answers: [],
      penaltyCard: null,
    };
  }

  return null;
}

function sanitizeGameForSocket(game, room, viewerSocketId) {
  if (!game) return null;
  const partnerSocketId = getPartnerSocketId(room, viewerSocketId);

  if (game.type === 'truth_or_dare') {
    const bothChosen = room.users.every((sid) => Boolean(game.choices[sid]));
    return {
      ...game,
      mySocketId: viewerSocketId,
      partnerSocketId,
      myChoice: game.choices[viewerSocketId] || null,
      partnerLocked: Boolean(game.choices[partnerSocketId]),
      choices: bothChosen ? game.choices : { [viewerSocketId]: game.choices[viewerSocketId] || null },
    };
  }

  if (game.type === 'would_you_rather') {
    const isRevealed = game.phase !== 'pick';
    return {
      ...game,
      mySocketId: viewerSocketId,
      partnerSocketId,
      myPick: game.picks[viewerSocketId] || null,
      partnerLocked: Boolean(game.picks[partnerSocketId]),
      picks: isRevealed ? game.picks : { [viewerSocketId]: game.picks[viewerSocketId] || null },
    };
  }

  if (game.type === 'never_have_i_ever') {
    return {
      ...game,
      mySocketId: viewerSocketId,
      partnerSocketId,
      myVote: game.votes[viewerSocketId] || null,
      partnerLocked: Boolean(game.votes[partnerSocketId]),
      votes: game.revealed ? game.votes : { [viewerSocketId]: game.votes[viewerSocketId] || null },
    };
  }

  if (game.type === 'kiss_marry_skip') {
    const isReveal = game.phase === 'reveal';
    return {
      type: game.type,
      round: game.round,
      phase: game.phase,
      mySocketId: viewerSocketId,
      partnerSocketId,
      setupReady: game.setupReady,
      myCards: game.cardsForPlayer[viewerSocketId] || null,
      myAssignments: game.assignments[viewerSocketId] || null,
      partnerAssigned: Boolean(game.assignments[partnerSocketId]),
      cardsForPlayer: isReveal ? game.cardsForPlayer : undefined,
      assignments: isReveal ? game.assignments : undefined,
    };
  }

  if (game.type === 'hot_seat') {
    return {
      ...game,
      mySocketId: viewerSocketId,
      partnerSocketId,
      isMyHotSeat: game.hotSeatSocketId === viewerSocketId,
    };
  }

  return game;
}

function broadcastGameState(io, room) {
  if (!room) return;
  for (const socketId of room.users) {
    io.to(socketId).emit('game:state', {
      roomId: room.roomId,
      game: sanitizeGameForSocket(room.activeGame, room, socketId),
    });
  }
}

function registerChatHandlers(io, socket, state) {
  socket.on('chat:message', ({ roomId, text, media } = {}) => {
    const room = findRoomBySocket(state, socket.id);
    if (!room || !roomId || room.roomId !== roomId) {
      return socket.emit('chat:error', { message: 'You are not connected to this chat room.' });
    }

    const rate = rateLimiter.check('chat_message', socket.user.id, CHAT_RATE_LIMIT, CHAT_RATE_WINDOW_MS);
    if (!rate.allowed) {
      return socket.emit('chat:moderation-alert', {
        roomId,
        action: 'rate_limit',
        reason: 'Slow down — too many messages sent.',
      });
    }

    let sanitizedMedia = null;
    if (media) {
      const mediaCheck = moderateMedia(media, {
        roomType: 'open',
        isUnderage: false,
      });
      if (!mediaCheck.allowed) {
        return socket.emit('chat:moderation-alert', {
          roomId,
          action: mediaCheck.action,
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
            roomType: 'open',
            isUnderage: false,
            adultUnlocked: room.mode === 'fling',
          })
        : {
            allowed: true,
            action: 'allow',
            categories: [],
            reason: null,
            sanitizedText: '',
            supportResources: null,
          };

    if (!moderation.allowed) {
      return socket.emit('chat:moderation-alert', {
        roomId,
        action: moderation.action,
        categories: moderation.categories,
        reason: moderation.reason,
        supportResources: moderation.supportResources,
      });
    }

    const msg = {
      id: `msg_${crypto.randomUUID().slice(0, 10)}`,
      roomId,
      senderSocketId: socket.id,
      senderUserId: socket.user.id,
      text: moderation.sanitizedText,
      media: sanitizedMedia,
      timestamp: new Date().toISOString(),
    };

    room.messages.push(msg);
    if (room.messages.length > 100) {
      room.messages.shift();
    }

    io.to(roomId).emit('chat:message', msg);
  });

  socket.on('chat:typing', ({ roomId, isTyping } = {}) => {
    const room = findRoomBySocket(state, socket.id);
    if (!room || !roomId || room.roomId !== roomId) return;
    socket.to(roomId).emit('chat:typing', {
      roomId,
      senderSocketId: socket.id,
      isTyping: Boolean(isTyping),
    });
  });

  socket.on('chat:leave-room', () => {
    leaveCurrentRoom(io, state, socket, 'left_room');
    broadcastPresence(io, state);
    state.notifyAdmins?.();
  });

  socket.on('room:view-mode', ({ roomId, viewMode } = {}) => {
    const room = findRoomBySocket(state, socket.id);
    if (!room || !roomId || room.roomId !== roomId) return;
    if (room.mode !== 'normal') return;
    if (viewMode !== 'cam' && viewMode !== 'game') return;

    room.viewMode = viewMode;
    io.to(roomId).emit('room:view-mode:updated', {
      roomId,
      viewMode,
      bySocketId: socket.id,
      activeGame: Boolean(room.activeGame),
    });
    state.notifyAdmins?.();
  });

  socket.on('room:travel:request', ({ roomId } = {}) => {
    const room = findRoomBySocket(state, socket.id);
    if (!room || !roomId || room.roomId !== roomId) return;
    if (room.mode !== 'normal' || room.users.length !== 2) return;
    if (socket.user.isGuest || !socket.user.supabaseAuthenticated) return socket.emit('room:travel:error', { roomId, code: 'SIGN_IN_REQUIRED', message: 'Sign in & verify 18+ to unlock Fling.' });

    if (room.travelRequestFrom) {
      io.to(roomId).emit('room:travel:requested', {
        roomId,
        fromSocketId: room.travelRequestFrom,
      });
      return;
    }

    if (room.travelTimer) {
      clearTimeout(room.travelTimer);
    }

    room.travelRequestFrom = socket.id;
    room.travelTimer = setTimeout(() => {
      const currentRoom = state.activeRooms.get(roomId);
      if (!currentRoom || !currentRoom.travelRequestFrom) return;
      currentRoom.travelRequestFrom = null;
      currentRoom.travelTimer = null;
      io.to(roomId).emit('room:travel:expired', { roomId });
    }, TRAVEL_TIMEOUT_MS);

    io.to(roomId).emit('room:travel:requested', {
      roomId,
      fromSocketId: socket.id,
    });
  });

  socket.on('room:travel:respond', async ({ roomId, decision } = {}) => {
    const room = findRoomBySocket(state, socket.id);
    if (!room || !roomId || room.roomId !== roomId) return;
    if (room.mode !== 'normal' || !room.travelRequestFrom) return;

    if (decision === 'cancel') {
      if (room.travelRequestFrom !== socket.id) return;
      if (room.travelTimer) clearTimeout(room.travelTimer);
      room.travelTimer = null;
      room.travelRequestFrom = null;
      io.to(roomId).emit('room:travel:cancelled', { roomId });
      return;
    }

    if (room.travelRequestFrom === socket.id) return;
    if (decision === 'accept' && (socket.user.isGuest || !socket.user.supabaseAuthenticated)) return socket.emit('room:travel:error', { roomId, code: 'SIGN_IN_REQUIRED', message: 'Sign in & verify 18+ to unlock Fling.' });

    if (room.travelTimer) {
      clearTimeout(room.travelTimer);
      room.travelTimer = null;
    }

    if (decision !== 'accept') {
      room.travelRequestFrom = null;
      io.to(roomId).emit('room:travel:declined', { roomId, bySocketId: socket.id });
      return;
    }

    // Verify both participants have age_verified === true
    let allVerified = true;
    for (const sid of room.users) {
      const entry = state.connectedUsers.get(sid);
      const participant = io.sockets.sockets.get(sid);
      const fresh = entry && !entry.isGuest && participant?.user.supabaseAuthenticated ? (await storage.getUser(entry.userId).catch(() => null)) : null;
      const verified = Boolean(participant?.user.supabaseAuthenticated && !entry?.isGuest && fresh && !fresh.is_banned && fresh.age_verified);
      if (entry) entry.age_verified = verified;
      if (!verified) allVerified = false;
    }

    if (state.activeRooms.get(roomId) !== room || !room.travelRequestFrom) return;
    room.travelRequestFrom = null;

    if (!allVerified) {
      io.to(roomId).emit('room:travel:error', {
        roomId,
        code: 'AGE_VERIFICATION_REQUIRED',
        message: 'Both participants must confirm 18+ age verification to travel to Fling.',
      });
      return;
    }

    clearGameTimer(room);
    room.mode = 'fling';
    room.activeGame = null;
    room.viewMode = 'cam';

    for (const sid of room.users) {
      const entry = state.connectedUsers.get(sid);
      if (entry) entry.mode = 'fling';
    }

    io.to(roomId).emit('room:travel:accepted', {
      roomId,
      mode: 'fling',
      viewMode: 'cam',
    });
    broadcastGameState(io, room);
    state.notifyAdmins?.();
  });

  // Synced Flashcard Games Arena (Normal Chat only)
  socket.on('game:start', ({ roomId, gameId } = {}) => {
    const room = findRoomBySocket(state, socket.id);
    if (!room || !roomId || room.roomId !== roomId) return;
    if (room.mode !== 'normal' || room.users.length !== 2) return;
    if (!VALID_GAME_IDS.has(gameId)) return;

    clearGameTimer(room);
    room.activeGame = createInitialGameState(room, gameId, socket.id);
    room.viewMode = 'game';

    io.to(roomId).emit('room:view-mode:updated', {
      roomId,
      viewMode: 'game',
      bySocketId: socket.id,
      activeGame: true,
    });

    if (gameId === 'hot_seat') {
      scheduleHotSeatTimer(io, state, roomId, room.activeGame.round, room.activeGame.questionIndex);
    }

    broadcastGameState(io, room);
    state.notifyAdmins?.();
  });

  socket.on('game:action', ({ roomId, action, payload = {} } = {}) => {
    const room = findRoomBySocket(state, socket.id);
    if (!room || !roomId || room.roomId !== roomId) return;
    if (room.mode !== 'normal' || !room.activeGame) return;

    const game = room.activeGame;
    const partnerSid = getPartnerSocketId(room, socket.id);

    // 1) TRUTH OR DARE
    if (game.type === 'truth_or_dare') {
      if (action === 'choose' && game.phase === 'choose') {
        const choice = payload.choice === 'truth' ? 'truth' : payload.choice === 'dare' ? 'dare' : null;
        if (!choice) return;
        game.choices[socket.id] = choice;

        if (room.users.every((sid) => Boolean(game.choices[sid]))) {
          const [cA, cB] = room.users.map((sid) => game.choices[sid]);
          const selectedMode = cA === cB ? cA : game.choices[game.chooserSocketId];
          game.selectedMode = selectedMode;
          if (selectedMode === 'truth') {
            game.phase = 'truth_card';
            game.cardText = pickRandom(TRUTH_OR_DARE_DECK.truth);
            game.deadline = Date.now() + TRUTH_CARD_TIMEOUT_MS;
          } else {
            game.phase = 'write_dare';
            game.deadline = null;
          }
        }
        broadcastGameState(io, room);
        return;
      }

      if (action === 'submit_dare' && game.phase === 'write_dare') {
        if (socket.id !== game.writerSocketId) return;
        const cleanText = String(payload.text || '').trim().slice(0, 240);
        if (!cleanText) return;
        game.customDareText = cleanText;
        game.phase = 'custom_dare';
        game.deadline = Date.now() + TRUTH_CARD_TIMEOUT_MS;
        broadcastGameState(io, room);
        return;
      }

      if ((action === 'skip' || action === 'timeout') && game.phase === 'truth_card') {
        game.phase = 'fallback_dare';
        game.cardText = pickRandom(TRUTH_OR_DARE_DECK.lightDare, game.cardText);
        game.deadline = Date.now() + TRUTH_CARD_TIMEOUT_MS;
        broadcastGameState(io, room);
        return;
      }

      if (action === 'complete' && ['truth_card', 'fallback_dare', 'custom_dare'].includes(game.phase)) {
        game.phase = 'resolved';
        game.deadline = null;
        broadcastGameState(io, room);
        return;
      }

      if (action === 'next_round') {
        const nextChooser = game.writerSocketId;
        const nextWriter = game.chooserSocketId;
        game.round += 1;
        game.phase = 'choose';
        game.chooserSocketId = nextChooser;
        game.writerSocketId = nextWriter;
        game.choices = {};
        game.selectedMode = null;
        game.cardText = null;
        game.customDareText = null;
        game.deadline = null;
        broadcastGameState(io, room);
        return;
      }
      return;
    }

    // 2) WOULD YOU RATHER
    if (game.type === 'would_you_rather') {
      if (action === 'pick' && game.phase === 'pick') {
        if (!['A', 'B', 'skip'].includes(payload.choice)) return;
        game.picks[socket.id] = payload.choice;

        if (room.users.every((sid) => Boolean(game.picks[sid]))) {
          const [u0, u1] = room.users;
          const p0 = game.picks[u0];
          const p1 = game.picks[u1];
          const someoneSkipped = p0 === 'skip' || p1 === 'skip';
          const matched = !someoneSkipped && p0 === p1;
          const clash = !matched;

          game.totalRevealed += 1;
          if (matched) game.matchedRounds += 1;
          game.matched = matched;
          game.clash = clash;
          game.chemistryPct = Math.round((game.matchedRounds / game.totalRevealed) * 100);
          game.phase = 'reveal';
          game.followUpUnlocked = clash;

          if (clash) {
            if (p0 === 'skip' && p1 !== 'skip') {
              game.followUpOwnerSocketId = u1;
            } else if (p1 === 'skip' && p0 !== 'skip') {
              game.followUpOwnerSocketId = u0;
            } else {
              game.followUpOwnerSocketId = getPartnerSocketId(room, game.leadSocketId);
            }
          } else {
            game.followUpOwnerSocketId = null;
          }
        }
        broadcastGameState(io, room);
        return;
      }

      if (action === 'submit_followup' && game.followUpUnlocked && ['reveal', 'followup'].includes(game.phase)) {
        if (socket.id !== game.followUpOwnerSocketId) return;
        const cleanText = String(payload.text || '').trim().slice(0, 180);
        if (!cleanText) return;
        game.followUpQuestion = cleanText;
        game.phase = 'followup';
        broadcastGameState(io, room);
        return;
      }

      if (action === 'submit_followup_answer' && game.phase === 'followup') {
        if (socket.id === game.followUpOwnerSocketId) return;
        const cleanText = String(payload.text || '').trim().slice(0, 240);
        if (!cleanText) return;
        game.followUpAnswer = cleanText;
        game.phase = 'followup_answered';
        broadcastGameState(io, room);
        return;
      }

      if (action === 'next_round') {
        game.round += 1;
        game.leadSocketId = getPartnerSocketId(room, game.leadSocketId);
        game.promptIndex = (game.promptIndex + 1) % WOULD_YOU_RATHER_DECK.length;
        game.prompt = WOULD_YOU_RATHER_DECK[game.promptIndex];
        game.picks = {};
        game.matched = null;
        game.clash = false;
        game.followUpUnlocked = false;
        game.followUpOwnerSocketId = null;
        game.followUpQuestion = null;
        game.followUpAnswer = null;
        game.phase = 'pick';
        broadcastGameState(io, room);
        return;
      }
      return;
    }

    // 3) NEVER HAVE I EVER
    if (game.type === 'never_have_i_ever') {
      if (action === 'vote' && game.phase === 'statement') {
        if (game.votes[socket.id] || !['have', 'never'].includes(payload.choice)) return;
        game.votes[socket.id] = payload.choice;

        if (payload.choice === 'have') {
          const nextHearts = Math.max(0, (game.hearts[socket.id] ?? 3) - 1);
          game.hearts[socket.id] = nextHearts;
          game.confessionPromptFor[socket.id] = true;
          if (nextHearts === 0 && !game.miniDareForSocketId) {
            game.miniDareForSocketId = socket.id;
            game.miniDareWriterSocketId = partnerSid;
          }
        }

        if (room.users.every((sid) => Boolean(game.votes[sid]))) {
          game.revealed = true;
          if (game.miniDareForSocketId) {
            game.phase = 'mini_dare_write';
          }
        }
        broadcastGameState(io, room);
        return;
      }

      if (action === 'submit_confession') {
        const cleanText = String(payload.text || '').trim().slice(0, 200);
        if (!cleanText) return;
        game.confessions[socket.id] = cleanText;
        game.confessionPromptFor[socket.id] = false;
        broadcastGameState(io, room);
        return;
      }

      if (action === 'submit_mini_dare' && game.miniDareForSocketId) {
        if (socket.id !== game.miniDareWriterSocketId) return;
        const cleanText = String(payload.text || '').trim().slice(0, 240);
        if (!cleanText) return;
        game.miniDareText = cleanText;
        game.phase = 'mini_dare_active';
        broadcastGameState(io, room);
        return;
      }

      if (action === 'complete_mini_dare' || action === 'next_round') {
        if (game.miniDareForSocketId) {
          game.hearts[game.miniDareForSocketId] = 3;
        }
        for (const sid of room.users) {
          if ((game.hearts[sid] ?? 3) <= 0) game.hearts[sid] = 3;
        }
        game.round += 1;
        game.cardIndex = (game.cardIndex + 1) % NEVER_HAVE_I_EVER_DECK.length;
        game.prompt = NEVER_HAVE_I_EVER_DECK[game.cardIndex];
        game.phase = 'statement';
        game.votes = {};
        game.revealed = false;
        game.confessionPromptFor = {};
        game.confessions = {};
        game.miniDareForSocketId = null;
        game.miniDareWriterSocketId = null;
        game.miniDareText = null;
        broadcastGameState(io, room);
        return;
      }
      return;
    }

    // 4) KISS, MARRY, SKIP
    if (game.type === 'kiss_marry_skip') {
      if (action === 'draw_archetypes' && game.phase === 'setup') {
        const cards = drawUnique(KISS_MARRY_SKIP_ARCHETYPES, 3);
        game.cardsForPlayer[partnerSid] = cards;
        game.setupReady[socket.id] = true;
        if (room.users.every((sid) => Boolean(game.setupReady[sid]))) {
          game.phase = 'assign';
        }
        broadcastGameState(io, room);
        return;
      }

      if (action === 'submit_custom' && game.phase === 'setup') {
        const items = Array.isArray(payload.items)
          ? payload.items.map((x) => String(x || '').trim().slice(0, 60)).filter(Boolean)
          : [];
        if (items.length !== 3) return;
        game.cardsForPlayer[partnerSid] = items;
        game.setupReady[socket.id] = true;
        if (room.users.every((sid) => Boolean(game.setupReady[sid]))) {
          game.phase = 'assign';
        }
        broadcastGameState(io, room);
        return;
      }

      if (action === 'assign' && game.phase === 'assign') {
        const assignments = Array.isArray(payload.assignments)
          ? payload.assignments.map((a) => String(a || '').toLowerCase())
          : [];
        const validSet = new Set(['kiss', 'marry', 'skip']);
        if (
          assignments.length !== 3 ||
          assignments.some((a) => !validSet.has(a)) ||
          new Set(assignments).size !== 3
        ) {
          return;
        }
        game.assignments[socket.id] = assignments;
        if (room.users.every((sid) => Array.isArray(game.assignments[sid]))) {
          game.phase = 'reveal';
        }
        broadcastGameState(io, room);
        return;
      }

      if (action === 'next_round') {
        game.round += 1;
        game.phase = 'setup';
        game.setupReady = {};
        game.cardsForPlayer = {};
        game.assignments = {};
        broadcastGameState(io, room);
        return;
      }
      return;
    }

    // 5) HOT SEAT
    if (game.type === 'hot_seat') {
      if (action === 'answer' && game.phase === 'question') {
        clearGameTimer(room);
        const answerText = String(payload.text || '').trim().slice(0, 200) || 'Answered';
        game.answers[game.questionIndex] = {
          question: game.questions?.[game.questionIndex] || '',
          answer: answerText,
          status: 'answered',
        };
        if (game.questionIndex < 2) {
          game.questionIndex += 1;
          game.deadline = Date.now() + HOT_SEAT_QUESTION_MS;
          scheduleHotSeatTimer(io, state, roomId, game.round, game.questionIndex);
        } else {
          game.phase = 'round_complete';
          game.deadline = null;
        }
        broadcastGameState(io, room);
        return;
      }

      if ((action === 'skip' || action === 'timeout') && game.phase === 'question') {
        clearGameTimer(room);
        game.answers[game.questionIndex] = {
          question: game.questions?.[game.questionIndex] || '',
          answer: null,
          status: action === 'timeout' ? 'timeout' : 'skipped',
        };
        game.phase = 'penalty';
        game.deadline = null;
        game.penaltyCard = pickRandom(HOT_SEAT_PENALTIES);
        broadcastGameState(io, room);
        return;
      }

      if (action === 'complete_penalty' && game.phase === 'penalty') {
        game.penaltyCard = null;
        if (game.questionIndex < 2) {
          game.questionIndex += 1;
          game.phase = 'question';
          game.deadline = Date.now() + HOT_SEAT_QUESTION_MS;
          scheduleHotSeatTimer(io, state, roomId, game.round, game.questionIndex);
        } else {
          game.phase = 'round_complete';
          game.deadline = null;
        }
        broadcastGameState(io, room);
        return;
      }

      if (action === 'next_round') {
        clearGameTimer(room);
        game.round += 1;
        game.hotSeatSocketId = getPartnerSocketId(room, game.hotSeatSocketId);
        game.questions = drawUnique(HOT_SEAT_QUESTIONS, 3);
        game.questionIndex = 0;
        game.answers = [];
        game.penaltyCard = null;
        game.phase = 'question';
        game.deadline = Date.now() + HOT_SEAT_QUESTION_MS;
        scheduleHotSeatTimer(io, state, roomId, game.round, game.questionIndex);
        broadcastGameState(io, room);
      }
    }
  });

  socket.on('game:end', ({ roomId } = {}) => {
    const room = findRoomBySocket(state, socket.id);
    if (!room || !roomId || room.roomId !== roomId) return;
    clearGameTimer(room);
    room.activeGame = null;
    broadcastGameState(io, room);
    state.notifyAdmins?.();
  });
}

module.exports = {
  registerChatHandlers,
  broadcastGameState,
};
