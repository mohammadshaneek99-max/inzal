import { translate } from './i18n';
import { isEn } from './lang';

/** Days with the Arabic number rules: «يوم واحد»، «يومان»، «7 أيام»، «14 يوماً». */
export const daysAr = (n: number): string =>
  n === 1 ? 'يوم واحد' : n === 2 ? 'يومان' : n >= 3 && n <= 10 ? `${n} أيام` : `${n} يوماً`;

/** Minutes as a short time: «5 د»، «2 س»، «3 أيام». */
export const shortDuration = (minutes: number): string =>
  minutes < 60 ? `${Math.max(1, Math.round(minutes))} ${isEn ? 'min' : 'د'}` : minutes < 1440 ? `${Math.round(minutes / 60)} ${isEn ? 'h' : 'س'}` : translate(daysAr(Math.round(minutes / 1440)));
