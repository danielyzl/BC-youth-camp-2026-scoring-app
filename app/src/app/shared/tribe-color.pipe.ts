import { Pipe, PipeTransform } from '@angular/core';
import { tribeColorVar, tribeIdOf, tribeInkVar } from '../core/tribe-style';

/**
 * Tribe or group id -> its colour as a CSS value.
 * `id | tribeColor` gives the fill; `id | tribeColor: 'ink'` gives readable text on that fill.
 */
@Pipe({ name: 'tribeColor' })
export class TribeColorPipe implements PipeTransform {
  transform(entityId: string | null | undefined, part: 'fill' | 'ink' = 'fill'): string {
    if (!entityId) return 'var(--ink)';
    const id = tribeIdOf(entityId);
    return part === 'ink' ? tribeInkVar(id) : tribeColorVar(id);
  }
}
