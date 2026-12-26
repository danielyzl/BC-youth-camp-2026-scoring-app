// getFeed events -> the activity rows the screens show (recent awards, adjustments, the Tally's Activity).
// The ids, tribe and amounts come from each event's `detail` (Code.gs writes it with the event);
// `day` and `voided` come from the server.

import { ActivityEntry, FeedEvent, Fruit, TribeId } from './types';

/** How many events the screens ask for (the server allows 1-100). */
export const FEED_LIMIT = 100;

type Detail = Record<string, unknown>;

/** Turn a page of getFeed events (newest first) into activity rows, newest first. */
export function toActivity(events: readonly FeedEvent[]): ActivityEntry[] {
  return events.map((e) => {
    const d = asDetail(e.detail);
    const refId = refIdOf(e.type, d);
    const entry: ActivityEntry = { eventId: e.eventId, type: e.type, at: e.at, by: e.by, label: e.label, refId };
    if (typeof e.day === 'number') entry.day = e.day;
    if (e.voided) entry.voided = true;
    if ((e.type === 'award' || e.type === 'fruit') && typeof d['gameId'] === 'string') entry.gameId = d['gameId'];
    if (e.type === 'adjustment') {
      if (typeof d['tribeId'] === 'string') entry.tribeId = d['tribeId'];
      if (typeof d['delta'] === 'number') entry.delta = d['delta'];
      if (typeof d['comment'] === 'string') entry.comment = d['comment'];
    }
    if (e.type === 'fruit') {
      const first = fruitAwards(d)[0];
      if (first) entry.tribeId = first.tribeId;
    }
    if (e.type === 'card' && typeof d['tribeId'] === 'string') entry.tribeId = d['tribeId'];
    return entry;
  });
}

/** Fruit awards listed in a fruit event's detail. */
export function fruitAwards(detail: unknown): { tribeId: TribeId; fruit: Fruit; count: number }[] {
  const list = asDetail(detail)['awards'];
  return Array.isArray(list) ? (list as { tribeId: TribeId; fruit: Fruit; count: number }[]) : [];
}

function refIdOf(type: string, d: Detail): string {
  const id =
    type === 'award' || type === 'fruit' ? d['awardId'] :
    type === 'adjustment' ? d['adjustmentId'] :
    type === 'card' ? d['playId'] :
    undefined;
  return typeof id === 'string' ? id : '';
}

function asDetail(v: unknown): Detail {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Detail) : {};
}
