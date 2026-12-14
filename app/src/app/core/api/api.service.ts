import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { AuthService } from '../auth.service';
import {
  ApiReply,
  AwardFruitsData,
  AwardSeedsData,
  ChooseCardRequest,
  Config,
  Fruit,
  HandRow,
  Play,
  RoundData,
  RoundEffect,
  SeedResult,
  SignInData,
  Standings,
  SubmitRoundData,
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
}

/**
 * The only place that calls the backend. Every reply is parsed and checked here:
 * - BUSY, non-JSON replies and network failures are retried with the same requestId;
 * - SESSION_EXPIRED sends the user to Sign in (their draft stays in DraftStore);
 * - any other error is thrown as ApiError for the screen to show.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly adapter = inject(API_ADAPTER);
  private readonly auth = inject(AuthService);

  // ---------- Public read ----------

  getStandings(): Promise<Standings> {
    return this.withRetry(() => this.adapter.getStandings());
  }

  // ---------- Sign in ----------

  signIn(username: string, pin: string, requestId: string): Promise<SignInData> {
    return this.call<SignInData>('signIn', { username, pin }, { auth: false, requestId });
  }

  signOut(): Promise<Record<string, never>> {
    return this.call('signOut', {});
  }

  // ---------- Signed-in reads ----------

  getConfig(): Promise<Config> {
    return this.call<Config>('getConfig', {});
  }

  getTally(activityLimit?: number): Promise<Tally> {
    return this.call<Tally>('getTally', activityLimit ? { activityLimit } : {});
  }

  getHands(day?: number): Promise<{ hands: HandRow[] }> {
    return this.call('getHands', day ? { day } : {});
  }

  getRound(): Promise<RoundData> {
    return this.call<RoundData>('getRound', {});
  }

  // ---------- Writes (the caller keeps the requestId for the life of the user action) ----------

  setDay(day: number, requestId: string): Promise<{ day: number }> {
    return this.call('setDay', { day }, { requestId });
  }

  awardSeeds(
    req: { gameId: string; results: SeedResult[]; consumeFlags: string[] },
    requestId: string,
  ): Promise<AwardSeedsData> {
    return this.call<AwardSeedsData>('awardSeeds', { ...req }, { requestId });
  }

  awardFruits(
    req: { gameId: string; tribeId: TribeId; fruit: Fruit; count: number; note?: string },
    requestId: string,
  ): Promise<AwardFruitsData> {
    return this.call<AwardFruitsData>('awardFruits', { ...req }, { requestId });
  }

  undoLast(kind: UndoKind, requestId: string, awardId?: string): Promise<UndoData> {
    return this.call<UndoData>('undoLast', awardId ? { kind, awardId } : { kind }, { requestId });
  }

  drawHand(tribeId: TribeId, requestId: string, day?: number): Promise<{ hand: { slot: number; card: string }[] }> {
    return this.call('drawHand', day ? { tribeId, day } : { tribeId }, { requestId });
  }

  overwriteCard(
    req: { tribeId: TribeId; day: number; slot: number; card: string },
    requestId: string,
  ): Promise<HandRow> {
    return this.call<HandRow>('overwriteCard', { ...req }, { requestId });
  }

  chooseCard(req: ChooseCardRequest, requestId: string): Promise<Play> {
    return this.call<Play>('chooseCard', { ...req }, { requestId });
  }

  submitRound(round: number, effects: RoundEffect[], requestId: string): Promise<SubmitRoundData> {
    return this.call<SubmitRoundData>('submitRound', { round, effects }, { requestId });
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
      return await this.withRetry<T>(() => this.adapter.post(body));
    } catch (err) {
      if (err instanceof ApiError && err.code === 'SESSION_EXPIRED' && useAuth) this.auth.expire();
      throw err;
    }
  }

  /** Sends, parses, and retries BUSY / non-JSON / network failures. The request (and its requestId) is the same each time. */
  private async withRetry<T>(send: () => Promise<string>): Promise<T> {
    let lastError: ApiError | null = null;
    for (let attempt = 1; attempt <= MAX_TRIES; attempt++) {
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
