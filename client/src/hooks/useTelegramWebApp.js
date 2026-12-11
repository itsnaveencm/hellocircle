import { useCallback, useEffect, useMemo } from 'react';

const TELEGRAM_BOT_APP_URL = 'https://t.me/HelloCircleChatBot/app';
const EXTERNAL_APP_URL = 'https://hellocircle.vercel.app';
const INVITE_SHARE_TEXT =
  'Join me on Hello Circle for safe interest-matched chat & 2 Truths & 1 Lie!';

const INTEREST_SLUG_MAP = {
  music: 'Music',
  tech: 'Tech',
  movies: 'Movies',
  gaming: 'Gaming',
  travel: 'Travel',
  deep_talks: 'Deep Talks',
  deeptalks: 'Deep Talks',
  casual: 'Casual',
  language_exchange: 'Language Exchange',
};

function parseStartParam(rawParam) {
  const raw = String(rawParam || '').trim();
  if (!raw) return null;

  if (raw.toLowerCase().startsWith('interest_')) {
    const slug = raw.slice('interest_'.length).trim().toLowerCase();
    const mapped =
      INTEREST_SLUG_MAP[slug] ||
      slug
        .split(/[_-]+/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
    return mapped ? { raw, type: 'interest', interest: mapped } : null;
  }

  if (raw.toLowerCase().startsWith('invite_')) {
    const inviteCode = raw.slice('invite_'.length).trim();
    return {
      raw,
      type: 'invite',
      inviteCode: inviteCode || 'group',
    };
  }

  return { raw, type: 'custom', value: raw };
}

export function useTelegramWebApp() {
  const tg = typeof window !== 'undefined' ? window.Telegram?.WebApp || null : null;
  const initData = typeof tg?.initData === 'string' && tg.initData.trim().length > 0 ? tg.initData : '';
  const isTelegram = Boolean(initData);

  const tgUser = useMemo(() => {
    if (tg?.initDataUnsafe?.user?.id) return tg.initDataUnsafe.user;
    if (!initData) return null;
    try {
      const rawUser = new URLSearchParams(initData).get('user');
      if (rawUser) {
        const parsed = JSON.parse(rawUser);
        if (parsed && parsed.id) return parsed;
      }
    } catch {
      // ignore malformed initData user JSON
    }
    return null;
  }, [tg, initData]);

  const startParamInfo = useMemo(() => {
    const unsafeParam = tg?.initDataUnsafe?.start_param;
    let queryParam = '';
    if (typeof window !== 'undefined') {
      try {
        queryParam = new URLSearchParams(window.location.search).get('tgWebAppStartParam') || '';
      } catch {
        queryParam = '';
      }
    }
    return parseStartParam(unsafeParam || queryParam);
  }, [tg]);

  useEffect(() => {
    if (!tg || !isTelegram) return;
    try {
      tg.ready?.();
      tg.expand?.();
      tg.setHeaderColor?.('#0B0E14');
      tg.setBackgroundColor?.('#0B0E14');
      tg.setBottomBarColor?.('#0B0E14');
    } catch {
      // ignore unsupported WebApp version methods
    }
  }, [tg, isTelegram]);

  const openExternalBrowser = useCallback(
    (url = EXTERNAL_APP_URL) => {
      if (isTelegram && tg?.openLink) {
        tg.openLink(url);
        return;
      }
      window.open(url, '_blank', 'noopener,noreferrer');
    },
    [isTelegram, tg]
  );

  const shareTelegramInvite = useCallback(
    async (nonSensitiveInterest = '') => {
      let targetUrl = TELEGRAM_BOT_APP_URL;
      const slug = String(nonSensitiveInterest || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
      if (slug) {
        targetUrl = `${TELEGRAM_BOT_APP_URL}?startapp=${encodeURIComponent(`interest_${slug}`)}`;
      }

      const telegramShareUrl =
        'https://t.me/share/url?url=' +
        encodeURIComponent(targetUrl) +
        '&text=' +
        encodeURIComponent(INVITE_SHARE_TEXT);

      if (isTelegram && tg?.openTelegramLink) {
        tg.openTelegramLink(telegramShareUrl);
        return { ok: true, method: 'telegram' };
      }

      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          await navigator.share({
            title: 'Hello Circle',
            text: INVITE_SHARE_TEXT,
            url: targetUrl,
          });
          return { ok: true, method: 'share' };
        } catch (err) {
          if (err?.name === 'AbortError') return { ok: false, method: 'cancelled' };
        }
      }

      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(`${INVITE_SHARE_TEXT} ${targetUrl}`);
          return { ok: true, method: 'clipboard' };
        } catch {
          // fallback below
        }
      }

      window.open(telegramShareUrl, '_blank', 'noopener,noreferrer');
      return { ok: true, method: 'window' };
    },
    [isTelegram, tg]
  );

  return {
    tg,
    isTelegram,
    initData,
    tgUser,
    startParamInfo,
    openExternalBrowser,
    shareTelegramInvite,
    telegramAppUrl: TELEGRAM_BOT_APP_URL,
    externalAppUrl: EXTERNAL_APP_URL,
  };
}
