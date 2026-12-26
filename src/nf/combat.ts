// ระบบต่อสู้ Phase 2: ครบ 4 อาวุธ × 4 สกิล, รอยเสียง [Q] แบบแชร์ปาร์ตี้ Single-Trigger Lock, และ Local Hitstop 0.05 วิ

import { getItemDef, getWeaponKindFromItem } from './data/items';
import { isInSafeZone } from './data/mapData';
import { skillCooldown } from './training';
import {
  COMBO_RESET_WINDOW_SEC,
  DASH_DISTANCE_M,
  DASH_DURATION_SEC,
  DASH_IFRAME_SEC,
  DASH_STAMINA_COST,
  LOCAL_HEAVY_HITSTOP_SEC,
  PLAYER_BASE_MAX_HP,
  PLAYER_BASE_MAX_STAMINA,
  PLAYER_STAMINA_REGEN_DELAY,
  PLAYER_STAMINA_REGEN_PER_SEC,
  SOUND_TRACE_ARM_WARNING_SEC,
  SOUND_TRACE_REPLAY_RATIO,
  getTraceDuration,
  getWeaponKit
} from './data/weapons';
import { moveWithCollision, raycastObstaclesDistance, resolveCircleObstacles } from './nav';
import { awardExp, handleEnemyDefeated, markDummyTracePracticed, respawnPlayerAtCourtyard } from './progression';
import type { AttackSpec, EnemyState, PlayerState, SoundTraceState, WorldState } from './types';

export interface DerivedStats {
  maxHp: number;
  maxStamina: number;
  atkBonus: number;
  defense: number;
  moveSpeed: number;
  staminaRegen: number;
}

export function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function getDerivedStats(p: PlayerState): DerivedStats {
  const {mask,forge} = p.training.paths[p.weaponKind];
  let eqAtk = forge + ((mask & 1) ? 2 : 0) + ((mask & 2) ? 4 : 0);
  let eqDef = p.training.armor + ((mask & 4) ? 3 : 0);
  let eqHp = 0;
  let eqSpd = 0;
  let eqRegen = 0;

  const slotIds = [p.equipment.weapon, p.equipment.top, p.equipment.bottom, p.equipment.shoes, p.equipment.back];
  for (const id of slotIds) {
    if (!id) continue;
    const def = getItemDef(id);
    if (!def?.stats) continue;
    eqAtk += def.stats.atk ?? 0;
    eqDef += def.stats.def ?? 0;
    eqHp += def.stats.maxHp ?? 0;
    eqSpd += def.stats.moveSpeed ?? 0;
    eqRegen += def.stats.staminaRegen ?? 0;
  }

  return {
    maxHp: PLAYER_BASE_MAX_HP + p.stats.endurance * 14 + eqHp,
    maxStamina: PLAYER_BASE_MAX_STAMINA,
    atkBonus: p.stats.power * 2 + eqAtk,
    defense: Math.floor(p.stats.endurance * 0.7) + eqDef,
    moveSpeed: 5.0 + Math.min(15,p.stats.agility) * 0.2 + eqSpd,
    staminaRegen: PLAYER_STAMINA_REGEN_PER_SEC + p.stats.agility * 0.8 + eqRegen
  };
}

export function syncPlayerDerivedCaps(p: PlayerState): void {
  p.weaponKind = getWeaponKindFromItem(p.equipment.weapon);
  const prevMax = p.maxHp;
  const d = getDerivedStats(p);
  p.maxHp = d.maxHp;
  p.maxStamina = d.maxStamina;
  if (p.maxHp > prevMax) {
    p.hp = Math.min(p.maxHp, p.hp + (p.maxHp - prevMax));
  } else {
    p.hp = Math.min(p.maxHp, p.hp);
  }
  p.stamina = Math.min(p.maxStamina, p.stamina);
}

export function isCircleInFan(
  tx: number,
  tz: number,
  tr: number,
  ox: number,
  oz: number,
  angle: number,
  reach: number,
  arcDeg: number
): boolean {
  const dx = tx - ox;
  const dz = tz - oz;
  const dist = Math.hypot(dx, dz);
  if (dist > reach + tr) return false;
  if (dist <= tr + 0.15) return true;

  const toTarget = Math.atan2(dz, dx);
  const diff = Math.abs(normalizeAngle(toTarget - angle));
  const halfArc = ((arcDeg * Math.PI) / 180) * 0.5;
  const angularSlack = Math.atan2(tr, Math.max(dist, 0.25));
  return diff <= halfArc + angularSlack;
}

export function isCircleInRect(
  tx: number,
  tz: number,
  tr: number,
  ox: number,
  oz: number,
  angle: number,
  length: number,
  width: number
): boolean {
  const dx = tx - ox;
  const dz = tz - oz;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const fwd = dx * cos + dz * sin;
  const side = -dx * sin + dz * cos;
  return fwd >= -tr && fwd <= length + tr && Math.abs(side) <= width * 0.5 + tr;
}

function distPointToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

export function spendStamina(p: PlayerState, cost: number): boolean {
  if (cost <= 0) return true;
  if (p.stamina < cost) return false;
  p.stamina = Math.max(0, p.stamina - cost);
  p.staminaDelay = PLAYER_STAMINA_REGEN_DELAY;
  return true;
}

export function syncPrimarySoundTraceRef(state: WorldState): void {
  state.soundTrace = state.soundTraces.find((t) => t.ownerId === state.player.id && !t.consumed) ?? null;
}

