// How the roster's Excel Map tab looks, measured from the sheet (owner, 2026-12-17: "make it look very similar").
// Units are sheet pixels; the map scales them. Tent positions come from MAP_LAYOUT (row, col);
// everything around the tents (toilets, storage, fire points…) is placed as it is on the sheet. No client data here.

export type Landmark = { x: number; y: number; w: number; h: number; label: string; fill: string; border?: string };
export type SheetSpec = {
  title: string;
  x0: number; col: number;                 // left edge of grid column 0, column width
  rows: number[];                          // top of each layout row's number label
  label: number; tent: number;             // number-label height, tent height
  font: number;                            // tent text size (Site V's sheet uses smaller text)
  firstNo: number;                         // number above the first tent (sheet numbers run in code order)
  blank?: { y: number; cols: number[] };   // the empty row of boxes under row G on Site 2
  landmarks: Landmark[];
  fires: [x: number, y: number][];
  crop: { x: number; y: number; w: number; h: number };
};

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const STORAGE = "#fce4d6", BLUEGRAY = "#d6dce4", LIGHTBLUE = "#ddebf7", GREEN = "#e2efda", GRAY = "#f2f2f2";

export const MAP_SHEET: Record<string, SheetSpec> = {
  S2: {
    title: "Safe Sleep II",
    x0: 288, col: 29.3, label: 14, tent: 55, font: 10.5,
    rows: [145, 214, 284, 355, 426, 497, 568, 698, 768],
    firstNo: 1,
    blank: { y: 641, cols: [...range(0, 6), ...range(8, 11), ...range(13, 15), ...range(17, 21)] },
    landmarks: [
      { x: 265, y: 108, w: 107, h: 25, label: "Bike Racks", fill: BLUEGRAY },
      { x: 153, y: 168, w: 61, h: 192, label: "Toilets & Handwash", fill: BLUEGRAY, border: "#2f4b7c" },
      { x: 92, y: 447, w: 164, h: 40, label: "To Access Road & Parking Lot ←", fill: GRAY },
      { x: 147, y: 520, w: 51, h: 48, label: "Storage", fill: STORAGE },
      { x: 147, y: 577, w: 51, h: 48, label: "Storage", fill: STORAGE },
      { x: 204, y: 520, w: 54, h: 110, label: "Canopy & Charging Area", fill: GREEN },
      { x: 85, y: 541, w: 55, h: 110, label: "Employee Break Area", fill: "#fff" },
      { x: 147, y: 632, w: 51, h: 148, label: "Office", fill: LIGHTBLUE },
      { x: 147, y: 789, w: 51, h: 49, label: "Water", fill: "#fff" },
      { x: 222, y: 788, w: 50, h: 50, label: "Storage", fill: STORAGE },
      { x: 284, y: 728, w: 51, h: 110, label: "Case Manager Tables", fill: LIGHTBLUE },
      { x: 973, y: 510, w: 60, h: 110, label: "Toilets & Handwash", fill: "#d0cece" },
      { x: 912, y: 651, w: 108, h: 84, label: "To Safety Checkpoint & Parking Lot →", fill: GRAY },
      { x: 928, y: 783, w: 80, h: 55, label: "Lockers", fill: "#fff" },
    ],
    fires: [[653, 120], [256, 188], [1015, 168], [232, 708], [1015, 760]],
    crop: { x: 78, y: 96, w: 966, h: 750 },
  },
  SV: {
    title: "Safe Sleep V",
    x0: 317, col: 29.3, label: 12, tent: 53, font: 8.2,
    rows: [141, 206, 272, 337, 402, 468, 533, 599, 646, 694, 759],
    firstNo: 180,
    landmarks: [
      { x: 402, y: 192, w: 109, h: 68, label: "Dining & Charging Area", fill: GREEN },
      { x: 515, y: 191, w: 82, h: 66, label: "Program Manager Office", fill: "#fff2cc" },
      { x: 609, y: 190, w: 53, h: 68, label: "Storage", fill: STORAGE },
      { x: 667, y: 190, w: 80, h: 68, label: "Toilets & Handwash", fill: BLUEGRAY, border: "#2f4b7c" },
      { x: 751, y: 189, w: 82, h: 68, label: "Generator", fill: STORAGE },
      { x: 317, y: 611, w: 55, h: 89, label: "Smoking Area", fill: "#fff" },
    ],
    fires: [[619, 284], [400, 628]],
    crop: { x: 78, y: 96, w: 966, h: 740 },
  },
};

/** The number printed above each tent: tents numbered in code order (A1, A2… B1…), as on the sheet. */
export function tentNumbers(codes: string[], first: number): Map<string, number> {
  const key = (c: string) => { const m = c.replace(/^V-/, "").match(/^([A-Z])(\d+)$/); return m ? [m[1], +m[2]] as const : [c, 0] as const; };
  const sorted = [...codes].sort((a, b) => { const [la, na] = key(a), [lb, nb] = key(b); return la === lb ? na - nb : la < lb ? -1 : 1; });
  return new Map(sorted.map((c, i) => [c, first + i]));
}
