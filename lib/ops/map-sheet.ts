// How the roster's Excel Map tab looks, measured from the sheet (owner, 2026-12-17: "make it look very similar").
// Units are sheet pixels; the map scales them. Tent positions come from MAP_LAYOUT (row, col);
// everything around the tents (toilets, storage, fire points…) is placed as it is on the sheet. No client data here.

export type LandmarkKind = "restroom" | "storage" | "office" | "green" | "plain" | "people" | "power" | "nav" | "muted" | "manager" | "smoking";
export type Landmark = { x: number; y: number; w: number; h: number; label: string; kind: LandmarkKind; icon: string };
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

export const MAP_SHEET: Record<string, SheetSpec> = {
  S2: {
    title: "Safe Sleep II",
    x0: 288, col: 29.3, label: 14, tent: 55, font: 10.5,
    rows: [145, 214, 284, 355, 426, 497, 568, 698, 768],
    firstNo: 1,
    blank: { y: 641, cols: [...range(0, 6), ...range(8, 11), ...range(13, 15), ...range(17, 21)] },
    landmarks: [
      { x: 265, y: 108, w: 107, h: 25, label: "Bike Racks", kind: "muted", icon: "bike" },
      { x: 153, y: 168, w: 61, h: 192, label: "Toilets & Handwash", kind: "restroom", icon: "toilet" },
      { x: 92, y: 447, w: 164, h: 40, label: "Access Road & Parking", kind: "nav", icon: "left" },
      { x: 147, y: 520, w: 51, h: 48, label: "Storage", kind: "storage", icon: "package" },
      { x: 147, y: 577, w: 51, h: 48, label: "Storage", kind: "storage", icon: "package" },
      { x: 204, y: 520, w: 54, h: 110, label: "Canopy & Charging", kind: "green", icon: "charging" },
      { x: 85, y: 541, w: 55, h: 110, label: "Employee Break Area", kind: "plain", icon: "coffee" },
      { x: 147, y: 632, w: 51, h: 148, label: "Office", kind: "office", icon: "office" },
      { x: 147, y: 789, w: 51, h: 49, label: "Water", kind: "plain", icon: "water" },
      { x: 222, y: 788, w: 50, h: 50, label: "Storage", kind: "storage", icon: "package" },
      { x: 284, y: 728, w: 51, h: 110, label: "Case Manager Tables", kind: "people", icon: "clipboard" },
      { x: 973, y: 510, w: 60, h: 110, label: "Toilets & Handwash", kind: "restroom", icon: "toilet" },
      { x: 912, y: 651, w: 108, h: 84, label: "Safety Checkpoint & Parking", kind: "nav", icon: "right" },
      { x: 928, y: 783, w: 80, h: 55, label: "Lockers", kind: "plain", icon: "lock" },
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
      { x: 402, y: 192, w: 109, h: 68, label: "Dining & Charging", kind: "green", icon: "dining" },
      { x: 515, y: 191, w: 82, h: 66, label: "Program Manager Office", kind: "manager", icon: "briefcase" },
      { x: 609, y: 190, w: 53, h: 68, label: "Storage", kind: "storage", icon: "package" },
      { x: 667, y: 190, w: 80, h: 68, label: "Toilets & Handwash", kind: "restroom", icon: "toilet" },
      { x: 751, y: 189, w: 82, h: 68, label: "Generator", kind: "power", icon: "zap" },
      { x: 317, y: 611, w: 55, h: 89, label: "Smoking Area", kind: "smoking", icon: "smoking" },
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
