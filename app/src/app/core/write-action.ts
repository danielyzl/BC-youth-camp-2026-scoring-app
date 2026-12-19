import { WritableSignal, signal } from '@angular/core';
import { ApiError, describeError } from './api/api-error';
import { newRequestId } from './api/request-id';

export interface WriteActionOptions {
  /** Starts the error line: "Saving the adjustment did not work…". */
  what: string;
  /** One error line shared by several buttons on a screen. Defaults to its own. */
  error?: WritableSignal<string>;
  /** A requestId kept in a draft, so a retry after a forced re-sign-in is the same request. */
  requestId?: string | null;
  /** A screen's own words for some errors (e.g. a conflict that names a tribe); null falls back to describeError. */
  describe?: (err: unknown) => string | null;
}

/**
 * One write button (Apply, Send, Undo, a round pill): its busy state, its error line and its requestId.
 * - One requestId per user action: made on the first tap, reused for every retry, dropped after it succeeds
 *   or when the entry changes (reset).
 * - SESSION_EXPIRED shows nothing: ApiService has gone to Sign in and the screen's draft is kept.
 * The requestId is a signal, so a screen's draft can keep it.
 */
export class WriteAction {
  readonly busy = signal(false);
  readonly error: WritableSignal<string>;
  readonly requestId: WritableSignal<string | null>;
  /** The last failure (null after a success), for screens that react to a conflict. */
  readonly lastError = signal<unknown>(null);
  private readonly what: string;
  private readonly describe?: (err: unknown) => string | null;

  constructor(options: WriteActionOptions) {
    this.what = options.what;
    this.describe = options.describe;
    this.error = options.error ?? signal('');
    this.requestId = signal(options.requestId ?? null);
  }

  /** The entry changed: the next run is a new request. */
  reset(): void {
    this.requestId.set(null);
  }

  /** Send once (ignored while busy). True when it worked; on failure the error line says why. */
  async run(send: (requestId: string) => Promise<unknown>): Promise<boolean> {
    if (this.busy()) return false;
    const id = this.requestId() ?? newRequestId();
    this.requestId.set(id);
    this.busy.set(true);
    this.error.set('');
    this.lastError.set(null);
    try {
      await send(id);
      this.requestId.set(null);
      return true;
    } catch (err) {
      this.lastError.set(err);
      // SESSION_EXPIRED and FORBIDDEN: ApiService has gone to Sign in, which says why.
      if (!(err instanceof ApiError && (err.code === 'SESSION_EXPIRED' || err.code === 'FORBIDDEN'))) {
        this.error.set(this.describe?.(err) ?? describeError(err, this.what));
      }
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}
