// แกนจำลองโลก Fixed-Timestep 60Hz ของ "คืนคลื่นซ้อน" (Phase 1 + Phase 2 Co-op 2–8 คน & ท่าเรือระดับน้ำขึ้น-ลง)

import { stepAllEnemies } from './ai';
import { PARTY_LIMIT } from './snapshots';
import { loadTraining, expFor } from './training';
import {
  getDerivedStats,
  inBasicAttackRange,
  stepPlayerCombat,
  stepSoundTraces,
  stepTripwires,
  syncPlayerDerivedCaps,
  syncPrimarySoundTraceRef,
  tryBasicAttack,
  tryDash,
  tryGatherPull,
  tryTriggerSoundTrace,
  tryUseSkill
} from './combat';
import { ENEMY_TEMPLATES, INITIAL_ENEMY_SPAWNS } from './data/enemies';
import { FACTIONS } from './data/items';
import { PLAYER_SPAWN, TIDE_CYCLE_SEC } from './data/mapData';
import {
  PLAYER_BASE_MAX_HP,
  PLAYER_BASE_MAX_STAMINA
} from './data/weapons';
import { findPath, moveWithCollision, raycastObstaclesDistance, resolveCircleObstacles } from './nav';
import {
  develop,
  allocateStatPoint,
  buyShopItem,
  chooseSweepMod,
  depositToStorage,
  equipInventoryItem,
  interactNearest,
  pickupNearbyLoot,
  promotePlayerJob,
  respecStatPoints,
  sellInventoryItem,
  tryDeliverTapeToBua,
  tryUpgradeBatonAtMek,
  unequipBackSlot,
  useConsumableItem,
  warpPlayerToZone,
  withdrawFromStorage
} from './progression';
import type { AppearanceConfig, EnemyState, PlayerState, WorldCommand, WorldState } from './types';

export const FIXED_DT = 1 / 60;

export interface CreateWorldOptions {
  name?: string;
  appearance?: Partial<AppearanceConfig>;
  seed?: number;
}

export function createPlayerState(id: string, name: string, appearancePatch?: Partial<AppearanceConfig>, spawnOffset = 0): PlayerState {
  const factionId = appearancePatch?.faction ?? 'bridge_crew';
  const factionMeta = FACTIONS.find((f) => f.id === factionId) ?? FACTIONS[0];

  const appearance: AppearanceConfig = {
    hairSource: appearancePatch?.hairSource ?? 'suit',
    hairColor: appearancePatch?.hairColor ?? '#1c1826',
    skinTone: appearancePatch?.skinTone ?? '#f2c7a5',
    bodyScale: appearancePatch?.bodyScale ?? 1.0,
    faction: factionId
  };

  const p: PlayerState = {
    id,
    name: (name.trim() || 'กานต์').slice(0, 18),
    appearance,
    x: PLAYER_SPAWN.x + spawnOffset * 1.1,
    z: PLAYER_SPAWN.z + (spawnOffset % 2 === 0 ? 0 : 1.1),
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
    expToNext: expFor(1),
    training: loadTraining(),
    statPoints: 0,
    stats: { power: 0, agility: 0, endurance: 0, intellect: 0 },
    sweepMod: 'none',
    weaponUpgradeLevel: 0,
    weaponKind: 'baton',
    comboStep: 0,
    comboResetTimer: 0,
    attack: null,
    skill1Cd: 0,
    skill2Cd: 0,
    skill3Cd: 0,
    skill4Cd: 0,
    parryTimer: 0,
    guardTimer: 0,
    guardBlockRatio: 0.75,
    guardReflect: 12,
    bastionTimer: 0,
    shieldHp: 0,
    shieldTimer: 0,
    shareTraceWithParty: true,
    contribution: { damage: 0, healing: 0, blocked: 0 },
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
    // มีอาวุธครบทั้ง 4 สาย + ชุดเริ่มต้น + ยาฟื้นพลังเริ่มต้นให้ลองได้ทันที!
    inventory: [
      { itemId: 'weapon_baton_base', qty: 1 },
      { itemId: 'weapon_rail_spike', qty: 1 },
      { itemId: 'weapon_wheel_shield', qty: 1 },
      { itemId: 'weapon_tuning_fork', qty: 1 },
      { itemId: 'top_workshop_shirt', qty: 1 },
      { itemId: 'top_indigo_vest', qty: 1 },
      { itemId: 'top_taillight_jacket', qty: 1 },
      { itemId: 'bottom_campus_jeans', qty: 1 },
      { itemId: 'bottom_slack_navy', qty: 1 },
      { itemId: 'shoes_sneakers', qty: 1 },
      { itemId: 'potion_hp_sm', qty: 3 },
      { itemId: 'potion_stamina', qty: 2 }
    ],
    credits: 120,
    storage: [],
    learnedBooks: [],
    claimedRewards: [],
    potionCd: 0,
    gatherCd: 0,
    warpCd: 0
  };
  syncPlayerDerivedCaps(p);
  p.hp = p.maxHp;
  return p;
}

