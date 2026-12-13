const http = require('http');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { Server } = require('socket.io');

const config = require('./config/env');
const { requireAuth, requireAdmin, verifySocketAuth } = require('./middleware/authMiddleware');
const authController = require('./controllers/authController');
const reportController = require('./controllers/reportController');
const createAdminController = require('./controllers/adminController');
const {
  createMatchmakingState,
  registerConnectedUser,
  registerMatchmakingHandlers,
  broadcastPresence,
} = require('./sockets/matchmakingHandler');
const { registerSignalingHandlers } = require('./sockets/signalingHandler');
const { registerChatHandlers } = require('./sockets/chatHandler');
const { registerAdminHandlers, emitAdminStateUpdate } = require('./sockets/adminHandler');

const app = express();
const server = http.createServer(app);

const corsOriginCheck = (origin, callback) => {
  if (!origin) return callback(null, true);
  const normalized = origin.toLowerCase();
  if (
    config.clientUrls.includes('*') ||
    config.clientUrls.includes(normalized) ||
    normalized.startsWith('http://localhost:') ||
    normalized.startsWith('http://127.0.0.1:')
  ) {
    return callback(null, true);
  }
  return callback(new Error(`Origin ${origin} not allowed by CORS`));
};

app.use(
  helmet({
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  })
);
app.use(cors({ origin: corsOriginCheck, credentials: true }));
app.use(express.json({ limit: '1mb' }));

const io = new Server(server, {
  cors: {
    origin: corsOriginCheck,
    methods: ['GET', 'POST', 'PATCH'],
    credentials: true,
  },
});

const matchmakingState = createMatchmakingState();
matchmakingState.notifyAdmins = () => emitAdminStateUpdate(io, matchmakingState);
app.set('io', io);
app.set('matchmakingState', matchmakingState);
app.set('notifyAdmins', matchmakingState.notifyAdmins);

const getRealtimeMetrics = () => ({
  onlineUsers: matchmakingState.connectedUsers.size,
  activeRooms: matchmakingState.activeRooms.size,
  queuedNormal: matchmakingState.normalQueue.length,
  queuedFling: matchmakingState.flingQueue.length,
});

const adminController = createAdminController({
  io,
  matchmakingState,
});

// Health & config routes (zero auth overhead for uptime monitors)
app.get('/health', (req, res) => {
  res.json({
    ok: true,
    uptime: process.uptime(),
    onlineCount: matchmakingState.connectedUsers.size,
    service: 'hello-circle-server',
    ...getRealtimeMetrics(),
  });
});

const LOCAL_PHRASE_DICT = {
  es: { hello: 'hola', hi: 'hola', thanks: 'gracias', 'thank you': 'gracias', welcome: 'bienvenido', friend: 'amigo' },
  fr: { hello: 'bonjour', hi: 'salut', thanks: 'merci', 'thank you': 'merci', welcome: 'bienvenue', friend: 'ami' },
  de: { hello: 'hallo', hi: 'hallo', thanks: 'danke', 'thank you': 'danke', welcome: 'willkommen', friend: 'freund' },
  hi: { hello: 'नमस्ते', hi: 'नमस्ते', thanks: 'धन्यवाद', 'thank you': 'धन्यवाद', welcome: 'स्वागत है', friend: 'दोस्त' },
  en: { hola: 'hello', bonjour: 'hello', hallo: 'hello', gracias: 'thank you', merci: 'thank you', danke: 'thank you' },
};

