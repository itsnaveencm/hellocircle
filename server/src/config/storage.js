const config = require('./env');

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value) {
  return UUID_REGEX.test(String(value || '').trim());
}

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function isStrictAdminEmail(email) {
  return normalizeEmail(email) === config.adminEmail;
}

function normalizeProfile(row = {}) {
  const email = normalizeEmail(row.email);
  const ageVerified = Boolean(row.age_verified ?? row.ageVerified ?? false);
  const policyAcceptedAt = row.policy_accepted_at ?? row.policyAcceptedAt ?? null;
  const isBanned = Boolean(row.is_banned ?? row.isBanned ?? row.status === 'banned');
  const isAdmin = isStrictAdminEmail(email);

  return {
    id: row.id,
    email,
    name: row.name || (email ? email.split('@')[0] : 'Member'),
    alias: row.alias || row.name || (email ? email.split('@')[0] : 'Member'),
    avatar: row.avatar || null,
    avatarColor: row.avatarColor || '#C084FC',
    age_verified: ageVerified,
    ageVerified,
    policy_accepted_at: policyAcceptedAt,
    policyAcceptedAt,
    is_banned: isBanned,
    isBanned,
    status: isBanned ? 'banned' : 'active',
    role: isAdmin ? 'admin' : 'user',
    isAdmin,
    onboarded: Boolean(policyAcceptedAt),
    created_at: row.created_at || row.createdAt || new Date().toISOString(),
    createdAt: row.created_at || row.createdAt || new Date().toISOString(),
    authProvider: row.authProvider || null,
    googleId: row.googleId || null,
    telegramId: row.telegramId || null,
    telegramUsername: row.telegramUsername || null,
  };
}

/**
 * Ephemeral RAM + Supabase `public.profiles` Storage Adapter.
 * ZERO file-based JSON persistence and ZERO chat/room/history tables.
 */
class EphemeralProfileStore {
  constructor() {
    this.profiles = new Map(); // userId -> normalized profile (in-memory only)
    this.bannedEmails = new Set(); // in-memory fallback when Supabase isn't configured
  }

  isSupabaseAuthEnabled() {
    return Boolean(
      config.supabaseUrl && (config.supabaseAnonKey || config.supabaseServiceRoleKey)
    );
  }

  isSupabaseDbEnabled() {
    return Boolean(config.supabaseUrl && config.supabaseServiceRoleKey);
  }

  _supabaseRestHeaders(extra = {}) {
    return {
      apikey: config.supabaseServiceRoleKey,
      Authorization: `Bearer ${config.supabaseServiceRoleKey}`,
      'Content-Type': 'application/json',
      ...extra,
    };
  }

