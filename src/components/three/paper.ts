import { PlaneGeometry } from "three";

/** An A4 leaf, in scene units. */
export const LEAF = { width: 2.1, height: 2.97 } as const;
const COLUMNS = 22;
const ROWS = 32;

export const leafGeometry = () => new PlaneGeometry(LEAF.width, LEAF.height, COLUMNS, ROWS);

/**
 * Curves a leaf that is held along its top edge. `lift` raises the whole sheet,
 * `curl` only the lower right corner, `flutter` sends a slow wave down it.
 * The paper bends but never stretches: each row is a fixed step from the last.
 */
export function bend(geometry: PlaneGeometry, { lift, curl, flutter, time }: { lift: number; curl: number; flutter: number; time: number }): void {
  const position = geometry.attributes.position!;
  const step = LEAF.height / ROWS;
  for (let column = 0; column <= COLUMNS; column++) {
    const across = column / COLUMNS - 0.5;
    let y = LEAF.height / 2;
    let z = 0;
    for (let row = 0; row <= ROWS; row++) {
      position.setXYZ(row * (COLUMNS + 1) + column, across * LEAF.width, y, z);
      const down = row / ROWS;
      const corner = Math.max(0, down * 0.8 + across * 0.75 - 0.9);
      const angle = lift * down * down + curl * corner * 6 + flutter * Math.sin(time * 1.5 - down * 4 + across * 2) * down;
      y -= Math.cos(angle) * step;
      z += Math.sin(angle) * step;
    }
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
}
