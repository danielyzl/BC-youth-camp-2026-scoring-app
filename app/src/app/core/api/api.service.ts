import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { AuthService } from '../auth.service';
import {
  ACTIONS,
  AdjustPointsData,
  AdjustPointsRequest,
  ApiReply,
  AwardFruitsData,
  AwardSeedsData,
  CardDay,
  CardPlay,
  Config,
  Fruit,
  LiveData,
  PlayCardRequest,
  SeedResult,
  SignInData,
  Standings,
  Tally,
  TribeId,
  UndoData,
  UndoKind,
} from '../types';
import { API_ADAPTER } from './api-adapter';
import { ApiError } from './api-error';
import { newRequestId } from './request-id';

/** How many times one call is tried in all when it hits BUSY, a non-JSON reply or a network failure. */
export const MAX_TRIES = 3;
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
 * The only place that calls the backend. Every reply is parsed and checked here:
 * - BUSY, non-JSON replies and network failures are retried with the same requestId;
 * - SESSION_EXPIRED sends the user to Sign in (their draft stays in DraftStore);
 * - any other error is thrown as ApiError for the screen to show.
 * Action names come from ACTIONS in types.ts.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly adapter = inject(API_ADAPTER);
  private readonly auth = inject(AuthService);

  // ---------- Sign in ----------

  signIn(username: string, pin: string, requestId: string): Promise<SignInData> {
    return this.call<SignInData>(ACTIONS.signIn, { username, pin }, { auth: false, requestId });
  }

  signOut(): Promise<Record<string, never>> {
    return this.call(ACTIONS.signOut, {});
  }

  // ---------- Signed-in reads (everything needs the token since v1.1, the Board too) ----------

  getConfig(): Promise<Config> {
    return this.call<Config>(ACTIONS.getConfig, {});
  }

  getStandings(): Promise<Standings> {
    return this.call<Standings>(ACTIONS.getStandings, {});
  }

  getTally(activityLimit?: number): Promise<Tally> {
    return this.call<Tally>(ACTIONS.getTally, activityLimit ? { activityLimit } : {});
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

  awardSeeds(
    req: { gameId: string; results: SeedResult[]; consumeFlags: string[] },
    requestId: string,
  ): Promise<AwardSeedsData> {
    return this.call<AwardSeedsData>(ACTIONS.awardSeeds, { ...req }, { requestId });
  }

  awardFruits(
    req: { gameId: string; tribeId: TribeId; fruit: Fruit; count: number; note?: string },
    requestId: string,
  ): Promise<AwardFruitsData> {
    return this.call<AwardFruitsData>(ACTIONS.awardFruits, { ...req }, { requestId });
  }

  /**
   * Undo the latest entry of a kind. `refId` picks a specific one where the server allows it:
   * an award (awardId) or an adjustment (adjustmentId).
   */
  undoLast(kind: UndoKind, requestId: string, refId?: string): Promise<UndoData> {
    const fields: Record<string, unknown> = { kind };
    if (refId && kind === 'award') fields['awardId'] = refId;
    if (refId && kind === 'adjustment') fields['adjustmentId'] = refId;
    return this.call<UndoData>(ACTIONS.undoLast, fields, { requestId });
  }

  adjustPoints(req: AdjustPointsRequest, requestId: string): Promise<AdjustPointsData> {
    return this.call<AdjustPointsData>(ACTIONS.adjustPoints, { ...req }, { requestId });
  }

  setCardRound(round: number, requestId: string): Promise<{ round: number }> {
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
      return await this.withRetry<T>(() => this.adapter.post(body), opts.retry === false ? 1 : MAX_TRIES);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'SESSION_EXPIRED' && useAuth) this.auth.expire();
      throw err;
    }
  }

  /** Sends, parses, and retries BUSY / non-JSON / network failures. The request (and its requestId) is the same each time. */
  private async withRetry<T>(send: () => Promise<string>, tries: number): Promise<T> {
    let lastError: ApiError | null = null;
    for (let attempt = 1; attempt <= tries; attempt++) {
      if (attempt > 1) await pause(RETRY_PAUSE_MS * (attempt - 1));
      let text: string;
      try {
        text = await send();
      } catch (err) {
        lastError = toTransportError(err);
        continue;
      }
      const reply = parseReply<T>(text);
      if (reply === null) {
        lastError = new ApiError({ code: 'SERVER', message: 'The server sent a reply the app could not read.' });
        continue;
      }
      if (reply.ok) return reply.data;
      const error = new ApiError(reply.error);
      if (error.code === 'BUSY') {
        lastError = error;
        continue;
      }
      throw error;
    }
    throw lastError ?? new ApiError({ code: 'SERVER', message: 'The request failed.' });
  }
}

/** JSON.parse the reply text; anything that is not a { ok, ... } object counts as non-JSON (SERVER). */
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
    return new ApiError({ code: 'SERVER', message: `The server answered with an error (${err.status}).` });
  }
  return new ApiError({ code: 'NETWORK', message: 'Could not reach the server.' });
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
