// Text shown in more than one place: seeds, times, fruits and sign-in lengths.
import { ActivityEntry, TribeStanding } from '../core/types';

const CLOCK: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };

/** +20 / −20 (a real minus sign) / 0. */
export function signedSeeds(n: number): string {
  if (n > 0) return `+${n}`;
  if (n < 0) return `−${Math.abs(n)}`;
  return '0';
}

/** "18:20" (24-hour clock). */
export function clockTime(at: string | Date): string {
  return new Date(at).toLocaleTimeString([], CLOCK);
}

/** "Sat 18:20". */
export function weekdayTime(at: string | Date): string {
  return new Date(at).toLocaleString([], { weekday: 'short', ...CLOCK });
}

/** "Tue 1 Jan, 21:30": when a sign-in runs out. */
export function signOutWhen(date: Date): string {
  const day = date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day}, ${clockTime(date)}`;
}

/** "5 days" or "36 hours", from getConfig.tokenHours. */
export function tokenLife(hours: number): string {
  if (hours % 24 === 0) {
    const d = hours / 24;
    return `${d} day${d === 1 ? '' : 's'}`;
  }
  return `${hours} hour${hours === 1 ? '' : 's'}`;
}

/** "Day 2, 18:20, grace": when and by whom an activity entry was made. */
export function activityWhen(a: Pick<ActivityEntry, 'at' | 'by' | 'day'>): string {
  return `${a.day ? `Day ${a.day}, ` : ''}${clockTime(a.at)}, ${a.by}`;
}

function count(n: number, one: string, many: string): string {
  return n ? `${n} ${n === 1 ? one : many}` : '';
}

/** "1 peach, 1 strawberry (+39)" or "No fruits yet". */
export function fruitLine(t: Pick<TribeStanding, 'peaches' | 'strawberries' | 'oranges' | 'fruitBonus'>): string {
  const parts = [
    count(t.peaches, 'peach', 'peaches'),
    count(t.strawberries, 'strawberry', 'strawberries'),
    count(t.oranges, 'orange', 'oranges'),
  ].filter(Boolean);
  return parts.length ? `${parts.join(', ')} (+${t.fruitBonus})` : 'No fruits yet';
}
