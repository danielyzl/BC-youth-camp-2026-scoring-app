import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { AuthService } from '../auth.service';
import { withContainerStatus } from '../games';
import {
  ACTIONS,
  AdjustPointsData,
  AdjustPointsRequest,
  ApiReply,
  AwardFruitsData,
  AwardFruitsRequest,
  AwardSeedsData,
  AwardSeedsRequest,
  CardDay,
  CardPlay,
  Config,
  EventType,
  FeedData,
  LiveData,
  PlayCardRequest,
  SignInData,
  Standings,
  Tally,
  UndoData,
  UndoRequest,
} from '../types';
import { API_ADAPTER } from './api-adapter';
import { ApiError } from './api-error';
import { newRequestId } from './request-id';

/** How many times one call is tried in all after a network failure or a non-JSON reply. */
export const MAX_TRIES = 3;
/** BUSY (the server's write lock timed out) is retried once: 2 tries in all. */
export const BUSY_TRIES = 2;
/** Pause before retry n is n x this, in ms. */
export const RETRY_PAUSE_MS = 1000;

interface CallOptions {
  /** Send the token (default true). */
  auth?: boolean;
  /** The id of this user action. Reused for every retry. A new one is made if missing. */
  requestId?: string;
  /** Retry BUSY, non-JSON and network failures here (default true). Live polling does its own back-off. */
  retry?: boolean;
}

