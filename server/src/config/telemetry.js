const config = require('./env');

const MAX_EVENTS_PER_USER = 50;
const MAX_MESSAGES_PER_USER = 50;
const MAX_MESSAGES_PER_ROOM = 80;

function resolveAuthProvider(user) {
  if (!user) return 'google';
  if (user.authProvider === 'telegram' || String(user.id || '').startsWith('tg_')) {
    return 'telegram';
  }
  if (user.googleId || String(user.id || '').startsWith('g_')) {
    return 'google';
  }
  return 'google';
}

function isProtectedAdminAccount(user) {
  if (!user) return false;
  if (String(user.id || '').startsWith('tg_') || user.authProvider === 'telegram') {
    const tgId = String(user.telegramId || String(user.id || '').slice(3)).toLowerCase();
    return Boolean(tgId && config.adminTelegramIds.includes(tgId));
  }
  const email = String(user.email || '').trim().toLowerCase();
  return Boolean(email && config.adminEmails.includes(email));
}

/**
 * In-memory live user activity & moderation telemetry registry.
 * Tracks online/recently-flagged users, rolling activity logs, and recent chat excerpts
 * for real-time admin inspection without altering persistence or matchmaking logic.
 */
class TelemetryStore {
  constructor() {
    this.users = new Map(); // userId -> live user record
    this.userSockets = new Map(); // userId -> Set<socketId>
    this.onlineSessions = new Map(); // socketId -> active session record
    this.events = new Map(); // userId -> Array<event>
    this.userMessages = new Map(); // userId -> Array<message>
    this.roomMessages = new Map(); // roomId -> Array<message>
  }

  _ensureUserRecord(user) {
    if (!user || !user.id) return null;
    const existing = this.users.get(user.id);
    if (existing) {
      existing.name = user.name || existing.name;
      existing.alias = user.alias || user.name || existing.alias;
      existing.email = user.email || existing.email;
      existing.avatarColor = user.avatarColor || existing.avatarColor;
      existing.isUnderage = Boolean(user.isUnderage);
      existing.language = user.language || existing.language;
      existing.warningCount = user.warnings ?? existing.warningCount ?? 0;
      existing.trustScore = user.trustScore ?? existing.trustScore ?? 100;
      existing.isSuspended = user.status === 'banned' || Boolean(existing.isSuspended);
      return existing;
    }

    const record = {
      userId: user.id,
      socketId: null,
      name: user.name || 'User',
      alias: user.alias || user.name || 'User',
      email: user.email || '',
      avatarColor: user.avatarColor || '#6366f1',
      role: user.role || 'user',
      isUnderage: Boolean(user.isUnderage),
      language: user.language || 'en',
      status: 'lobby', // lobby | queue | tier1_moderated | tier2_open | underage_queue
      roomId: null,
      partnerId: null,
      partnerAlias: null,
      connectedAt: new Date().toISOString(),
      lastActivityAt: new Date().toISOString(),
      warningCount: user.warnings || 0,
      trustScore: user.trustScore ?? 100,
      isSuspended: user.status === 'banned',
      online: false,
    };
    this.users.set(user.id, record);
    return record;
  }

  registerConnection(user, socketId) {
    const record = this._ensureUserRecord(user);
    if (!record) return null;

    if (!this.userSockets.has(user.id)) {
      this.userSockets.set(user.id, new Set());
    }
    this.userSockets.get(user.id).add(socketId);

    const nowIso = new Date().toISOString();
    const wasOffline = !record.online;
    record.socketId = socketId;
    record.online = true;
    record.status = record.roomId ? record.status : 'lobby';
    record.lastActivityAt = nowIso;
    if (wasOffline) {
      record.connectedAt = nowIso;
    }

    this.onlineSessions.set(socketId, {
      socketId,
      userId: user.id,
      name: user.alias || user.name || 'User',
      email: user.email || '',
      avatar: user.avatar || null,
      avatarColor: user.avatarColor || '#14b8a6',
      authProvider: resolveAuthProvider(user),
      role: user.role || 'user',
      isProtectedAdmin: isProtectedAdminAccount(user),
      isUnderage: Boolean(user.isUnderage),
      status: 'lobby', // lobby | searching | in-room
      roomId: null,
      roomType: null,
      partnerId: null,
      partnerAlias: null,
      cameraEnabled: false,
      micEnabled: false,
      hasHardwareStream: false,
      safetyAuthorized: false,
      isPublicCamOn: false,
      isPublicMicOn: false,
      permissionDenied: false,
      clientState: {
        page: 'lobby',
        seekingGender: user.seekingGender || 'everyone',
        seekingCountry: user.seekingCountry || 'GLOBAL',
        country: user.country || 'GLOBAL',
        language: user.language || 'en',
        interests: Array.isArray(user.interests) ? user.interests : [],
        textOnlyMode: false,
        activeGame: null,
      },
      connectedAt: nowIso,
      lastActivityAt: nowIso,
    });

    this.recordEvent(user.id, {
      type: 'connected',
      summary: 'Connected to real-time platform',
      meta: { socketId },
    });

    return record;
  }

