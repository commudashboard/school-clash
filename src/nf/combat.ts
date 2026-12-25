// ระบบต่อสู้ระยะประชิด, จังหวะ Windup/Active/Recovery, รอยเสียง [Q] และ Hitstop เฉพาะผู้ตี (Multiplayer-safe)

import { getItemDef } from './data/items';
import {
  BATON_COMBO_SPECS,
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
  SKILL_1_INTERRUPT,
  SOUND_TRACE_ARM_WARNING_SEC,
  SOUND_TRACE_REPLAY_RATIO,
  getAlleySweepSpec,
  getTraceDuration
} from './data/weapons';
import { moveWithCollision } from './nav';
import { awardExp, handleEnemyDefeated, markDummyTracePracticed, respawnPlayerAtCourtyard } from './progression';
import type { AttackSpec, EnemyState, PlayerState, WorldState } from './types';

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
  let eqAtk = 0;
  let eqDef = 0;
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
    moveSpeed: 5.0 + p.stats.agility * 0.2 + eqSpd,
    staminaRegen: PLAYER_STAMINA_REGEN_PER_SEC + p.stats.agility * 0.8 + eqRegen
  };
}

export function syncPlayerDerivedCaps(p: PlayerState): void {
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

// ตรวจว่าวงกลมเป้าหมายอยู่ในรูปพัด (Fan/Cone) หรือไม่ — ใช้สูตรเดียวกับ VFX เป๊ะๆ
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

// ตรวจว่าวงกลมเป้าหมายอยู่ในสี่เหลี่ยมหมุน (เช่น แนวทางรถไฟของบอส) หรือไม่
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

export function spendStamina(p: PlayerState, cost: number): boolean {
  if (cost <= 0) return true;
  if (p.stamina < cost) return false;
  p.stamina = Math.max(0, p.stamina - cost);
  p.staminaDelay = PLAYER_STAMINA_REGEN_DELAY;
  return true;
}

function beginAttack(state: WorldState, spec: AttackSpec, angle: number): boolean {
  const p = state.player;
  if (p.attack || p.dashTimer > 0) return false;
  if (!spendStamina(p, spec.staminaCost)) return false;

  const derived = getDerivedStats(p);
  p.facingAngle = angle;
  p.path = [];

  p.attack = {
    specId: spec.id,
    phase: 'windup',
    elapsed: 0,
    windup: spec.windup,
    active: spec.active,
    recovery: spec.recovery,
    angle,
    reach: spec.reach,
    arcDeg: spec.arcDeg,
    width: spec.width,
    damage: spec.damage + derived.atkBonus,
    pushBack: spec.pushBack,
    heavy: spec.heavy,
    createsTrace: spec.createsTrace,
    interrupts: spec.interrupts,
    lungeSpeed: spec.lungeDist / Math.max(0.05, spec.windup + spec.active),
    animKey: spec.animKey,
    hitIds: [],
    hitLanded: false
  };

  state.events.push({
    type: 'attackStart',
    actorId: p.id,
    animKey: spec.animKey,
    heavy: spec.heavy,
    x: p.x,
    z: p.z,
    angle
  });
  return true;
}

export function tryBasicAttack(state: WorldState, aimAngle?: number): boolean {
  const p = state.player;
  if (p.attack || p.dashTimer > 0) return false;

  const nextStep: 1 | 2 | 3 = p.comboResetTimer > 0 && p.comboStep > 0 && p.comboStep < 3
    ? ((p.comboStep + 1) as 2 | 3)
    : 1;
  const spec = BATON_COMBO_SPECS[nextStep - 1];
  const angle = aimAngle ?? p.facingAngle;

  if (!beginAttack(state, spec, angle)) return false;
  p.comboStep = nextStep;
  p.comboResetTimer = COMBO_RESET_WINDOW_SEC;
  return true;
}

export function tryUseSkill(state: WorldState, slot: 1 | 2, aimAngle?: number): boolean {
  const p = state.player;
  if (p.attack || p.dashTimer > 0) return false;

  const angle = aimAngle ?? p.facingAngle;
  if (slot === 1) {
    if (p.skill1Cd > 0) return false;
    if (!beginAttack(state, SKILL_1_INTERRUPT, angle)) return false;
    p.skill1Cd = SKILL_1_INTERRUPT.cooldown;
    p.comboStep = 0;
    return true;
  }

  if (p.skill2Cd > 0) return false;
  const spec = getAlleySweepSpec(p.sweepMod);
  if (!beginAttack(state, spec, angle)) return false;
  p.skill2Cd = spec.cooldown;
  p.comboStep = 0;
  return true;
}

export function tryDash(state: WorldState, dirX?: number, dirZ?: number): boolean {
  const p = state.player;
  if (p.dashTimer > 0) return false;
  // อนุญาตให้ Dash ยกเลิกช่วง recovery หรือเดินปกติได้
  if (p.attack && p.attack.phase !== 'recovery') return false;
  if (!spendStamina(p, DASH_STAMINA_COST)) return false;

  let dx = dirX ?? 0;
  let dz = dirZ ?? 0;
  const mag = Math.hypot(dx, dz);
  if (mag > 0.05) {
    dx /= mag;
    dz /= mag;
  } else {
    dx = Math.cos(p.facingAngle);
    dz = Math.sin(p.facingAngle);
  }

  p.attack = null;
  p.path = [];
  p.autoAttackTarget = false;
  p.facingAngle = Math.atan2(dz, dx);
  p.dashDirX = dx;
  p.dashDirZ = dz;
  p.dashDuration = DASH_DURATION_SEC;
  p.dashTimer = DASH_DURATION_SEC;
  p.dashIframeTimer = DASH_IFRAME_SEC;
  p.dashSpeed = DASH_DISTANCE_M / DASH_DURATION_SEC;

  state.events.push({ type: 'dash', x: p.x, z: p.z, angle: p.facingAngle });
  return true;
}

export function tryTriggerSoundTrace(state: WorldState): boolean {
  const trace = state.soundTrace;
  if (!trace || trace.armed || trace.consumed || trace.remaining <= 0) return false;
  trace.armed = true;
  trace.armTimer = SOUND_TRACE_ARM_WARNING_SEC;
  state.events.push({ type: 'traceArmed', traceId: trace.id, x: trace.x, z: trace.z });
  return true;
}

function applyDamageToEnemy(
  state: WorldState,
  enemy: EnemyState,
  rawDamage: number,
  originX: number,
  originZ: number,
  opts: { pushBack: number; heavy: boolean; interrupts: boolean; isTraceReplay: boolean }
): boolean {
  if (enemy.aiPhase === 'dead') return false;

  let dmg = rawDamage;
  let blockedFront = false;

  // เงาช่างเชื่อมกันด้านหน้าด้วยแผ่นเหล็ก (เปิดหลังเมื่อโดนล่อหรือโดนรอยเสียง Q จากอีกด้าน!)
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

  // หักเกราะพื้นฐาน
  dmg = Math.max(1, dmg - enemy.armor);

  // เกราะเสริมจากเงาคนประกาศดูดซับดาเมจก่อน
  if (enemy.shieldBuff > 0) {
    const absorbed = Math.min(enemy.shieldBuff, dmg);
    enemy.shieldBuff -= absorbed;
    dmg -= absorbed;
  }

  // หุ่นซ้อมไม่ตาย แต่แสดงตัวเลขและรับรอยเสียงได้เต็มรูปแบบ
  if (enemy.archetype === 'dummy') {
    enemy.hitFlashTimer = 0.14;
    state.events.push({
      type: 'hit',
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

  // ขัดท่าศัตรูทั่วไป (เช่น เงาคนประกาศส่งคลื่นเสริมเกราะ หรือช่างเชื่อมง้างตี) — รอยเสียงเล่นซ้ำไม่ติดสถานะซ้ำ
  if (opts.interrupts && !opts.isTraceReplay && enemy.archetype !== 'boss_stationmaster' && !enemy.isDestructibleProp) {
    if (enemy.aiPhase === 'windup' || enemy.aiPhase === 'attack') {
      enemy.aiPhase = 'stagger';
      enemy.staggerTimer = 0.9;
      enemy.aiTimer = 0.9;
      enemy.currentTelegraphId = null;
      state.telegraphs = state.telegraphs.filter((t) => t.sourceEnemyId !== enemy.id);
      state.events.push({ type: 'interrupt', x: enemy.x, z: enemy.z, targetId: enemy.id });
    }
  }

  // ผลักศัตรูตามทิศแรง (ไม่ผลักบอส/ลำโพง/หุ่นซ้อม)
  if (opts.pushBack > 0 && !enemy.isDestructibleProp && enemy.archetype !== 'boss_stationmaster') {
    const dx = enemy.x - originX;
    const dz = enemy.z - originZ;
    const dist = Math.hypot(dx, dz) || 1;
    const pushed = moveWithCollision(
      enemy.x,
      enemy.z,
      (dx / dist) * opts.pushBack,
      (dz / dist) * opts.pushBack,
      enemy.radius,
      state.flags.breakerFlipped
    );
    enemy.x = pushed.x;
    enemy.z = pushed.z;
    if (!opts.isTraceReplay && opts.heavy && !blockedFront) {
      enemy.staggerTimer = Math.max(enemy.staggerTimer, 0.25);
    }
  }

  state.events.push({
    type: 'hit',
    x: enemy.x,
    z: enemy.z,
    damage: dmg,
    material: blockedFront ? 'metal' : enemy.material,
    heavy: opts.heavy,
    blockedFront,
    isTraceReplay: opts.isTraceReplay,
    targetId: enemy.id
  });

  if (enemy.hp <= 0) {
    handleEnemyDefeated(state, enemy);
  }
  return true;
}

export function stepPlayerCombat(state: WorldState, dt: number): void {
  const p = state.player;

  // คูลดาวน์และรีเจนกำลังเดินตามเวลาโลกเสมอ
  if (p.skill1Cd > 0) p.skill1Cd = Math.max(0, p.skill1Cd - dt);
  if (p.skill2Cd > 0) p.skill2Cd = Math.max(0, p.skill2Cd - dt);
  if (p.comboResetTimer > 0) {
    p.comboResetTimer = Math.max(0, p.comboResetTimer - dt);
    if (p.comboResetTimer === 0 && !p.attack) p.comboStep = 0;
  }
  if (p.hurtFlashTimer > 0) p.hurtFlashTimer = Math.max(0, p.hurtFlashTimer - dt);
  if (p.staggerTimer > 0) p.staggerTimer = Math.max(0, p.staggerTimer - dt);

  if (p.staminaDelay > 0) {
    p.staminaDelay = Math.max(0, p.staminaDelay - dt);
  } else if (!p.attack && p.dashTimer <= 0) {
    const derived = getDerivedStats(p);
    p.stamina = Math.min(p.maxStamina, p.stamina + derived.staminaRegen * dt);
  }

  // Local Hitstop เฉพาะผู้โจมตี 0.05 วิ — โลกและศัตรูไม่หยุดเวลา!
  if (p.localHitstopTimer > 0) {
    p.localHitstopTimer = Math.max(0, p.localHitstopTimer - dt);
    return;
  }

  // พุ่งหลบ (Dash) ชนกำแพงไม่ทะลุ + อมตะ 0.15 วิแรก
  if (p.dashTimer > 0) {
    const stepDt = Math.min(dt, p.dashTimer);
    const moved = moveWithCollision(
      p.x,
      p.z,
      p.dashDirX * p.dashSpeed * stepDt,
      p.dashDirZ * p.dashSpeed * stepDt,
      p.radius,
      state.flags.breakerFlipped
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

  // อัปเดตช่วง Windup -> Active -> Recovery ของท่าโจมตีปัจจุบัน
  const atk = p.attack;
  if (!atk) return;

  atk.elapsed += dt;

  // ก้าวส่งน้ำหนักไปข้างหน้าช่วง windup/active
  if (atk.phase === 'windup' || atk.phase === 'active') {
    const stepDist = atk.lungeSpeed * dt;
    if (stepDist > 0.0001) {
      const moved = moveWithCollision(
        p.x,
        p.z,
        Math.cos(atk.angle) * stepDist,
        Math.sin(atk.angle) * stepDist,
        p.radius,
        state.flags.breakerFlipped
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
    }
  }

  if (atk.phase === 'active') {
    // ตรวจการโดนศัตรู (โดนได้ครั้งเดียวต่อตัวต่อ 1 การกวาด)
    for (const enemy of state.enemies) {
      if (enemy.aiPhase === 'dead') continue;
      if (atk.hitIds.includes(enemy.id)) continue;
      const inHitbox = isCircleInFan(
        enemy.x,
        enemy.z,
        enemy.radius,
        p.x,
        p.z,
        atk.angle,
        atk.reach,
        atk.arcDeg
      );
      if (!inHitbox) continue;

      atk.hitIds.push(enemy.id);
      const firstHit = !atk.hitLanded;
      atk.hitLanded = true;

      applyDamageToEnemy(state, enemy, atk.damage, p.x, p.z, {
        pushBack: atk.pushBack,
        heavy: atk.heavy,
        interrupts: atk.interrupts,
        isTraceReplay: false
      });

      if (firstHit && atk.heavy) {
        p.localHitstopTimer = LOCAL_HEAVY_HITSTOP_SEC;
        if (state.screenShakeEnabled) state.screenShake = Math.max(state.screenShake, 0.22);
      }

      if (firstHit && atk.createsTrace) {
        const dur = getTraceDuration(p.sweepMod);
        const traceId = `trace_${state.nextEntityId++}`;
        state.soundTrace = {
          id: traceId,
          ownerId: p.id,
          x: p.x,
          z: p.z,
          angle: atk.angle,
          shape: 'fan',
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
          sharedWithParty: false
        };
        state.events.push({ type: 'traceCreated', traceId, x: p.x, z: p.z, angle: atk.angle });
      }
    }

    if (atk.elapsed >= atk.active) {
      // ฟาดพลาด -> มีแค่เสียงแหวกอากาศ ห้ามมีสปาร์กหรือเลขดาเมจ
      if (!atk.hitLanded) {
        state.events.push({ type: 'attackWhiff', x: p.x, z: p.z, angle: atk.angle });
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

export function stepSoundTrace(state: WorldState, dt: number): void {
  const trace = state.soundTrace;
  if (!trace || trace.consumed) return;

  if (trace.armed) {
    trace.armTimer -= dt;
    if (trace.armTimer <= 0) {
      trace.consumed = true;
      let hitCount = 0;
      for (const enemy of state.enemies) {
        if (enemy.aiPhase === 'dead') continue;
        if (
          isCircleInFan(
            enemy.x,
            enemy.z,
            enemy.radius,
            trace.x,
            trace.z,
            trace.angle,
            trace.reach,
            trace.arcDeg
          )
        ) {
          applyDamageToEnemy(state, enemy, trace.replayDamage, trace.x, trace.z, {
            pushBack: 0.25,
            heavy: false,
            interrupts: false,
            isTraceReplay: true
          });
          hitCount++;
        }
      }
      state.events.push({
        type: 'traceFired',
        traceId: trace.id,
        x: trace.x,
        z: trace.z,
        angle: trace.angle,
        reach: trace.reach,
        arcDeg: trace.arcDeg,
        hitCount
      });
      state.soundTrace = null;
    }
    return;
  }

  trace.remaining -= dt;
  if (trace.remaining <= 0) {
    state.soundTrace = null;
  }
}

export function applyDamageToPlayer(state: WorldState, rawDamage: number, sourceX: number, sourceZ: number): void {
  const p = state.player;
  if (p.dashIframeTimer > 0) return;

  const derived = getDerivedStats(p);
  const dmg = Math.max(1, rawDamage - derived.defense);
  p.hp = Math.max(0, p.hp - dmg);
  p.hurtFlashTimer = 0.22;
  if (state.screenShakeEnabled) state.screenShake = Math.max(state.screenShake, 0.28);

  // เซเล็กน้อยตามทิศแรง
  const dx = p.x - sourceX;
  const dz = p.z - sourceZ;
  const dist = Math.hypot(dx, dz) || 1;
  const pushed = moveWithCollision(
    p.x,
    p.z,
    (dx / dist) * 0.45,
    (dz / dist) * 0.45,
    p.radius,
    state.flags.breakerFlipped
  );
  p.x = pushed.x;
  p.z = pushed.z;

  state.events.push({ type: 'playerHurt', x: p.x, z: p.z, damage: dmg });

  if (p.hp <= 0) {
    respawnPlayerAtCourtyard(state);
  }
}

// ใช้ awardExp ใน progression ได้เมื่อจำเป็น (export helper ไว้เผื่อใช้ร่วม)
export { awardExp };
