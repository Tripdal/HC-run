import type { ItemId } from '../config/items.ts';
/** Everything noteworthy in a race. Stored in recordings; also drives sound, effects and the score check. */
export type SimEvent =
  | { t: number; k: 'pickup'; item: ItemId; id: number }
  | { t: number; k: 'collapse'; from: number; count: number }
  | { t: number; k: 'steal'; item: ItemId }
  | { t: number; k: 'hit' }
  | { t: number; k: 'swing'; side: number }
  | { t: number; k: 'bump'; v: number }
  | { t: number; k: 'crash'; v: number }
  | { t: number; k: 'respawn' }
  | { t: number; k: 'jump'; air: number }
  | { t: number; k: 'scammer'; id: number }
  | { t: number; k: 'finish'; delivered: number };
export type EventKind = SimEvent['k'];
export const EVENT_KINDS: EventKind[] = ['pickup', 'collapse', 'steal', 'hit', 'swing', 'bump', 'crash', 'respawn', 'jump', 'scammer', 'finish'];

export const ANIM = { ride: 0, brake: 1, swingL: 2, swingR: 3, panic: 4, air: 5, ragdoll: 6, push: 7, cheer: 8 } as const;
export type Anim = (typeof ANIM)[keyof typeof ANIM];
