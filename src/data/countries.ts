// Store countries offered on the application. Jordan is the local market; any other country
// makes the store "international" until it passes a Jordanian ID check.
export type Country = { code: string; name: string; flag: string };

export const LOCAL_COUNTRY = 'JO';

export const countries: Country[] = [
  { code: 'JO', name: 'الأردن', flag: '🇯🇴' },
  { code: 'SA', name: 'السعودية', flag: '🇸🇦' },
  { code: 'AE', name: 'الإمارات', flag: '🇦🇪' },
  { code: 'KW', name: 'الكويت', flag: '🇰🇼' },
  { code: 'QA', name: 'قطر', flag: '🇶🇦' },
  { code: 'BH', name: 'البحرين', flag: '🇧🇭' },
  { code: 'OM', name: 'عُمان', flag: '🇴🇲' },
  { code: 'IQ', name: 'العراق', flag: '🇮🇶' },
  { code: 'PS', name: 'فلسطين', flag: '🇵🇸' },
  { code: 'LB', name: 'لبنان', flag: '🇱🇧' },
  { code: 'SY', name: 'سوريا', flag: '🇸🇾' },
  { code: 'EG', name: 'مصر', flag: '🇪🇬' },
  { code: 'LY', name: 'ليبيا', flag: '🇱🇾' },
  { code: 'TN', name: 'تونس', flag: '🇹🇳' },
  { code: 'DZ', name: 'الجزائر', flag: '🇩🇿' },
  { code: 'MA', name: 'المغرب', flag: '🇲🇦' },
  { code: 'YE', name: 'اليمن', flag: '🇾🇪' },
  { code: 'SD', name: 'السودان', flag: '🇸🇩' },
  { code: 'TR', name: 'تركيا', flag: '🇹🇷' },
];

export const countryName = (code: string | null | undefined) =>
  countries.find((c) => c.code === code)?.name ?? code ?? '';

/** The international rules the server applies (mirrors private.store_is_international and the listing trigger). */
export const INTERNATIONAL_PRICE_CAP = 300;
