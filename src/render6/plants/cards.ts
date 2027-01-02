// 6.1: where every twig, needle spray, blossom and frond lies on the sheet of leaves (public/library/plants, made by
// scripts/library/plants/leaves.py), and its average colour. A card stands with its stem at v0 and its tip at v1.

export type CardName = 'broad' | 'round' | 'olive' | 'citrus' | 'needle' | 'scale' | 'fir' | 'box' | 'petal' | 'flower' | 'spike' | 'grass' | 'palm' | 'fan' | 'willow' | 'solid';
export interface Card {
  u0: number; u1: number; v0: number; v1: number;
  /** Average colour, as light (linear): a plant's own colour is laid over it by the ratio. */
  mean: [number, number, number];
  /** The stem lies along u (from u0) and not along v. */
  along?: boolean;
}

/** Cards per side of the sheet. */
export const CELLS = 4;
const E = 1 / 2048;
const at = (x: number, y: number, mean: Card['mean'], wide = 1): Card => ({ u0: x / CELLS + E, u1: (x + wide) / CELLS - E, v0: (y + 1) / CELLS - E, v1: y / CELLS + E, mean, ...(wide > 1 ? { along: true } : {}) });
/** A white petal: anything of one plain colour. */
const DOT = { u0: 0.36328125, u1: 0.36328125, v0: 0.59765625, v1: 0.59765625 };

export const CARD: Record<CardName, Card> = {
  broad: at(0, 0, [0.1094, 0.2375, 0.0407]), round: at(1, 0, [0.0945, 0.24, 0.0375]), olive: at(2, 0, [0.2522, 0.3114, 0.1393]), citrus: at(3, 0, [0.0633, 0.2083, 0.0285]),
  needle: at(0, 1, [0.0999, 0.201, 0.0406]), scale: at(1, 1, [0.0558, 0.1369, 0.0372]), fir: at(2, 1, [0.0695, 0.1523, 0.0525]), box: at(3, 1, [0.1107, 0.224, 0.0411]),
  petal: at(0, 2, [0.9283, 0.8997, 0.9254]), flower: at(1, 2, [1, 1, 0.99]), spike: at(2, 2, [0.6478, 0.688, 0.6009]), grass: at(3, 2, [0.6435, 0.6435, 0.5862]),
  palm: at(0, 3, [0.15, 0.2302, 0.0633], 2), fan: at(2, 3, [0.1241, 0.2488, 0.065]), willow: at(3, 3, [0.2873, 0.4428, 0.1066]),
  solid: { ...DOT, mean: [1, 1, 1] },
};