function beginAttack(state: WorldState, p: PlayerState, kind: 'basic' | 'skill', spec: AttackSpec, angle: number): boolean {
  // A skill can replace a basic swing in any phase. Validate before replacing it.
  if (p.dashTimer > 0 || (p.attack && !(kind === 'skill' && p.attack.kind === 'basic'))) return false;
  if (!spendStamina(p, spec.staminaCost)) return false;

  const derived = getDerivedStats(p);
  p.bufferedStrike = undefined;
  p.facingAngle = angle;
  p.path = [];
  p.vx = 0;
  p.vz = 0;

  // คำนวณระยะจริงกรณีกระสุนหยุดที่กำแพง (เครื่องยิงหมุดแม่เหล็ก)
  let effectiveReach = spec.reach;
  if (spec.stopsAtWall && spec.shape === 'rect') {
    effectiveReach = raycastObstaclesDistance(
      p.x,
      p.z,
      angle,
      spec.reach,
      state.flags.breakerFlipped,
      state.tideHigh
    );
  }

  // คำนวณจุดศูนย์กลางวงกรณีส้อมเสียงยาวตีจังหวะ 3 ใต้เป้าหมายระยะ <= 9m
  let targetX = p.x;
  let targetZ = p.z;
  if (spec.targetCentered) {
    const maxRange = spec.width > 0 ? spec.width : 9.0;
    const locked = p.targetEnemyId
      ? state.enemies.find((e) => e.id === p.targetEnemyId && e.aiPhase !== 'dead')
      : null;
    if (locked && Math.hypot(locked.x - p.x, locked.z - p.z) <= maxRange) {
      targetX = locked.x;
      targetZ = locked.z;
    } else {
      targetX = p.x + Math.cos(angle) * Math.min(5.5, maxRange);
      targetZ = p.z + Math.sin(angle) * Math.min(5.5, maxRange);
    }
  }

  p.attack = {
    kind,
    spec,
    specId: spec.id,
    phase: 'windup',
    elapsed: 0,
    windup: spec.windup,
    active: spec.active,
    recovery: spec.recovery,
    angle,
    originX: p.x,
    originZ: p.z,
    targetX,
    targetZ,
    reach: effectiveReach,
    arcDeg: spec.arcDeg,
    width: spec.width,
    damage: spec.damage > 0 ? spec.damage + derived.atkBonus : 0,
    pushBack: spec.pushBack,
    heavy: spec.heavy,
    createsTrace: spec.createsTrace,
    interrupts: spec.interrupts,
    lungeSpeed: spec.lungeDist / Math.max(0.05, spec.windup + spec.active),
    animKey: spec.animKey,
    hitIds: [],
    secondPulseDone: false,
    hitLanded: false,
    specialApplied: false
  };

  // ตั้งหน้าต่างรับแล้วคืน (Parry 0.6 วิ) ทันทีเมื่อกด
  if (spec.parryDuration) {
    p.parryTimer = spec.parryDuration;
  }
  return true;
}

function nextComboStep(actor: PlayerState): 1 | 2 | 3 {
  return actor.comboResetTimer > 0 && actor.comboStep > 0 && actor.comboStep < 3
    ? ((actor.comboStep + 1) as 2 | 3)
    : 1;
}

export function inBasicAttackRange(actor: PlayerState, target: EnemyState): boolean {
  const kit = getWeaponKit(actor.weaponKind, actor.sweepMod);
  const spec = kit.combo[nextComboStep(actor) - 1];
  const reach = spec.targetCentered ? spec.width : spec.reach + target.radius;
  return Math.hypot(target.x - actor.x, target.z - actor.z) <= reach;
}

export function tryBasicAttack(state: WorldState, aimAngle?: number, actor: PlayerState = state.player): boolean {
  if (actor.attack || actor.dashTimer > 0) return false;
  const kit = getWeaponKit(actor.weaponKind, actor.sweepMod);
  const nextStep = nextComboStep(actor);
  const spec = kit.combo[nextStep - 1];
  const angle = aimAngle ?? actor.facingAngle;

  if (!beginAttack(state, actor, 'basic', spec, angle)) return false;
  actor.comboStep = nextStep;
  actor.comboResetTimer = COMBO_RESET_WINDOW_SEC;
  return true;
}

export function tryUseSkill(
  state: WorldState,
  slot: 1 | 2 | 3 | 4,
  aimAngle?: number,
  actor: PlayerState = state.player
): boolean {
  const kit = getWeaponKit(actor.weaponKind, actor.sweepMod);
  const spec = kit.skills[slot - 1];
  const cd = slot === 1 ? actor.skill1Cd : slot === 2 ? actor.skill2Cd : slot === 3 ? actor.skill3Cd : actor.skill4Cd;
  if (cd > 0) return false;

  const angle = aimAngle ?? actor.facingAngle;
  if (!beginAttack(state, actor, 'skill', spec, angle)) return false;

  const cooldown = skillCooldown(actor,spec.cooldown);
  if (slot === 1) actor.skill1Cd = cooldown;
  else if (slot === 2) actor.skill2Cd = cooldown;
  else if (slot === 3) actor.skill3Cd = cooldown;
  else actor.skill4Cd = cooldown;

  actor.comboStep = 0;
  actor.comboResetTimer = 0;
  return true;
}

