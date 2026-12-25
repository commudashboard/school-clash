// แกนจำลองโลก Fixed-Timestep 60Hz ของ "คืนคลื่นซ้อน" (Night Frequency)
// ออกแบบให้ 30 FPS และ 60 FPS จำลองด้วยก้าวคงที่ FIXED_DT = 1/60 เพื่อจำนวนครั้งโจมตีเท่ากัน 100%
// และรับคำสั่งผ่าน WorldCommand[] พร้อมย้ายขึ้น Authoritative Server ในระยะที่ 2

import { stepAllEnemies } from './ai';
import {
  getDerivedStats,
  stepPlayerCombat,
  stepSoundTrace,
  syncPlayerDerivedCaps,
  tryBasicAttack,
  tryDash,
  tryTriggerSoundTrace,
  tryUseSkill
} from './combat';
import { ENEMY_TEMPLATES, INITIAL_ENEMY_SPAWNS } from './data/enemies';
import { FACTIONS } from './data/items';
import { PLAYER_SPAWN } from './data/mapData';
import {
  PLAYER_BASE_MAX_HP,
  PLAYER_BASE_MAX_STAMINA
} from './data/weapons';
import { findPath, moveWithCollision } from './nav';
import {
  EXP_TABLE,
  allocateStatPoint,
  chooseSweepMod,
  equipInventoryItem,
  interactNearest,
  pickupNearbyLoot,
  respecStatPoints,
  tryDeliverTapeToBua,
  tryUpgradeBatonAtMek,
  unequipBackSlot
} from './progression';
import type { AppearanceConfig, EnemyState, WorldCommand, WorldState } from './types';

export const FIXED_DT = 1 / 60;

export interface CreateWorldOptions {
  name?: string;
  appearance?: Partial<AppearanceConfig>;
  seed?: number;
}

export function createInitialEnemies(): EnemyState[] {
  return INITIAL_ENEMY_SPAWNS.map((sp) => {
    const tpl = ENEMY_TEMPLATES[sp.archetype];
    return {
      id: sp.id,
      archetype: sp.archetype,
      nameTh: tpl.nameTh,
      zone: sp.zone,
      material: tpl.material,
      x: sp.x,
      z: sp.z,
      vx: 0,
      vz: 0,
      facingAngle: Math.PI,
      radius: tpl.radius,
      spawnX: sp.x,
      spawnZ: sp.z,
      patrolX: sp.patrolX,
      patrolZ: sp.patrolZ,
      patrolForward: true,
      hp: tpl.maxHp,
      maxHp: tpl.maxHp,
      armor: tpl.armor,
      shieldBuff: 0,
      shieldBuffTimer: 0,
      frontalBlockRatio: tpl.frontalBlockRatio,
      aiPhase: 'patrol',
      aiTimer: 0,
      attackCooldown: 0.6,
      specialCooldown: 3.5,
      zigzagPhase: 0,
      chargeDirX: -1,
      chargeDirZ: 0,
      hitFlashTimer: 0,
      staggerTimer: 0,
      respawnTimer: 0,
      bossPhase: 1,
      isDestructibleProp: sp.isDestructibleProp,
      currentTelegraphId: null,
      hitPlayerThisSwing: false
    };
  });
}

