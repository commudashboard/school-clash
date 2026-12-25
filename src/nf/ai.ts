// AI ศัตรู 3 ชนิด (คนส่งของ / ช่างเชื่อม / คนประกาศ) + บอส 2 เฟส "นายสถานีเที่ยวสุดท้าย" + ลำโพงมุมสนาม
// คุมกติกา: ลาดตระเวน, ไล่ล่า, กลับจุดเมื่อหลุดระยะ, ห้ามเข้า Safe Zone, เกิดใหม่เฉพาะนอกสายตาและไม่ทับผู้เล่น

import { applyDamageToPlayer, isCircleInFan, isCircleInRect, normalizeAngle } from './combat';
import { ENEMY_TEMPLATES } from './data/enemies';
import { isInSafeZone } from './data/mapData';
import { moveWithCollision } from './nav';
import type { EnemyState, WorldState } from './types';

function turnToward(current: number, target: number, maxDelta: number): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxDelta) return target;
  return normalizeAngle(current + Math.sign(diff) * maxDelta);
}

function moveEnemySafe(enemy: EnemyState, dx: number, dz: number, breakerFlipped: boolean): void {
  const next = moveWithCollision(enemy.x, enemy.z, dx, dz, enemy.radius, breakerFlipped);
  // ศัตรูนอกเขตปลอดภัยห้ามเดินล้ำเข้าเขต Safe Zone (X <= 3.6) เด็ดขาด
  if (enemy.zone !== 'courtyard' && next.x < 4.55) {
    next.x = 4.55;
  }
  enemy.x = next.x;
  enemy.z = next.z;
}

function stepDangerTelegraphs(state: WorldState, dt: number): void {
  const p = state.player;
  const remaining: typeof state.telegraphs = [];

  for (const tg of state.telegraphs) {
    tg.elapsed += dt;
    if (tg.elapsed >= tg.duration && !tg.fired) {
      tg.fired = true;
      let hit = false;
      if (tg.shape === 'rect') {
        hit = isCircleInRect(p.x, p.z, p.radius, tg.x, tg.z, tg.angle, tg.length, tg.width);
        if (tg.sourceEnemyId === 'boss_stationmaster' || tg.isBossEcho) {
          state.events.push({
            type: 'bossRailBlast',
            x: tg.x,
            z: tg.z,
            angle: tg.angle,
            length: tg.length,
            width: tg.width,
            isEcho: Boolean(tg.isBossEcho)
          });
        }
      } else if (tg.shape === 'fan') {
        hit = isCircleInFan(p.x, p.z, p.radius, tg.x, tg.z, tg.angle, tg.radius, 120);
      } else {
        hit = Math.hypot(p.x - tg.x, p.z - tg.z) <= tg.radius + p.radius;
      }

      if (hit && !isInSafeZone(p.x, p.z)) {
        applyDamageToPlayer(state, tg.damage, tg.x, tg.z);
      }
      continue;
    }
    remaining.push(tg);
  }
  state.telegraphs = remaining;
}

function stepBossEchoes(state: WorldState, dt: number): void {
  const activeSpeakers = new Set(
    state.enemies
      .filter((e) => e.archetype === 'boss_speaker' && e.aiPhase !== 'dead')
      .map((e) => e.id)
  );

  const nextEchoes: typeof state.bossEchoes = [];
  for (const echo of state.bossEchoes) {
    // ถ้าลำโพงถูกผู้เล่นทำลายไปแล้ว ยกเลิกเสียงซ้ำของลำโพงนั้นทันที!
    if (!activeSpeakers.has(echo.speakerId)) continue;
    echo.delayTimer -= dt;
    if (echo.delayTimer <= 0) {
      state.telegraphs.push({
        id: `tg_${state.nextEntityId++}`,
        sourceEnemyId: echo.speakerId,
        shape: 'rect',
        x: echo.x,
        z: echo.z,
        angle: echo.angle,
        length: echo.length,
        width: echo.width,
        radius: 0,
        elapsed: 0,
        duration: 1.0,
        damage: echo.damage,
        isBossEcho: true
      });
      continue;
    }
    nextEchoes.push(echo);
  }
  state.bossEchoes = nextEchoes;
}