  unregisterConnection(userId, socketId) {
    this.onlineSessions.delete(socketId);
    const sockets = this.userSockets.get(userId);
    if (sockets) {
      sockets.delete(socketId);
      if (sockets.size > 0) {
        const record = this.users.get(userId);
        if (record) {
          record.socketId = Array.from(sockets).pop();
        }
        return record || null;
      }
      this.userSockets.delete(userId);
    }

    const record = this.users.get(userId);
    if (!record) return null;

    record.online = false;
    record.socketId = null;
    record.status = 'lobby';
    record.roomId = null;
    record.partnerId = null;
    record.partnerAlias = null;
    record.lastActivityAt = new Date().toISOString();

    this.recordEvent(userId, {
      type: 'disconnected',
      summary: 'Disconnected from real-time platform',
    });

    return record;
  }

  getSocketIds(userId) {
    const sockets = this.userSockets.get(userId);
    return sockets ? Array.from(sockets) : [];
  }

  updateUserStatus(userId, patch) {
    const record = this.users.get(userId);
    if (!record) return null;
    const nowIso = new Date().toISOString();
    Object.assign(record, patch, { lastActivityAt: nowIso });

    const rosterStatus =
      record.status === 'queue' || record.status === 'underage_queue'
        ? record.roomId
          ? 'in-room'
          : 'searching'
        : ['tier1_moderated', 'tier2_open'].includes(record.status) || record.roomId
          ? 'in-room'
          : 'lobby';

    for (const session of this.onlineSessions.values()) {
      if (session.userId === userId) {
        session.status = rosterStatus;
        if (patch.roomId !== undefined) session.roomId = patch.roomId;
        if (patch.partnerId !== undefined) session.partnerId = patch.partnerId;
        if (patch.partnerAlias !== undefined) session.partnerAlias = patch.partnerAlias;
        if (patch.status === 'tier1_moderated') session.roomType = 'icebreaker';
        else if (patch.status === 'tier2_open') session.roomType = 'open';
        else if (patch.status === 'underage_queue' && session.roomId) session.roomType = 'underage_support';
        else if (patch.status === 'lobby' || patch.status === 'queue') session.roomType = null;
        if (!session.roomId) {
          session.cameraEnabled = false;
          session.micEnabled = false;
          session.isPublicCamOn = false;
          session.isPublicMicOn = false;
          if (session.clientState) {
            session.clientState.activeGame = null;
          }
        }
        session.lastActivityAt = nowIso;
      }
    }
    return record;
  }

  updateSessionState(socketId, patch = {}) {
    const session = this.onlineSessions.get(socketId);
    if (!session) return null;
    const nowIso = new Date().toISOString();
    if (typeof patch.safetyAuthorized === 'boolean') session.safetyAuthorized = patch.safetyAuthorized;
    if (typeof patch.cameraEnabled === 'boolean') session.cameraEnabled = patch.cameraEnabled;
    if (typeof patch.micEnabled === 'boolean') session.micEnabled = patch.micEnabled;
    if (typeof patch.hasHardwareStream === 'boolean') {
      session.hasHardwareStream = patch.hasHardwareStream;
    }
    if (typeof patch.isPublicCamOn === 'boolean') {
      session.isPublicCamOn = patch.isPublicCamOn;
      session.cameraEnabled = patch.isPublicCamOn;
    }
    if (typeof patch.isPublicMicOn === 'boolean') {
      session.isPublicMicOn = patch.isPublicMicOn;
      session.micEnabled = patch.isPublicMicOn;
    }
    if (typeof patch.permissionDenied === 'boolean') {
      session.permissionDenied = patch.permissionDenied;
    }
    if (patch.status && ['lobby', 'searching', 'in-room'].includes(patch.status)) {
      session.status = patch.status;
    }
    if (patch.roomId !== undefined) session.roomId = patch.roomId;
    if (patch.roomType !== undefined) session.roomType = patch.roomType;
    if (patch.clientState && typeof patch.clientState === 'object') {
      session.clientState = {
        ...(session.clientState || {}),
        ...patch.clientState,
      };
    }
    session.lastActivityAt = nowIso;
    return session;
  }

