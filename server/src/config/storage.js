const config = require('./env');
const { createClient } = require('@supabase/supabase-js');
const accountError = () => new Error('Account services are temporarily unavailable. You can continue as a guest.');
const validUrl = value => /^https?:\/\/[^\s]+$/i.test(value);
const assertAccountId = id => { if (!isUuid(id)) throw accountError(); };
const sdkOptions = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: (url, options = {}) => fetch(url, { ...options, signal: options.signal || AbortSignal.timeout(8000) }) } };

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
  }

  isSupabaseAuthEnabled() {
    return Boolean(validUrl(config.supabaseUrl) && (config.supabaseAnonKey || config.supabaseServiceRoleKey));
  }

  isSupabaseDbEnabled() {
    return Boolean(validUrl(config.supabaseUrl) && config.supabaseServiceRoleKey);
  }

  isAccountStorageReady() {
    return this.isSupabaseAuthEnabled() && this.isSupabaseDbEnabled();
  }

  authClient() {
    if (!this.isSupabaseAuthEnabled()) return null;
    this._authClient ||= createClient(config.supabaseUrl, config.supabaseAnonKey || config.supabaseServiceRoleKey, sdkOptions);
    return this._authClient;
  }

  profileClient() {
    if (!this.isSupabaseDbEnabled()) throw accountError();
    this._profileClient ||= createClient(config.supabaseUrl, config.supabaseServiceRoleKey, sdkOptions);
    return this._profileClient;
  }

  async verifySupabaseUser(accessToken) {
    if (!this.isSupabaseAuthEnabled() || typeof accessToken !== 'string' || !accessToken) return null;
    try {
      const { data, error } = await this.authClient().auth.getUser(accessToken);
      const user = data?.user;
      if (error || !isUuid(user?.id) || !user.email || !user.email_confirmed_at) return null;
      return {
        id: user.id,
        email: normalizeEmail(user.email),
        name: user.user_metadata?.full_name || user.user_metadata?.name || normalizeEmail(user.email).split('@')[0],
        avatar: user.user_metadata?.avatar_url || null,
        authProvider: user.app_metadata?.provider || 'supabase',
      };
    } catch { return null; }
  }

  async _fetchSupabaseProfileById(userId) {
    assertAccountId(userId);
    const { data, error } = await this.profileClient().from('profiles').select('*').eq('id', userId).maybeSingle();
    if (error) throw accountError();
    return data;
  }

  async _fetchSupabaseProfileByEmail(email) {
    if (!normalizeEmail(email)) return null;
    const { data, error } = await this.profileClient().from('profiles').select('*').eq('email', normalizeEmail(email)).maybeSingle();
    if (error) throw accountError();
    return data;
  }

  async _insertSupabaseProfile({ id, email }) {
    assertAccountId(id);
    // The signup trigger is primary; this is an idempotent repair for older accounts.
    const { error } = await this.profileClient().from('profiles').upsert({ id, email: normalizeEmail(email) }, { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw accountError();
    return this._fetchSupabaseProfileById(id);
  }

  async _patchSupabaseProfile(filter, patch) {
    const dbPatch = {};
    if (typeof patch.age_verified === 'boolean') dbPatch.age_verified = patch.age_verified;
    if (patch.policy_accepted_at !== undefined) dbPatch.policy_accepted_at = patch.policy_accepted_at;
    if (typeof patch.is_banned === 'boolean') dbPatch.is_banned = patch.is_banned;
    if (!Object.keys(dbPatch).length) return null;
    const { data, error } = await this.profileClient().from('profiles').update(dbPatch).eq(filter.column, filter.value).select('*').maybeSingle();
    if (error || !data) throw accountError();
    return data;
  }

  async hydrateProfile({ id, email, name, avatar, authProvider }) {
    assertAccountId(id);
    if (!this.isAccountStorageReady() || !email) throw accountError();
    const cleanEmail = normalizeEmail(email);
    let row = await this._fetchSupabaseProfileById(id);
    if (!row) row = await this._insertSupabaseProfile({ id, email: cleanEmail });
    if (!row || normalizeEmail(row.email) !== cleanEmail) throw accountError();
    const profile = normalizeProfile({ ...row, email: cleanEmail, name, avatar, authProvider });
    // Account flags always come from the persisted row, never a client or stale cache.
    this.profiles.set(id, profile);
    return profile;
  }

  async getUser(userId) {
    if (!isUuid(userId)) return null;
    const row = await this._fetchSupabaseProfileById(userId);
    if (!row) { this.profiles.delete(userId); return null; }
    const profile = normalizeProfile({ ...(this.profiles.get(userId) || {}), ...row });
    this.profiles.set(userId, profile);
    return profile;
  }

  async findUserByEmail(email) {
    if (!this.isAccountStorageReady() || !normalizeEmail(email)) return null;
    const row = await this._fetchSupabaseProfileByEmail(email);
    return row ? normalizeProfile(row) : null;
  }

  async upsertUser(patch) {
    assertAccountId(patch?.id);
    const existing = await this.getUser(patch.id);
    if (!existing || existing.is_banned) throw accountError();
    // Only explicitly requested protected fields are patched; no stale ban overwrite.
    const row = await this._patchSupabaseProfile({ column: 'id', value: patch.id }, {
      age_verified: patch.age_verified,
      policy_accepted_at: patch.policy_accepted_at,
      is_banned: patch.is_banned,
    });
    const updated = normalizeProfile({ ...existing, ...patch, ...(row || {}), id: existing.id, email: existing.email });
    this.profiles.set(updated.id, updated);
    return updated;
  }

  async setBanStatus({ userId, email, isBanned }) {
    if (userId && !isUuid(userId)) throw accountError();
    const existing = userId ? await this.getUser(userId) : await this.findUserByEmail(email);
    if (!existing || isStrictAdminEmail(existing.email)) throw accountError();
    const row = await this._patchSupabaseProfile({ column: 'id', value: existing.id }, { is_banned: Boolean(isBanned) });
    const updated = normalizeProfile(row);
    this.profiles.set(updated.id, updated);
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