export function tryDash(
  state: WorldState,
  dirX?: number,
  dirZ?: number,
  actor: PlayerState = state.player
): boolean {
  if (actor.dashTimer > 0) return false;
  if (actor.attack && actor.attack.phase !== 'recovery') return false;
  if (!spendStamina(actor, DASH_STAMINA_COST)) return false;

  let dx = dirX ?? 0;
  let dz = dirZ ?? 0;
  const mag = Math.hypot(dx, dz);
  if (mag > 0.05) {
    dx /= mag;
    dz /= mag;
  } else {
    dx = Math.cos(actor.facingAngle);
    dz = Math.sin(actor.facingAngle);
  }

  actor.bufferedStrike = undefined;
  actor.attack = null;
  actor.path = [];
  actor.autoAttackTarget = false;
  actor.facingAngle = Math.atan2(dz, dx);
  actor.dashDirX = dx;
  actor.dashDirZ = dz;
  actor.dashDuration = DASH_DURATION_SEC;
  actor.dashTimer = DASH_DURATION_SEC;
  actor.dashIframeTimer = DASH_IFRAME_SEC;
  actor.dashSpeed = DASH_DISTANCE_M / DASH_DURATION_SEC;

  state.events.push({ type: 'dash', actorId: actor.id, x: actor.x, z: actor.z, angle: actor.facingAngle });
  return true;
}

// กด Q เล่นรอยเสียงซ้ำ: รองรับทั้งรอยของตัวเอง และรอยของเพื่อนที่เปิดอนุญาตในระยะ <= 22m (เกิดผลเพียงครั้งเดียวแม้กดพร้อมกัน 2 คน!)
export function tryTriggerSoundTrace(state: WorldState, actor: PlayerState = state.player): boolean {
  // 1. เช็กรอยของตัวเองก่อน
  let trace = state.soundTraces.find((t) => t.ownerId === actor.id && !t.armed && !t.consumed && t.remaining > 0);
  // 2. ถ้าไม่มีของตัวเอง ให้เช็กรอยของเพื่อนที่เปิดอนุญาต (sharedWithParty === true) ในระยะ <= 22m
  if (!trace) {
    trace = state.soundTraces.find(
      (t) =>
        t.sharedWithParty &&
        !t.armed &&
        !t.consumed &&
        t.remaining > 0 &&
        Math.hypot(t.x - actor.x, t.z - actor.z) <= 22.0
    );
  }
  if (!trace) return false;

  // ล็อกแบบ Atomic ทันที -> ถ้าเพื่อนอีกคนกด Q ในเสี้ยววินาทีเดียวกันจะไม่ได้ผลซ้ำ!
  trace.armed = true;
  trace.armedByPlayerId = actor.id;
  trace.armTimer = SOUND_TRACE_ARM_WARNING_SEC;
  state.events.push({ type: 'traceArmed', actorId: actor.id, traceId: trace.id, x: trace.x, z: trace.z });
  syncPrimarySoundTraceRef(state);
  return true;
}

function applyDamageToEnemy(
  state: WorldState,
  attacker: PlayerState,
  enemy: EnemyState,
  rawDamage: number,
  originX: number,
  originZ: number,
  opts: {
    pushBack: number;
    pullInward?: number;
    heavy: boolean;
    interrupts: boolean;
    isTraceReplay: boolean;
    isReflect?: boolean;
    slowRatio?: number;
    slowDuration?: number;
    weakenRatio?: number;
    weakenDuration?: number;
  }
): boolean {
  if (enemy.aiPhase === 'dead' || rawDamage <= 0) return false;

  let dmg = rawDamage;
  let blockedFront = false;

  if (enemy.frontalBlockRatio > 0 && enemy.aiPhase !== 'stagger') {
    const toOriginX = originX - enemy.x;
    const toOriginZ = originZ - enemy.z;
    const len = Math.hypot(toOriginX, toOriginZ);
    if (len > 0.05) {
      const dot = (Math.cos(enemy.facingAngle) * toOriginX + Math.sin(enemy.facingAngle) * toOriginZ) / len;
      if (dot > 0.28) {
        dmg = Math.max(1, Math.round(dmg * (1 - enemy.frontalBlockRatio)));
        blockedFront = true;
      }
    }
  }

  dmg = Math.max(1, dmg - enemy.armor);

  if (enemy.shieldBuff > 0) {
    const absorbed = Math.min(enemy.shieldBuff, dmg);
    enemy.shieldBuff -= absorbed;
    dmg -= absorbed;
  }

  if (enemy.archetype === 'dummy') {
    enemy.hitFlashTimer = 0.14;
    state.events.push({
      type: 'hit',
      actorId: attacker.id,
      x: enemy.x,
      z: enemy.z,
      damage: Math.max(1, dmg),
      material: enemy.material,
      heavy: opts.heavy,
      blockedFront: false,
      isTraceReplay: opts.isTraceReplay,
      targetId: enemy.id
    });
    if (opts.isTraceReplay) {
      markDummyTracePracticed(state);
    }
    return true;
  }

  enemy.hp = Math.max(0, enemy.hp - dmg);
  enemy.hitFlashTimer = 0.14;
  attacker.contribution.damage += dmg;

  // ดีบัฟชะลอ/ลดพลังโจมตี (ไม่ติดสถานะซ้ำเมื่อเล่นจากรอยเสียง Q ตามสเปก!)
  if (!opts.isTraceReplay) {
    if (opts.slowRatio && opts.slowDuration) {
      enemy.slowRatio = Math.max(enemy.slowRatio, opts.slowRatio);
      enemy.slowTimer = Math.max(enemy.slowTimer, opts.slowDuration);
    }
    if (opts.weakenRatio && opts.weakenDuration) {
      enemy.weakenRatio = Math.max(enemy.weakenRatio, opts.weakenRatio);
      enemy.weakenTimer = Math.max(enemy.weakenTimer, opts.weakenDuration);
    }
  }

  if (opts.interrupts && !opts.isTraceReplay && enemy.archetype !== 'boss_stationmaster' && enemy.archetype !== 'pier_crane_boss' && !enemy.isDestructibleProp) {
    if (enemy.aiPhase === 'windup' || enemy.aiPhase === 'attack') {
      enemy.aiPhase = 'stagger';
      enemy.staggerTimer = 0.9;
      enemy.aiTimer = 0.9;
      enemy.currentTelegraphId = null;
      state.telegraphs = state.telegraphs.filter((t) => t.sourceEnemyId !== enemy.id);
      state.events.push({ type: 'interrupt', x: enemy.x, z: enemy.z, targetId: enemy.id });
    }
  }

  // ผลักออก หรือ ดึงเข้าศูนย์กลาง (กระบองสกิล 4 ปิดวง)
  const canDisplace = !enemy.isDestructibleProp && enemy.archetype !== 'boss_stationmaster' && enemy.archetype !== 'pier_crane_boss';
  if (canDisplace) {
    if (opts.pullInward && opts.pullInward > 0 && !opts.isTraceReplay) {
      const dx = originX - enemy.x;
      const dz = originZ - enemy.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.9) {
        const pull = Math.min(opts.pullInward, dist - 0.8);
        const pulled = moveWithCollision(
          enemy.x,
          enemy.z,
          (dx / dist) * pull,
          (dz / dist) * pull,
          enemy.radius,
          state.flags.breakerFlipped,
          state.tideHigh
        );
        enemy.x = pulled.x;
        enemy.z = pulled.z;
      }
    } else if (opts.pushBack > 0) {
      const dx = enemy.x - originX;
      const dz = enemy.z - originZ;
      const dist = Math.hypot(dx, dz) || 1;
      const pushed = moveWithCollision(
        enemy.x,
        enemy.z,
        (dx / dist) * opts.pushBack,
        (dz / dist) * opts.pushBack,
        enemy.radius,
        state.flags.breakerFlipped,
        state.tideHigh
      );
      enemy.x = pushed.x;
      enemy.z = pushed.z;
      if (!opts.isTraceReplay && opts.heavy && !blockedFront) {
        enemy.staggerTimer = Math.max(enemy.staggerTimer, 0.25);
      }
    }
  }

  state.events.push({
    type: 'hit',
    actorId: attacker.id,
    x: enemy.x,
    z: enemy.z,
    damage: dmg,
    material: blockedFront ? 'metal' : enemy.material,
    heavy: opts.heavy,
    blockedFront,
    isTraceReplay: opts.isTraceReplay,
    isReflect: opts.isReflect,
    targetId: enemy.id
  });

  if (enemy.hp <= 0) {
    handleEnemyDefeated(state, enemy);
  }
  return true;
}

