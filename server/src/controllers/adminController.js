const storage = require('../config/storage');
const {
  buildAdminStatePayload,
  emitAdminStateUpdate,
  kickTargetSockets,
  banTargetUser,
} = require('../sockets/adminHandler');

function createAdminController({ io, matchmakingState }) {
  async function getOverview(req, res) {
    return res.json(buildAdminStatePayload(io, matchmakingState));
  }

  async function kickUser(req, res) {
    const { id } = req.params;
    const { reason } = req.body || {};
    const bySocket = matchmakingState.connectedUsers.has(id);
    const result = kickTargetSockets(io, matchmakingState, {
      targetSocketId: bySocket ? id : null,
      targetUserId: bySocket ? null : id,
      reason,
    });
    emitAdminStateUpdate(io, matchmakingState);
    if (!result.ok) {
      return res.status(result.status || 400).json({ error: result.error });
    }
    return res.json(result);
  }

  async function banUser(req, res) {
    const { id } = req.params;
    const { email, reason } = req.body || {};
    const bySocket = matchmakingState.connectedUsers.has(id);
    const result = await banTargetUser(io, matchmakingState, {
      targetSocketId: bySocket ? id : null,
      targetUserId: bySocket ? null : id,
      email,
      reason,
    });
    if (!result.ok) {
      return res.status(result.status || 400).json({ error: result.error });
    }
    return res.json(result);
  }

  async function unbanUser(req, res) {
    const { id } = req.params;
    const { email } = req.body || {};
    if (id.startsWith('guest_')) return res.status(400).json({ error: 'Guest sessions do not have persistent profiles.' });
    const updated = await storage.setBanStatus({
      userId: id !== 'by-email' ? id : null,
      email,
      isBanned: false,
    });
    emitAdminStateUpdate(io, matchmakingState);
    return res.json({ ok: true, user: updated });
  }

  return {
    getOverview,
    kickUser,
    banUser,
    unbanUser,
  };
}

module.exports = createAdminController;
