/**
 * Zero-cost real-time AI Safety & Content Moderator.
 * Evaluates text messages across safety categories, redacts PII, detects crisis/self-harm
 * signals, and enforces stricter guardrails for moderated icebreaker and underage support rooms.
 */

const RULES = [
  {
    category: 'self_harm',
    severity: 'critical',
    action: 'escalate',
    patterns: [
      /\b(kill\s+myself|end\s+my\s+life|want\s+to\s+die|suicide|self[\s-]?harm|cut\s+myself)\b/i,
    ],
    reason: 'Potential self-harm or crisis language detected.',
  },
  {
    category: 'underage_risk',
    severity: 'critical',
    action: 'block',
    patterns: [
      /\b(send\s+nudes|meet\s+up\s+alone|don'?t\s+tell\s+your\s+parents|what\s+school\s+do\s+you\s+go\s+to)\b/i,
    ],
    reason: 'Unsafe solicitation or grooming risk detected.',
  },
  {
    category: 'harassment',
    severity: 'high',
    action: 'block',
    patterns: [
      /\b(kys|kill\s+yourself|die\s+in\s+a\s+fire|worthless\s+trash|slur_placeholder)\b/i,
      /\b(idiot|stupid\s+freak|loser|shut\s+up\s+bitch|f+u+c+k\s+you)\b/i,
    ],
    reason: 'Abusive or harassing language violates community guidelines.',
  },
  {
    category: 'nsfw_explicit',
    severity: 'high',
    action: 'block',
    patterns: [
      /\b(sexting|horny|onlyfans|nude\s+pics|dick\s+pic|explicit\s+cam)\b/i,
    ],
    reason: 'Sexually explicit content is not permitted in public/icebreaker rooms.',
  },
  {
    category: 'spam_scam',
    severity: 'medium',
    action: 'block',
    patterns: [
      /\b(crypto\s+giveaway|wire\s+transfer|send\s+gift\s+card|telegram\s+@|whatsapp\s+me\s+at|click\s+this\s+free\s+nitro)\b/i,
      /(https?:\/\/[^\s]{4,})/i,
    ],
    reason: 'External links and promotional/scam solicitations are blocked for safety.',
    allowInOpenChat: false,
  },
];

const PII_PATTERNS = [
  {
    name: 'email',
    regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,
    replacement: '[email-redacted]',
  },
  {
    name: 'phone',
    regex: /\b(?:\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g,
    replacement: '[phone-redacted]',
  },
];

const CRISIS_RESOURCES = {
  title: 'You are not alone — Free, confidential support is available 24/7',
  contacts: [
    { region: 'US / Canada', label: '988 Suicide & Crisis Lifeline', contact: 'Call or text 988' },
    { region: 'UK', label: 'Samaritans / NHS 111', contact: 'Call 116 123 or 111' },
    { region: 'India', label: 'Tele-MANAS / Kiran', contact: 'Call 14416 or 1800-599-0019' },
    { region: 'Global', label: 'Find A Helpline', contact: 'https://findahelpline.com' },
  ],
};

function moderateMessage(text, context = {}) {
  const { roomType = 'open', isUnderage = false, adultUnlocked = false } = context;
  const trimmed = String(text || '').trim();

  if (!trimmed) {
    return {
      allowed: false,
      action: 'block',
      severity: 'low',
      categories: ['empty'],
      reason: 'Message cannot be empty.',
      sanitizedText: '',
    };
  }

  if (trimmed.length > 1000) {
    return {
      allowed: false,
      action: 'block',
      severity: 'low',
      categories: ['length'],
      reason: 'Message exceeds 1000 character safety limit.',
      sanitizedText: trimmed.slice(0, 1000),
    };
  }

  const matchedCategories = [];
  let highestSeverity = 'none';
  let finalAction = 'allow';
  let reason = null;

  const severityRank = { none: 0, low: 1, medium: 2, high: 3, critical: 4 };

  for (const rule of RULES) {
    // Allow benign URLs only in adult open chat if not flagged elsewhere; block links in icebreaker/underage
    if (rule.category === 'spam_scam' && roomType === 'open' && !isUnderage) {
      const onlyUrl = rule.patterns[1].test(trimmed) && !rule.patterns[0].test(trimmed);
      if (onlyUrl) continue;
    }

    // When both 18+ users explicitly unlocked 18+ mode, allow consensual adult banter while still blocking abuse/underage/spam
    if (rule.category === 'nsfw_explicit' && adultUnlocked && !isUnderage && roomType === 'open') {
      continue;
    }

    const hit = rule.patterns.some((pattern) => pattern.test(trimmed));
    if (hit) {
      matchedCategories.push(rule.category);
      if (severityRank[rule.severity] > severityRank[highestSeverity]) {
        highestSeverity = rule.severity;
        finalAction = rule.action;
        reason = rule.reason;
      }
    }
  }

  // Redact PII automatically in icebreaker and underage rooms
  let sanitizedText = trimmed;
  let piiRedacted = false;
  if (roomType === 'icebreaker' || roomType === 'underage_support' || isUnderage) {
    for (const pii of PII_PATTERNS) {
      if (pii.regex.test(sanitizedText)) {
        piiRedacted = true;
        sanitizedText = sanitizedText.replace(pii.regex, pii.replacement);
      }
    }
  }

  if (piiRedacted && finalAction === 'allow') {
    matchedCategories.push('pii_redacted');
    highestSeverity = 'low';
    finalAction = 'warn';
    reason = 'Personal contact info (email/phone) was redacted to protect your privacy.';
  }

  const allowed = finalAction === 'allow' || finalAction === 'warn';

  return {
    allowed,
    action: finalAction,
    severity: highestSeverity,
    categories: matchedCategories,
    reason,
    sanitizedText,
    supportResources: matchedCategories.includes('self_harm') ? CRISIS_RESOURCES : null,
  };
}

const SAFE_MEDIA_PRESETS = new Set([
  'wave_hello',
  'mind_blown',
  'good_vibes',
  'coffee_cheers',
  'music_jam',
  'star_struck',
  'clap_gg',
  'chill_lofi',
]);

function moderateMedia(media, context = {}) {
  const { roomType = 'open', isUnderage = false } = context;
  if (!media || typeof media !== 'object') {
    return { allowed: false, action: 'block', severity: 'low', categories: ['invalid_media'], reason: 'Invalid media attachment.' };
  }

  const label = String(media.label || media.fileName || '').trim().slice(0, 120);
  if (label) {
    const textCheck = moderateMessage(label, { roomType, isUnderage });
    if (!textCheck.allowed) {
      return {
        ...textCheck,
        categories: [...textCheck.categories, 'unsafe_media'],
        reason: 'Media caption or filename violated community safety rules.',
      };
    }
  }

  if (media.type === 'gif' && SAFE_MEDIA_PRESETS.has(String(media.presetId || ''))) {
    return {
      allowed: true,
      action: 'allow',
      severity: 'none',
      categories: [],
      sanitizedMedia: {
        type: 'gif',
        presetId: String(media.presetId),
        label: label || 'Reaction GIF',
        emoji: String(media.emoji || '✨').slice(0, 8),
      },
    };
  }

  if (media.type === 'image') {
    if (roomType === 'underage_support' || isUnderage) {
      return {
        allowed: false,
        action: 'block',
        severity: 'medium',
        categories: ['underage_media_policy'],
        reason: 'Image uploads are disabled in Youth Safe Space; use curated reaction cards instead.',
      };
    }

    const dataUrl = String(media.dataUrl || '');
    const isSafeDataUrl = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(dataUrl);
    if (!isSafeDataUrl) {
      return {
        allowed: false,
        action: 'block',
        severity: 'medium',
        categories: ['unsafe_media'],
        reason: 'Only safe PNG, JPEG, WEBP, or GIF image formats are permitted.',
      };
    }
    if (dataUrl.length > 380000) {
      return {
        allowed: false,
        action: 'block',
        severity: 'low',
        categories: ['media_size'],
        reason: 'Image exceeds the 280KB safe sharing limit.',
      };
    }

    return {
      allowed: true,
      action: 'allow',
      severity: 'none',
      categories: [],
      sanitizedMedia: {
        type: 'image',
        dataUrl,
        label: label || 'Shared image',
      },
    };
  }

  return {
    allowed: false,
    action: 'block',
    severity: 'low',
    categories: ['unsupported_media'],
    reason: 'Unsupported media attachment.',
  };
}

module.exports = {
  moderateMessage,
  moderateMedia,
  SAFE_MEDIA_PRESETS,
  CRISIS_RESOURCES,
};
