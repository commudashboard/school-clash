// AI ศัตรู Phase 1 + Phase 2 (เงากะลาสีท่าเรือ / มินิบอสคนคุมเครน) รองรับปาร์ตี้ 1–8 คน, Taunt, Slow, Weaken และระดับน้ำท่าเรือ

import { applyDamageToPlayer, isCircleInFan, isCircleInRect, normalizeAngle } from './combat';
import { ENEMY_TEMPLATES } from './data/enemies';
import { isInSafeZone } from './data/mapData';
import { moveWithCollision } from './nav';
import type { EnemyState, PlayerState, WorldState } from './types';

function turnToward(current: number, target: number, maxDelta: number): number {
  const diff = normalizeAngle(target - current);
  if (Math.abs(diff) <= maxDelta) return target;
  return normalizeAngle(current + Math.sign(diff) * maxDelta);
}

function moveEnemySafe(enemy: EnemyState, dx: number, dz: number, breakerFlipped: boolean, tideHigh: boolean): void {
  const next = moveWithCollision(enemy.x, enemy.z, dx, dz, enemy.radius, breakerFlipped, tideHigh);
  if (enemy.zone !== 'courtyard' && next.x < 4.55) {
    next.x = 4.55;
  }
  enemy.x = next.x;
  enemy.z = next.z;
}

// เลือกเป้าหมายในปาร์ตี้ 1–8 คน: เคารพ Taunt จากโล่ล้อเหล็กก่อน หากไม่มีเลือกคนที่อยู่นอก Safe Zone ที่ใกล้สุด
function selectEnemyTarget(state: WorldState, e: EnemyState): PlayerState | null {
  if (e.tauntTargetId && e.tauntTimer > 0) {
    const taunter = state.players.find((pl) => pl.id === e.tauntTargetId && pl.hp > 0 && !isInSafeZone(pl.x, pl.z));
    if (taunter) return taunter;
  }
  let best: PlayerState | null = null;
  let bestD = Infinity;
  for (const pl of state.players) {
    if (pl.hp <= 0 || isInSafeZone(pl.x, pl.z)) continue;
    const d = Math.hypot(pl.x - e.x, pl.z - e.z);
    if (d < bestD) {
      bestD = d;
      best = pl;
    }
  }
  return best;
}

