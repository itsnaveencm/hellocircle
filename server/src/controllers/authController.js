const storage = require('../config/storage');
const { isAdminUser } = require('../middleware/authMiddleware');

function sanitizeUser(user) {
  if (!user) return null;
  const isAdmin = isAdminUser(user);
  const ageVerified = Boolean(user.age_verified ?? user.ageVerified ?? false);
  const policyAcceptedAt = user.policy_accepted_at ?? user.policyAcceptedAt ?? null;
  const isBanned = Boolean(user.is_banned ?? user.isBanned ?? user.status === 'banned');

  return {
    id: user.id,
    email: user.email,
    name: user.name || (user.email ? user.email.split('@')[0] : 'Member'),
    alias: user.alias || user.name || 'Member',
    avatar: user.avatar || null,
    avatarColor: user.avatarColor || '#C084FC',
    role: isAdmin ? 'admin' : 'user',
    isAdmin,
    supabaseAuthenticated: Boolean(user.supabaseAuthenticated),
    status: isBanned ? 'banned' : 'active',
    age_verified: ageVerified,
    ageVerified,
    policy_accepted_at: policyAcceptedAt,
    policyAcceptedAt,
    is_banned: isBanned,
    isBanned,
    onboarded: Boolean(policyAcceptedAt),
    created_at: user.created_at || user.createdAt || null,
  };
}

async function legacySignIn(req, res) {
  return res.status(403).json({ error: 'Please sign in with Google or email on the welcome page, or continue as a guest.' });
}
const googleAuth = legacySignIn;
const telegramAuth = legacySignIn;
const demoAuth = legacySignIn;

async function getMe(req, res) {
  return res.json({ user: sanitizeUser(req.user) });
}

async function completeOnboarding(req, res) {
  const {
    acceptedPolicy,
    acceptedGuidelines,
    ageVerified,
    age_verified,
    ageGroup,
    birthYear,
  } = req.body || {};

  if (acceptedPolicy !== true || acceptedGuidelines === false) {
    return res.status(400).json({
      error: 'You must accept the Community Rules & Terms of Service before entering.',
    });
  }

  let resolvedAgeVerified = Boolean(req.user.age_verified);
  if (typeof ageVerified === 'boolean') {
    resolvedAgeVerified = resolvedAgeVerified || ageVerified;
  } else if (typeof age_verified === 'boolean') {
    resolvedAgeVerified = resolvedAgeVerified || age_verified;
  } else if (birthYear) {
    const age = new Date().getFullYear() - Number(birthYear);
    if (!Number.isNaN(age) && age >= 18) resolvedAgeVerified = true;
  } else if (ageGroup === '18_plus' || ageGroup === '18-24' || ageGroup === '25+') {
    resolvedAgeVerified = true;
  }

  if (!req.user.supabaseAuthenticated) resolvedAgeVerified = false;
  const nowIso = req.user.policy_accepted_at || new Date().toISOString();
  const updated = await storage.upsertUser({
    id: req.user.id,
    email: req.user.email,
    policy_accepted_at: nowIso,
    age_verified: resolvedAgeVerified,
  });

  syncUserRuntimeFlags(req.app, updated);
  return res.json({ user: sanitizeUser({ ...updated, supabaseAuthenticated: req.user.supabaseAuthenticated }) });
}

async function verifyAge18(req, res) {
  if (!req.user.supabaseAuthenticated || req.body?.ageVerified !== true) return res.status(403).json({ error: "Sign in and confirm you are 18 or older to unlock Fling." });
  const updated = await storage.upsertUser({
    id: req.user.id,
    email: req.user.email,
    age_verified: true,
  });

  syncUserRuntimeFlags(req.app, updated);
  return res.json({ user: sanitizeUser({ ...updated, supabaseAuthenticated: req.user.supabaseAuthenticated }) });
}

async function updatePreferences(req, res) {
  const { avatarColor, alias } = req.body || {};
  const patch = { id: req.user.id };
  if (typeof alias === 'string' && alias.trim()) {
    patch.alias = alias.trim().slice(0, 32);
  }
  if (/^#[0-9a-fA-F]{6}$/.test(avatarColor || '')) {
    patch.avatarColor = avatarColor;
  }
  const updated = await storage.upsertUser(patch);
  return res.json({ user: sanitizeUser({ ...updated, supabaseAuthenticated: req.user.supabaseAuthenticated }) });
}

function syncUserRuntimeFlags(app, updatedUser) {
  const state = app?.get?.('matchmakingState');
  const io = app?.get?.('io');
  if (!state || !updatedUser) return;
  for (const [sid, entry] of state.connectedUsers.entries()) {
    if (entry.userId === updatedUser.id) {
      entry.age_verified = Boolean(updatedUser.age_verified);
      entry.policy_accepted_at = updatedUser.policy_accepted_at;
      const sock = io?.sockets?.sockets?.get(sid);
      if (sock) {
        sock.user = { ...updatedUser, supabaseAuthenticated: sock.user.supabaseAuthenticated };
      }
    }
  }
}

async function getAuthConfig(req, res) {
  return res.json({
    supabaseEnabled: storage.isAccountStorageReady(),
    googleEnabled: storage.isAccountStorageReady(),
    telegramEnabled: false,
    demoAuthEnabled: false,
  });
}

module.exports = {
  googleAuth,
  telegramAuth,
  demoAuth,
  getMe,
  completeOnboarding,
  verifyAge18,
  updatePreferences,
  getAuthConfig,
  sanitizeUser,
};
