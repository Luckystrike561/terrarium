/**
 * What a coffee-bean jar shows of a quota meter: its beans, and the numbers
 * hovering it reads out. The jars draw them, and the Godot client's check
 * holds that client's jars to them.
 */

import type { QuotaMeter } from '../../../core/src/messages.js';
import { QUOTA_BEAN_EPSILON, QUOTA_BEANS_PER_JAR } from '../constants.js';

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const PERCENT = 100;

/** Beans left in a jar: every started tenth of the quota still unused is a bean, so 70% used is 3 beans and 100% or
 *  more is none. */
export function beansLeft(usedFraction: number): number {
  const beans = Math.ceil(QUOTA_BEANS_PER_JAR * (1 - usedFraction) - QUOTA_BEAN_EPSILON);
  return Math.min(QUOTA_BEANS_PER_JAR, Math.max(0, beans));
}

/** `2d 3h`, `3h 12m`, `12m`, for the time until a reset. */
function formatDuration(ms: number): string {
  const totalMinutes = Math.max(0, Math.round(ms / MS_PER_MINUTE));
  const days = Math.floor(totalMinutes / (MINUTES_PER_HOUR * HOURS_PER_DAY));
  const hours = Math.floor(totalMinutes / MINUTES_PER_HOUR) % HOURS_PER_DAY;
  const minutes = totalMinutes % MINUTES_PER_HOUR;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

export function usageText(meter: QuotaMeter): string {
  if (meter.usedFraction === undefined) return 'Unavailable';
  const roundedPercent = Math.round(meter.usedFraction * PERCENT);
  const percent = `${meter.usedFraction < 1 ? Math.min(roundedPercent, PERCENT - 1) : roundedPercent}% used`;
  if (meter.usedAmount === undefined || meter.limitAmount === undefined) return percent;
  const amount = (value: number): string =>
    meter.unit === 'usd'
      ? `$${value.toFixed(2)}`
      : `${Math.round(value)} ${meter.unit ?? ''}`.trim();
  return `${amount(meter.usedAmount)} of ${amount(meter.limitAmount)} (${percent})`;
}

export function resetText(meter: QuotaMeter, now: number): string {
  if (meter.resetsAt === undefined) return 'Reset time unknown';
  if (meter.resetsAt <= now) return 'Reset since this reading';
  return `Resets in ${formatDuration(meter.resetsAt - now)}`;
}

export function freshnessText(meter: QuotaMeter, now: number): string {
  const age = formatDuration(now - meter.observedAt);
  return meter.stale ? `Stale: last reading ${age} ago` : `Updated ${age} ago`;
}