export function createWorldState(opts: CreateWorldOptions = {}): WorldState {
  const factionId = opts.appearance?.faction ?? 'bridge_crew';
  const factionMeta = FACTIONS.find((f) => f.id === factionId) ?? FACTIONS[0];

  const appearance: AppearanceConfig = {
    hairSource: opts.appearance?.hairSource ?? 'suit',
    hairColor: opts.appearance?.hairColor ?? '#1c1826',
    skinTone: opts.appearance?.skinTone ?? '#f2c7a5',
    bodyScale: opts.appearance?.bodyScale ?? 1.0,
    faction: factionId
  };

  const state: WorldState = {
    version: 1,
    time: 0,
    accumulator: 0,
    rngState: opts.seed ?? 20261225,
    player: {
      id: 'player_1',
      name: (opts.name?.trim() || 'กานต์').slice(0, 18),
      appearance,
      x: PLAYER_SPAWN.x,
      z: PLAYER_SPAWN.z,
      vx: 0,
      vz: 0,
      facingAngle: -Math.PI * 0.25,
      radius: 0.48,
      hp: PLAYER_BASE_MAX_HP,
      maxHp: PLAYER_BASE_MAX_HP,
      stamina: PLAYER_BASE_MAX_STAMINA,
      maxStamina: PLAYER_BASE_MAX_STAMINA,
      staminaDelay: 0,
      level: 1,
      exp: 0,
      expToNext: EXP_TABLE[1],
      statPoints: 0,
      stats: { power: 0, agility: 0, endurance: 0 },
      sweepMod: 'none',
      weaponUpgradeLevel: 0,
      comboStep: 0,
      comboResetTimer: 0,
      attack: null,
      skill1Cd: 0,
      skill2Cd: 0,
      dashTimer: 0,
      dashDuration: 0.25,
      dashIframeTimer: 0,
      dashDirX: 1,
      dashDirZ: 0,
      dashSpeed: 12,
      localHitstopTimer: 0,
      hurtFlashTimer: 0,
      staggerTimer: 0,
      path: [],
      targetEnemyId: null,
      autoAttackTarget: false,
      equipment: {
        weapon: 'weapon_baton_base',
        top: factionMeta.starterTopId,
        bottom: 'bottom_campus_jeans',
        shoes: 'shoes_sneakers',
        back: null
      },
      // มีชุดตั้งต้นให้ผู้เล่นลองสลับเสื้อ/กางเกง/รองเท้า 3D ในกระเป๋า [I] ได้ตั้งแต่นาทีแรก!
      inventory: [
        { itemId: 'weapon_baton_base', qty: 1 },
        { itemId: 'top_workshop_shirt', qty: 1 },
        { itemId: 'top_indigo_vest', qty: 1 },
        { itemId: 'top_taillight_jacket', qty: 1 },
        { itemId: 'bottom_campus_jeans', qty: 1 },
        { itemId: 'bottom_slack_navy', qty: 1 },
        { itemId: 'shoes_sneakers', qty: 1 }
      ]
    },
    enemies: createInitialEnemies(),
    loot: [],
    soundTrace: null,
    telegraphs: [],
    bossEchoes: [],
    questStage: 'intro_bua',
    flags: {
      introElapsed: 0,
      introDone: false,
      breakerFlipped: false,
      dummyTracePracticed: false,
      batonUpgraded: false,
      bossDefeated: false,
      tapeDelivered: false,
      rewardedStages: []
    },
    events: [],
    screenShakeEnabled: true,
    screenShake: 0,
    nextEntityId: 1
  };

  syncPlayerDerivedCaps(state.player);
  state.player.hp = state.player.maxHp;
  return state;
}

function cycleNearestTarget(state: WorldState): void {
  const p = state.player;
  const candidates = state.enemies
    .filter((e) => e.aiPhase !== 'dead' && Math.hypot(e.x - p.x, e.z - p.z) <= 15.0)
    .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));

  if (candidates.length === 0) {
    p.targetEnemyId = null;
    p.autoAttackTarget = false;
    return;
  }

  const idx = candidates.findIndex((e) => e.id === p.targetEnemyId);
  const next = candidates[(idx + 1) % candidates.length];
  p.targetEnemyId = next.id;
}

