const crypto = require('crypto');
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

/**
 * Ephemeral report handler: forwards active safety alerts directly to online admins in RAM.
 * Zero file writes and zero database log persistence.
 */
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
    reportedUserId = null,
    roomId = null,
    category = 'other',
    details = '',
  } = req.body || {};

  if (!VALID_CATEGORIES.has(category)) {
    return res.status(400).json({ error: 'Invalid report category.' });
  }

  const cleanDetails = String(details || '').trim().slice(0, 500);
  if (!cleanDetails && category === 'other') {
    return res.status(400).json({ error: 'Please include brief details for your report.' });
  }

  const report = {
    id: `rep_${crypto.randomUUID().slice(0, 8)}`,
    status: 'received',
    reporterUserId: req.user.id,
    reporterEmail: req.user.email,
    reportedUserId,
    roomId,
    category,
    details: cleanDetails,
    createdAt: new Date().toISOString(),
  };

  const io = req.app.get('io');
  if (io) {
    io.to('admins').emit('admin:report_alert', report);
  }

  return res.status(201).json({ report });
}

module.exports = {
  createReport,
};
