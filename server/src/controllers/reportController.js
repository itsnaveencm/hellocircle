const storage = require('../config/storage');
const telemetry = require('../config/telemetry');
const rateLimiter = require('../middleware/rateLimiter');

const REPORT_RATE_LIMIT = Number(process.env.REPORT_RATE_LIMIT) || 5;
const REPORT_RATE_WINDOW_MS = Number(process.env.REPORT_RATE_WINDOW_MS) || 60000;

const VALID_CATEGORIES = new Set([
  'harassment',
  'spam_scam',
  'underage_safety',
  'nsfw_explicit',
  'self_harm_concern',
  'impersonation',
  'other',
]);

async function createReport(req, res) {
  const rate = rateLimiter.check(
    'rule6_report',
    req.user.id,
    REPORT_RATE_LIMIT,
    REPORT_RATE_WINDOW_MS
  );
  if (!rate.allowed) {
    return res.status(429).json({
      error: `Report rate limit reached (${REPORT_RATE_LIMIT}/min). Please wait before submitting another report.`,
    });
  }

  const {
    reportedUserId,
    reportedAlias = 'Anonymous Partner',
    roomId = null,
    roomType = 'open',
    category = 'other',
    details = '',
    transcriptSnippet = [],
    blockUser = false,
  } = req.body || {};

  if (!VALID_CATEGORIES.has(category)) {
    return res.status(400).json({ error: 'Invalid report category.' });
  }

  const cleanDetails = String(details || '').trim().slice(0, 1000);
  if (!cleanDetails && category === 'other') {
    return res.status(400).json({ error: 'Please include brief details for your report.' });
  }

  const report = await storage.createReport({
    reporterId: req.user.id,
    reporterAlias: req.user.alias || req.user.name,
    reportedUserId: reportedUserId || null,
    reportedAlias: String(reportedAlias).slice(0, 40),
    roomId,
    roomType,
    category,
    details: cleanDetails,
    transcriptSnippet: Array.isArray(transcriptSnippet) ? transcriptSnippet.slice(-10) : [],
    severity:
      category === 'underage_safety' || category === 'self_harm_concern' ? 'critical' : 'medium',
  });

  if (blockUser && reportedUserId && reportedUserId !== req.user.id) {
    const blocked = new Set(req.user.blockedUserIds || []);
    blocked.add(reportedUserId);
    await storage.upsertUser({
      id: req.user.id,
      blockedUserIds: Array.from(blocked),
    });
  }

  if (reportedUserId) {
    const target = await storage.getUser(reportedUserId);
    if (target) {
      const nextTrust = Math.max(0, (target.trustScore ?? 100) - 10);
      await storage.upsertUser({
        id: target.id,
        trustScore: nextTrust,
      });
      telemetry.updateUserStatus(target.id, { trustScore: nextTrust });
    }
    telemetry.recordEvent(reportedUserId, {
      type: 'report_received',
      severity: report.severity,
      summary: `Rule 6 report received (${category}) from ${req.user.alias || req.user.name}`,
      meta: { reportId: report.id, category, roomId },
    });
  }

  telemetry.recordEvent(req.user.id, {
    type: 'report_submitted',
    summary: `Submitted Rule 6 report (${category}) against ${report.reportedAlias}`,
    meta: { reportId: report.id, reportedUserId, category },
  });

  req.app.get('notifyAdmins')?.();

  return res.status(201).json({ report });
}

async function listMyReports(req, res) {
  const all = await storage.listReports('all');
  const mine = all.filter((r) => r.reporterId === req.user.id);
  return res.json({ reports: mine });
}

async function createUnderageSupportTicket(req, res) {
  if (!req.user.isUnderage) {
    return res.status(403).json({ error: 'Reserved for youth support routing.' });
  }
  const { topic = 'General Peer Support', note = '' } = req.body || {};
  const ticket = await storage.addSupportTicket({
    userId: req.user.id,
    alias: req.user.alias || req.user.name,
    language: req.user.language || 'en',
    topic: String(topic).slice(0, 80),
    note: String(note).slice(0, 400),
  });
  return res.status(201).json({ ticket });
}

module.exports = {
  createReport,
  listMyReports,
  createUnderageSupportTicket,
};
