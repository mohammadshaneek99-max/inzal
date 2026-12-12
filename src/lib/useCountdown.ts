import { useEffect, useState } from 'react';

/** Seconds left until `deadline`, ticking every second. 0 once it has passed or with no deadline. */
export function useCountdown(deadline: string | null | undefined) {
  const calc = () => (deadline ? Math.max(0, Math.floor((new Date(deadline).getTime() - Date.now()) / 1000)) : 0);
  const [left, setLeft] = useState(calc);
  useEffect(() => {
    setLeft(calc());
    if (!deadline) return;
    const t = setInterval(() => setLeft(calc()), 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadline]);
  return left;
}

const pad = (n: number) => String(n).padStart(2, '0');

const days = (d: number) => (d === 2 ? 'يومان' : d <= 10 ? `${d} أيام` : `${d} يوماً`);

/** 03:04:05 under a day, «يوم و03:04» for one day, «يومان» / «12 يوماً» beyond. */
export function formatCountdown(seconds: number) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (d >= 2) return days(d);
  if (d === 1) return `يوم و\u2066${pad(h)}:${pad(m)}\u2069`;
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}