  async verifySupabaseUser(accessToken) {
    if (!this.isSupabaseAuthEnabled() || !accessToken) return null;
    const apiKey = config.supabaseAnonKey || config.supabaseServiceRoleKey;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${config.supabaseUrl}/auth/v1/user`, {
        method: 'GET',
        headers: {
          apikey: apiKey,
          Authorization: `Bearer ${accessToken}`,
        },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) return null;
      const data = await res.json();
      if (!data || !data.id) return null;
      return {
        id: data.id,
        email: normalizeEmail(data.email || data.user_metadata?.email || ''),
        name:
          data.user_metadata?.full_name ||
          data.user_metadata?.name ||
          normalizeEmail(data.email).split('@')[0] ||
          'Member',
        avatar: data.user_metadata?.avatar_url || null,
        authProvider: data.app_metadata?.provider || 'supabase',
      };
    } catch {
      return null;
    }
  }

  async _fetchSupabaseProfileById(userId) {
    if (!this.isSupabaseDbEnabled() || !isUuid(userId)) return null;
    try {
      const res = await fetch(
        `${config.supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=*`,
        { headers: this._supabaseRestHeaders() }
      );
      if (!res.ok) return null;
      const rows = await res.json();
      return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    } catch {
      return null;
    }
  }

  async _fetchSupabaseProfileByEmail(email) {
    const cleanEmail = normalizeEmail(email);
    if (!this.isSupabaseDbEnabled() || !cleanEmail) return null;
    try {
      const res = await fetch(
        `${config.supabaseUrl}/rest/v1/profiles?email=eq.${encodeURIComponent(cleanEmail)}&select=*`,
        { headers: this._supabaseRestHeaders() }
      );
      if (!res.ok) return null;
      const rows = await res.json();
      return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    } catch {
      return null;
    }
  }

  async _insertSupabaseProfile({ id, email }) {
    if (!this.isSupabaseDbEnabled() || !isUuid(id) || !email) return null;
    try {
      const res = await fetch(`${config.supabaseUrl}/rest/v1/profiles`, {
        method: 'POST',
        headers: this._supabaseRestHeaders({
          Prefer: 'return=representation,resolution=merge-duplicates',
        }),
        body: JSON.stringify({
          id,
          email: normalizeEmail(email),
          age_verified: false,
          policy_accepted_at: null,
          is_banned: false,
        }),
      });
      if (!res.ok) return null;
      const rows = await res.json();
      return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    } catch {
      return null;
    }
  }

  async _patchSupabaseProfile(filterQuery, patch) {
    if (!this.isSupabaseDbEnabled() || !filterQuery) return null;
    const dbPatch = {};
    if (typeof patch.age_verified === 'boolean') dbPatch.age_verified = patch.age_verified;
    if (patch.policy_accepted_at !== undefined) dbPatch.policy_accepted_at = patch.policy_accepted_at;
    if (typeof patch.is_banned === 'boolean') dbPatch.is_banned = patch.is_banned;
    if (Object.keys(dbPatch).length === 0) return null;

    try {
      const res = await fetch(`${config.supabaseUrl}/rest/v1/profiles?${filterQuery}`, {
        method: 'PATCH',
        headers: this._supabaseRestHeaders({
          Prefer: 'return=representation',
        }),
        body: JSON.stringify(dbPatch),
      });
      if (!res.ok) return null;
      const rows = await res.json();
      return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    } catch {
      return null;
    }
  }

  async hydrateProfile({ id, email, name, avatar, authProvider, googleId, telegramId, telegramUsername }) {
    const cleanEmail = normalizeEmail(email);
    const cached = this.profiles.get(id) || {};

    let dbRow = null;
    if (this.isSupabaseDbEnabled() && isUuid(id)) {
      dbRow = await this._fetchSupabaseProfileById(id);
      if (!dbRow && cleanEmail) {
        dbRow = await this._insertSupabaseProfile({ id, email: cleanEmail });
      }
    }

    const emailBanned = cleanEmail ? this.bannedEmails.has(cleanEmail) : false;
    const merged = normalizeProfile({
      ...cached,
      ...(dbRow || {}),
      id,
      email: dbRow?.email || cleanEmail || cached.email || '',
      name: name || cached.name,
      avatar: avatar !== undefined ? avatar : cached.avatar,
      authProvider: authProvider || cached.authProvider,
      googleId: googleId || cached.googleId,
      telegramId: telegramId || cached.telegramId,
      telegramUsername: telegramUsername || cached.telegramUsername,
      is_banned: Boolean(dbRow?.is_banned ?? cached.is_banned ?? emailBanned),
    });

    this.profiles.set(id, merged);
    return merged;
  }

  async getUser(userId) {
    if (!userId) return null;
    if (this.isSupabaseDbEnabled() && isUuid(userId)) {
      const dbRow = await this._fetchSupabaseProfileById(userId);
      if (dbRow) {
        const cached = this.profiles.get(userId) || {};
        const merged = normalizeProfile({ ...cached, ...dbRow });
        this.profiles.set(userId, merged);
        return merged;
      }
    }
    return this.profiles.get(userId) || null;
  }

  async findUserByEmail(email) {
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail) return null;
    for (const user of this.profiles.values()) {
      if (user.email === cleanEmail) return user;
    }
    if (this.isSupabaseDbEnabled()) {
      const dbRow = await this._fetchSupabaseProfileByEmail(cleanEmail);
      if (dbRow) {
        const merged = normalizeProfile(dbRow);
        this.profiles.set(merged.id, merged);
        return merged;
      }
    }
    return null;
  }

  async upsertUser(patch) {
    if (!patch || !patch.id) {
      throw new Error('User id is required');
    }
    const existing = (await this.getUser(patch.id)) || {};
    const nextEmail = normalizeEmail(patch.email || existing.email || '');
    const emailBanned = nextEmail ? this.bannedEmails.has(nextEmail) : false;

    const ageVerified =
      patch.age_verified !== undefined
        ? Boolean(patch.age_verified)
        : patch.ageVerified !== undefined
          ? Boolean(patch.ageVerified)
          : Boolean(existing.age_verified);

    const policyAcceptedAt =
      patch.policy_accepted_at !== undefined
        ? patch.policy_accepted_at
        : patch.policyAcceptedAt !== undefined
          ? patch.policyAcceptedAt
          : existing.policy_accepted_at || null;

    const isBanned =
      patch.is_banned !== undefined
        ? Boolean(patch.is_banned)
        : patch.isBanned !== undefined
          ? Boolean(patch.isBanned)
          : patch.status !== undefined
            ? patch.status === 'banned'
            : Boolean(existing.is_banned || emailBanned);

    if (nextEmail) {
      if (isBanned) this.bannedEmails.add(nextEmail);
      else this.bannedEmails.delete(nextEmail);
    }

    let dbRow = null;
    if (this.isSupabaseDbEnabled() && isUuid(patch.id)) {
      dbRow = await this._fetchSupabaseProfileById(patch.id);
      if (!dbRow && nextEmail) {
        dbRow = await this._insertSupabaseProfile({ id: patch.id, email: nextEmail });
      }
      const patched = await this._patchSupabaseProfile(`id=eq.${encodeURIComponent(patch.id)}`, {
        age_verified: ageVerified,
        policy_accepted_at: policyAcceptedAt,
        is_banned: isBanned,
      });
      if (patched) dbRow = patched;
    }

    const updated = normalizeProfile({
      ...existing,
      ...patch,
      ...(dbRow || {}),
      id: patch.id,
      email: dbRow?.email || nextEmail,
      age_verified: dbRow?.age_verified ?? ageVerified,
      policy_accepted_at: dbRow?.policy_accepted_at ?? policyAcceptedAt,
      is_banned: dbRow?.is_banned ?? isBanned,
    });

    this.profiles.set(updated.id, updated);
    return updated;
  }

  async setBanStatus({ userId, email, isBanned }) {
    const cleanEmail = normalizeEmail(email);
    const bannedFlag = Boolean(isBanned);

    if (cleanEmail) {
      if (bannedFlag) this.bannedEmails.add(cleanEmail);
      else this.bannedEmails.delete(cleanEmail);
    }

    if (this.isSupabaseDbEnabled()) {
      if (userId && isUuid(userId)) {
        await this._patchSupabaseProfile(`id=eq.${encodeURIComponent(userId)}`, {
          is_banned: bannedFlag,
        });
      } else if (cleanEmail) {
        await this._patchSupabaseProfile(`email=eq.${encodeURIComponent(cleanEmail)}`, {
          is_banned: bannedFlag,
        });
      }
    }

    let updated = null;
    for (const [id, profile] of this.profiles.entries()) {
      if ((userId && id === userId) || (cleanEmail && profile.email === cleanEmail)) {
        updated = normalizeProfile({ ...profile, is_banned: bannedFlag });
        this.profiles.set(id, updated);
      }
    }

    if (!updated && userId) {
      updated = await this.getUser(userId);
    } else if (!updated && cleanEmail) {
      updated = await this.findUserByEmail(cleanEmail);
    }

    return updated;
  }

  isAdminEmail(email) {
    return isStrictAdminEmail(email);
  }
}

module.exports = new EphemeralProfileStore();
module.exports.isStrictAdminEmail = isStrictAdminEmail;
module.exports.normalizeProfile = normalizeProfile;
module.exports.isUuid = isUuid;
