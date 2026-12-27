/** Everything that can be stacked on the cart. Sizes in metres (w, h, d), slightly smaller than life so towers stay readable. */
export interface ItemDef { id: ItemId; model: string; size: [number, number, number]; mass: number; points: number; rotY: number }
export type ItemId = 'microwave' | 'crt' | 'tv' | 'washer' | 'fridge' | 'fridge2' | 'sofa' | 'chesterfield' | 'gramophone';

export const ITEMS: Record<ItemId, ItemDef> = {
  microwave:    { id: 'microwave',    model: 'microwave',    size: [0.56, 0.34, 0.42], mass: 14, points: 120, rotY: 0 },
  crt:          { id: 'crt',          model: 'crt',          size: [0.72, 0.62, 0.48], mass: 26, points: 200, rotY: 0 },
  tv:           { id: 'tv',           model: 'tv',           size: [1.15, 0.72, 0.26], mass: 16, points: 260, rotY: 0 },
  washer:       { id: 'washer',       model: 'washer',       size: [0.60, 0.80, 0.58], mass: 62, points: 380, rotY: 0 },
  fridge:       { id: 'fridge',       model: 'fridge',       size: [0.64, 1.45, 0.62], mass: 68, points: 460, rotY: 0 },
  fridge2:      { id: 'fridge2',      model: 'fridge2',      size: [0.86, 1.60, 0.70], mass: 96, points: 640, rotY: 0 },
  sofa:         { id: 'sofa',         model: 'sofa',         size: [1.80, 0.78, 0.82], mass: 48, points: 420, rotY: 0 },
  chesterfield: { id: 'chesterfield', model: 'chesterfield', size: [1.85, 0.72, 0.84], mass: 66, points: 560, rotY: 0 },
  gramophone:   { id: 'gramophone',   model: 'gramophone',   size: [0.52, 0.74, 0.52], mass: 9,  points: 340, rotY: 0 },
};
export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
export const itemIndex = (id: ItemId) => ITEM_IDS.indexOf(id);
export const MAX_ITEMS = 12;
