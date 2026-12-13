const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const config = require('../config/env');
const storage = require('../config/storage');

const googleClient = config.googleClientId ? new OAuth2Client(config.googleClientId) : null;

const base64UrlEncode = (input) =>
  Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

const base64UrlDecode = (input) => {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
};

function verifyHs256Jwt(token, secret) {
  if (!token || !secret || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(base64UrlDecode(body));
    if (decoded.exp && decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

function signSessionToken(payload, ttlSeconds = 60 * 60 * 24 * 7) {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const body = base64UrlEncode(
    JSON.stringify({
      ...payload,
      iat: now,
      exp: now + ttlSeconds,
    })
  );
  const signature = crypto
    .createHmac('sha256', config.sessionSecret)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
  return `${header}.${body}.${signature}`;
}

function verifySessionToken(token) {
  return verifyHs256Jwt(token, config.sessionSecret);
}

async function verifyGoogleIdToken(idToken) {
  if (!googleClient || !config.googleClientId) {
    throw new Error('Google OAuth is not configured on the server (missing GOOGLE_CLIENT_ID).');
  }
  const ticket = await googleClient.verifyIdToken({
    idToken,
    audience: config.googleClientId,
  });
  const payload = ticket.getPayload();
  if (!payload || !payload.sub) {
    throw new Error('Invalid Google token payload.');
  }
  return {
    googleId: payload.sub,
    email: payload.email,
    name: payload.name || payload.email?.split('@')[0] || 'User',
    avatar: payload.picture || '',
    emailVerified: Boolean(payload.email_verified),
  };
}

const TELEGRAM_AUTH_MAX_AGE_SECONDS = 60 * 60 * 24;

function verifyTelegramInitData(initData, botToken = config.telegramBotToken) {
  if (!botToken) {
    const err = new Error('Telegram login not configured yet');
    err.statusCode = 503;
    throw err;
  }
  if (!initData || typeof initData !== 'string') {
    const err = new Error('Missing Telegram initData');
    err.statusCode = 401;
    throw err;
  }

  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  if (!hash || !/^[0-9a-f]{64}$/i.test(hash)) {
    const err = new Error('Invalid Telegram initData signature');
    err.statusCode = 401;
    throw err;
  }

  const pairs = [];
  for (const [key, value] of params.entries()) {
    if (key !== 'hash') {
      pairs.push([key, value]);
    }
  }
  pairs.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const dataCheckString = pairs.map(([k, v]) => `${k}=${v}`).join('\n');

  const secretKey = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expectedHex = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString)
    .digest('hex');

  const hashBuf = Buffer.from(hash.toLowerCase(), 'hex');
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (hashBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(hashBuf, expectedBuf)) {
    const err = new Error('Telegram initData signature verification failed');
    err.statusCode = 401;
    throw err;
  }

  const authDate = Number(params.get('auth_date'));
  const nowSec = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(authDate) || authDate <= 0) {
    const err = new Error('Missing Telegram auth_date');
    err.statusCode = 401;
    throw err;
  }
  if (nowSec - authDate > TELEGRAM_AUTH_MAX_AGE_SECONDS) {
    const err = new Error('Telegram session expired (auth_date older than 24 hours). Please reopen the Mini App.');
    err.statusCode = 401;
    throw err;
  }
  if (authDate - nowSec > 300) {
    const err = new Error('Invalid Telegram auth_date timestamp');
    err.statusCode = 401;
    throw err;
  }

  let tgUser = null;
  try {
    tgUser = JSON.parse(params.get('user') || 'null');
  } catch {
    tgUser = null;
  }
  const rawTgId = tgUser && tgUser.id !== undefined && tgUser.id !== null ? String(tgUser.id).trim() : '';
  if (!tgUser || !/^\d+$/.test(rawTgId)) {
    const err = new Error('Missing or invalid Telegram user payload');
    err.statusCode = 401;
    throw err;
  }

  const fullName = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ').trim();
  const displayName = fullName || tgUser.username || 'Telegram User';

  return {
    telegramId: rawTgId,
    name: displayName.slice(0, 60),
    username: tgUser.username || '',
    avatar: tgUser.photo_url || null,
    languageCode: String(tgUser.language_code || 'en').slice(0, 5).toLowerCase(),
  };
}

async function resolveUserFromToken(token) {
  if (!token || typeof token !== 'string') return null;

  // 1. Local fallback HMAC session token (Google / Telegram / Demo dev)
  const localDecoded = verifySessionToken(token);
  if (localDecoded && localDecoded.userId) {
    const existing = await storage.getUser(localDecoded.userId);
    if (existing) return { ...existing, supabaseAuthenticated: false };
    if (localDecoded.email) {
      return { ...(await storage.hydrateProfile({
        id: localDecoded.userId,
        email: localDecoded.email,
        authProvider: localDecoded.provider || 'local',
      })), supabaseAuthenticated: false };
    }
    return null;
  }

  // 2. Supabase Auth JWT verification via Supabase Auth API
  if (storage.isSupabaseAuthEnabled()) {
    const supaUser = await storage.verifySupabaseUser(token);
    if (supaUser && supaUser.id) {
      return { ...(await storage.hydrateProfile({
        id: supaUser.id,
        email: supaUser.email,
        name: supaUser.name,
        avatar: supaUser.avatar,
        authProvider: supaUser.authProvider || 'supabase',
      })), supabaseAuthenticated: true };
    }
  }

  // 3. Offline Supabase HS256 JWT verification if SUPABASE_JWT_SECRET is provided
  if (config.supabaseJwtSecret) {
    const supaDecoded = verifyHs256Jwt(token, config.supabaseJwtSecret);
    if (supaDecoded && supaDecoded.sub && supaDecoded.email) {
      return { ...(await storage.hydrateProfile({
        id: supaDecoded.sub,
        email: supaDecoded.email,
        name: supaDecoded.user_metadata?.full_name || supaDecoded.user_metadata?.name,
        authProvider: 'supabase',
      })), supabaseAuthenticated: true };
    }
  }

  return null;
}

async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const user = await resolveUserFromToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Invalid or expired session token' });
    }
    if (user.is_banned === true || user.status === 'banned') {
      return res.status(403).json({ error: 'Account is banned.' });
    }
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Authentication failed' });
  }
}

