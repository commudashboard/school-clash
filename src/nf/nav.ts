// ระบบชนกำแพง (Circle vs AABB Slide) และ A* Pathfinding คลิกพื้นเดินอ้อมสิ่งกีดขวาง
// ป้องกันการเดินหรือ Dash ทะลุกำแพง 100% และรองรับประตูทางลัดที่เปิด-ปิดได้ตามสถานะเบรกเกอร์

import { WORLD_BOUNDS, WORLD_OBSTACLES } from './data/mapData';
import type { Aabb2D, Vec2 } from './types';

export function getActiveObstacles(breakerFlipped: boolean): Aabb2D[] {
  const out: Aabb2D[] = [];
  for (const ob of WORLD_OBSTACLES) {
    if (ob.isShortcutGate && breakerFlipped) continue;
    out.push(ob);
  }
  return out;
}

export function clampToWorld(x: number, z: number, radius: number): Vec2 {
  return {
    x: Math.max(WORLD_BOUNDS.minX + radius, Math.min(WORLD_BOUNDS.maxX - radius, x)),
    z: Math.max(WORLD_BOUNDS.minZ + radius, Math.min(WORLD_BOUNDS.maxZ - radius, z))
  };
}

// ดันวงกลมออกจากกล่อง AABB ทุกใบแบบละเอียด ป้องกันการแทรกหรือทะลุกำแพง
export function resolveCircleObstacles(
  x: number,
  z: number,
  radius: number,
  breakerFlipped: boolean
): Vec2 {
  const clamped = clampToWorld(x, z, radius);
  let px = clamped.x;
  let pz = clamped.z;
  const obs = getActiveObstacles(breakerFlipped);

  for (let pass = 0; pass < 3; pass++) {
    for (const ob of obs) {
      const closestX = Math.max(ob.minX, Math.min(ob.maxX, px));
      const closestZ = Math.max(ob.minZ, Math.min(ob.maxZ, pz));
      const dx = px - closestX;
      const dz = pz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist + 0.001;
          px += (dx / dist) * push;
          pz += (dz / dist) * push;
        } else {
          // ศูนย์กลางหลุดเข้าไปในกล่อง: ผลักออกทางขอบที่ใกล้ที่สุด
          const dLeft = Math.abs(px - ob.minX);
          const dRight = Math.abs(ob.maxX - px);
          const dTop = Math.abs(pz - ob.minZ);
          const dBottom = Math.abs(ob.maxZ - pz);
          const m = Math.min(dLeft, dRight, dTop, dBottom);
          if (m === dLeft) px = ob.minX - radius - 0.001;
          else if (m === dRight) px = ob.maxX + radius + 0.001;
          else if (m === dTop) pz = ob.minZ - radius - 0.001;
          else pz = ob.maxZ + radius + 0.001;
        }
      }
    }
  }

  return clampToWorld(px, pz, radius);
}

// เคลื่อนแบบแบ่งช่วงย่อย (Sub-stepping) กัน Dash หรือความเร็วสูงทะลุกำแพงบาง
export function moveWithCollision(
  x: number,
  z: number,
  dx: number,
  dz: number,
  radius: number,
  breakerFlipped: boolean
): Vec2 {
  const totalDist = Math.hypot(dx, dz);
  if (totalDist < 1e-6) return resolveCircleObstacles(x, z, radius, breakerFlipped);

  const steps = Math.max(1, Math.ceil(totalDist / (radius * 0.45)));
  const stepX = dx / steps;
  const stepZ = dz / steps;
  let cx = x;
  let cz = z;

  for (let i = 0; i < steps; i++) {
    const next = resolveCircleObstacles(cx + stepX, cz + stepZ, radius, breakerFlipped);
    cx = next.x;
    cz = next.z;
  }
  return { x: cx, z: cz };
}

// ตรวจว่ามีเส้นตรงโล่งระหว่าง 2 จุดไหม (ใช้ตรวจ Line-of-Sight และปรับเส้นทางให้เรียบ)
export function hasLineOfSight(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  radius: number,
  breakerFlipped: boolean
): boolean {
  const dist = Math.hypot(bx - ax, bz - az);
  if (dist < 0.05) return true;
  const steps = Math.max(2, Math.ceil(dist / 0.35));
  const obs = getActiveObstacles(breakerFlipped);

  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const px = ax + (bx - ax) * t;
    const pz = az + (bz - az) * t;
    for (const ob of obs) {
      if (
        px >= ob.minX - radius &&
        px <= ob.maxX + radius &&
        pz >= ob.minZ - radius &&
        pz <= ob.maxZ + radius
      ) {
        return false;
      }
    }
  }
  return true;
}

// ===== Grid A* Pathfinding (ความละเอียด 0.85m ครอบคลุมทั้ง 3 โซน) =====
const CELL_SIZE = 0.85;
const GRID_COLS = Math.ceil((WORLD_BOUNDS.maxX - WORLD_BOUNDS.minX) / CELL_SIZE);
const GRID_ROWS = Math.ceil((WORLD_BOUNDS.maxZ - WORLD_BOUNDS.minZ) / CELL_SIZE);

function worldToCell(x: number, z: number): { c: number; r: number } {
  const c = Math.max(0, Math.min(GRID_COLS - 1, Math.floor((x - WORLD_BOUNDS.minX) / CELL_SIZE)));
  const r = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor((z - WORLD_BOUNDS.minZ) / CELL_SIZE)));
  return { c, r };
}

