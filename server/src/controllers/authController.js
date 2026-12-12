const crypto = require('crypto');
const config = require('../config/env');
const storage = require('../config/storage');
const {
  signSessionToken,
  verifyGoogleIdToken,
  verifyTelegramInitData,
} = require('../middleware/authMiddleware');

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    alias: user.alias || user.name,
    avatar: user.avatar || null,
    avatarColor: user.avatarColor || '#6366f1',
    role: user.role || 'user',
    isAdmin: user.role === 'admin',
    status: user.status || 'active',
    onboarded: Boolean(user.onboarded),
    ageGroup: user.ageGroup || null,
    isUnderage: Boolean(user.isUnderage),
    gender: user.gender || 'prefer_not_to_say',
    seekingGender: user.seekingGender || 'everyone',
    country: user.country || 'GLOBAL',
    seekingCountry: user.seekingCountry || 'GLOBAL',
    language: user.language || 'en',
    interests: Array.isArray(user.interests) ? user.interests : [],
    acceptedGuidelinesAt: user.acceptedGuidelinesAt || null,
    policyAcceptedAt: user.policyAcceptedAt || null,
    trustScore: user.trustScore ?? 100,
    warnings: user.warnings ?? 0,
    karma: user.karma ?? 0,
    favoriteUserIds: Array.isArray(user.favoriteUserIds) ? user.favoriteUserIds : [],
  };
}

function sanitizePublicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    avatarColor: user.avatarColor || '#6366f1',
    role: user.role || 'user',
    isAdmin: user.role === 'admin',
    isVerified: true,
    status: user.status || 'active',
    onboarded: Boolean(user.onboarded),
    ageGroup: user.ageGroup || null,
    isUnderage: Boolean(user.isUnderage),
    gender: user.gender || 'prefer_not_to_say',
    seekingGender: user.seekingGender || 'everyone',
    country: user.country || 'GLOBAL',
    seekingCountry: user.seekingCountry || 'GLOBAL',
    language: user.language || 'en',
    interests: Array.isArray(user.interests) ? user.interests : [],
    acceptedGuidelinesAt: user.acceptedGuidelinesAt || null,
    policyAcceptedAt: user.policyAcceptedAt || null,
    trustScore: user.trustScore ?? 100,
    warnings: user.warnings ?? 0,
    karma: user.karma ?? 0,
    favoriteUserIds: Array.isArray(user.favoriteUserIds) ? user.favoriteUserIds : [],
  };
}

function normalizeCountryCode(value, fallback = 'GLOBAL') {
  const clean = String(value || '').trim().toUpperCase();
  if (!clean || clean === 'GLOBAL' || clean === 'ALL') return 'GLOBAL';
  if (/^[A-Z]{2}$/.test(clean)) return clean;
  return fallback;
}

async function googleAuth(req, res) {
  try {
    const { idToken } = req.body || {};
    if (!idToken) {
      return res.status(400).json({ error: 'Missing Google idToken' });
    }

    const profile = await verifyGoogleIdToken(idToken);
    const existing = await storage.findUserByEmail(profile.email);
    const isAdmin = config.adminEmails.includes((profile.email || '').toLowerCase());

    const user = await storage.upsertUser({
      id: existing?.id || `g_${profile.googleId}`,
      googleId: profile.googleId,
      email: profile.email,
      name: profile.name,
      avatar: profile.avatar,
      role: isAdmin ? 'admin' : existing?.role || 'user',
    });

    if (user.status === 'banned') {
      return res.status(403).json({ error: 'Account suspended due to safety violations.' });
    }

    const token = signSessionToken({ userId: user.id, role: user.role });
    return res.json({ token, user: sanitizePublicUser(user) });
  } catch (err) {
    return res.status(401).json({ error: err.message || 'Google sign-in failed' });
  }
}

