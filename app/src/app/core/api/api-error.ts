import { ApiErrorBody, ConflictReason, ErrorCode, ForbiddenReason } from '../types';

/** An error reply from the server (or NETWORK / RECONNECTING made on the client). */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly reason?: ConflictReason | ForbiddenReason;
  readonly triesLeft?: number;
  readonly body: ApiErrorBody;

  constructor(body: ApiErrorBody) {
    super(body.message);
    this.name = 'ApiError';
    this.code = body.code;
    this.reason = body.reason;
    this.triesLeft = body.triesLeft;
    this.body = body;
  }
}

/** Plain words for an error, for a status line. Screens can override for their own cases. */
export function describeError(err: unknown, action = 'That'): string {
  if (!(err instanceof ApiError)) return `${action} did not work. Try again.`;
  switch (err.code) {
    case 'NETWORK':
      return `${action} did not reach the server. Check the Wi-Fi, then try again.`;
    case 'RECONNECTING':
      return 'Reconnecting… The server did not answer properly. Try again in a moment.';
    case 'BUSY':
      return 'The server is busy. Wait a moment, then try again.';
    case 'SERVER':
      return `${action} failed on the server. Try again. If it keeps failing, tell an organizer.`;
    case 'NOT_READY':
      return 'The server is not set up yet. Tell an organizer.';
    case 'SESSION_EXPIRED':
      return 'Your session ended. Sign in again to carry on.';
    case 'FORBIDDEN':
      return 'Your access was removed. Ask an organizer.';
    case 'LOCKED':
      return 'This account is locked. Ask an organizer to unlock it.';
    case 'CONFLICT':
      return describeConflict(err);
    default:
      return err.message;
  }
}

function describeConflict(err: ApiError): string {
  switch (err.reason) {
    case 'ALREADY_SCORED': {
      const cur = err.body.current;
      const what = err.body.entityId ? `${err.body.entityId} already has` : 'This game already has';
      return `${what} ${cur === null || cur === undefined ? 'seeds' : `${cur} seeds`} for this game. Undo that award first.`;
    }
    case 'LATER_AWARD_EXISTS':
      return `A later award replaced this one${err.body.awardId ? ` (${err.body.awardId})` : ''}. Undo that one first.`;
    case 'NOTHING_TO_UNDO':
      return 'There is nothing to undo.';
    case 'HAS_RESPONSES':
      return 'Another tribe responded to this play. Undo the response first.';
    // NO_FRUIT, NOT_ENOUGH_SEEDS: the server's message names the tribe.
    default:
      return err.message;
  }
}
