/** Your catalogue. Prices are text, so no cent is ever lost to rounding. Only this file decides what an order costs. */
export interface Product {
  readonly id: string;
  readonly name: string;
  readonly note: string;
  readonly price: string;
  readonly art: "tide" | "orchard" | "signal";
}

export const SHOP = "Two Ink Press";

export const PRODUCTS: readonly Product[] = [
  { id: "tide", name: "Tide table", note: "Two inks on recycled paper, 30 by 40 cm", price: "18.00", art: "tide" },
  { id: "orchard", name: "Orchard, late", note: "Two inks on recycled paper, 30 by 40 cm", price: "24.00", art: "orchard" },
  { id: "signal", name: "Signal tower", note: "Two inks on recycled paper, 50 by 70 cm", price: "36.00", art: "signal" },
];