function createOrReplaceTrace(state: WorldState, p: PlayerState, trace: SoundTraceState): void {
  // เจ้าของมีได้ 1 รอยที่ยังไม่ถูกจุด (ไม่ลบอันที่เพื่อนเพิ่งกดจุด Q กำลังนับถอยหลัง 0.4 วิ!)
  state.soundTraces = state.soundTraces.filter((t) => t.ownerId !== p.id || t.armed);
  state.soundTraces.push(trace);
  syncPrimarySoundTraceRef(state);
  state.events.push({ type: 'traceCreated', ownerId: p.id, traceId: trace.id, x: trace.x, z: trace.z, angle: trace.angle });
}

function executeNonDamageSpecials(state: WorldState, p: PlayerState, spec: AttackSpec, angle: number): void {
  // 1. เครื่องยิงหมุด สกิล 3 "สายสะดุด": ปักหมุด 2 จุดขวางทาง (ตรวจกำแพงและขอบน้ำไม่ให้หมุดทะลุสิ่งกีดขวาง)
  if (spec.spawnsTripwire) {
    const safeDist = raycastObstaclesDistance(p.x, p.z, angle, 4.2, state.flags.breakerFlipped, state.tideHigh);
    const cx = p.x + Math.cos(angle) * safeDist;
    const cz = p.z + Math.sin(angle) * safeDist;
    const px = -Math.sin(angle) * 2.2;
    const pz = Math.cos(angle) * 2.2;
    const pinA = resolveCircleObstacles(cx - px, cz - pz, 0.25, state.flags.breakerFlipped, state.tideHigh);
    const pinB = resolveCircleObstacles(cx + px, cz + pz, 0.25, state.flags.breakerFlipped, state.tideHigh);
    const wire = {
      id: `wire_${state.nextEntityId++}`,
      ownerId: p.id,
      ax: pinA.x,
      az: pinA.z,
      bx: pinB.x,
      bz: pinB.z,
      remaining: 6.0,
      maxDuration: 6.0
    };
    state.tripwires = state.tripwires.filter((w) => w.ownerId !== p.id);
    state.tripwires.push(wire);
    state.events.push({ type: 'tripwirePlaced', actorId: p.id, ax: wire.ax, az: wire.az, bx: wire.bx, bz: wire.bz });
  }

  // 2. เครื่องยิงหมุด สกิล 4 "ถอนหมุด": ดึงหมุดสายสะดุดกลับมาทำดาเมจตามแนวกลับ (จำกัดระยะ spec.reach และหยุดที่กำแพง!)
  if (spec.recallsSpikes) {
    const myWire = state.tripwires.find((w) => w.ownerId === p.id);
    const rawFromX = myWire ? (myWire.ax + myWire.bx) * 0.5 : p.x + Math.cos(angle) * 8.5;
    const rawFromZ = myWire ? (myWire.az + myWire.bz) * 0.5 : p.z + Math.sin(angle) * 8.5;
    if (myWire) {
      state.tripwires = state.tripwires.filter((w) => w.id !== myWire.id);
    }
    const rawDist = Math.hypot(p.x - rawFromX, p.z - rawFromZ);
    const clampedDist = Math.min(spec.reach, rawDist);
    const fromAngle = Math.atan2(rawFromZ - p.z, rawFromX - p.x);
    const fromX = rawDist > spec.reach ? p.x + Math.cos(fromAngle) * clampedDist : rawFromX;
    const fromZ = rawDist > spec.reach ? p.z + Math.sin(fromAngle) * clampedDist : rawFromZ;
    const returnAngle = Math.atan2(p.z - fromZ, p.x - fromX);
    const effectiveReturnDist = raycastObstaclesDistance(
      fromX,
      fromZ,
      returnAngle,
      clampedDist,
      state.flags.breakerFlipped,
      state.tideHigh
    );
    const toX = fromX + Math.cos(returnAngle) * effectiveReturnDist;
    const toZ = fromZ + Math.sin(returnAngle) * effectiveReturnDist;
    const derived = getDerivedStats(p);
    for (const enemy of state.enemies) {
      if (enemy.aiPhase === 'dead') continue;
      if (isCircleInRect(enemy.x, enemy.z, enemy.radius, fromX, fromZ, returnAngle, effectiveReturnDist, 2.0)) {
        applyDamageToEnemy(state, p, enemy, spec.damage + derived.atkBonus, fromX, fromZ, {
          pushBack: 0.35,
          heavy: true,
          interrupts: false,
          isTraceReplay: false
        });
      }
    }
    state.events.push({ type: 'spikesRecalled', actorId: p.id, fromX, fromZ, toX, toZ });
  }

  // 3. โล่ล้อเหล็ก สกิล 2 "ตั้งแนว"
  if (spec.guardDuration) {
    p.guardTimer = spec.guardDuration;
    p.guardBlockRatio = spec.guardBlockRatio ?? 0.75;
    p.guardReflect = spec.guardReflect ?? 12;
  }

  const inCombatZone = !isInSafeZone(p.x, p.z);

  // 4. โล่ล้อเหล็ก สกิล 3 "เรียกสายตา"
  if (spec.tauntRadius && spec.tauntDuration) {
    let taunted = 0;
    for (const enemy of state.enemies) {
      if (enemy.aiPhase === 'dead' || enemy.archetype === 'dummy' || enemy.isDestructibleProp) continue;
      if (Math.hypot(enemy.x - p.x, enemy.z - p.z) <= spec.tauntRadius) {
        enemy.tauntTargetId = p.id;
        enemy.tauntTimer = spec.tauntDuration;
        taunted++;
      }
    }
    if (spec.selfShield) {
      p.shieldHp = Math.max(p.shieldHp, spec.selfShield);
      p.shieldTimer = Math.max(p.shieldTimer, 5.0);
      if (inCombatZone) p.contribution.blocked += spec.selfShield + taunted * 10;
    }
    state.events.push({ type: 'tauntPulse', actorId: p.id, x: p.x, z: p.z, radius: spec.tauntRadius });
  }

  // 5. โล่ล้อเหล็ก สกิล 4 "ป้อมเคลื่อนที่"
  if (spec.bastionDuration) {
    p.bastionTimer = spec.bastionDuration;
    if (inCombatZone) p.contribution.blocked += 25;
  }

  // 6. ส้อมเสียงยาว สกิล 1 "ปรับคลื่น" — ฟื้นพลังตัวเองและเพื่อนร่วมทีม!
  if (spec.healPartyAmount) {
    let totalHealed = 0;
    for (const ally of state.players) {
      if (Math.hypot(ally.x - p.x, ally.z - p.z) <= spec.reach) {
        const before = ally.hp;
        ally.hp = Math.min(ally.maxHp, ally.hp + spec.healPartyAmount);
        totalHealed += Math.max(10, ally.hp - before); // นับคะแนนช่วยเหลือแม้เพื่อนเลือดใกล้เต็ม
      }
    }
    if (inCombatZone) p.contribution.healing += totalHealed;
    state.events.push({ type: 'partyHeal', actorId: p.id, x: p.x, z: p.z, amount: spec.healPartyAmount, radius: spec.reach });
  }

  // 7. ส้อมเสียงยาว สกิล 2 "ตัดสัญญาณ" — ล้างชะงัก + ฟื้นกำลังและเกราะคลื่นบางๆ ให้เพื่อนในวง
  if (spec.cleanseRadius) {
    for (const ally of state.players) {
      if (Math.hypot(ally.x - p.x, ally.z - p.z) <= spec.cleanseRadius) {
        ally.staggerTimer = 0;
        ally.stamina = Math.min(ally.maxStamina, ally.stamina + 12);
        ally.shieldHp = Math.max(ally.shieldHp, 10);
        ally.shieldTimer = Math.max(ally.shieldTimer, 2.5);
        if (inCombatZone) p.contribution.healing += 14;
      }
    }
  }

  // 8. ส้อมเสียงยาว สกิล 4 "ประสาน" / โล่ป้อม — แจกโล่คลื่นให้ทุกคนในวง!
  if (spec.partyShieldAmount && spec.partyShieldDuration) {
    for (const ally of state.players) {
      if (Math.hypot(ally.x - p.x, ally.z - p.z) <= spec.reach) {
        ally.shieldHp = Math.max(ally.shieldHp, spec.partyShieldAmount);
        ally.shieldTimer = Math.max(ally.shieldTimer, spec.partyShieldDuration);
        if (inCombatZone) p.contribution.healing += spec.partyShieldAmount;
      }
    }
    state.events.push({
      type: 'partyShield',
      actorId: p.id,
      x: p.x,
      z: p.z,
      amount: spec.partyShieldAmount,
      radius: spec.reach
    });
  }
}