function stepSingleEnemy(state: WorldState, e: EnemyState, dt: number): void {
  const tpl = ENEMY_TEMPLATES[e.archetype];
  const p = state.player;

  if (e.hitFlashTimer > 0) e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
  if (e.shieldBuffTimer > 0) {
    e.shieldBuffTimer = Math.max(0, e.shieldBuffTimer - dt);
    if (e.shieldBuffTimer === 0) e.shieldBuff = 0;
  }
  if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);
  if (e.specialCooldown > 0) e.specialCooldown = Math.max(0, e.specialCooldown - dt);

  // หุ่นซ้อมและลำโพงอยู่นิ่ง
  if (e.archetype === 'dummy' || e.isDestructibleProp) {
    e.vx = 0;
    e.vz = 0;
    return;
  }

  // เกิดใหม่เฉพาะศัตรูทั่วไป + พ้นสายตาผู้เล่น (> 15m) + ไม่ทับตัวผู้เล่น
  if (e.aiPhase === 'dead') {
    e.vx = 0;
    e.vz = 0;
    if (tpl.respawnSec > 0) {
      e.respawnTimer -= dt;
      if (e.respawnTimer <= 0) {
        const distPlayerToSpawn = Math.hypot(p.x - e.spawnX, p.z - e.spawnZ);
        if (distPlayerToSpawn > 15.5) {
          e.hp = e.maxHp;
          e.x = e.spawnX;
          e.z = e.spawnZ;
          e.shieldBuff = 0;
          e.shieldBuffTimer = 0;
          e.aiPhase = 'patrol';
          e.aiTimer = 0;
          e.attackCooldown = 1.0;
        }
      }
    }
    return;
  }

  // ชะงักจากการโดนขัดจังหวะ
  if (e.staggerTimer > 0) {
    e.staggerTimer = Math.max(0, e.staggerTimer - dt);
    e.vx = 0;
    e.vz = 0;
    if (e.staggerTimer === 0 && e.aiPhase === 'stagger') {
      e.aiPhase = 'chase';
    }
    return;
  }

  const playerSafe = isInSafeZone(p.x, p.z);
  const distToPlayer = Math.hypot(p.x - e.x, p.z - e.z);
  const distFromSpawn = Math.hypot(e.x - e.spawnX, e.z - e.spawnZ);
  const angleToPlayer = Math.atan2(p.z - e.z, p.x - e.x);

  // ถ้าผู้เล่นหนีเข้า Safe Zone หรือศัตรูหลุดระยะ Leash -> กลับจุดเดิม
  if (
    e.aiPhase !== 'patrol' &&
    e.aiPhase !== 'return' &&
    (playerSafe || distFromSpawn > tpl.leashRange)
  ) {
    e.aiPhase = 'return';
    e.currentTelegraphId = null;
    state.telegraphs = state.telegraphs.filter((t) => t.sourceEnemyId !== e.id);
  }

  // เฟส 2 ของบอสเมื่อ HP <= 50%
  if (e.archetype === 'boss_stationmaster' && e.bossPhase === 1 && e.hp <= e.maxHp * 0.5) {
    e.bossPhase = 2;
    state.events.push({ type: 'bossPhase2', x: e.x, z: e.z });
  }

  switch (e.aiPhase) {
    case 'patrol': {
      if (!playerSafe && distToPlayer <= tpl.aggroRange) {
        e.aiPhase = 'chase';
        break;
      }
      const gx = e.patrolForward ? e.patrolX : e.spawnX;
      const gz = e.patrolForward ? e.patrolZ : e.spawnZ;
      const d = Math.hypot(gx - e.x, gz - e.z);
      if (d < 0.45) {
        e.patrolForward = !e.patrolForward;
        e.vx = 0;
        e.vz = 0;
      } else {
        const spd = tpl.moveSpeed * 0.48;
        const dx = ((gx - e.x) / d) * spd;
        const dz = ((gz - e.z) / d) * spd;
        e.facingAngle = turnToward(e.facingAngle, Math.atan2(dz, dx), 5 * dt);
        const px = e.x;
        const pz = e.z;
        moveEnemySafe(e, dx * dt, dz * dt, state.flags.breakerFlipped);
        e.vx = (e.x - px) / dt;
        e.vz = (e.z - pz) / dt;
      }
      break;
    }

    case 'return': {
      const d = Math.hypot(e.spawnX - e.x, e.spawnZ - e.z);
      if (d < 0.6) {
        e.hp = e.maxHp;
        e.aiPhase = 'patrol';
        e.vx = 0;
        e.vz = 0;
      } else {
        const spd = tpl.moveSpeed * 1.15;
        const dx = ((e.spawnX - e.x) / d) * spd;
        const dz = ((e.spawnZ - e.z) / d) * spd;
        e.facingAngle = turnToward(e.facingAngle, Math.atan2(dz, dx), 6 * dt);
        const px = e.x;
        const pz = e.z;
        moveEnemySafe(e, dx * dt, dz * dt, state.flags.breakerFlipped);
        e.vx = (e.x - px) / dt;
        e.vz = (e.z - pz) / dt;
      }
      break;
    }

    case 'chase': {
      // ช่างเชื่อมหมุนตัวช้าเพื่อเปิดโอกาสให้ล่อหลังด้วยรอยเสียง Q
      const turnRate = e.archetype === 'welder' ? 1.55 : 5.5;
      e.facingAngle = turnToward(e.facingAngle, angleToPlayer, turnRate * dt);

      // เงาคนประกาศส่งคลื่นเสริมเกราะให้พวกเดียวกันทุก 6 วิ
      if (e.archetype === 'announcer' && e.specialCooldown <= 0) {
        e.aiPhase = 'windup';
        e.aiTimer = 1.1; // ขัดจังหวะได้ด้วยสกิล 1!
        e.vx = 0;
        e.vz = 0;
        e.currentTelegraphId = 'announcer_buff';
        break;
      }

      // เช็กเข้าระยะโจมตี
      if (distToPlayer <= tpl.attackRange && e.attackCooldown <= 0) {
        e.vx = 0;
        e.vz = 0;
        e.hitPlayerThisSwing = false;

        if (e.archetype === 'courier') {
          // ย่อตัวเตรียมพุ่งตรง
          e.aiPhase = 'windup';
          e.aiTimer = 0.45;
          e.chargeDirX = Math.cos(angleToPlayer);
          e.chargeDirZ = Math.sin(angleToPlayer);
          e.facingAngle = angleToPlayer;
          const tgId = `tg_${state.nextEntityId++}`;
          e.currentTelegraphId = tgId;
          state.telegraphs.push({
            id: tgId,
            sourceEnemyId: e.id,
            shape: 'rect',
            x: e.x,
            z: e.z,
            angle: angleToPlayer,
            length: 4.6,
            width: 1.35,
            radius: 0,
            elapsed: 0,
            duration: 0.45,
            damage: 0 // ดาเมจเกิดตอนพุ่งจริง
          });
        } else if (e.archetype === 'welder') {
          e.aiPhase = 'windup';
          e.aiTimer = 0.65;
          const tgId = `tg_${state.nextEntityId++}`;
          e.currentTelegraphId = tgId;
          state.telegraphs.push({
            id: tgId,
            sourceEnemyId: e.id,
            shape: 'fan',
            x: e.x,
            z: e.z,
            angle: e.facingAngle,
            length: 0,
            width: 0,
            radius: 2.5,
            elapsed: 0,
            duration: 0.65,
            damage: tpl.damage
          });
        } else if (e.archetype === 'announcer') {
          e.aiPhase = 'windup';
          e.aiTimer = 0.75;
          const tgId = `tg_${state.nextEntityId++}`;
          e.currentTelegraphId = tgId;
          state.telegraphs.push({
            id: tgId,
            sourceEnemyId: e.id,
            shape: 'circle',
            x: p.x,
            z: p.z,
            angle: 0,
            length: 0,
            width: 0,
            radius: 1.9,
            elapsed: 0,
            duration: 0.75,
            damage: tpl.damage
          });
        } else if (e.archetype === 'boss_stationmaster') {
          // บอสนายสถานี: ยกไฟแดงขีดแนวทางรถไฟล่วงหน้า 1.2 วิ!
          e.aiPhase = 'windup';
          e.aiTimer = 1.2;
          e.facingAngle = angleToPlayer;
          const tgId = `tg_${state.nextEntityId++}`;
          e.currentTelegraphId = tgId;
          const railLen = 14.0;
          const railWidth = 2.8;
          state.telegraphs.push({
            id: tgId,
            sourceEnemyId: e.id,
            shape: 'rect',
            x: e.x,
            z: e.z,
            angle: angleToPlayer,
            length: railLen,
            width: railWidth,
            radius: 0,
            elapsed: 0,
            duration: 1.2,
            damage: tpl.damage
          });
          // เฟส 2: ลำโพงมุมสนามที่ยังไม่พังจะเล่นแนวโจมตีเดิมซ้ำในอีก 2.0 วินาที
          if (e.bossPhase === 2) {
            const liveSpeakers = state.enemies.filter(
              (s) => s.archetype === 'boss_speaker' && s.aiPhase !== 'dead'
            );
            for (const sp of liveSpeakers) {
              state.bossEchoes.push({
                id: `echo_${state.nextEntityId++}`,
                speakerId: sp.id,
                x: e.x,
                z: e.z,
                angle: angleToPlayer,
                length: railLen,
                width: railWidth,
                delayTimer: 2.2, // 1.2s บอสตี + 1.0s รอ -> เตือน 1.0s แล้วระเบิด (รวมช้ากว่าบอส 2.0s)
                damage: Math.round(tpl.damage * 0.8)
              });
            }
          }
        }
        break;
      }

      // การเคลื่อนที่เข้าหาเป้าหมาย
      let desiredDirX = Math.cos(angleToPlayer);
      let desiredDirZ = Math.sin(angleToPlayer);
      if (e.archetype === 'courier') {
        // เงาคนส่งของวิ่งซิกแซ็ก
        e.zigzagPhase += dt * 5.2;
        const perpX = -desiredDirZ;
        const perpZ = desiredDirX;
        const zig = Math.sin(e.zigzagPhase) * 0.65;
        const m = Math.hypot(desiredDirX + perpX * zig, desiredDirZ + perpZ * zig) || 1;
        desiredDirX = (desiredDirX + perpX * zig) / m;
        desiredDirZ = (desiredDirZ + perpZ * zig) / m;
      } else if (e.archetype === 'announcer' && distToPlayer < 4.5) {
        // ยืนแนวหลังรักษาระยะ
        desiredDirX = -desiredDirX * 0.65;
        desiredDirZ = -desiredDirZ * 0.65;
      }

      const px = e.x;
      const pz = e.z;
      moveEnemySafe(e, desiredDirX * tpl.moveSpeed * dt, desiredDirZ * tpl.moveSpeed * dt, state.flags.breakerFlipped);
      e.vx = (e.x - px) / dt;
      e.vz = (e.z - pz) / dt;
      break;
    }

    case 'windup': {
      e.vx = 0;
      e.vz = 0;
      e.aiTimer -= dt;
      if (e.aiTimer <= 0) {
        if (e.archetype === 'announcer' && e.currentTelegraphId === 'announcer_buff') {
          // แจกเกราะให้เงาค้างในระยะ 9 เมตร
          for (const ally of state.enemies) {
            if (ally.aiPhase === 'dead' || ally.archetype === 'dummy' || ally.isDestructibleProp) continue;
            if (Math.hypot(ally.x - e.x, ally.z - e.z) <= 9.0) {
              ally.shieldBuff = 20;
              ally.shieldBuffTimer = 5.0;
            }
          }
          e.specialCooldown = 6.0;
          e.aiPhase = 'recover';
          e.aiTimer = 0.55;
          e.currentTelegraphId = null;
        } else if (e.archetype === 'courier') {
          // พุ่งตรงเร็ว 0.32 วิ
          e.aiPhase = 'attack';
          e.aiTimer = 0.32;
          e.hitPlayerThisSwing = false;
        } else if (e.archetype === 'boss_stationmaster') {
          // จบคลื่นรถไฟ -> เปิดช่องสวน 2.0 วินาทีตามสเปก!
          e.aiPhase = 'recover';
          e.aiTimer = 2.0;
          e.attackCooldown = 2.4;
          e.currentTelegraphId = null;
        } else {
          e.aiPhase = 'recover';
          e.aiTimer = 0.7;
          e.attackCooldown = e.archetype === 'welder' ? 1.8 : 2.2;
          e.currentTelegraphId = null;
        }
      }
      break;
    }

    case 'attack': {
      // เงาคนส่งของพุ่งตรง
      e.aiTimer -= dt;
      const dashSpd = 12.5;
      const px = e.x;
      const pz = e.z;
      moveEnemySafe(e, e.chargeDirX * dashSpd * dt, e.chargeDirZ * dashSpd * dt, state.flags.breakerFlipped);
      e.vx = (e.x - px) / dt;
      e.vz = (e.z - pz) / dt;

      if (!e.hitPlayerThisSwing && Math.hypot(p.x - e.x, p.z - e.z) <= e.radius + p.radius + 0.35) {
        e.hitPlayerThisSwing = true;
        applyDamageToPlayer(state, tpl.damage, e.x, e.z);
      }

      if (e.aiTimer <= 0) {
        // เสียหลัก 0.9 วิให้ผู้เล่นสวนกลับได้!
        e.aiPhase = 'recover';
        e.aiTimer = 0.9;
        e.attackCooldown = 1.9;
        e.vx = 0;
        e.vz = 0;
      }
      break;
    }

    case 'recover': {
      e.vx = 0;
      e.vz = 0;
      e.aiTimer -= dt;
      if (e.aiTimer <= 0) {
        e.aiPhase = 'chase';
      }
      break;
    }

    case 'stagger': {
      e.vx = 0;
      e.vz = 0;
      break;
    }
  }
}

export function stepAllEnemies(state: WorldState, dt: number): void {
  stepBossEchoes(state, dt);
  stepDangerTelegraphs(state, dt);
  for (const enemy of state.enemies) {
    stepSingleEnemy(state, enemy, dt);
  }
}