export function applyCommand(state: WorldState, cmd: WorldCommand): void {
  const p = state.player;
  switch (cmd.type) {
    case 'clickGround': {
      p.autoAttackTarget = false;
      p.path = findPath(p.x, p.z, cmd.x, cmd.z, p.radius, state.flags.breakerFlipped);
      break;
    }
    case 'selectTarget': {
      p.targetEnemyId = cmd.enemyId;
      p.autoAttackTarget = Boolean(cmd.enemyId && cmd.autoAttack);
      if (p.autoAttackTarget) p.path = [];
      break;
    }
    case 'cycleTarget': {
      cycleNearestTarget(state);
      break;
    }
    case 'basicAttack': {
      const target = p.targetEnemyId ? state.enemies.find((e) => e.id === p.targetEnemyId && e.aiPhase !== 'dead') : null;
      const aim = target ? Math.atan2(target.z - p.z, target.x - p.x) : cmd.aimAngle ?? p.facingAngle;
      tryBasicAttack(state, aim);
      break;
    }
    case 'useSkill': {
      const target = p.targetEnemyId ? state.enemies.find((e) => e.id === p.targetEnemyId && e.aiPhase !== 'dead') : null;
      const aim = target ? Math.atan2(target.z - p.z, target.x - p.x) : cmd.aimAngle ?? p.facingAngle;
      tryUseSkill(state, cmd.slot, aim);
      break;
    }
    case 'dash': {
      tryDash(state, cmd.dirX, cmd.dirZ);
      break;
    }
    case 'triggerTrace': {
      tryTriggerSoundTrace(state);
      break;
    }
    case 'interact': {
      interactNearest(state);
      break;
    }
    case 'allocateStat': {
      allocateStatPoint(state, cmd.stat);
      break;
    }
    case 'respecStats': {
      respecStatPoints(state);
      break;
    }
    case 'chooseSweepMod': {
      chooseSweepMod(state, cmd.mod);
      break;
    }
    case 'equipItem': {
      equipInventoryItem(state, cmd.itemId);
      break;
    }
    case 'unequipBack': {
      unequipBackSlot(state);
      break;
    }
    case 'upgradeBaton': {
      tryUpgradeBatonAtMek(state);
      break;
    }
    case 'deliverTape': {
      tryDeliverTapeToBua(state);
      break;
    }
    case 'updateAppearance': {
      if (cmd.name && cmd.name.trim()) p.name = cmd.name.trim().slice(0, 18);
      if (cmd.appearance) p.appearance = { ...p.appearance, ...cmd.appearance };
      break;
    }
    case 'moveAxis': {
      // จัดการใน stepFixed ด้านล่าง
      break;
    }
  }
}