export function stepPlayerCombat(state: WorldState, p: PlayerState, dt: number): void {
  if (p.skill1Cd > 0) p.skill1Cd = Math.max(0, p.skill1Cd - dt);
  if (p.skill2Cd > 0) p.skill2Cd = Math.max(0, p.skill2Cd - dt);
  if (p.skill3Cd > 0) p.skill3Cd = Math.max(0, p.skill3Cd - dt);
  if (p.skill4Cd > 0) p.skill4Cd = Math.max(0, p.skill4Cd - dt);

  if (p.parryTimer > 0) p.parryTimer = Math.max(0, p.parryTimer - dt);
  if (p.guardTimer > 0) p.guardTimer = Math.max(0, p.guardTimer - dt);
  if (p.bastionTimer > 0) p.bastionTimer = Math.max(0, p.bastionTimer - dt);
  if (p.shieldTimer > 0) {
    p.shieldTimer = Math.max(0, p.shieldTimer - dt);
    if (p.shieldTimer === 0) p.shieldHp = 0;
  }

  if (p.comboResetTimer > 0) {
    p.comboResetTimer = Math.max(0, p.comboResetTimer - dt);
    if (p.comboResetTimer === 0 && !p.attack) p.comboStep = 0;
  }
  if (p.hurtFlashTimer > 0) p.hurtFlashTimer = Math.max(0, p.hurtFlashTimer - dt);
  if (p.staggerTimer > 0) p.staggerTimer = Math.max(0, p.staggerTimer - dt);

  if (p.staminaDelay > 0) {
    p.staminaDelay = Math.max(0, p.staminaDelay - dt);
  } else if (p.attack?.kind !== 'skill' && p.dashTimer <= 0) {
    const derived = getDerivedStats(p);
    p.stamina = Math.min(p.maxStamina, p.stamina + derived.staminaRegen * dt);
  }

  if (p.localHitstopTimer > 0) {
    p.localHitstopTimer = Math.max(0, p.localHitstopTimer - dt);
    return;
  }

  if (p.dashTimer > 0) {
    const stepDt = Math.min(dt, p.dashTimer);
    const moved = moveWithCollision(
      p.x,
      p.z,
      p.dashDirX * p.dashSpeed * stepDt,
      p.dashDirZ * p.dashSpeed * stepDt,
      p.radius,
      state.flags.breakerFlipped,
      state.tideHigh
    );
    p.vx = (moved.x - p.x) / Math.max(0.0001, stepDt);
    p.vz = (moved.z - p.z) / Math.max(0.0001, stepDt);
    p.x = moved.x;
    p.z = moved.z;
    p.dashTimer = Math.max(0, p.dashTimer - dt);
    if (p.dashIframeTimer > 0) p.dashIframeTimer = Math.max(0, p.dashIframeTimer - dt);
    return;
  }
  p.dashIframeTimer = 0;

  const atk = p.attack;
  if (!atk) return;

  atk.elapsed += dt;

  if (atk.phase === 'windup' || atk.phase === 'active') {
    const stepDist = atk.lungeSpeed * dt;
    if (stepDist > 0.0001) {
      const moved = moveWithCollision(
        p.x,
        p.z,
        Math.cos(atk.angle) * stepDist,
        Math.sin(atk.angle) * stepDist,
        p.radius,
        state.flags.breakerFlipped,
        state.tideHigh
      );
      p.vx = (moved.x - p.x) / Math.max(0.0001, dt);
      p.vz = (moved.z - p.z) / Math.max(0.0001, dt);
      p.x = moved.x;
      p.z = moved.z;
    }
  } else {
    p.vx = 0;
    p.vz = 0;
  }

  if (atk.phase === 'windup') {
    if (atk.elapsed >= atk.windup) {
      atk.phase = 'active';
      atk.elapsed -= atk.windup;
      atk.originX = p.x;
      atk.originZ = p.z;
      if (atk.spec.stopsAtWall && atk.spec.shape === 'rect') {
        atk.reach = raycastObstaclesDistance(
          p.x,
          p.z,
          atk.angle,
          atk.spec.reach,
          state.flags.breakerFlipped,
          state.tideHigh
        );
      }
      if (!atk.spec.recallsSpikes && !atk.spec.spawnsTripwire) {
        state.events.push({
          type: 'attackStart',
          actorId: p.id,
          weaponKind: atk.spec.weaponKind,
          animKey: atk.animKey,
          shape: atk.spec.shape,
          reach: atk.reach,
          arcDeg: atk.arcDeg,
          width: atk.width,
          heavy: atk.heavy,
          x: p.x,
          z: p.z,
          targetX: atk.targetX,
          targetZ: atk.targetZ,
          angle: atk.angle,
          isAlly: p.id !== state.player.id
        });
      }
    }
  }

  if (atk.phase === 'active') {
    // ทำงานของสกิลเสริม (Heal / Shield / Taunt / Tripwire / Recall / Guard) หนึ่งครั้งตอนเข้า Active
    if (!atk.specialApplied) {
      atk.specialApplied = true;
      executeNonDamageSpecials(state, p, atk.spec, atk.angle);
    }

    // กรณีสกิล "ปิดวง" (doubleHit): รีเซ็ต hitIds ที่ครึ่งช่วง Active เพื่อกวาดรอบสอง + ดึงศัตรูเข้ากลาง!
    const isSecondSweep = Boolean(atk.spec.doubleHit && atk.elapsed >= atk.active * 0.5);
    if (isSecondSweep && !atk.secondPulseDone) {
      atk.secondPulseDone = true;
      atk.hitIds = [];
    }

    // ตรวจการโดนศัตรู (ข้ามถ้าสกิลนี้เป็นสกิลสายซัพพอร์ต/Recall ที่จัดการไปแล้ว)
    if (atk.damage > 0 && !atk.spec.recallsSpikes) {
      const candidates = state.enemies
        .filter((e) => e.aiPhase !== 'dead' && !atk.hitIds.includes(e.id))
        .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));

      const maxHits = atk.spec.maxTargets ?? 99;
      for (const enemy of candidates) {
        if (atk.hitIds.length >= maxHits) break;

        let inHitbox = false;
        const cx = atk.spec.targetCentered ? atk.targetX : p.x;
        const cz = atk.spec.targetCentered ? atk.targetZ : p.z;

        if (atk.spec.shape === 'fan') {
          inHitbox = isCircleInFan(enemy.x, enemy.z, enemy.radius, cx, cz, atk.angle, atk.reach, atk.arcDeg);
        } else if (atk.spec.shape === 'rect') {
          inHitbox = isCircleInRect(enemy.x, enemy.z, enemy.radius, cx, cz, atk.angle, atk.reach, atk.width);
          if (inHitbox && atk.spec.stopsAtWall) {
            const distToEnemy = Math.hypot(enemy.x - cx, enemy.z - cz);
            const losAngle = Math.atan2(enemy.z - cz, enemy.x - cx);
            const clearDist = raycastObstaclesDistance(cx, cz, losAngle, distToEnemy, state.flags.breakerFlipped, state.tideHigh);
            if (clearDist < distToEnemy - enemy.radius - 0.1) inHitbox = false;
          }
        } else {
          inHitbox = Math.hypot(enemy.x - cx, enemy.z - cz) <= atk.reach + enemy.radius;
        }
        if (!inHitbox) continue;

        atk.hitIds.push(enemy.id);
        const firstHit = !atk.hitLanded;
        atk.hitLanded = true;

        applyDamageToEnemy(state, p, enemy, atk.damage, cx, cz, {
          pushBack: atk.pushBack,
          pullInward: isSecondSweep ? atk.spec.pullInward : 0,
          heavy: atk.heavy,
          interrupts: atk.interrupts,
          isTraceReplay: false,
          slowRatio: atk.spec.slowRatio,
          slowDuration: atk.spec.slowDuration,
          weakenRatio: atk.spec.weakenRatio,
          weakenDuration: atk.spec.weakenDuration
        });

        if (firstHit && atk.heavy) {
          p.localHitstopTimer = LOCAL_HEAVY_HITSTOP_SEC;
          if (state.screenShakeEnabled && p.id === state.player.id) {
            state.screenShake = Math.max(state.screenShake, 0.22);
          }
        }

        if (firstHit && atk.createsTrace) {
          const dur = getTraceDuration(p.sweepMod);
          const traceId = `trace_${state.nextEntityId++}`;
          createOrReplaceTrace(state, p, {
            id: traceId,
            ownerId: p.id,
            x: cx,
            z: cz,
            angle: atk.angle,
            shape: atk.spec.shape,
            reach: atk.reach,
            arcDeg: atk.arcDeg,
            width: atk.width,
            sourceDamage: atk.damage,
            replayDamage: Math.round(atk.damage * SOUND_TRACE_REPLAY_RATIO),
            remaining: dur,
            maxDuration: dur,
            armed: false,
            armTimer: 0,
            consumed: false,
            sharedWithParty: p.shareTraceWithParty
          });
        }
      }
    }

    if (atk.elapsed >= atk.active) {
      if (!atk.hitLanded && atk.damage > 0 && !atk.spec.recallsSpikes) {
        state.events.push({ type: 'attackWhiff', actorId: p.id, x: p.x, z: p.z, angle: atk.angle });
      }
      atk.phase = 'recovery';
      atk.elapsed -= atk.active;
    }
  }

  if (atk.phase === 'recovery') {
    if (atk.elapsed >= atk.recovery) {
      p.attack = null;
    }
  }
}

