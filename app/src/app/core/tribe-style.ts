// Visual style per tribe id. Names come from the server; only colours and tile order live here.
// Colours themselves are tokens in src/styles/_tokens.scss (--tribe-T1 etc.).

/** Display order in tile grids (colour aesthetics): Spiritual Fervour, Living Water, Mighty Wind, Firm Foundation. */
export const TILE_ORDER: readonly string[] = ['T2', 'T1', 'T4', 'T3'];

/** Tribes whose colour needs dark text on top (ochre). */
const DARK_TEXT: ReadonlySet<string> = new Set(['T4']);

export function tribeColorVar(tribeId: string): string {
  return `var(--tribe-${tribeId}, var(--ink))`;
}

export function tribeInkVar(tribeId: string): string {
  return DARK_TEXT.has(tribeId) ? 'var(--ink)' : 'var(--on-tribe)';
}

/** The tribe part of an entity id: 'T1A' -> 'T1', 'T1' -> 'T1'. */
export function tribeIdOf(entityId: string): string {
  const m = /^(T\d+)/.exec(entityId);
  return m ? m[1] : entityId;
}

export function sortForTiles<T>(items: readonly T[], idOf: (item: T) => string): T[] {
  const pos = (item: T) => {
    const i = TILE_ORDER.indexOf(tribeIdOf(idOf(item)));
    return i < 0 ? TILE_ORDER.length : i;
  };
  return [...items].sort((a, b) => pos(a) - pos(b) || idOf(a).localeCompare(idOf(b)));
}