function stepFixed(
  state: WorldState,
  moveAxis: { x: number; z: number; aimAngle?: number } | null,
  pendingBasicAttack: { aimAngle?: number } | null,
  dt: number
): boolean {
  let consumedAttack = false;
  state.time += dt;
  if (state.screenShake > 0) state.screenShake = Math.max(0, state.screenShake - dt * 1.4);

  // ลำดับเหตุการณ์เปิดเกม 22.17 น. (ผู้เล่นขยับได้ทันทีตั้งแต่เฟรมแรก!)
  if (!state.flags.introDone) {
    const prev = state.flags.introElapsed;
    state.flags.introElapsed += dt;
    if (prev < 1.0 && state.flags.introElapsed >= 1.0) {
      state.events.push({
        type: 'radioAnnouncement',
        textTh: `📢 [22.17 น. เสียงประกาศจากสถานีร้าง] “…${state.player.name}… ขบวนสุดท้ายกำลังเทียบชานชาลา…”`
      });
    }
    if (prev < 3.4 && state.flags.introElapsed >= 3.4) {
      state.flags.introDone = true;
      state.events.push({
        type: 'radioAnnouncement',
        textTh: '📻 [พี่บัว] “ถ้าได้ยินชื่อตัวเอง อย่าขานรับ เดินตามสายสีเหลืองมาหาพี่เลย!”'
      });
    }
  }

  const p = state.player;
  const derived = getDerivedStats(p);

  // อัปเดตการต่อสู้ & Dash ของผู้เล่น
  stepPlayerCombat(state, dt);

  // เช็กคำสั่งโจมตีที่รอในเฟรมนี้บนทุกก้าว 60Hz (ทำให้ 30 FPS กับ 60 FPS ออกท่าจำนวนครั้งเท่ากันเป๊ะ!)
  if (pendingBasicAttack && !p.attack && p.dashTimer <= 0 && p.localHitstopTimer <= 0) {
    const target = p.targetEnemyId ? state.enemies.find((e) => e.id === p.targetEnemyId && e.aiPhase !== 'dead') : null;
    const aim = target ? Math.atan2(target.z - p.z, target.x - p.x) : pendingBasicAttack.aimAngle ?? p.facingAngle;
    if (tryBasicAttack(state, aim)) {
      consumedAttack = true;
    }
  }

  // ถ้าไม่อยู่ใน Dash หรือช่วงออกท่า -> คำนวณการเดิน (WASD ยกเลิกการคลิกพื้น/ไล่เป้าทันที)
  if (!p.attack && p.dashTimer <= 0 && p.localHitstopTimer <= 0) {
    let moveDirX = 0;
    let moveDirZ = 0;

    if (moveAxis && Math.hypot(moveAxis.x, moveAxis.z) > 0.05) {
      const m = Math.hypot(moveAxis.x, moveAxis.z);
      moveDirX = moveAxis.x / m;
      moveDirZ = moveAxis.z / m;
      p.path = [];
      p.autoAttackTarget = false;
    } else if (p.autoAttackTarget && p.targetEnemyId) {
      const target = state.enemies.find((e) => e.id === p.targetEnemyId && e.aiPhase !== 'dead');
      if (!target) {
        p.autoAttackTarget = false;
        p.targetEnemyId = null;
      } else {
        const dx = target.x - p.x;
        const dz = target.z - p.z;
        const dist = Math.hypot(dx, dz);
        const attackReach = 1.45 + target.radius;
        if (dist <= attackReach) {
          tryBasicAttack(state, Math.atan2(dz, dx));
        } else {
          // หาทางอ้อมสิ่งกีดขวางถ้าเดินตรงไม่ได้
          if (p.path.length === 0) {
            p.path = findPath(p.x, p.z, target.x, target.z, p.radius, state.flags.breakerFlipped);
          }
          const wp = p.path[0] ?? { x: target.x, z: target.z };
          const wdx = wp.x - p.x;
          const wdz = wp.z - p.z;
          const wd = Math.hypot(wdx, wdz);
          if (wd < 0.35 && p.path.length > 0) {
            p.path.shift();
          } else if (wd > 0.01) {
            moveDirX = wdx / wd;
            moveDirZ = wdz / wd;
          }
        }
      }
    } else if (p.path.length > 0) {
      const wp = p.path[0];
      const wdx = wp.x - p.x;
      const wdz = wp.z - p.z;
      const wd = Math.hypot(wdx, wdz);
      if (wd <= 0.28) {
        p.path.shift();
      } else {
        moveDirX = wdx / wd;
        moveDirZ = wdz / wd;
      }
    }

    if (Math.hypot(moveDirX, moveDirZ) > 0.01) {
      const moved = moveWithCollision(
        p.x,
        p.z,
        moveDirX * derived.moveSpeed * dt,
        moveDirZ * derived.moveSpeed * dt,
        p.radius,
        state.flags.breakerFlipped
      );
      p.vx = (moved.x - p.x) / dt;
      p.vz = (moved.z - p.z) / dt;
      p.x = moved.x;
      p.z = moved.z;
      p.facingAngle = Math.atan2(moveDirZ, moveDirX);
    } else {
      p.vx = 0;
      p.vz = 0;
      // เมื่อไม่มีเป้าและยืนนิ่ง หันตามทิศเคอร์เซอร์
      if (!p.targetEnemyId && moveAxis?.aimAngle !== undefined) {
        p.facingAngle = moveAxis.aimAngle;
      }
    }
  }

  // เก็บของอัตโนมัติเมื่อเดินเฉียดใกล้มาก (1.15m) เสริมจากการกด F (2.5m)
  if (state.loot.length > 0) {
    for (const drop of state.loot) drop.age += dt;
    pickupNearbyLoot(state, 1.15);
  }

  stepSoundTrace(state, dt);
  stepAllEnemies(state, dt);
  return consumedAttack;
}

// ฟังก์ชันหลักประจำเฟรม (รองรับทุกเฟรมเรต 30/60/144 FPS โดยให้ผลจำลองเท่ากัน 100%)
export function stepWorldFrame(
  state: WorldState,
  commands: readonly WorldCommand[],
  frameDt: number
): void {
  const clampedDt = Math.min(0.1, Math.max(0, frameDt));
  let moveAxis: { x: number; z: number; aimAngle?: number } | null = null;
  let pendingBasicAttack: { aimAngle?: number } | null = null;

  for (const cmd of commands) {
    if (cmd.type === 'moveAxis') {
      moveAxis = { x: cmd.x, z: cmd.z, aimAngle: cmd.aimAngle };
    } else if (cmd.type === 'basicAttack') {
      pendingBasicAttack = { aimAngle: cmd.aimAngle };
    } else {
      applyCommand(state, cmd);
    }
  }

  state.accumulator += clampedDt;
  let steps = 0;
  while (state.accumulator + 1e-9 >= FIXED_DT && steps < 8) {
    const used = stepFixed(state, moveAxis, pendingBasicAttack, FIXED_DT);
    if (used) pendingBasicAttack = null;
    state.accumulator = Math.max(0, state.accumulator - FIXED_DT);
    steps++;
  }
}