export function stepTripwires(state: WorldState, dt: number): void {
  const active: typeof state.tripwires = [];
  for (const w of state.tripwires) {
    w.remaining -= dt;
    if (w.remaining <= 0) continue;

    // ศัตรูที่เดินผ่านสายสะดุดจะถูกชะลอความเร็ว -45%
    for (const enemy of state.enemies) {
      if (enemy.aiPhase === 'dead' || enemy.archetype === 'dummy' || enemy.isDestructibleProp) continue;
      const d = distPointToSegment(enemy.x, enemy.z, w.ax, w.az, w.bx, w.bz);
      if (d <= enemy.radius + 0.35) {
        enemy.slowRatio = Math.max(enemy.slowRatio, 0.45);
        enemy.slowTimer = Math.max(enemy.slowTimer, 1.2);
      }
    }
    active.push(w);
  }
  state.tripwires = active;
}

export function stepSoundTraces(state: WorldState, dt: number): void {
  const remaining: SoundTraceState[] = [];

  for (const trace of state.soundTraces) {
    if (trace.consumed) continue;

    if (trace.armed) {
      trace.armTimer -= dt;
      if (trace.armTimer <= 0) {
        trace.consumed = true;
        const owner = state.players.find((pl) => pl.id === trace.ownerId) ?? state.player;
        let hitCount = 0;

        for (const enemy of state.enemies) {
          if (enemy.aiPhase === 'dead') continue;
          let inHitbox = false;
          if (trace.shape === 'fan') {
            inHitbox = isCircleInFan(enemy.x, enemy.z, enemy.radius, trace.x, trace.z, trace.angle, trace.reach, trace.arcDeg);
          } else if (trace.shape === 'rect') {
            inHitbox = isCircleInRect(enemy.x, enemy.z, enemy.radius, trace.x, trace.z, trace.angle, trace.reach, trace.width);
          } else {
            inHitbox = Math.hypot(enemy.x - trace.x, enemy.z - trace.z) <= trace.reach + enemy.radius;
          }
          if (!inHitbox) continue;

          applyDamageToEnemy(state, owner, enemy, trace.replayDamage, trace.x, trace.z, {
            pushBack: 0.25,
            heavy: false,
            interrupts: false,
            isTraceReplay: true
          });
          hitCount++;
        }

        state.events.push({
          type: 'traceFired',
          traceId: trace.id,
          shape: trace.shape,
          x: trace.x,
          z: trace.z,
          angle: trace.angle,
          reach: trace.reach,
          arcDeg: trace.arcDeg,
          width: trace.width,
          hitCount
        });
        continue;
      }
      remaining.push(trace);
      continue;
    }

    trace.remaining -= dt;
    if (trace.remaining > 0) {
      remaining.push(trace);
    }
  }

  state.soundTraces = remaining;
  syncPrimarySoundTraceRef(state);
}