/**
 * Admin identification is strictly bound to email === 'cmnaveeen@gmail.com'.
 */
function isAdminUser(user) {
  if (!user || user.isGuest || !user.supabaseAuthenticated) return false;
  return String(user.email || '').trim().toLowerCase() === config.adminEmail;
}

function requireAdmin(req, res, next) {
  if (!isAdminUser(req.user)) {
    return res.status(403).json({ error: 'Admin access restricted to authorized administrator.' });
  }
  next();
}

async function verifySocketAuth(socket, next) {
  try {
    const token =
      socket.handshake.auth?.token ||
      (socket.handshake.headers?.authorization?.startsWith('Bearer ')
        ? socket.handshake.headers.authorization.slice(7).trim()
        : null);

    if (!token) {
      const { guestId, guestPolicyAccepted } = socket.handshake.auth || {};
      if (typeof guestId !== 'string' || !/^guest_[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(guestId) || guestPolicyAccepted !== true) {
        return next(new Error('Unauthorized: valid guest ID and rules acceptance required'));
      }
      socket.user = {
        id: guestId.toLowerCase(), email: null, isGuest: true, isAdmin: false,
        ageVerified: false, age_verified: false, supabaseAuthenticated: false,
        policy_accepted_at: new Date().toISOString(),
      };
      return next();
    }

    const user = await resolveUserFromToken(token);
    if (!user) {
      return next(new Error('Unauthorized: invalid session'));
    }
    if (user.is_banned === true || user.status === 'banned') {
      return next(new Error('Forbidden: account banned'));
    }

    socket.user = user;
    next();
  } catch {
    next(new Error('Unauthorized socket connection'));
  }
}

module.exports = {
  signSessionToken,
  verifySessionToken,
  verifyGoogleIdToken,
  verifyTelegramInitData,
  resolveUserFromToken,
  requireAuth,
  requireAdmin,
  isAdminUser,
  verifySocketAuth,
};
