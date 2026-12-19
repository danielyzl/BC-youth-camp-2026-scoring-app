// getFeed events -> the activity rows the screens show (recent awards, adjustments, the Tally's Activity).
// The ids, tribe and amounts come from each event's `detail` (Code.gs writes it with the event).
// "Undone" is worked out from the undo events in the same page of the feed, unless the server sends
// `voided` itself (change request): an older entry whose undo is past the page shows as not undone.

import { ActivityEntry, FeedEvent, Fruit, TribeId } from './types';

/**
 * How many events the screens ask for (the server allows 1-100). Screens ask for their own type plus 'undo',
 * so "undone" can still be worked out until the server sends `voided` (change request 1).
 */
export const FEED_LIMIT = 100;

type Detail = Record<string, unknown>;

/** Turn a page of getFeed events (newest first) into activity rows, newest first. */
export function toActivity(events: readonly FeedEvent[]): ActivityEntry[] {
  const undone = undoneIds(events);
  return events.map((e) => {
    const d = asDetail(e.detail);
    const refId = refIdOf(e.type, d);
    const entry: ActivityEntry = { eventId: e.eventId, type: e.type, at: e.at, by: e.by, label: e.label, refId };
    const day = e.day ?? d['day'];
    if (typeof day === 'number') entry.day = day;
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
    if (typeof e.voided === 'boolean') entry.voided = e.voided;
    else if (refId && undone.has(`${e.type}:${refId}`)) entry.voided = true;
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

/** "award:AW57", "fruit:FR58", "adjustment:ADJ59", "card:P12" for every undo event in the page. */
function undoneIds(events: readonly FeedEvent[]): Set<string> {
  const out = new Set<string>();
  for (const e of events) {
    if (e.type !== 'undo') continue;
    const d = asDetail(e.detail);
    const kind = d['kind'];
    if ((kind === 'award' || kind === 'fruit') && typeof d['awardId'] === 'string') out.add(`${kind}:${d['awardId']}`);
    if (kind === 'adjustment' && typeof d['adjustmentId'] === 'string') out.add(`adjustment:${d['adjustmentId']}`);
    if (kind === 'play' && Array.isArray(d['playIds'])) for (const id of d['playIds']) out.add(`card:${id}`);
  }
  return out;
}

function asDetail(v: unknown): Detail {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Detail) : {};
}