export function applyDamageToPlayer(
  state: WorldState,
  rawDamage: number,
  sourceX: number,
  sourceZ: number,
  target: PlayerState = state.player,
  sourceEnemy?: EnemyState
): void {
  if (target.dashIframeTimer > 0) return;

  // 1. รับแล้วคืน (กระบอง สกิล 3): ถ้ารับทันภายใน 0.6 วิ สวนกลับ + คืนกำลัง +30 และไม่เสียเลือด!
  if (target.parryTimer > 0) {
    target.parryTimer = 0;
    target.stamina = Math.min(target.maxStamina, target.stamina + 30);
    target.contribution.blocked += rawDamage;
    const derived = getDerivedStats(target);
    for (const en of state.enemies) {
      if (en.aiPhase === 'dead' || en.archetype === 'dummy' || en.isDestructibleProp) continue;
      if (Math.hypot(en.x - target.x, en.z - target.z) <= 3.0) {
        applyDamageToEnemy(state, target, en, 34 + derived.atkBonus, target.x, target.z, {
          pushBack: 0.9,
          heavy: true,
          interrupts: true,
          isTraceReplay: false
        });
      }
    }
    state.events.push({ type: 'parryCounter', actorId: target.id, x: target.x, z: target.z, restoredStamina: 30 });
    return;
  }

  let incoming = rawDamage;
  let blocked = false;

  // 2. โล่ตั้งแนว (Guard Stance) ลดดาเมจด้านหน้า 75% และสะท้อนกลับ (ด้านหลังไม่กัน!)
  if (target.guardTimer > 0) {
    const toSrcX = sourceX - target.x;
    const toSrcZ = sourceZ - target.z;
    const srcLen = Math.hypot(toSrcX, toSrcZ);
    const frontDot = srcLen > 0.05
      ? (Math.cos(target.facingAngle) * toSrcX + Math.sin(target.facingAngle) * toSrcZ) / srcLen
      : 1;
    if (frontDot >= 0.05) {
      const reduced = Math.round(incoming * target.guardBlockRatio);
      incoming = Math.max(1, incoming - reduced);
      target.contribution.blocked += reduced;
      blocked = true;
      if (sourceEnemy && sourceEnemy.aiPhase !== 'dead' && target.guardReflect > 0) {
        applyDamageToEnemy(state, target, sourceEnemy, target.guardReflect, target.x, target.z, {
          pushBack: 0.3,
          heavy: false,
          interrupts: false,
          isTraceReplay: false,
          isReflect: true
        });
      }
    }
  }

  // 3. ป้อมเคลื่อนที่ (Mobile Bastion): ลดดาเมจให้ตัวเองและเพื่อนที่เดินตามในรัศมี 3.4m อีก 50%!
  const protector = state.players.find(
    (pl) => pl.bastionTimer > 0 && Math.hypot(pl.x - target.x, pl.z - target.z) <= 3.4
  );
  if (protector) {
    const saved = Math.floor(incoming * 0.5);
    incoming = Math.max(1, incoming - saved);
    protector.contribution.blocked += saved;
    blocked = true;
  }

  const derived = getDerivedStats(target);
  let dmg = Math.max(1, incoming - derived.defense);

  // 4. ดูดซับด้วยโล่คลื่น (ส้อมเสียง / โล่ล้อเหล็ก)
  if (target.shieldHp > 0) {
    const absorbed = Math.min(target.shieldHp, dmg);
    target.shieldHp -= absorbed;
    dmg -= absorbed;
    target.contribution.blocked += absorbed;
    blocked = true;
  }

  target.hp = Math.max(0, target.hp - dmg);
  target.hurtFlashTimer = 0.22;
  if (!blocked && dmg >= 18) {
    target.staggerTimer = Math.max(target.staggerTimer, 0.25);
  }
  if (state.screenShakeEnabled && target.id === state.player.id) {
    state.screenShake = Math.max(state.screenShake, 0.28);
  }

  const dx = target.x - sourceX;
  const dz = target.z - sourceZ;
  const dist = Math.hypot(dx, dz) || 1;
  const pushed = moveWithCollision(
    target.x,
    target.z,
    (dx / dist) * 0.45,
    (dz / dist) * 0.45,
    target.radius,
    state.flags.breakerFlipped,
    state.tideHigh
  );
  target.x = pushed.x;
  target.z = pushed.z;

  state.events.push({ type: 'playerHurt', playerId: target.id, x: target.x, z: target.z, damage: dmg, blocked });

  if (target.hp <= 0) {
    respawnPlayerAtCourtyard(state, target);
  }
}

export { awardExp };