async function telegramAuth(req, res) {
  try {
    if (!config.telegramBotToken) {
      return res.status(503).json({ error: 'Telegram login not configured yet' });
    }

    const { initData } = req.body || {};
    const profile = verifyTelegramInitData(initData, config.telegramBotToken);
    const userId = `tg_${profile.telegramId}`;
    const existing = await storage.getUser(userId);
    const isAdmin = config.adminTelegramIds.includes(profile.telegramId.toLowerCase());
    const supportedLangs = new Set(['en', 'es', 'fr', 'de', 'hi']);
    const initialLang = supportedLangs.has(profile.languageCode) ? profile.languageCode : 'en';

    const user = await storage.upsertUser({
      id: userId,
      telegramId: profile.telegramId,
      telegramUsername: profile.username || '',
      authProvider: 'telegram',
      email: `tg_${profile.telegramId}@telegram.hellocircle.local`,
      name: profile.name,
      alias: existing?.alias || profile.name.slice(0, 32),
      avatar: profile.avatar || existing?.avatar || null,
      language: existing?.language || initialLang,
      role: isAdmin ? 'admin' : 'user',
    });

    if (user.status === 'banned') {
      return res.status(403).json({ error: 'Account suspended due to safety violations.' });
    }

    const token = signSessionToken({ userId: user.id, role: user.role, provider: 'telegram' });
    return res.json({ token, user: sanitizePublicUser(user) });
  } catch (err) {
    const status = err.statusCode || 401;
    return res.status(status).json({ error: err.message || 'Telegram authentication failed' });
  }
}

async function demoAuth(req, res) {
  if (!config.allowDemoAuth) {
    return res.status(403).json({ error: 'Demo authentication is disabled on this server.' });
  }

  const { name = 'Guest Explorer', email, asAdmin = false } = req.body || {};
  const cleanName = String(name).trim().slice(0, 40) || 'Guest Explorer';
  const normalizedEmail = (
    email || `${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '.') || 'guest'}@demo.socialchat.local`
  ).toLowerCase();

  const existing = await storage.findUserByEmail(normalizedEmail);
  const shouldBeAdmin =
    Boolean(asAdmin) || config.adminEmails.includes(normalizedEmail) || existing?.role === 'admin';

  const user = await storage.upsertUser({
    id: existing?.id || `demo_${crypto.createHash('sha1').update(normalizedEmail).digest('hex').slice(0, 12)}`,
    email: normalizedEmail,
    name: cleanName,
    alias: existing?.alias || cleanName,
    avatarColor: existing?.avatarColor || '#6366f1',
    role: shouldBeAdmin ? 'admin' : 'user',
  });

  if (user.status === 'banned') {
    return res.status(403).json({ error: 'Account suspended due to safety violations.' });
  }

  const token = signSessionToken({ userId: user.id, role: user.role });
  return res.json({ token, user: sanitizePublicUser(user) });
}

async function getMe(req, res) {
  return res.json({ user: sanitizePublicUser(req.user) });
}

