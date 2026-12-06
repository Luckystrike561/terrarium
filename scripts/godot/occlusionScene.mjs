/**
 * The layout and character placements `npm run godot:check` proves the
 * Godot client's occlusion with: every sittable variant of the office
 * manifest with a sitter on each of its seats, characters standing behind
 * and in front of every chair whose backrest is on its far side, and a
 * character walking from behind a desk, around its end, to in front of it.
 */

const COLS = 15;
const FIRST_COL = 1;
const FIRST_ROW = 1;
/** Rows under the chairs for the desk and the walk around it. */
const DESK_ROWS = 4;
const SHEET = 'char_0';
const SEATED_FRAME = 'type1';
const STANDING_FRAME = 'idle1';
const WALKING_FRAME = 'walk1';
/** World px per walk step. Even, so the feet stay on whole iso pixels. */
export const WALK_STEP_PX = 2;

const label = (type, col, row) => `${type} (${col}, ${row})`;
const tileCentre = (col, row) => ({ x: col * 16 + 8, y: row * 16 + 8 });

/** Feet positions from `from` to `to` (world px, one axis apart), WALK_STEP_PX apart. */
function walkSegment(from, to) {
  const steps = Math.abs(to.x - from.x + to.y - from.y) / WALK_STEP_PX;
  const dx = Math.sign(to.x - from.x) * WALK_STEP_PX;
  const dy = Math.sign(to.y - from.y) * WALK_STEP_PX;
  return Array.from({ length: steps }, (_, i) => ({ x: from.x + dx * i, y: from.y + dy * i }));
}

export function occlusionScene(manifest) {
  const furniture = [];
  const seated = [];
  const standing = [];
  let col = FIRST_COL;
  let row = FIRST_ROW;
  let rowDepth = 1;
  for (const item of manifest.furniture.filter((f) => f.seatZ !== null)) {
    for (const variant of item.variants) {
      const { width, depth } = variant.footprint;
      if (col + width > COLS - 1) {
        col = FIRST_COL;
        row += rowDepth + 1;
        rowDepth = 1;
      }
      const type = variant.frames[0].id;
      furniture.push({ uid: `seat-${furniture.length}`, type, col, row });
      const chair = label(type, col, row);
      for (let dr = 0; dr < depth; dr++) {
        for (let dc = 0; dc < width; dc++) {
          seated.push({
            spec: { sheet: SHEET, frame: SEATED_FRAME, seat: { col: col + dc, row: row + dr } },
            chair,
            orientation: variant.orientation,
            backrest: item.occlusionSplitZ !== null,
          });
        }
      }
      if (item.occlusionSplitZ !== null && width === 1 && depth === 1) {
        // A backrest on the far side: the -row edge facing front, the -col edge facing right.
        const across = { front: { dc: 0, dr: 1 }, right: { dc: 1, dr: 0 } }[variant.orientation];
        if (across) {
          for (const [position, sign] of [
            ['behind', -1],
            ['in front of', 1],
          ]) {
            const feet = tileCentre(col + sign * across.dc, row + sign * across.dr);
            standing.push({
              spec: { sheet: SHEET, frame: STANDING_FRAME, facing: 'down', feet },
              chair,
              position,
            });
          }
        }
      }
      col += width + 1;
      rowDepth = Math.max(rowDepth, depth);
    }
  }

  const deskRow = row + rowDepth + 2;
  const deskCol = FIRST_COL + 2;
  const desk = { uid: 'desk', type: 'DESK_FRONT', col: deskCol, row: deskRow };
  const pc = { uid: 'pc', type: 'PC_FRONT_OFF', col: deskCol, row: deskRow };
  furniture.push(desk, pc);
  const behind = { x: deskCol * 16 + 8, y: deskRow * 16 - 8 };
  const pastEnd = { x: (deskCol + 2) * 16 + 8, y: behind.y };
  const inFront = { x: pastEnd.x, y: (deskRow + 1) * 16 + 8 };
  const backToDesk = { x: behind.x, y: inFront.y };
  const walk = [
    ...walkSegment(behind, pastEnd).map((feet) => ({ feet, facing: 'right' })),
    ...walkSegment(pastEnd, inFront).map((feet) => ({ feet, facing: 'down' })),
    ...walkSegment(inFront, backToDesk).map((feet) => ({ feet, facing: 'left' })),
    { feet: backToDesk, facing: 'left' },
  ].map(({ feet, facing }) => ({ sheet: SHEET, frame: WALKING_FRAME, facing, feet }));

  const rows = deskRow + DESK_ROWS;
  const floor = manifest.tiles.floor.textures[0].tile;
  const neutral = { h: 0, s: 0, b: 0, c: 0 };
  return {
    layout: {
      version: 1,
      cols: COLS,
      rows,
      layoutRevision: 1,
      tiles: Array(COLS * rows).fill(floor),
      tileColors: Array(COLS * rows).fill(neutral),
      furniture,
    },
    seated,
    standing,
    walk,
    deskLabels: [label(desk.type, desk.col, desk.row), label(pc.type, pc.col, pc.row)],
  };
}