export function createInitialEnemies(): EnemyState[] {
  return INITIAL_ENEMY_SPAWNS.map((sp) => {
    const tpl = ENEMY_TEMPLATES[sp.archetype];
    return {
      id: sp.id,
      archetype: sp.archetype,
      nameTh: tpl.nameTh,
      level: tpl.level,
      tier: tpl.tier,
      zone: sp.zone,
      material: tpl.material,
      evasion: tpl.evasion,
      accuracy: tpl.accuracy,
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
      slowRatio: 0,
      slowTimer: 0,
      weakenRatio: 0,
      weakenTimer: 0,
      tauntTargetId: null,
      tauntTimer: 0,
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
  const mainPlayer = createPlayerState('player_1', opts.name || 'กานต์', opts.appearance, 0);

  return {
    version: 2,
    time: 0,
    accumulator: 0,
    rngState: opts.seed ?? 20261225,
    player: mainPlayer,
    players: [mainPlayer],
    enemies: createInitialEnemies(),
    loot: [],
    soundTrace: null,
    soundTraces: [],
    tripwires: [],
    telegraphs: [],
    bossEchoes: [],
    tideTime: 0,
    tideLevel: 0,
    tideHigh: false,
    allyVfxReduced: false,
    chatLog: [],
    questStage: 'intro_bua',
    flags: {
      introElapsed: 0,
      introDone: false,
      breakerFlipped: false,
      dummyTracePracticed: false,
      batonUpgraded: false,
      bossDefeated: false,
      tapeDelivered: false,
      fonMet: false,
      pierBossDefeated: false,
      pierQuestStage: 'none',
      pierSmugglersKilled: 0,
      platformSwitchNTimer: 0,
      platformSwitchSTimer: 0,
      platformVaultClaimed: false,
      rewardedStages: []
    },
    events: [],
    screenShakeEnabled: true,
    screenShake: 0,
    nextEntityId: 1
  };
}

export function addPlayerToWorld(
  state: WorldState,
  id: string,
  name: string,
  appearance?: Partial<AppearanceConfig>
): PlayerState | null {
  if (state.players.length >= PARTY_LIMIT) return null;
  const existing = state.players.find((p) => p.id === id);
  if (existing) return existing;
  const created = createPlayerState(id, name, appearance, state.players.length);
  const offset = state.players.length - 1;
  const angle = Math.PI / 4 + offset * 2 * Math.PI / (PARTY_LIMIT - 1);
  const safe = resolveCircleObstacles(
    state.player.x + 1.85 * Math.cos(angle),
    state.player.z + 1.85 * Math.sin(angle),
    created.radius,
    state.flags.breakerFlipped,
    state.tideHigh
  );
  created.x = safe.x;
  created.z = safe.z;
  state.players.push(created);
  return created;
}

export function removePlayerFromWorld(state: WorldState, id: string): void {
  if (state.players.length <= 1) return;
  state.players = state.players.filter((p) => p.id !== id);
  if (state.player.id === id && state.players.length > 0) {
    state.player = state.players[0];
  }
  state.soundTraces = state.soundTraces.filter((t) => t.ownerId !== id);
  state.tripwires = state.tripwires.filter((w) => w.ownerId !== id);
  syncPrimarySoundTraceRef(state);
}

function resolveActor(state: WorldState, actorId?: string): PlayerState {
  if (!actorId) return state.player;
  return state.players.find((p) => p.id === actorId) ?? state.player;
}

function cycleNearestTarget(state: WorldState, p: PlayerState): void {
  if (p.autoAttackTarget) p.path = [];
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
  if (cmd.type === 'toggleAllyVfx') {
    state.allyVfxReduced = !state.allyVfxReduced;
    return;
  }

  const p = resolveActor(state, 'actorId' in cmd ? cmd.actorId : undefined);
  switch (cmd.type) {
    case 'clickGround': {
      p.bufferedStrike = undefined;
      p.autoAttackTarget = false;
      p.path = findPath(p.x, p.z, cmd.x, cmd.z, p.radius, state.flags.breakerFlipped, state.tideHigh);
      break;
    }
    case 'selectTarget': {
      p.bufferedStrike = undefined;
      if (p.autoAttackTarget || cmd.autoAttack) p.path = [];
      p.targetEnemyId = cmd.enemyId;
      p.autoAttackTarget = Boolean(cmd.enemyId && cmd.autoAttack);
      break;
    }
    case 'cycleTarget': {
      cycleNearestTarget(state, p);
      break;
    }
    case 'basicAttack': {
      const target = p.targetEnemyId ? state.enemies.find((e) => e.id === p.targetEnemyId && e.aiPhase !== 'dead') : null;
      const aim = target ? Math.atan2(target.z - p.z, target.x - p.x) : cmd.aimAngle ?? p.facingAngle;
      if (!tryBasicAttack(state, aim, p) && p.attack?.phase === 'recovery') {
        p.bufferedStrike = { until: state.time + 0.16, aimAngle: cmd.aimAngle };
      }
      break;
    }
    case 'useSkill': {
      const target = p.targetEnemyId ? state.enemies.find((e) => e.id === p.targetEnemyId && e.aiPhase !== 'dead') : null;
      const aim = target ? Math.atan2(target.z - p.z, target.x - p.x) : cmd.aimAngle ?? p.facingAngle;
      tryUseSkill(state, cmd.slot, aim, p);
      break;
    }
    case 'dash': {
      tryDash(state, cmd.dirX, cmd.dirZ, p);
      break;
    }
    case 'triggerTrace': {
      tryTriggerSoundTrace(state, p);
      break;
    }
    case 'toggleShareTrace': {
      p.shareTraceWithParty = !p.shareTraceWithParty;
      for (const t of state.soundTraces) {
        if (t.ownerId === p.id) t.sharedWithParty = p.shareTraceWithParty;
      }
      state.events.push({
        type: 'toast',
        playerId: p.id,
        textTh: p.shareTraceWithParty ? 'เปิดอนุญาตให้เพื่อนกด [Q] ใช้รอยเสียงร่วมกันแล้ว' : 'ปิดการแชร์รอยเสียง (ใช้ได้เฉพาะตัวเอง)'
      });
      break;
    }
    case 'interact': {
      interactNearest(state, p);
      break;
    }
    case 'develop':
      develop(state, cmd.choice, p);
      break;
    case 'allocateStat': {
      allocateStatPoint(state, cmd.stat, p);
      break;
    }
    case 'respecStats': {
      respecStatPoints(state, p);
      break;
    }
    case 'chooseSweepMod': {
      chooseSweepMod(state, cmd.mod, p);
      break;
    }
    case 'equipItem': {
      equipInventoryItem(state, cmd.itemId, p);
      break;
    }
    case 'unequipBack': {
      unequipBackSlot(state, p);
      break;
    }
    case 'upgradeBaton': {
      tryUpgradeBatonAtMek(state, p);
      break;
    }
    case 'deliverTape': {
      tryDeliverTapeToBua(state, p);
      break;
    }
    case 'updateAppearance': {
      if (cmd.name && cmd.name.trim()) p.name = cmd.name.trim().slice(0, 18);
      if (cmd.appearance) p.appearance = { ...p.appearance, ...cmd.appearance };
      break;
    }
    case 'sendChat': {
      const clean = cmd.text.trim().slice(0, 120);
      if (!clean) break;
      state.chatLog.push({
        id: `chat_${state.nextEntityId++}`,
        sender: p.name,
        text: clean,
        time: state.time
      });
      if (state.chatLog.length > 24) state.chatLog.shift();
      break;
    }
    case 'useConsumable': {
      useConsumableItem(state, cmd.itemId, p);
      break;
    }
    case 'buyItem': {
      buyShopItem(state, cmd.itemId, cmd.qty ?? 1, p);
      break;
    }
    case 'sellItem': {
      sellInventoryItem(state, cmd.itemId, cmd.qty ?? 1, p);
      break;
    }
    case 'storageDeposit': {
      depositToStorage(state, cmd.itemId, cmd.qty ?? 1, p);
      break;
    }
    case 'storageWithdraw': {
      withdrawFromStorage(state, cmd.itemId, cmd.qty ?? 1, p);
      break;
    }
    case 'promoteJob': {
      promotePlayerJob(state, cmd.branch, p);
      break;
    }
    case 'gatherPull': {
      tryGatherPull(state, p);
      break;
    }
    case 'warpZone': {
      warpPlayerToZone(state, cmd.zone, p);
      break;
    }
    case 'moveAxis':
      break;
  }
}

function approachOrAttack(state: WorldState, p: PlayerState): void {
  const target = state.enemies.find(e => e.id === p.targetEnemyId && e.aiPhase !== 'dead');
  if (!target) {
    p.path = [];
    p.targetEnemyId = null;
    p.autoAttackTarget = false;
    return;
  }

  const dx = target.x - p.x;
  const dz = target.z - p.z;
  const angle = Math.atan2(dz, dx);
  const distance = Math.hypot(dx, dz);
  const { breakerFlipped } = state.flags;
  if (inBasicAttackRange(p, target) &&
      raycastObstaclesDistance(p.x, p.z, angle, distance, breakerFlipped, state.tideHigh) >= distance) {
    // beginAttack clears the route and velocity. Movement resumes only between swings.
    tryBasicAttack(state, angle, p);
    return;
  }

  // Reuse the ground-click route until the monster moves away from its last destination.
  const end = p.path.at(-1);
  if (!end || Math.hypot(target.x - end.x, target.z - end.z) > 0.6) {
    p.path = findPath(p.x, p.z, target.x, target.z, p.radius, breakerFlipped, state.tideHigh);
  }
}

function stepSinglePlayerMovement(
  state: WorldState,
  p: PlayerState,
  moveAxis: { x: number; z: number; aimAngle?: number } | undefined,
  pendingAttack: { aimAngle?: number } | undefined,
  dt: number
): boolean {
  let consumedAttack = false;
  const derived = getDerivedStats(p);

  stepPlayerCombat(state, p, dt);

  if (p.bufferedStrike && (p.bufferedStrike.until < state.time || (moveAxis && Math.hypot(moveAxis.x,moveAxis.z)>0.05))) p.bufferedStrike = undefined;
  if (pendingAttack && p.attack?.phase === 'recovery') {
    p.bufferedStrike = {...pendingAttack, until:state.time + 0.16};
    consumedAttack = true;
  }
  const strike = pendingAttack ?? p.bufferedStrike;
  if (strike && !p.attack && p.dashTimer <= 0 && p.localHitstopTimer <= 0) {
    const target = p.targetEnemyId ? state.enemies.find((e) => e.id === p.targetEnemyId && e.aiPhase !== 'dead') : null;
    const aim = target ? Math.atan2(target.z - p.z, target.x - p.x) : strike.aimAngle ?? p.facingAngle;
    if (tryBasicAttack(state, aim, p)) consumedAttack = true;
  }

  if (!p.attack && p.dashTimer <= 0 && p.localHitstopTimer <= 0) {
    let moveDirX = 0;
    let moveDirZ = 0;

    if (moveAxis && Math.hypot(moveAxis.x, moveAxis.z) > 0.05) {
      const m = Math.hypot(moveAxis.x, moveAxis.z);
      moveDirX = moveAxis.x / m;
      moveDirZ = moveAxis.z / m;
      p.path = [];
      p.autoAttackTarget = false;
    } else if (p.autoAttackTarget) {
      approachOrAttack(state, p);
    }

    if (p.path.length > 0) {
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
        state.flags.breakerFlipped,
        state.tideHigh
      );
      p.vx = (moved.x - p.x) / dt;
      p.vz = (moved.z - p.z) / dt;
      p.x = moved.x;
      p.z = moved.z;
      p.facingAngle = Math.atan2(moveDirZ, moveDirX);
    } else {
      p.vx = 0;
      p.vz = 0;
      // ตรวจดันตัวละครขึ้นที่แห้งอัตโนมัติหากยืนบนทางเดินต่ำตอนน้ำขึ้น
      const safePos = resolveCircleObstacles(p.x, p.z, p.radius, state.flags.breakerFlipped, state.tideHigh);
      p.x = safePos.x;
      p.z = safePos.z;
      if (!p.targetEnemyId && moveAxis?.aimAngle !== undefined) {
        p.facingAngle = moveAxis.aimAngle;
      }
    }
  }

  if (state.loot.length > 0) {
    pickupNearbyLoot(state, 1.15, p);
  }
  return consumedAttack;
}

function stepFixed(
  state: WorldState,
  moveByActor: Map<string, { x: number; z: number; aimAngle?: number }>,
  attackByActor: Map<string, { aimAngle?: number }>,
  dt: number
): void {
  state.time += dt;
  if (state.screenShake > 0) state.screenShake = Math.max(0, state.screenShake - dt * 1.4);
  if (state.flags.platformSwitchNTimer > 0) state.flags.platformSwitchNTimer = Math.max(0, state.flags.platformSwitchNTimer - dt);
  if (state.flags.platformSwitchSTimer > 0) state.flags.platformSwitchSTimer = Math.max(0, state.flags.platformSwitchSTimer - dt);

  // อัปเดตระดับน้ำขึ้น–ลงที่ท่าเรือศิลาเวหา (เริ่มที่น้ำลง 0 -> ขึ้นสูงสุด 1 -> ลง)
  const prevTideHigh = state.tideHigh;
  state.tideTime += dt;
  state.tideLevel = 0.5 - 0.5 * Math.cos((state.tideTime / TIDE_CYCLE_SEC) * Math.PI * 2);
  state.tideHigh = state.tideLevel > 0.55;
  if (prevTideHigh !== state.tideHigh) {
    for (const pl of state.players) {
      if (pl.path.length > 0 && pl.x >= 50) pl.path = [];
    }
  }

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

  for (const drop of state.loot) drop.age += dt;

  for (const pl of state.players) {
    const used = stepSinglePlayerMovement(state, pl, moveByActor.get(pl.id), attackByActor.get(pl.id), dt);
    if (used) attackByActor.delete(pl.id);
  }

  stepTripwires(state, dt);
  stepSoundTraces(state, dt);
  stepAllEnemies(state, dt);
}

export function stepWorldFrame(
  state: WorldState,
  commands: readonly WorldCommand[],
  frameDt: number
): void {
  const clampedDt = Math.min(0.1, Math.max(0, frameDt));
  const moveByActor = new Map<string, { x: number; z: number; aimAngle?: number }>();
  const attackByActor = new Map<string, { aimAngle?: number }>();

  for (const cmd of commands) {
    const aid = ('actorId' in cmd && cmd.actorId) ? cmd.actorId : state.player.id;
    if (cmd.type === 'moveAxis') {
      moveByActor.set(aid, { x: cmd.x, z: cmd.z, aimAngle: cmd.aimAngle });
    } else if (cmd.type === 'basicAttack' && state.accumulator + clampedDt + 1e-9 >= FIXED_DT) {
      attackByActor.set(aid, { aimAngle: cmd.aimAngle });
    } else {
      // A tap between simulation ticks must still start a basic attack.
      applyCommand(state, cmd);
    }
  }

  state.accumulator += clampedDt;
  let steps = 0;
  while (state.accumulator + 1e-9 >= FIXED_DT && steps < 8) {
    stepFixed(state, moveByActor, attackByActor, FIXED_DT);
    state.accumulator = Math.max(0, state.accumulator - FIXED_DT);
    steps++;
  }
}
