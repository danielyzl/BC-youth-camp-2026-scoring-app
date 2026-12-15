import { ApiErrorBody, ConflictReason, ErrorCode } from '../types';

/** An error reply from the server (or NETWORK / SERVER made on the client). */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly reason?: ConflictReason;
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
    case 'BUSY':
      return 'The server is busy. Wait a moment, then try again.';
    case 'SERVER':
      return `${action} failed on the server. Try again. If it keeps failing, tell an organizer.`;
    case 'SESSION_EXPIRED':
      return 'Your session ended. Sign in again to carry on.';
    case 'FORBIDDEN':
      return 'This account is not active. Ask an organizer.';
    case 'CONFLICT':
      if (err.reason === 'ALREADY_SCORED') return 'Already scored. Undo that award first.';
      if (err.reason === 'NOTHING_TO_UNDO') return 'There is nothing to undo.';
      if (err.reason === 'FLAG_ALREADY_USED') {
        return 'Its Rocky Ground flag was already used by an award. Undo that award first.';
      }
      return err.message;
    default:
      return err.message;
  }
}
