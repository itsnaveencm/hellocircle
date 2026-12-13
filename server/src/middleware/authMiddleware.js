const config = require('../config/env');
const storage = require('../config/storage');

async function resolveUserFromToken(token) {
  if (!token || typeof token !== 'string') return null;

  // Validate account tokens against the authentication service; never trust decoded claims.
  if (!storage.isAccountStorageReady()) return null;
  const user = await storage.verifySupabaseUser(token);
  if (user) {
    return { ...(await storage.hydrateProfile(user)), supabaseAuthenticated: true };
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
  resolveUserFromToken,
  requireAuth,
  requireAdmin,
  isAdminUser,
  verifySocketAuth,
};
