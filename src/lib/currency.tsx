import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { fetchFxRates } from '../data/api';
import { isEn } from './lang';

// Display currency. Every balance and price is stored and charged in USD on the server; this
// only changes how amounts are shown. Rates come from the fx_rates table (set by an admin).

export type CurrencyCode = 'USD' | 'JOD' | 'SAR';
export const currencies: { code: CurrencyCode; label: string; symbol: string }[] = [
  { code: 'USD', label: 'دولار', symbol: '$' },
  { code: 'JOD', label: 'دينار أردني', symbol: isEn ? 'JOD' : 'د.أ' },
  { code: 'SAR', label: 'ريال سعودي', symbol: isEn ? 'SAR' : 'ر.س' },
];

// Module-level copy so the plain money() formatter can read it without a hook.
let current: CurrencyCode = 'USD';
let rates: Record<string, number> = { USD: 1, JOD: 0.709, SAR: 3.75 };

/** 1918.5 -> «1,918.50»: two decimals and a comma every three digits. */
export const amount2 = (v: number) => {
  const [int, dec] = v.toFixed(2).split('.');
  return `${int.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${dec}`;
};

/** Formats a USD amount in the chosen display currency. */
// U+2066 / U+2069 keep «$12.50» left-to-right as one piece inside an Arabic sentence (otherwise the sign jumps sides).
export function formatMoney(usd: number, signed = false): string {
  const sign = signed ? (usd >= 0 ? '+ ' : '- ') : '';
  const abs = Math.abs(usd);
  if (current === 'USD') return `\u2066${sign}$${amount2(abs)}\u2069`;
  const v = abs * (rates[current] ?? 1);
  const symbol = currencies.find((c) => c.code === current)?.symbol ?? current;
  return `${sign}${amount2(v)} ${symbol}`;
}
/** Always USD, for amounts the user types or that are charged as entered (top-up, withdrawal). */
export const formatUsd = (usd: number, signed = false) =>
  `\u2066${signed ? (usd >= 0 ? '+ ' : '- ') : ''}$${amount2(Math.abs(usd))}\u2069`;

const KEY = 'inzal.currency';
type State = { code: CurrencyCode; setCode: (c: CurrencyCode) => void; rates: Record<string, number> };
const Ctx = createContext<State>({ code: 'USD', setCode: () => {}, rates });

export function CurrencyProvider({ children }: { children: ReactNode }) {
  const [code, setCodeState] = useState<CurrencyCode>('USD');
  const [r, setR] = useState(rates);

  useEffect(() => {
    AsyncStorage.getItem(KEY).then((v) => {
      if (v === 'USD' || v === 'JOD' || v === 'SAR') { current = v; setCodeState(v); }
    }).catch(() => {});
    fetchFxRates().then((x) => { rates = { ...rates, ...x }; setR(rates); }).catch(() => {});
  }, []);

  const setCode = useCallback((c: CurrencyCode) => {
    current = c;
    setCodeState(c);
    AsyncStorage.setItem(KEY, c).catch(() => {});
  }, []);

  return <Ctx.Provider value={{ code, setCode, rates: r }}>{children}</Ctx.Provider>;
}

/**
 * Screens call this so they re-render (and re-format every amount) when the display currency
 * or the rates change.
 */
export const useCurrency = () => useContext(Ctx);