  getOnlineSession(socketId) {
    return this.onlineSessions.get(socketId) || null;
  }

  getOnlineSessionByUserId(userId) {
    for (const session of this.onlineSessions.values()) {
      if (session.userId === userId) return session;
    }
    return null;
  }

  getOnlineRosterSnapshot() {
    const list = Array.from(this.onlineSessions.values()).map((session) => {
      const userRec = this.users.get(session.userId);
      return {
        ...session,
        warningCount: userRec?.warningCount ?? 0,
        trustScore: userRec?.trustScore ?? 100,
        isSuspended: Boolean(userRec?.isSuspended),
      };
    });
    list.sort(
      (a, b) => new Date(b.connectedAt).getTime() - new Date(a.connectedAt).getTime()
    );
    return list;
  }

  syncUserFromDb(user) {
    return this._ensureUserRecord(user);
  }

  recordEvent(userId, event) {
    if (!userId) return null;
    if (!this.events.has(userId)) {
      this.events.set(userId, []);
    }
    const list = this.events.get(userId);
    const entry = {
      id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      type: event.type || 'activity',
      severity: event.severity || 'info',
      summary: event.summary || '',
      meta: event.meta || {},
    };
    list.unshift(entry);
    if (list.length > MAX_EVENTS_PER_USER) {
      list.length = MAX_EVENTS_PER_USER;
    }

    const record = this.users.get(userId);
    if (record) {
      record.lastActivityAt = entry.timestamp;
    }
    return entry;
  }

  recordMessage(userId, message) {
    if (!userId || !message) return;
    if (!this.userMessages.has(userId)) {
      this.userMessages.set(userId, []);
    }
    const uList = this.userMessages.get(userId);
    uList.unshift(message);
    if (uList.length > MAX_MESSAGES_PER_USER) {
      uList.length = MAX_MESSAGES_PER_USER;
    }

    if (message.roomId) {
      if (!this.roomMessages.has(message.roomId)) {
        this.roomMessages.set(message.roomId, []);
      }
      const rList = this.roomMessages.get(message.roomId);
      // Avoid duplicates when both participants would otherwise record the same message
      if (!rList.some((m) => m.id === message.id)) {
        rList.push(message);
        if (rList.length > MAX_MESSAGES_PER_ROOM) {
          rList.shift();
        }
      }
    }
  }

  getEvents(userId) {
    return this.events.get(userId) || [];
  }

  getRecentMessages(userId, activeRoomId = null) {
    if (activeRoomId && this.roomMessages.has(activeRoomId)) {
      return [...this.roomMessages.get(activeRoomId)];
    }
    const userMsgs = this.userMessages.get(userId) || [];
    if (userMsgs.length > 0 && userMsgs[0].roomId && this.roomMessages.has(userMsgs[0].roomId)) {
      return [...this.roomMessages.get(userMsgs[0].roomId)];
    }
    return [...userMsgs].reverse();
  }

  getDirectorySnapshot() {
    const items = [];
    for (const record of this.users.values()) {
      const userEvents = this.events.get(record.userId) || [];
      const hasFlags =
        record.warningCount > 0 ||
        record.isSuspended ||
        userEvents.some((e) => e.type === 'ai_flag' || e.type === 'report_received');

      if (record.online || hasFlags) {
        items.push({
          ...record,
          recentEventCount: userEvents.length,
          flagged: hasFlags,
        });
      }
    }

    items.sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      return new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime();
    });

    return items;
  }

  getLiveUser(userId) {
    return this.users.get(userId) || null;
  }
}

module.exports = new TelemetryStore();
