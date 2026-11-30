// Physical layout of the Irbid site. It is the same battery of silos as the
// original site: same numbers, same groups, same rows, same order (left → right).

export type SiloShape = 'circle' | 'square';

export interface LayoutRow {
  shape: SiloShape;
  silos: number[];
}

export interface LayoutGroup {
  rows: LayoutRow[];
}

export interface LayoutSection {
  id: 'A' | 'B';
  title: string;
  range: string;
  groups: LayoutGroup[];
}

const circles = (...silos: number[]): LayoutRow => ({ shape: 'circle', silos });
const squares = (...silos: number[]): LayoutRow => ({ shape: 'square', silos });

export const SECTIONS: LayoutSection[] = [
  {
    id: 'A',
    title: 'Block A',
    range: 'Silos 1 – 55',
    groups: [
      { rows: [circles(55, 51, 47), squares(54, 52, 50, 48, 46), circles(53, 49, 45)] },
      { rows: [circles(44, 40, 36), squares(43, 41, 39, 37, 35), circles(42, 38, 34)] },
      { rows: [circles(33, 29, 25), squares(32, 30, 28, 26, 24), circles(31, 27, 23)] },
      { rows: [circles(22, 18, 14), squares(21, 19, 17, 15, 13), circles(20, 16, 12)] },
      { rows: [circles(11, 7, 3), squares(10, 8, 6, 4, 2), circles(9, 5, 1)] },
    ],
  },
  {
    id: 'B',
    title: 'Block B',
    range: 'Silos 101 – 195',
    groups: [
      { rows: [circles(195, 188, 181), squares(194, 190, 187, 183, 180), circles(193, 186, 179), squares(192, 189, 185, 182, 178), circles(191, 184, 177)] },
      { rows: [circles(176, 169, 162), squares(175, 171, 168, 164, 161), circles(174, 167, 160), squares(173, 170, 166, 163, 159), circles(172, 165, 158)] },
      { rows: [circles(157, 150, 143), squares(156, 152, 149, 145, 142), circles(155, 148, 141), squares(154, 151, 147, 144, 140), circles(153, 146, 139)] },
      { rows: [circles(138, 131, 124), squares(137, 133, 130, 126, 123), circles(136, 129, 122), squares(135, 132, 128, 125, 121), circles(134, 127, 120)] },
      { rows: [circles(119, 112, 105), squares(118, 114, 111, 107, 104), circles(117, 110, 103), squares(116, 113, 109, 106, 102), circles(115, 108, 101)] },
    ],
  },
];

/** Every silo number, ascending — the order of an automatic reading run. */
export const ALL_SILOS: number[] = SECTIONS.flatMap(s => s.groups.flatMap(g => g.rows.flatMap(r => r.silos))).sort((a, b) => a - b);

export const SILO_SHAPE = new Map<number, SiloShape>(
  SECTIONS.flatMap(s => s.groups.flatMap(g => g.rows.flatMap(r => r.silos.map(n => [n, r.shape] as const)))),
);

export const isKnownSilo = (n: number) => SILO_SHAPE.has(n);

export const DEFAULT_SELECTED_SILO = 112;

// ---------------------------------------------------------------------------
// Geometry: positions are computed once so the selection ring and the reader
// head can glide between silos with plain x/y animations.

export const GEOMETRY = {
  // Larger silos with tighter gaps: the map reads about 20 % bigger in the same space
  circle: 50,
  square: 26,
  hGap: 5,
  vGap: 6,
  groupGap: 18,
  sectionGap: 26,
  headerHeight: 30,
  padding: 12,
};

export interface SiloPosition {
  n: number;
  shape: SiloShape;
  x: number; // center
  y: number; // center
  size: number;
  section: 'A' | 'B';
}

export interface MapGeometry {
  width: number;
  height: number;
  positions: Map<number, SiloPosition>;
  sections: { id: 'A' | 'B'; title: string; range: string; y: number; height: number; dividers: number[] }[];
}

export function computeGeometry(): MapGeometry {
  const G = GEOMETRY;
  const rowWidth = (row: LayoutRow) => {
    const size = row.shape === 'circle' ? G.circle : G.square;
    return row.silos.length * size + (row.silos.length - 1) * G.hGap;
  };
  const groupWidth = Math.max(...SECTIONS.flatMap(s => s.groups.flatMap(g => g.rows.map(rowWidth))));
  const groupsPerSection = Math.max(...SECTIONS.map(s => s.groups.length));
  const width = G.padding * 2 + groupsPerSection * groupWidth + (groupsPerSection - 1) * G.groupGap;

  const positions = new Map<number, SiloPosition>();
  const sections: MapGeometry['sections'] = [];
  let y = G.padding;

  for (const section of SECTIONS) {
    const top = y;
    y += G.headerHeight;
    let sectionBodyHeight = 0;
    const dividers: number[] = [];
    section.groups.forEach((group, gi) => {
      const gx = G.padding + gi * (groupWidth + G.groupGap);
      if (gi > 0) dividers.push(gx - G.groupGap / 2);
      let ry = y;
      group.rows.forEach((row, ri) => {
        const size = row.shape === 'circle' ? G.circle : G.square;
        const w = rowWidth(row);
        let x = gx + (groupWidth - w) / 2 + size / 2;
        row.silos.forEach(n => {
          positions.set(n, { n, shape: row.shape, x, y: ry + size / 2, size, section: section.id });
          x += size + G.hGap;
        });
        ry += size + (ri < group.rows.length - 1 ? G.vGap : 0);
      });
      sectionBodyHeight = Math.max(sectionBodyHeight, ry - y);
    });
    y += sectionBodyHeight;
    sections.push({ id: section.id, title: section.title, range: section.range, y: top, height: y - top, dividers });
    y += G.sectionGap;
  }

  return { width, height: y - G.sectionGap + G.padding, positions, sections };
}