app.post('/api/chat/translate', requireAuth, async (req, res) => {
  const { text = '', targetLanguage = 'en', sourceLanguage = 'en' } = req.body || {};
  const cleanText = String(text || '').trim().slice(0, 1000);
  const target = String(targetLanguage || 'en').slice(0, 5).toLowerCase();
  const source = String(sourceLanguage || 'en').slice(0, 5).toLowerCase();

  if (!cleanText) {
    return res.status(400).json({ error: 'Text is required for translation.' });
  }

  if (target === source && target === 'en' && /^[a-z0-9\s.,!?'"-]+$/i.test(cleanText)) {
    return res.json({ translatedText: cleanText, targetLanguage: target, provider: 'identity' });
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const sl = source === target ? 'auto' : source;
    const gUrl = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(target)}&dt=t&q=${encodeURIComponent(cleanText)}`;
    const gRes = await fetch(gUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (gRes.ok) {
      const gData = await gRes.json();
      const translatedChunks = Array.isArray(gData?.[0])
        ? gData[0].map((seg) => seg?.[0] || '').join('')
        : '';
      if (translatedChunks && translatedChunks.trim()) {
        return res.json({
          translatedText: translatedChunks.trim(),
          targetLanguage: target,
          provider: 'google-gtx',
        });
      }
    }
  } catch {
    // Fall back cleanly if offline or rate-limited
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const pair = `${source === target ? 'autodetect' : source}|${target}`;
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(cleanText)}&langpair=${encodeURIComponent(pair)}`;
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (response.ok) {
      const data = await response.json();
      const candidate = data?.responseData?.translatedText;
      const isBadCandidate =
        !candidate ||
        typeof candidate !== 'string' ||
        candidate.includes('INVALID LANGUAGE PAIR') ||
        candidate.includes('MYMEMORY WARNING') ||
        candidate.toLowerCase() === 'testvalue' ||
        data?.responseStatus !== 200;
      if (!isBadCandidate) {
        return res.json({
          translatedText: candidate,
          targetLanguage: target,
          provider: 'mymemory',
        });
      }
    }
  } catch {
    // Fall back cleanly if offline or rate-limited
  }

  const dict = LOCAL_PHRASE_DICT[target] || {};
  const lower = cleanText.toLowerCase();
  const translated =
    dict[lower] ||
    cleanText
      .split(/\b/)
      .map((token) => dict[token.toLowerCase()] || token)
      .join('');

  return res.json({
    translatedText:
      translated !== cleanText ? translated : `[${target.toUpperCase()}] ${cleanText}`,
    targetLanguage: target,
    provider: 'local-fallback',
  });
});

// Auth & profile routes
app.get('/api/auth/config', authController.getAuthConfig);
app.post('/api/auth/google', authController.googleAuth);
app.post('/api/auth/telegram', authController.telegramAuth);
app.post('/api/auth/demo', authController.demoAuth);
app.get('/api/auth/me', requireAuth, authController.getMe);
app.post('/api/auth/onboarding', requireAuth, authController.completeOnboarding);
app.post('/api/auth/age-verify', requireAuth, authController.verifyAge18);
app.patch('/api/auth/preferences', requireAuth, authController.updatePreferences);

// Ephemeral in-RAM safety report forwarder
app.post('/api/reports', requireAuth, reportController.createReport);

// Admin control routes (strictly cmnaveeen@gmail.com ONLY)
app.get('/api/admin/overview', requireAuth, requireAdmin, adminController.getOverview);
app.post('/api/admin/users/:id/kick', requireAuth, requireAdmin, adminController.kickUser);
app.post('/api/admin/users/:id/ban', requireAuth, requireAdmin, adminController.banUser);
app.post('/api/admin/users/:id/unban', requireAuth, requireAdmin, adminController.unbanUser);

// Authenticated Socket.IO pipeline
io.use(verifySocketAuth);

// Reject duplicate live guest identifiers before registering a session.
io.use((socket, next) => {
  if (socket.user.isGuest && [...matchmakingState.connectedUsers.values()].some(entry => entry.userId === socket.user.id)) return next(new Error('Guest session already connected.'));
  next();
});
io.on('connection', (socket) => {
  socket.use(([event, ...args], next) => {
    if (socket.user.isGuest && (event.startsWith('admin:') || event.startsWith('fling:'))) {
      const ack = args[args.length - 1];
      if (typeof ack === 'function') ack({ ok: false, error: 'Sign-in required.' });
      return;
    }
    next();
  });
  registerConnectedUser(matchmakingState, socket);
  broadcastPresence(io, matchmakingState);
  registerAdminHandlers(io, socket, matchmakingState);
  registerMatchmakingHandlers(io, socket, matchmakingState);
  registerSignalingHandlers(io, socket, matchmakingState);
  registerChatHandlers(io, socket, matchmakingState);
  socket.on('guest:report', async ({ roomId, category, details } = {}, ack) => {
    if (typeof ack !== 'function') return;
    const room = matchmakingState.activeRooms.get(roomId);
    if (!socket.user.isGuest || !room?.users.includes(socket.id)) return ack({ ok: false, error: 'Active guest room required.' });
    const peerId = room.users.find(id => id !== socket.id);
    const peer = matchmakingState.connectedUsers.get(peerId);
    if (!peer) return ack({ ok: false, error: 'Partner unavailable.' });
    let status = 200;
    await reportController.createReport({ user: socket.user, app, body: { roomId, category, details, reportedUserId: peer.userId } }, {
      status(code) { status = code; return this; },
      json(body) { ack({ ok: status < 400, ...body }); },
    });
  });
  matchmakingState.notifyAdmins();
});

app.use((err, req, res, next) => {
  console.error('[server error]', err.message);
  res.status(500).json({ error: 'Internal server error' });
});

if (require.main === module) {
  server.listen(config.port, () => {
    console.log(`[server] Hello Circle server listening on port ${config.port}`);
  });
}

module.exports = { app, server, io, matchmakingState };