function cellToWorld(c: number, r: number): Vec2 {
  return {
    x: WORLD_BOUNDS.minX + (c + 0.5) * CELL_SIZE,
    z: WORLD_BOUNDS.minZ + (r + 0.5) * CELL_SIZE
  };
}

function isCellBlocked(c: number, r: number, radius: number, obs: readonly Aabb2D[]): boolean {
  if (c < 0 || r < 0 || c >= GRID_COLS || r >= GRID_ROWS) return true;
  const p = cellToWorld(c, r);
  const pad = radius + 0.12;
  for (const ob of obs) {
    if (p.x >= ob.minX - pad && p.x <= ob.maxX + pad && p.z >= ob.minZ - pad && p.z <= ob.maxZ + pad) {
      return true;
    }
  }
  return false;
}

export function findPath(
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  radius: number,
  breakerFlipped: boolean
): Vec2[] {
  const safeGoal = resolveCircleObstacles(goalX, goalZ, radius, breakerFlipped);
  // ถ้าเดินตรงไปได้โดยไม่ติดอะไรเลย ส่งปลายทางตรงๆ
  if (hasLineOfSight(startX, startZ, safeGoal.x, safeGoal.z, radius, breakerFlipped)) {
    return [safeGoal];
  }

  const obs = getActiveObstacles(breakerFlipped);
  const startCell = worldToCell(startX, startZ);
  let goalCell = worldToCell(safeGoal.x, safeGoal.z);

  // ถ้าช่องปลายทางติดกำแพง ให้ขยับหาช่องโล่งใกล้สุดรอบตัว
  if (isCellBlocked(goalCell.c, goalCell.r, radius, obs)) {
    let bestC = goalCell.c;
    let bestR = goalCell.r;
    let bestD = Infinity;
    for (let dr = -3; dr <= 3; dr++) {
      for (let dc = -3; dc <= 3; dc++) {
        const nc = goalCell.c + dc;
        const nr = goalCell.r + dr;
        if (!isCellBlocked(nc, nr, radius, obs)) {
          const d = dc * dc + dr * dr;
          if (d < bestD) {
            bestD = d;
            bestC = nc;
            bestR = nr;
          }
        }
      }
    }
    goalCell = { c: bestC, r: bestR };
  }

  const total = GRID_COLS * GRID_ROWS;
  const gScore = new Float32Array(total).fill(Infinity);
  const fScore = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const openSet: number[] = [];

  const idx = (c: number, r: number) => r * GRID_COLS + c;
  const startIdx = idx(startCell.c, startCell.r);
  const goalIdx = idx(goalCell.c, goalCell.r);

  gScore[startIdx] = 0;
  fScore[startIdx] = Math.hypot(goalCell.c - startCell.c, goalCell.r - startCell.r);
  openSet.push(startIdx);

  const dirs: ReadonlyArray<[number, number, number]> = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]
  ];

  let found = false;
  let iterations = 0;
  while (openSet.length > 0 && iterations < 1600) {
    iterations++;
    let bestPos = 0;
    let current = openSet[0];
    let bestF = fScore[current];
    for (let i = 1; i < openSet.length; i++) {
      const f = fScore[openSet[i]];
      if (f < bestF) {
        bestF = f;
        current = openSet[i];
        bestPos = i;
      }
    }

    if (current === goalIdx) {
      found = true;
      break;
    }

    openSet.splice(bestPos, 1);
    closed[current] = 1;

    const cc = current % GRID_COLS;
    const cr = Math.floor(current / GRID_COLS);

    for (const [dc, dr, cost] of dirs) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nr < 0 || nc >= GRID_COLS || nr >= GRID_ROWS) continue;
      const nIdx = idx(nc, nr);
      if (closed[nIdx]) continue;
      if (nIdx !== goalIdx && isCellBlocked(nc, nr, radius, obs)) continue;
      // กันตัดมุมทะลุขอบกล่องตอนเดินทแยง
      if (dc !== 0 && dr !== 0) {
        if (isCellBlocked(cc + dc, cr, radius, obs) || isCellBlocked(cc, cr + dr, radius, obs)) continue;
      }

      const tentativeG = gScore[current] + cost;
      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + Math.hypot(goalCell.c - nc, goalCell.r - nr);
        if (!openSet.includes(nIdx)) openSet.push(nIdx);
      }
    }
  }

  if (!found) {
    return [safeGoal];
  }

  const rawPts: Vec2[] = [];
  let cur = goalIdx;
  while (cur !== -1 && cur !== startIdx) {
    rawPts.push(cellToWorld(cur % GRID_COLS, Math.floor(cur / GRID_COLS)));
    cur = cameFrom[cur];
  }
  rawPts.reverse();
  if (rawPts.length > 0) {
    rawPts[rawPts.length - 1] = safeGoal;
  }

  // ลบจุดซ้ำซ้อนด้วย Line-of-Sight ให้เดินโค้งเนียนไม่หักมุมเป็นขั้นบันได
  const smoothed: Vec2[] = [];
  let anchorX = startX;
  let anchorZ = startZ;
  let i = 0;
  while (i < rawPts.length) {
    let furthest = i;
    for (let j = rawPts.length - 1; j > i; j--) {
      if (hasLineOfSight(anchorX, anchorZ, rawPts[j].x, rawPts[j].z, radius, breakerFlipped)) {
        furthest = j;
        break;
      }
    }
    smoothed.push(rawPts[furthest]);
    anchorX = rawPts[furthest].x;
    anchorZ = rawPts[furthest].z;
    i = furthest + 1;
  }

  return smoothed;
}
