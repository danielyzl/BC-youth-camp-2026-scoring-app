/** A client-made id for one user action. Reuse it for every retry of that action. */
export function newRequestId(): string {
  return crypto.randomUUID();
}
