const storage = require('../config/storage');
const telemetry = require('../config/telemetry');
const { sanitizeUser } = require('./authController');
const {
  inspectUserSnapshot,
  executeAdminModerationAction,
  executeBroadcast,
  emitAdminStateUpdate,
} = require('../sockets/adminHandler');

function createAdminController({ getRealtimeMetrics, io, matchmakingState }) {
  async function getOverview(req, res) {
    const [users, reports, moderationLogs, supportTickets, stats] = await Promise.all([
      storage.listUsers(),
      storage.listReports('all'),
      storage.listModerationLogs(50),
      storage.listSupportTickets(),
      storage.getStats(),
    ]);

    const realtime = typeof getRealtimeMetrics === 'function' ? getRealtimeMetrics() : {};
    for (const user of users) {
      telemetry.syncUserFromDb(user);
    }

    return res.json({
      metrics: {
        totalUsers: users.length,
        underageUsers: users.filter((u) => u.isUnderage).length,
        bannedUsers: users.filter((u) => u.status === 'banned').length,
        openReports: reports.filter((r) => r.status === 'open').length,
        totalReports: reports.length,
        flaggedEvents: moderationLogs.length,
        supportTickets: supportTickets.length,
        ...stats,
        ...realtime,
      },
      directory: telemetry.getDirectorySnapshot(),
      onlineUsersRoster: telemetry.getOnlineRosterSnapshot(),
      reports,
      moderationLogs,
      supportTickets: supportTickets.slice(0, 25),
      users: users.map((u) => ({
        ...sanitizeUser(u),
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
      })),
    });
  }

  async function inspectUser(req, res) {
    const { id } = req.params;
    const snapshot = await inspectUserSnapshot(id, matchmakingState);
    if (!snapshot) {
      return res.status(404).json({ error: 'User not found' });
    }
    return res.json(snapshot);
  }

  async function resolveReport(req, res) {
    const { id } = req.params;
    const { status = 'resolved', resolutionNote = '', userAction = null } = req.body || {};

    if (!['open', 'resolved', 'dismissed', 'escalated'].includes(status)) {
      return res.status(400).json({ error: 'Invalid report status' });
    }

    const updated = await storage.updateReport(id, {
      status,
      resolutionNote: String(resolutionNote || '').slice(0, 500),
      reviewedBy: req.user.email,
    });

    if (!updated) {
      return res.status(404).json({ error: 'Report not found' });
    }

    if (userAction && updated.reportedUserId) {
      await executeAdminModerationAction({
        io,
        matchmakingState,
        targetUserId: updated.reportedUserId,
        action: userAction,
        actorEmail: req.user.email,
      });
    } else {
      await emitAdminStateUpdate(io, matchmakingState);
    }

    return res.json({ report: updated });
  }

  async function moderateUser(req, res) {
    const { id } = req.params;
    const { action, reason = '' } = req.body || {};
    if (!['warn', 'ban', 'unban', 'suspend', 'force_end_session', 'force_disconnect'].includes(action)) {
      return res.status(400).json({
        error:
          'Invalid moderation action. Use warn, force_end_session, force_disconnect, suspend, ban, or unban.',
      });
    }
    const result = await executeAdminModerationAction({
      io,
      matchmakingState,
      targetUserId: id,
      action,
      reason,
      actorEmail: req.user.email,
    });
    if (result.error) {
      return res.status(result.status || 400).json({ error: result.error });
    }
    return res.json({ user: result.user });
  }

  async function broadcastAnnouncement(req, res) {
    const { message = '', severity = 'info', clear = false } = req.body || {};
    const result = await executeBroadcast({
      io,
      matchmakingState,
      message,
      severity,
      clear,
      actorEmail: req.user.email,
    });
    return res.json(result);
  }

  return {
    getOverview,
    inspectUser,
    resolveReport,
    moderateUser,
    broadcastAnnouncement,
  };
}

module.exports = createAdminController;