function stepDangerTelegraphs(state: WorldState, dt: number): void {
  const remaining: typeof state.telegraphs = [];

  for (const tg of state.telegraphs) {
    tg.elapsed += dt;
    if (tg.elapsed >= tg.duration && !tg.fired) {
      tg.fired = true;
      const srcEnemy = state.enemies.find((e) => e.id === tg.sourceEnemyId);
      const dmg = srcEnemy && srcEnemy.weakenTimer > 0
        ? Math.max(1, Math.round(tg.damage * (1 - srcEnemy.weakenRatio)))
        : tg.damage;

      if (tg.shape === 'rect' && (tg.sourceEnemyId === 'boss_stationmaster' || tg.isBossEcho)) {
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

      if (dmg > 0) {
        for (const p of state.players) {
          if (p.hp <= 0 || isInSafeZone(p.x, p.z)) continue;
          let hit = false;
          if (tg.shape === 'rect') {
            hit = isCircleInRect(p.x, p.z, p.radius, tg.x, tg.z, tg.angle, tg.length, tg.width);
          } else if (tg.shape === 'fan') {
            hit = isCircleInFan(p.x, p.z, p.radius, tg.x, tg.z, tg.angle, tg.radius, 120);
          } else {
            hit = Math.hypot(p.x - tg.x, p.z - tg.z) <= tg.radius + p.radius;
          }
          if (hit) {
            applyDamageToPlayer(state, dmg, tg.x, tg.z, p, srcEnemy);
          }
        }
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

  if (e.hitFlashTimer > 0) e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
  if (e.shieldBuffTimer > 0) {
    e.shieldBuffTimer = Math.max(0, e.shieldBuffTimer - dt);
    if (e.shieldBuffTimer === 0) e.shieldBuff = 0;
  }
  if (e.slowTimer > 0) {
    e.slowTimer = Math.max(0, e.slowTimer - dt);
    if (e.slowTimer === 0) e.slowRatio = 0;
  }
  if (e.weakenTimer > 0) {
    e.weakenTimer = Math.max(0, e.weakenTimer - dt);
    if (e.weakenTimer === 0) e.weakenRatio = 0;
  }
  if (e.tauntTimer > 0) {
    e.tauntTimer = Math.max(0, e.tauntTimer - dt);
    if (e.tauntTimer === 0) e.tauntTargetId = null;
  }
  if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);
  if (e.specialCooldown > 0) e.specialCooldown = Math.max(0, e.specialCooldown - dt);

  if (e.archetype === 'dummy' || e.isDestructibleProp) {
    e.vx = 0;
    e.vz = 0;
    return;
  }

  // เกิดใหม่เมื่อพ้นสายตาผู้เล่นทุกคนในห้อง (> 15.5m)
  if (e.aiPhase === 'dead') {
    e.vx = 0;
    e.vz = 0;
    if (tpl.respawnSec > 0) {
      e.respawnTimer -= dt;
      if (e.respawnTimer <= 0) {
        const allFar = state.players.every((pl) => Math.hypot(pl.x - e.spawnX, pl.z - e.spawnZ) > 15.5);
        if (allFar) {
          e.hp = e.maxHp;
          e.x = e.spawnX;
          e.z = e.spawnZ;
          e.shieldBuff = 0;
          e.shieldBuffTimer = 0;
          e.slowRatio = 0;
          e.slowTimer = 0;
          e.weakenRatio = 0;
          e.weakenTimer = 0;
          e.tauntTargetId = null;
          e.tauntTimer = 0;
          e.aiPhase = 'patrol';
          e.aiTimer = 0;
          e.attackCooldown = 1.0;
        }
      }
    }
    return;
  }

  if (e.staggerTimer > 0) {
    e.staggerTimer = Math.max(0, e.staggerTimer - dt);
    e.vx = 0;
    e.vz = 0;
    if (e.staggerTimer === 0 && e.aiPhase === 'stagger') {
      e.aiPhase = 'chase';
    }
    return;
  }

  const target = selectEnemyTarget(state, e);
  const distFromSpawn = Math.hypot(e.x - e.spawnX, e.z - e.spawnZ);
  const moveMult = Math.max(0.35, 1 - e.slowRatio);

  if (
    e.aiPhase !== 'patrol' &&
    e.aiPhase !== 'return' &&
    (!target || distFromSpawn > tpl.leashRange)
  ) {
    e.aiPhase = 'return';
    e.currentTelegraphId = null;
    state.telegraphs = state.telegraphs.filter((t) => t.sourceEnemyId !== e.id);
  }

  if (e.archetype === 'boss_stationmaster' && e.bossPhase === 1 && e.hp <= e.maxHp * 0.5) {
    e.bossPhase = 2;
    state.events.push({ type: 'bossPhase2', x: e.x, z: e.z });
  }

  switch (e.aiPhase) {
    case 'patrol': {
      if (target && Math.hypot(target.x - e.x, target.z - e.z) <= tpl.aggroRange) {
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
        const spd = tpl.moveSpeed * 0.48 * moveMult;
        const dx = ((gx - e.x) / d) * spd;
        const dz = ((gz - e.z) / d) * spd;
        e.facingAngle = turnToward(e.facingAngle, Math.atan2(dz, dx), 5 * dt);
        const px = e.x;
        const pz = e.z;
        moveEnemySafe(e, dx * dt, dz * dt, state.flags.breakerFlipped, state.tideHigh);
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
        moveEnemySafe(e, dx * dt, dz * dt, state.flags.breakerFlipped, state.tideHigh);
        e.vx = (e.x - px) / dt;
        e.vz = (e.z - pz) / dt;
      }
      break;
    }

    case 'chase': {
      if (!target) break;
      const distToPlayer = Math.hypot(target.x - e.x, target.z - e.z);
      const angleToPlayer = Math.atan2(target.z - e.z, target.x - e.x);
      const turnRate = e.archetype === 'welder' ? 1.55 : 5.5;
      e.facingAngle = turnToward(e.facingAngle, angleToPlayer, turnRate * dt);

      if (e.archetype === 'announcer' && e.specialCooldown <= 0) {
        e.aiPhase = 'windup';
        e.aiTimer = 1.1;
        e.vx = 0;
        e.vz = 0;
        e.currentTelegraphId = 'announcer_buff';
        break;
      }

      if (distToPlayer <= tpl.attackRange && e.attackCooldown <= 0) {
        e.vx = 0;
        e.vz = 0;
        e.hitPlayerThisSwing = false;

        if (e.archetype === 'courier') {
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
            damage: 0
          });
        } else if (
          e.archetype === 'signal_guard' ||
          e.archetype === 'market_elite_bruiser' ||
          e.archetype === 'pier_elite_captain' ||
          e.archetype === 'platform_conductor_elite' ||
          e.archetype === 'platform_phantom_rare'
        ) {
          e.aiPhase = 'windup';
          e.aiTimer = e.archetype === 'platform_phantom_rare' ? 0.85 : 0.78;
          e.currentTelegraphId = 'tg_' + state.nextEntityId++;
          state.telegraphs.push({
            id: e.currentTelegraphId,
            sourceEnemyId: e.id,
            shape: 'circle',
            x: e.x,
            z: e.z,
            angle: 0,
            length: 0,
            width: 0,
            radius: e.archetype === 'platform_phantom_rare' ? 4.0 : 3.4,
            elapsed: 0,
            duration: e.aiTimer,
            damage: tpl.damage
          });
        } else if (e.archetype === 'welder' || e.archetype === 'pier_smuggler') {
          e.aiPhase = 'windup';
          e.aiTimer = e.archetype === 'welder' ? 0.65 : 0.52;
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
            radius: e.archetype === 'welder' ? 2.5 : 2.9,
            elapsed: 0,
            duration: e.aiTimer,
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
            x: target.x,
            z: target.z,
            angle: 0,
            length: 0,
            width: 0,
            radius: 1.9,
            elapsed: 0,
            duration: 0.75,
            damage: tpl.damage
          });
        } else if (e.archetype === 'pier_crane_boss') {
          // มินิบอสคนคุมเครนท่าเรือ: ฟาดตู้เหล็กวงกว้าง 3.4m ตรงตำแหน่งผู้เล่น
          e.aiPhase = 'windup';
          e.aiTimer = 0.95;
          e.facingAngle = angleToPlayer;
          const tgId = `tg_${state.nextEntityId++}`;
          e.currentTelegraphId = tgId;
          state.telegraphs.push({
            id: tgId,
            sourceEnemyId: e.id,
            shape: 'circle',
            x: target.x,
            z: target.z,
            angle: 0,
            length: 0,
            width: 0,
            radius: 3.1,
            elapsed: 0,
            duration: 0.95,
            damage: tpl.damage
          });
        } else if (e.archetype === 'boss_stationmaster') {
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
          if (e.bossPhase === 2) {
            const liveSpeakers = state.enemies.filter(
              (s) => s.archetype === 'boss_speaker' && s.aiPhase !== 'dead'
            );
            liveSpeakers.forEach((sp, idx) => {
              state.bossEchoes.push({
                id: `echo_${state.nextEntityId++}`,
                speakerId: sp.id,
                x: e.x,
                z: e.z,
                angle: angleToPlayer,
                length: railLen,
                width: railWidth,
                delayTimer: 2.2 + idx * 0.85,
                damage: Math.round(tpl.damage * 0.8)
              });
            });
          }
        }
        break;
      }

      let desiredDirX = Math.cos(angleToPlayer);
      let desiredDirZ = Math.sin(angleToPlayer);
      if (e.archetype === 'courier') {
        e.zigzagPhase += dt * 5.2;
        const perpX = -desiredDirZ;
        const perpZ = desiredDirX;
        const zig = Math.sin(e.zigzagPhase) * 0.65;
        const m = Math.hypot(desiredDirX + perpX * zig, desiredDirZ + perpZ * zig) || 1;
        desiredDirX = (desiredDirX + perpX * zig) / m;
        desiredDirZ = (desiredDirZ + perpZ * zig) / m;
      } else if (e.archetype === 'announcer' && distToPlayer < 4.5) {
        desiredDirX = -desiredDirX * 0.65;
        desiredDirZ = -desiredDirZ * 0.65;
      }

      const px = e.x;
      const pz = e.z;
      moveEnemySafe(e, desiredDirX * tpl.moveSpeed * moveMult * dt, desiredDirZ * tpl.moveSpeed * moveMult * dt, state.flags.breakerFlipped, state.tideHigh);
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
          e.aiPhase = 'attack';
          e.aiTimer = 0.32;
          e.hitPlayerThisSwing = false;
        } else if (e.archetype === 'boss_stationmaster') {
          e.aiPhase = 'recover';
          e.aiTimer = 2.0;
          e.attackCooldown = 2.4;
          e.currentTelegraphId = null;
        } else if (e.archetype === 'pier_crane_boss') {
          e.aiPhase = 'recover';
          e.aiTimer = 1.5;
          e.attackCooldown = 2.2;
          e.currentTelegraphId = null;
        } else {
          e.aiPhase = 'recover';
          e.aiTimer = 0.7;
          e.attackCooldown = e.archetype === 'welder' ? 1.8 : 2.1;
          e.currentTelegraphId = null;
        }
      }
      break;
    }

    case 'attack': {
      e.aiTimer -= dt;
      const dashSpd = 12.5 * moveMult;
      const px = e.x;
      const pz = e.z;
      moveEnemySafe(e, e.chargeDirX * dashSpd * dt, e.chargeDirZ * dashSpd * dt, state.flags.breakerFlipped, state.tideHigh);
      e.vx = (e.x - px) / dt;
      e.vz = (e.z - pz) / dt;

      if (!e.hitPlayerThisSwing) {
        const dmg = e.weakenTimer > 0 ? Math.max(1, Math.round(tpl.damage * (1 - e.weakenRatio))) : tpl.damage;
        for (const pl of state.players) {
          if (pl.hp <= 0 || isInSafeZone(pl.x, pl.z)) continue;
          if (Math.hypot(pl.x - e.x, pl.z - e.z) <= e.radius + pl.radius + 0.35) {
            e.hitPlayerThisSwing = true;
            applyDamageToPlayer(state, dmg, e.x, e.z, pl, e);
            break;
          }
        }
      }

      if (e.aiTimer <= 0) {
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