/**
 * The only place that calls the backend (contract v1.4). Every reply is parsed and checked here:
 * - BUSY is retried once, network failures and non-JSON replies up to MAX_TRIES, always with the same
 *   requestId, so the server replays a write it already did instead of doing it twice;
 * - a non-JSON reply (an Apps Script error page) becomes RECONNECTING;
 * - SESSION_EXPIRED sends the user to Sign in (their draft stays in DraftStore);
 * - FORBIDDEN on a signed-in call (access removed) signs the user out and says why on Sign in;
 * - any other error is thrown as ApiError for the screen to show.
 * Action names come from ACTIONS in types.ts.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly adapter = inject(API_ADAPTER);
  private readonly auth = inject(AuthService);

  // ---------- Sign in ----------

  /** username is sent as typed (trimmed; the server ignores case); pin is a 4-12 character string. */
  signIn(username: string, pin: string, requestId: string): Promise<SignInData> {
    return this.call<SignInData>(ACTIONS.signIn, { username: username.trim(), pin }, { auth: false, requestId });
  }

  signOut(): Promise<{ signedOut: boolean; username: string }> {
    return this.call(ACTIONS.signOut, {});
  }

  // ---------- Signed-in reads (everything needs the token, the Board too) ----------

  /** The Amazing Race row's `scored` is worked out from its stations (see withContainerStatus). */
  async getConfig(): Promise<Config> {
    const cfg = await this.call<Config>(ACTIONS.getConfig, {});
    return { ...cfg, games: withContainerStatus(cfg.games) };
  }

  getStandings(): Promise<Standings> {
    return this.call<Standings>(ACTIONS.getStandings, {});
  }

  async getTally(day?: number): Promise<Tally> {
    const tally = await this.call<Tally>(ACTIONS.getTally, day ? { day } : {});
    return { ...tally, games: withContainerStatus(tally.games) };
  }

  /**
   * The activity feed, newest first (limit 1-100, default 30 on the server).
   * `types` keeps only those event types, before the limit (change request 2). A backend without it sends
   * every type, so callers still filter by type themselves.
   */
  getFeed(opts: { limit?: number; beforeEventId?: number; types?: EventType[] } = {}): Promise<FeedData> {
    const fields: Record<string, unknown> = {};
    if (opts.limit) fields['limit'] = opts.limit;
    if (opts.beforeEventId) fields['beforeEventId'] = opts.beforeEventId;
    if (opts.types?.length) fields['types'] = opts.types;
    return this.call<FeedData>(ACTIONS.getFeed, fields);
  }

  getCardDay(day?: number): Promise<CardDay> {
    return this.call<CardDay>(ACTIONS.getCardDay, day ? { day } : {});
  }

  /** The Board's live check. Not retried here: LivePoller backs off on its own. */
  getLive(sinceEventId?: number): Promise<LiveData> {
    return this.call<LiveData>(ACTIONS.getLive, sinceEventId === undefined ? {} : { sinceEventId }, { retry: false });
  }

  // ---------- Writes (the caller keeps the requestId for the life of the user action) ----------

  setDay(day: number, requestId: string): Promise<{ day: number }> {
    return this.call(ACTIONS.setDay, { day }, { requestId });
  }

  awardSeeds(req: AwardSeedsRequest, requestId: string): Promise<AwardSeedsData> {
    const fields: Record<string, unknown> = { gameId: req.gameId, results: req.results };
    if (req.overwrite) fields['overwrite'] = true;
    return this.call<AwardSeedsData>(ACTIONS.awardSeeds, fields, { requestId });
  }

  awardFruits(req: AwardFruitsRequest, requestId: string): Promise<AwardFruitsData> {
    const fields: Record<string, unknown> = { awards: req.awards };
    if (req.gameId) fields['gameId'] = req.gameId;
    if (req.note) fields['note'] = req.note;
    return this.call<AwardFruitsData>(ACTIONS.awardFruits, fields, { requestId });
  }

  /**
   * Undo the latest entry of a kind, or a named one: awardId for award and fruit, adjustmentId, or playId
   * (with voidResponses to take its responses back too).
   */
  undoLast(req: UndoRequest, requestId: string): Promise<UndoData> {
    const fields: Record<string, unknown> = { kind: req.kind };
    if (req.awardId && (req.kind === 'award' || req.kind === 'fruit')) fields['awardId'] = req.awardId;
    if (req.adjustmentId && req.kind === 'adjustment') fields['adjustmentId'] = req.adjustmentId;
    if (req.playId && req.kind === 'play') fields['playId'] = req.playId;
    if (req.voidResponses && req.kind === 'play') fields['voidResponses'] = true;
    return this.call<UndoData>(ACTIONS.undoLast, fields, { requestId });
  }

  adjustPoints(req: AdjustPointsRequest, requestId: string): Promise<AdjustPointsData> {
    return this.call<AdjustPointsData>(ACTIONS.adjustPoints, { ...req }, { requestId });
  }

  setCardRound(round: number, requestId: string): Promise<{ day: number; round: number }> {
    return this.call(ACTIONS.setCardRound, { round }, { requestId });
  }

  playCard(req: PlayCardRequest, requestId: string): Promise<CardPlay> {
    return this.call<CardPlay>(ACTIONS.playCard, { ...req }, { requestId });
  }

  // ---------- Plumbing ----------

  private async call<T>(action: string, fields: Record<string, unknown>, opts: CallOptions = {}): Promise<T> {
    const useAuth = opts.auth ?? true;
    const requestId = opts.requestId ?? newRequestId();
    let token: string | null = null;
    if (useAuth) {
      token = this.auth.token();
      if (!token) {
        // Checked before sending: the token ran out locally.
        this.auth.expire();
        throw new ApiError({ code: 'SESSION_EXPIRED', message: 'Your session ended.' });
      }
    }
    const body: Record<string, unknown> = { action, requestId, ...fields };
    if (token) body['token'] = token;

    try {
      return await this.withRetry<T>(() => this.adapter.post(body), opts.retry !== false);
    } catch (err) {
      if (err instanceof ApiError && useAuth) {
        if (err.code === 'SESSION_EXPIRED') this.auth.expire();
        else if (err.code === 'FORBIDDEN') this.auth.expire('forbidden');
      }
      throw err;
    }
  }

  /**
   * Sends, parses, and retries: BUSY once, network failures and non-JSON replies up to MAX_TRIES in all.
   * The request (and its requestId) is the same each time.
   */
  private async withRetry<T>(send: () => Promise<string>, retry: boolean): Promise<T> {
    let lastError: ApiError | null = null;
    let busy = 0;
    for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
      if (attempt > 1) await pause(RETRY_PAUSE_MS * (attempt - 1));
      let text: string;
      try {
        text = await send();
      } catch (err) {
        lastError = toTransportError(err);
        if (!retry) break;
        continue;
      }
      const reply = parseReply<T>(text);
      if (reply === null) {
        lastError = new ApiError({ code: 'RECONNECTING', message: 'The server sent a reply the app could not read.' });
        if (!retry) break;
        continue;
      }
      if (reply.ok) return reply.data;
      const error = new ApiError(reply.error);
      if (error.code === 'BUSY' && retry && ++busy < BUSY_TRIES) {
        lastError = error;
        continue;
      }
      throw error;
    }
    throw lastError ?? new ApiError({ code: 'SERVER', message: 'The request failed.' });
  }
}

/** JSON.parse the reply text; anything that is not a { ok, ... } object counts as non-JSON (RECONNECTING). */
export function parseReply<T>(text: string): ApiReply<T> | null {
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === 'object' && 'ok' in value) return value as ApiReply<T>;
    return null;
  } catch {
    return null;
  }
}

function toTransportError(err: unknown): ApiError {
  if (err instanceof HttpErrorResponse && err.status !== 0) {
    // Apps Script answers 200 even for errors, so any other status is a broken deployment or proxy.
    return new ApiError({ code: 'RECONNECTING', message: `The server answered with an error (${err.status}).` });
  }
  return new ApiError({ code: 'NETWORK', message: 'Could not reach the server.' });
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
