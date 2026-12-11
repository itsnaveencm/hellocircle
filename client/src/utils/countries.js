export const COUNTRY_OPTIONS = [
  { code: 'GLOBAL', name: 'Global', flag: '🌐' },
  { code: 'US', name: 'United States', flag: '🇺🇸' },
  { code: 'GB', name: 'United Kingdom', flag: '🇬🇧' },
  { code: 'CA', name: 'Canada', flag: '🇨🇦' },
  { code: 'IN', name: 'India', flag: '🇮🇳' },
  { code: 'DE', name: 'Germany', flag: '🇩🇪' },
  { code: 'FR', name: 'France', flag: '🇫🇷' },
  { code: 'ES', name: 'Spain', flag: '🇪🇸' },
  { code: 'IT', name: 'Italy', flag: '🇮🇹' },
  { code: 'NL', name: 'Netherlands', flag: '🇳🇱' },
  { code: 'SE', name: 'Sweden', flag: '🇸🇪' },
  { code: 'BR', name: 'Brazil', flag: '🇧🇷' },
  { code: 'MX', name: 'Mexico', flag: '🇲🇽' },
  { code: 'JP', name: 'Japan', flag: '🇯🇵' },
  { code: 'KR', name: 'South Korea', flag: '🇰🇷' },
  { code: 'AU', name: 'Australia', flag: '🇦🇺' },
  { code: 'SG', name: 'Singapore', flag: '🇸🇬' },
  { code: 'AE', name: 'UAE', flag: '🇦🇪' },
  { code: 'PH', name: 'Philippines', flag: '🇵🇭' },
];

export const MY_COUNTRY_OPTIONS = COUNTRY_OPTIONS.filter((c) => c.code !== 'GLOBAL');

export function getCountryMeta(code = 'GLOBAL') {
  const normalized = String(code || 'GLOBAL').trim().toUpperCase();
  return (
    COUNTRY_OPTIONS.find((c) => c.code === normalized) || {
      code: normalized || 'GLOBAL',
      name: normalized || 'Global',
      flag: '🌐',
    }
  );
}

export function detectDefaultCountry() {
  try {
    const locale = navigator.language || navigator.userLanguage || '';
    const parts = locale.split('-');
    if (parts.length >= 2) {
      const region = parts[1].toUpperCase();
      if (MY_COUNTRY_OPTIONS.some((c) => c.code === region)) {
        return region;
      }
    }
  } catch {
    // ignore browser locale detection errors
  }
  return 'US';
}
