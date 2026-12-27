/** Everything that can be stacked on the cart. Sizes in metres (w, h, d), slightly smaller than life so towers stay readable. */
export interface ItemDef { id: ItemId; model: string; size: [number, number, number]; mass: number; points: number; rotY: number }
export type ItemId = 'microwave' | 'crt' | 'tv' | 'washer' | 'fridge' | 'fridge2' | 'sofa' | 'chesterfield' | 'gramophone'
  | 'treadmill' | 'teddy' | 'coffee' | 'vacuum' | 'mower' | 'mixer' | 'grill' | 'suitcase' | 'aircon' | 'cooler' | 'pc' | 'chair' | 'gift' | 'minitree';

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
  treadmill:    { id: 'treadmill',    model: 'treadmill',    size: [0.72, 1.15, 1.35], mass: 74, points: 440, rotY: 0 },
  teddy:        { id: 'teddy',        model: 'teddy',        size: [0.86, 0.98, 0.74], mass: 8, points: 240, rotY: 0 },
  coffee:       { id: 'coffee',       model: 'coffee',       size: [0.36, 0.46, 0.40], mass: 6, points: 140, rotY: 0 },
  vacuum:       { id: 'vacuum',       model: 'vacuum',       size: [0.50, 0.62, 0.72], mass: 9, points: 170, rotY: 0 },
  mower:        { id: 'mower',        model: 'mower',        size: [0.62, 0.86, 1.15], mass: 32, points: 330, rotY: 0 },
  mixer:        { id: 'mixer',        model: 'mixer',        size: [0.36, 0.46, 0.50], mass: 8, points: 170, rotY: 0 },
  grill:        { id: 'grill',        model: 'grill',        size: [0.72, 1.00, 0.72], mass: 20, points: 300, rotY: 0 },
  suitcase:     { id: 'suitcase',     model: 'suitcase',     size: [0.56, 0.82, 0.34], mass: 18, points: 210, rotY: 0 },
  aircon:       { id: 'aircon',       model: 'aircon',       size: [1.00, 0.36, 0.30], mass: 12, points: 250, rotY: 0 },
  cooler:       { id: 'cooler',       model: 'cooler',       size: [0.70, 0.50, 0.46], mass: 11, points: 150, rotY: 0 },
  pc:           { id: 'pc',           model: 'pc',           size: [0.30, 0.60, 0.58], mass: 13, points: 360, rotY: 0 },
  chair:        { id: 'chair',        model: 'chair',        size: [0.74, 1.30, 0.74], mass: 21, points: 310, rotY: 0 },
  gift:         { id: 'gift',         model: 'gift',         size: [0.80, 0.80, 0.80], mass: 12, points: 360, rotY: 0 },
  minitree:     { id: 'minitree',     model: 'minitree',     size: [0.95, 1.70, 0.95], mass: 16, points: 480, rotY: 0 },
};
export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
export const itemIndex = (id: ItemId) => ITEM_IDS.indexOf(id);
export const MAX_ITEMS = 12;