async function completeOnboarding(req, res) {
  const {
    avatarColor,
    language = 'en',
    ageGroup,
    birthYear,
    gender = 'prefer_not_to_say',
    seekingGender = 'everyone',
    country = 'GLOBAL',
    seekingCountry = 'GLOBAL',
    interests = [],
    acceptedGuidelines = false,
    acceptedPolicy = false,
  } = req.body || {};

  if (!acceptedGuidelines || !acceptedPolicy) {
    return res.status(400).json({
      error: 'You must accept both the Community Safety Guidelines and the Terms & Privacy Policy.',
    });
  }

  let computedUnderage = false;
  let resolvedAgeGroup = ageGroup;

  if (birthYear) {
    const age = new Date().getFullYear() - Number(birthYear);
    if (Number.isNaN(age) || age < 10 || age > 110) {
      return res.status(400).json({ error: 'Please provide a valid birth year.' });
    }
    computedUnderage = age < 18;
    resolvedAgeGroup = computedUnderage ? 'under_18' : '18_plus';
  } else if (ageGroup === 'under_18' || ageGroup === '13-17') {
    computedUnderage = true;
    resolvedAgeGroup = 'under_18';
  } else if (ageGroup === '18_plus' || ageGroup === '18-24' || ageGroup === '25+') {
    computedUnderage = false;
    resolvedAgeGroup = ageGroup;
  } else {
    return res.status(400).json({ error: 'Age verification selection is required.' });
  }

  const cleanInterests = Array.isArray(interests)
    ? interests.map((i) => String(i).trim()).filter(Boolean).slice(0, 8)
    : [];

  const VALID_GENDERS = new Set(['man', 'woman', 'other', 'non-binary', 'prefer_not_to_say']);
  const VALID_SEEKING = new Set(['everyone', 'women', 'men', 'non-binary']);
  const cleanGender = VALID_GENDERS.has(String(gender).toLowerCase())
    ? String(gender).toLowerCase()
    : 'prefer_not_to_say';
  const cleanSeeking = VALID_SEEKING.has(String(seekingGender).toLowerCase())
    ? String(seekingGender).toLowerCase()
    : 'everyone';

  const nowIso = new Date().toISOString();
  const updated = await storage.upsertUser({
    id: req.user.id,
    alias: req.user.alias || req.user.name || 'Member',
    avatarColor: /^#[0-9a-fA-F]{6}$/.test(avatarColor || '') ? avatarColor : req.user.avatarColor,
    language: String(language || 'en').slice(0, 10),
    ageGroup: resolvedAgeGroup,
    isUnderage: computedUnderage,
    gender: cleanGender,
    seekingGender: cleanSeeking,
    country: normalizeCountryCode(country, 'GLOBAL'),
    seekingCountry: normalizeCountryCode(seekingCountry, 'GLOBAL'),
    interests: cleanInterests,
    acceptedGuidelinesAt: nowIso,
    policyAcceptedAt: nowIso,
    onboarded: true,
  });

  return res.json({ user: sanitizePublicUser(updated) });
}

async function updatePreferences(req, res) {
  const { language, gender, seekingGender, country, seekingCountry, interests } = req.body || {};
  const VALID_GENDERS = new Set(['man', 'woman', 'other', 'non-binary', 'prefer_not_to_say']);
  const VALID_SEEKING = new Set(['everyone', 'women', 'men', 'non-binary']);

  const patch = { id: req.user.id };
  if (language) patch.language = String(language).slice(0, 10);
  if (gender && VALID_GENDERS.has(String(gender).toLowerCase())) {
    patch.gender = String(gender).toLowerCase();
  }
  if (seekingGender && VALID_SEEKING.has(String(seekingGender).toLowerCase())) {
    patch.seekingGender = String(seekingGender).toLowerCase();
  }
  if (country !== undefined) {
    patch.country = normalizeCountryCode(country, 'GLOBAL');
  }
  if (seekingCountry !== undefined) {
    patch.seekingCountry = normalizeCountryCode(seekingCountry, 'GLOBAL');
  }
  if (Array.isArray(interests)) {
    patch.interests = interests.map((i) => String(i).trim()).filter(Boolean).slice(0, 8);
  }

  const updated = await storage.upsertUser(patch);
  return res.json({ user: sanitizePublicUser(updated) });
}

async function getAuthConfig(req, res) {
  return res.json({
    googleEnabled: Boolean(config.googleClientId),
    googleClientId: config.googleClientId || null,
    telegramEnabled: Boolean(config.telegramBotToken),
    demoAuthEnabled: config.allowDemoAuth,
  });
}

module.exports = {
  googleAuth,
  telegramAuth,
  demoAuth,
  getMe,
  completeOnboarding,
  updatePreferences,
  getAuthConfig,
  sanitizeUser,
  sanitizePublicUser,
};
