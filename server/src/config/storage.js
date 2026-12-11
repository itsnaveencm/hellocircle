const fs = require('fs');
const path = require('path');
const config = require('./env');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'moderation.json');
const LEGACY_FILE = path.join(DATA_DIR, 'store.json');

const createEmptyState = () => ({
  users: {},
  reports: [],
  moderationLogs: [],
  underageSupportTickets: [],
  stats: {
    totalMatches: 0,
    totalMessages: 0,
    blockedMessages: 0,
  },
});

/**
 * Zero-cost persistent storage adapter.
 * Supports external DATABASE_URL / MONGODB_URI hooks when configured and falls back
 * automatically to structured local JSON persistence (/server/data/moderation.json)
 * while maintaining a synchronized ADMIN_EMAILS in-memory fast-path cache.
 */
class StorageAdapter {
  constructor(mode = 'json') {
    this.mode = mode;
    this.driver = this._resolveDriver();
    this.state = createEmptyState();
    this.adminEmailsCache = new Set(config.adminEmails);
    this._load();
  }

  _resolveDriver() {
    if (this.mode === 'memory') return 'memory';
    if (config.mongodbUri || config.databaseUrl) {
      console.log(
        '[storage] External DB URI detected; using persistent local moderation.json fallback until external driver is attached.'
      );
    }
    return 'json';
  }

  syncAdminEmailsCache(emails = config.adminEmails) {
    this.adminEmailsCache = new Set(
      (emails || []).map((e) => String(e).trim().toLowerCase()).filter(Boolean)
    );
    let repaired = false;
    for (const user of Object.values(this.state.users)) {
      if (String(user.id || '').startsWith('tg_')) continue;
      if (user.email && this.adminEmailsCache.has(user.email.toLowerCase())) {
        const wasBannedOrDemoted =
          user.role !== 'admin' || user.status === 'banned' || Boolean(user.cooldownUntil);
        user.role = 'admin';
        if (user.status === 'banned') {
          user.status = 'active';
          user.trustScore = Math.max(100, user.trustScore ?? 100);
        }
        if (user.cooldownUntil) {
          delete user.cooldownUntil;
        }
        if (wasBannedOrDemoted) repaired = true;
      }
    }
    if (repaired) this._persist();
    return this.adminEmailsCache;
  }

  isAdminEmailCached(email) {
    if (!email) return false;
    return this.adminEmailsCache.has(String(email).trim().toLowerCase());
  }

  _load() {
    if (this.mode === 'memory') return;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const sourceFile = fs.existsSync(DATA_FILE)
        ? DATA_FILE
        : fs.existsSync(LEGACY_FILE)
          ? LEGACY_FILE
          : null;

      if (sourceFile) {
        const raw = fs.readFileSync(sourceFile, 'utf8');
        const parsed = JSON.parse(raw);
        this.state = {
          ...createEmptyState(),
          ...parsed,
          stats: { ...createEmptyState().stats, ...(parsed.stats || {}) },
        };
        if (sourceFile === LEGACY_FILE) {
          this._persist();
        }
      } else {
        this._persist();
      }
      this.syncAdminEmailsCache(config.adminEmails);
    } catch (err) {
      console.warn('[storage] Falling back to fresh in-memory state:', err.message);
      this.state = createEmptyState();
    }
  }

  _persist() {
    if (this.mode === 'memory') return;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmpFile = `${DATA_FILE}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmpFile, DATA_FILE);
    } catch (err) {
      console.error('[storage] Failed to persist moderation.json:', err.message);
    }
  }

  async getUser(userId) {
    return this.state.users[userId] || null;
  }

  async findUserByEmail(email) {
    if (!email) return null;
    const normalized = email.toLowerCase();
    return Object.values(this.state.users).find((u) => u.email?.toLowerCase() === normalized) || null;
  }

  async upsertUser(user) {
    const existing = this.state.users[user.id] || {};
    const isTelegramAccount = String(user.id || '').startsWith('tg_');
    const email = user.email || existing.email || '';
    const cachedAdmin = !isTelegramAccount && this.isAdminEmailCached(email);
    const updated = {
      trustScore: 100,
      status: 'active',
      role: cachedAdmin ? 'admin' : 'user',
      onboarded: false,
      warnings: 0,
      karma: 0,
      country: 'GLOBAL',
      seekingCountry: 'GLOBAL',
      blockedUserIds: [],
      favoriteUserIds: [],
      createdAt: existing.createdAt || new Date().toISOString(),
      ...existing,
      ...user,
      ...(cachedAdmin ? { role: 'admin', status: 'active' } : {}),
      updatedAt: new Date().toISOString(),
    };
    this.state.users[user.id] = updated;
    this._persist();
    return updated;
  }

  async listUsers() {
    return Object.values(this.state.users);
  }

  async createReport(report) {
    const record = {
      id: report.id || `rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      status: 'open',
      createdAt: new Date().toISOString(),
      ...report,
    };
    this.state.reports.unshift(record);
    this._persist();
    return record;
  }

  async listReports(statusFilter) {
    if (!statusFilter || statusFilter === 'all') {
      return this.state.reports;
    }
    return this.state.reports.filter((r) => r.status === statusFilter);
  }

  async updateReport(reportId, patch) {
    const index = this.state.reports.findIndex((r) => r.id === reportId);
    if (index === -1) return null;
    this.state.reports[index] = {
      ...this.state.reports[index],
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this._persist();
    return this.state.reports[index];
  }

  async addModerationLog(entry) {
    const log = {
      id: `mod_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.state.moderationLogs.unshift(log);
    if (this.state.moderationLogs.length > 500) {
      this.state.moderationLogs = this.state.moderationLogs.slice(0, 500);
    }
    this._persist();
    return log;
  }

  async listModerationLogs(limit = 100) {
    return this.state.moderationLogs.slice(0, limit);
  }

  async addSupportTicket(ticket) {
    const record = {
      id: `sup_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      status: 'waiting',
      createdAt: new Date().toISOString(),
      ...ticket,
    };
    this.state.underageSupportTickets.unshift(record);
    if (this.state.underageSupportTickets.length > 200) {
      this.state.underageSupportTickets = this.state.underageSupportTickets.slice(0, 200);
    }
    this._persist();
    return record;
  }

  async listSupportTickets() {
    return this.state.underageSupportTickets;
  }

  async incrementStat(key, amount = 1) {
    this.state.stats[key] = (this.state.stats[key] || 0) + amount;
    this._persist();
    return this.state.stats[key];
  }

  async getStats() {
    return { ...this.state.stats };
  }
}

module.exports = new StorageAdapter(config.storageMode);
