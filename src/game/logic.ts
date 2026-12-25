// แกนลอจิกเกมแบบ Pure Deterministic ของ RAN Academy: Overdrive
// แยกขาดจากเอนจินภาพและ DOM — ใช้ Mulberry32 PRNG สำหรับการสุ่มทั้งหมด

import {
  CARD_CATALOG,
  DRAFT_POOL_COMMON,
  DRAFT_POOL_RARE,
  STARTER_DECK_IDS,
  getCardPower,
  getCardSecondary
} from './cards';
import type {
  CardId,
  CardInstance,
  EnemyKind,
  EnemyState,
  GameState,
  InputState,
  PlayerActionAnimKind,
  PlayerState,
  RunNode,
  TelegraphZone
} from './types';

export const ARENA_WIDTH = 1280;
export const ARENA_HEIGHT = 720;
export const ARENA_MIN_X = 90;
export const ARENA_MAX_X = 1190;
export const ARENA_MIN_Y = 145;
export const ARENA_MAX_Y = 610;

const PLAYER_BASE_SPEED = 280;
const HASTE_MULTIPLIER = 1.35;
const DASH_DURATION = 0.18;
const DASH_DISTANCE = 155;
const DASH_SPEED = DASH_DISTANCE / DASH_DURATION;
const DASH_IFRAME = 0.22;
const DASH_COOLDOWN = 0.75;

const SP_REGEN_PER_SEC = 0.45;
const SP_GAIN_ON_MELEE_HIT = 0.35;
const OVERDRIVE_ON_MELEE_HIT = 5;
const OVERDRIVE_ON_CARD_PLAY = 10;
const CARD_REFILL_DELAY = 0.35;
const CUTIN_DURATION = 0.7;
const OVERDRIVE_BLAST_DAMAGE = 110;
const OVERDRIVE_STUN_DURATION = 1.5;

const COMBO_SPECS = {
  1: { damage: 14, arcDeg: 100, range: 92, knockback: 45, cooldown: 0.22, hitstop: 0.022, shake: 3.5 },
  2: { damage: 16, arcDeg: 115, range: 96, knockback: 55, cooldown: 0.22, hitstop: 0.028, shake: 4.5 },
  3: { damage: 26, arcDeg: 180, range: 112, knockback: 145, cooldown: 0.34, hitstop: 0.055, shake: 9.0 }
} as const;

// เครื่องกำเนิดเลขสุ่มแบบ Mulberry32 (Deterministic 100%)
function nextRand(state: GameState): number {
  state.rngState = (state.rngState + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state.rngState ^ (state.rngState >>> 15), 1 | state.rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function randRange(state: GameState, min: number, max: number): number {
  return min + nextRand(state) * (max - min);
}

function shuffleInPlace<T>(state: GameState, items: T[]): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand(state) * (i + 1));
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function allocId(state: GameState, prefix: string): string {
  const id = `${prefix}-${state.nextEntityId}`;
  state.nextEntityId += 1;
  return id;
}

function angleDiffRad(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

function pointToSegmentDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0.0001) return Math.hypot(px - ax, py - ay);
  const t = clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

function createRunNodes(): RunNode[] {
  return [
    {
      id: 'gate_courtyard',
      tier: 1,
      lane: 0,
      type: 'combat',
      nameTh: 'ลานหน้าประตูโรงเรียน',
      subtitleTh: 'เวฟต้อนรับยามค่ำ · การ์ดใหม่ 1 ใน 3',
      themeTint: 0x1e293b,
      nextIds: ['cafeteria', 'infirmary'],
      cleared: false
    },
    {
      id: 'cafeteria',
      tier: 2,
      lane: 0,
      type: 'combat_rare',
      nameTh: 'โรงอาหารสายบู๊',
      subtitleTh: 'ศัตรูหนาแน่น · การันตีการ์ด Rare',
      themeTint: 0x3b1d2e,
      nextIds: ['main_hallway'],
      cleared: false
    },
    {
      id: 'infirmary',
      tier: 2,
      lane: 1,
      type: 'infirmary',
      nameTh: 'ห้องพยาบาล',
      subtitleTh: 'ฟื้น HP +50% · เลือกการ์ดใหม่ 1 ใบ',
      themeTint: 0x133337,
      nextIds: ['main_hallway'],
      cleared: false
    },
    {
      id: 'main_hallway',
      tier: 3,
      lane: 0,
      type: 'combat',
      nameTh: 'โถงทางเดินกลาง',
      subtitleTh: 'ศึกประชิดตัว · รุ่นพี่ไม้เบสบอลบุก',
      themeTint: 0x1e1b4b,
      nextIds: ['coop_shop', 'soccer_field'],
      cleared: false
    },
    {
      id: 'coop_shop',
      tier: 4,
      lane: 0,
      type: 'shop',
      nameTh: 'ร้านสหกรณ์ลับ',
      subtitleTh: 'อัปเกรดการ์ดในเด็ค +40% แรงขึ้น',
      themeTint: 0x362814,
      nextIds: ['rooftop_boss'],
      cleared: false
    },
    {
      id: 'soccer_field',
      tier: 4,
      lane: 1,
      type: 'elite',
      nameTh: 'สนามฟุตบอลยามค่ำ',
      subtitleTh: 'ศัตรู Elite · การันตีการ์ด Rare+ & ฮีล +20',
      themeTint: 0x122b23,
      nextIds: ['rooftop_boss'],
      cleared: false
    },
    {
      id: 'rooftop_boss',
      tier: 5,
      lane: 0,
      type: 'boss',
      nameTh: 'ดาดฟ้าสถาบัน',
      subtitleTh: 'บอสหัวโจก — พี่สิงห์เหล็ก (2 เฟส!)',
      themeTint: 0x3f0e1c,
      nextIds: [],
      cleared: false
    }
  ];
}

function createInitialPlayer(): PlayerState {
  return {
    x: 420,
    y: 380,
    vx: 0,
    vy: 0,
    radius: 22,
    aimAngle: 0,
    facing: 1,
    hp: 120,
    maxHp: 120,
    shield: 0,
    shieldTimer: 0,
    reflectDamage: 0,
    sp: 3,
    maxSp: 6,
    overdrive: 0,
    maxOverdrive: 100,
    dashTimer: 0,
    dashCooldown: 0,
    dashDirX: 1,
    dashDirY: 0,
    iframeTimer: 0,
    comboStep: 0,
    comboResetTimer: 0,
    attackCooldown: 0,
    attackAnimTimer: 0,
    attackAnimDuration: 0.26,
    actionAnimKind: 'none',
    actionAnimTimer: 0,
    actionAnimDuration: 0.26,
    hasteTimer: 0,
    hitFlashTimer: 0,
    animState: 'idle',
    animTime: 0,
    comboCount: 0,
    comboDecayTimer: 0
  };
}

function createStarterMasterDeck(state: GameState): CardInstance[] {
  return STARTER_DECK_IDS.map((defId) => ({
    uid: allocId(state, 'card'),
    defId,
    upgraded: false
  }));
}

function drawCardIntoSlot(state: GameState, slot: number): void {
  const { deck } = state;
  if (deck.hand[slot] !== null) return;
  if (deck.drawPile.length === 0 && deck.discardPile.length > 0) {
    deck.drawPile = [...deck.discardPile];
    deck.discardPile = [];
    shuffleInPlace(state, deck.drawPile);
  }
  const next = deck.drawPile.pop() ?? null;
  deck.hand[slot] = next;
  deck.slotRefillTimers[slot] = 0;
}

function resetCombatDeck(state: GameState): void {
  const copies = state.deck.masterDeck.map((c) => ({ ...c }));
  shuffleInPlace(state, copies);
  state.deck.drawPile = copies;
  state.deck.discardPile = [];
  state.deck.hand = [null, null, null, null];
  state.deck.slotRefillTimers = [0, 0, 0, 0];
  for (let i = 0; i < 4; i++) {
    drawCardIntoSlot(state, i);
  }
}

function createEnemy(state: GameState, kind: EnemyKind, x: number, y: number): EnemyState {
  if (kind === 'brawler') {
    return {
      id: allocId(state, 'en'),
      kind,
      nameTh: 'นักเรียนสายหมัด',
      x,
      y,
      vx: 0,
      vy: 0,
      knockVx: 0,
      knockVy: 0,
      radius: 22,
      facing: -1,
      hp: 55,
      maxHp: 55,
      speed: 145,
      damage: 12,
      attackCooldown: randRange(state, 0.35, 0.9),
      windupTimer: 0,
      windupDuration: 0.35,
      strikeAnimTimer: 0,
      strikeAnimDuration: 0.28,
      strikeKind: 'punch',
      dashTimer: 0,
      dashDirX: 0,
      dashDirY: 0,
      stunTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      burnTickAccum: 0,
      hitFlashTimer: 0,
      animTime: randRange(state, 0, 3),
      bossPhase: 1,
      bossPatternIndex: 0,
      telegraphId: null
    };
  }
  if (kind === 'bruiser') {
    return {
      id: allocId(state, 'en'),
      kind,
      nameTh: 'รุ่นพี่ไม้เบสบอล',
      x,
      y,
      vx: 0,
      vy: 0,
      knockVx: 0,
      knockVy: 0,
      radius: 28,
      facing: -1,
      hp: 105,
      maxHp: 105,
      speed: 105,
      damage: 22,
      attackCooldown: randRange(state, 0.6, 1.2),
      windupTimer: 0,
      windupDuration: 0.85,
      strikeAnimTimer: 0,
      strikeAnimDuration: 0.34,
      strikeKind: 'slam',
      dashTimer: 0,
      dashDirX: 0,
      dashDirY: 0,
      stunTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      burnTickAccum: 0,
      hitFlashTimer: 0,
      animTime: randRange(state, 0, 3),
      bossPhase: 1,
      bossPatternIndex: 0,
      telegraphId: null
    };
  }
  if (kind === 'striker') {
    return {
      id: allocId(state, 'en'),
      kind,
      nameTh: 'นักวิ่งพุ่งชน',
      x,
      y,
      vx: 0,
      vy: 0,
      knockVx: 0,
      knockVy: 0,
      radius: 21,
      facing: -1,
      hp: 70,
      maxHp: 70,
      speed: 165,
      damage: 18,
      attackCooldown: randRange(state, 0.5, 1.1),
      windupTimer: 0,
      windupDuration: 0.75,
      strikeAnimTimer: 0,
      strikeAnimDuration: 0.3,
      strikeKind: 'dash',
      dashTimer: 0,
      dashDirX: 0,
      dashDirY: 0,
      stunTimer: 0,
      burnTimer: 0,
      burnDps: 0,
      burnTickAccum: 0,
      hitFlashTimer: 0,
      animTime: randRange(state, 0, 3),
      bossPhase: 1,
      bossPatternIndex: 0,
      telegraphId: null
    };
  }
  // บอสหัวโจกดาดฟ้า — พี่สิงห์เหล็ก
  return {
    id: allocId(state, 'boss'),
    kind: 'boss',
    nameTh: 'พี่สิงห์เหล็ก (หัวโจกดาดฟ้า)',
    x,
    y,
    vx: 0,
    vy: 0,
    knockVx: 0,
    knockVy: 0,
    radius: 38,
    facing: -1,
    hp: 520,
    maxHp: 520,
    speed: 115,
    damage: 26,
    attackCooldown: 1.0,
    windupTimer: 0,
    windupDuration: 0.85,
    strikeAnimTimer: 0,
    strikeAnimDuration: 0.36,
    strikeKind: 'slam',
    dashTimer: 0,
    dashDirX: 0,
    dashDirY: 0,
    stunTimer: 0,
    burnTimer: 0,
    burnDps: 0,
    burnTickAccum: 0,
    hitFlashTimer: 0,
    animTime: 0,
    bossPhase: 1,
    bossPatternIndex: 0,
    telegraphId: null
  };
}

function getWaveComposition(nodeId: string, wave: number): EnemyKind[] {
  if (nodeId === 'gate_courtyard') {
    return wave === 1 ? ['brawler', 'brawler', 'bruiser'] : ['brawler', 'striker', 'bruiser', 'brawler'];
  }
  if (nodeId === 'cafeteria') {
    return wave === 1 ? ['brawler', 'striker', 'bruiser'] : ['bruiser', 'striker', 'striker', 'brawler'];
  }
  if (nodeId === 'main_hallway') {
    return wave === 1 ? ['bruiser', 'brawler', 'striker', 'brawler'] : ['bruiser', 'bruiser', 'striker', 'striker'];
  }
  if (nodeId === 'soccer_field') {
    return wave === 1 ? ['bruiser', 'striker', 'striker', 'brawler'] : ['bruiser', 'bruiser', 'striker', 'striker', 'brawler'];
  }
  if (nodeId === 'rooftop_boss') {
    return ['boss', 'brawler', 'striker'];
  }
  return ['brawler', 'bruiser'];
}

function spawnWave(state: GameState, nodeId: string, wave: number): void {
  const kinds = getWaveComposition(nodeId, wave);
  const count = kinds.length;
  kinds.forEach((kind, idx) => {
    let x: number;
    let y: number;
    if (kind === 'boss') {
      x = 960;
      y = 380;
    } else {
      // เกิดกระจายฝั่งขวาและขอบลาน ห่างจากผู้เล่นเพื่อความยุติธรรม
      const angle = ((idx + 0.5) / Math.max(1, count)) * Math.PI * 1.4 - Math.PI * 0.7;
      x = clamp(920 + Math.cos(angle) * 210 + randRange(state, -35, 35), ARENA_MIN_X + 60, ARENA_MAX_X - 40);
      y = clamp(380 + Math.sin(angle) * 180 + randRange(state, -30, 30), ARENA_MIN_Y + 30, ARENA_MAX_Y - 30);
      if (Math.hypot(x - state.player.x, y - state.player.y) < 220) {
        x = state.player.x < 640 ? ARENA_MAX_X - 80 : ARENA_MIN_X + 80;
      }
    }
    state.enemies.push(createEnemy(state, kind, x, y));
  });
}

function enterCombatNode(state: GameState, node: RunNode): void {
  state.currentNodeId = node.id;
  state.phase = 'combat';
  state.currentWave = 1;
  state.totalWaves = node.type === 'boss' ? 1 : 2;
  state.waveSpawnDelay = 0;
  state.enemies = [];
  state.telegraphs = [];
  state.projectiles = [];
  state.hitstopTimer = 0;
  state.cutInTimer = 0;
  state.cutInPendingBlast = false;

  // จัดตำแหน่งผู้เล่นและเติม SP พื้นฐานประจำห้อง (3 SP)
  state.player.x = 340;
  state.player.y = 380;
  state.player.vx = 0;
  state.player.vy = 0;
  state.player.facing = 1;
  state.player.aimAngle = 0;
  state.player.sp = Math.max(3, Math.min(state.player.maxSp, state.player.sp));
  state.player.shield = 0;
  state.player.shieldTimer = 0;
  state.player.dashTimer = 0;
  state.player.dashCooldown = 0;
  state.player.iframeTimer = 0;
  state.player.comboStep = 0;
  state.player.attackCooldown = 0;

  resetCombatDeck(state);
  spawnWave(state, node.id, 1);
}

function generateDraftOptions(state: GameState, guaranteeRare: boolean, upgradedRare: boolean): CardInstance[] {
  const pool: CardId[] = [];
  const rarePool = [...DRAFT_POOL_RARE];
  const commonPool = [...DRAFT_POOL_COMMON];
  shuffleInPlace(state, rarePool);
  shuffleInPlace(state, commonPool);

  if (guaranteeRare) {
    pool.push(rarePool[0], rarePool[1], commonPool[0]);
  } else {
    pool.push(rarePool[0], commonPool[0], commonPool[1]);
  }

  return pool.map((defId, idx) => ({
    uid: allocId(state, 'draft'),
    defId,
    upgraded: upgradedRare && idx === 0
  }));
}

function damageEnemy(
  state: GameState,
  enemy: EnemyState,
  amount: number,
  opts: {
    crit?: boolean;
    knockDirX?: number;
    knockDirY?: number;
    knockSpeed?: number;
    stun?: number;
    colorHex?: string;
    countsForCombo?: boolean;
  } = {}
): void {
  const dmg = Math.max(1, Math.round(amount));
  enemy.hp -= dmg;
  enemy.hitFlashTimer = 0.14;
  state.stats.damageDealt += dmg;

  if (opts.knockSpeed && opts.knockSpeed > 0) {
    // บอสทนแรงกระเด็นได้ดีกว่าศัตรูทั่วไป
    const resist = enemy.kind === 'boss' ? 0.25 : enemy.kind === 'bruiser' ? 0.6 : 1.0;
    enemy.knockVx = (opts.knockDirX ?? 0) * opts.knockSpeed * resist;
    enemy.knockVy = (opts.knockDirY ?? 0) * opts.knockSpeed * resist;
  }

  if (opts.stun && opts.stun > 0) {
    const stunDur = enemy.kind === 'boss' ? opts.stun * 0.55 : opts.stun;
    enemy.stunTimer = Math.max(enemy.stunTimer, stunDur);
    // สตันยกเลิกวงเตือนของลูกน้องได้
    if (enemy.kind !== 'boss' && enemy.telegraphId) {
      state.telegraphs = state.telegraphs.filter((t) => t.id !== enemy.telegraphId);
      enemy.telegraphId = null;
      enemy.windupTimer = 0;
    }
  }

  if (opts.countsForCombo !== false) {
    state.player.comboCount += 1;
    state.player.comboDecayTimer = 3.2;
    if (state.player.comboCount > state.stats.maxCombo) {
      state.stats.maxCombo = state.player.comboCount;
    }
  }

  state.events.push({
    type: 'hit',
    x: enemy.x,
    y: enemy.y - 34,
    amount: dmg,
    crit: Boolean(opts.crit),
    colorHex: opts.colorHex,
    enemyId: enemy.id
  });
}

function cleanupDefeatedEnemies(state: GameState): void {
  const alive: EnemyState[] = [];
  for (const enemy of state.enemies) {
    if (enemy.hp <= 0) {
      state.stats.enemiesDefeated += 1;
      state.events.push({ type: 'enemyKo', x: enemy.x, y: enemy.y, kind: enemy.kind });
      if (enemy.telegraphId) {
        state.telegraphs = state.telegraphs.filter((t) => t.id !== enemy.telegraphId);
      }
    } else {
      alive.push(enemy);
    }
  }
  state.enemies = alive;
}

function damagePlayer(state: GameState, rawDamage: number, attackerEnemy?: EnemyState): void {
  const p = state.player;
  if (p.iframeTimer > 0 || state.phase !== 'combat') return;

  let remaining = Math.max(1, Math.round(rawDamage));
  let blocked = 0;

  if (p.shield > 0) {
    blocked = Math.min(p.shield, remaining);
    p.shield -= blocked;
    remaining -= blocked;

    let reflected = 0;
    if (attackerEnemy && attackerEnemy.hp > 0 && p.reflectDamage > 0) {
      reflected = p.reflectDamage;
      damageEnemy(state, attackerEnemy, reflected, {
        crit: true,
        colorHex: '#22d3ee',
        countsForCombo: true
      });
    }
    state.events.push({ type: 'shieldBlock', x: p.x, y: p.y, reflected });
  }

  if (remaining > 0) {
    p.hp = Math.max(0, p.hp - remaining);
    p.hitFlashTimer = 0.22;
    p.comboCount = 0;
    p.comboDecayTimer = 0;
    state.screenShake = Math.max(state.screenShake, 9);
    state.events.push({ type: 'playerHurt', x: p.x, y: p.y, amount: remaining, blocked });

    if (p.hp <= 0) {
      state.phase = 'defeat';
      state.events.push({ type: 'defeat' });
    }
  }
}

function spawnCircleTelegraph(
  state: GameState,
  enemy: EnemyState,
  tx: number,
  ty: number,
  radius: number,
  duration: number,
  damage: number
): TelegraphZone {
  const tg: TelegraphZone = {
    id: allocId(state, 'tg'),
    enemyId: enemy.id,
    kind: 'circle',
    x: clamp(tx, ARENA_MIN_X + 20, ARENA_MAX_X - 20),
    y: clamp(ty, ARENA_MIN_Y + 20, ARENA_MAX_Y - 20),
    angle: 0,
    radius,
    length: 0,
    width: 0,
    ringCurrentRadius: 0,
    ringMaxRadius: 0,
    ringThickness: 0,
    elapsed: 0,
    duration,
    damage,
    detonated: false,
    hitPlayer: false
  };
  state.telegraphs.push(tg);
  enemy.telegraphId = tg.id;
  state.events.push({ type: 'telegraphStart', kind: 'circle', x: tg.x, y: tg.y });
  return tg;
}

function spawnLineTelegraph(
  state: GameState,
  enemy: EnemyState,
  angle: number,
  length: number,
  width: number,
  duration: number,
  damage: number
): TelegraphZone {
  const tg: TelegraphZone = {
    id: allocId(state, 'tg'),
    enemyId: enemy.id,
    kind: 'line',
    x: enemy.x,
    y: enemy.y,
    angle,
    radius: 0,
    length,
    width,
    ringCurrentRadius: 0,
    ringMaxRadius: 0,
    ringThickness: 0,
    elapsed: 0,
    duration,
    damage,
    detonated: false,
    hitPlayer: false
  };
  state.telegraphs.push(tg);
  enemy.telegraphId = tg.id;
  state.events.push({ type: 'telegraphStart', kind: 'line', x: tg.x, y: tg.y });
  return tg;
}

function spawnRingTelegraph(
  state: GameState,
  enemy: EnemyState,
  maxRadius: number,
  thickness: number,
  duration: number,
  damage: number
): TelegraphZone {
  const tg: TelegraphZone = {
    id: allocId(state, 'tg'),
    enemyId: enemy.id,
    kind: 'ring',
    x: enemy.x,
    y: enemy.y,
    angle: 0,
    radius: 0,
    length: 0,
    width: 0,
    ringCurrentRadius: 36,
    ringMaxRadius: maxRadius,
    ringThickness: thickness,
    elapsed: 0,
    duration,
    damage,
    detonated: false,
    hitPlayer: false
  };
  state.telegraphs.push(tg);
  state.events.push({ type: 'telegraphStart', kind: 'ring', x: tg.x, y: tg.y });
  return tg;
}

function setPlayerActionAnim(p: PlayerState, kind: PlayerActionAnimKind, duration: number): void {
  p.actionAnimKind = kind;
  p.actionAnimDuration = duration;
  p.actionAnimTimer = duration;
  p.attackAnimDuration = duration;
  p.attackAnimTimer = duration;
  p.animState = 'attack';
}

function executeMeleeAttack(state: GameState): void {
  const p = state.player;
  const nextStep = (p.comboResetTimer > 0 ? ((p.comboStep % 3) + 1) : 1) as 1 | 2 | 3;
  const spec = COMBO_SPECS[nextStep];
  const hasteFactor = p.hasteTimer > 0 ? HASTE_MULTIPLIER : 1;

  p.comboStep = nextStep;
  p.comboResetTimer = 0.78;
  p.attackCooldown = spec.cooldown / hasteFactor;
  const animDur = nextStep === 3 ? 0.38 : 0.26;
  setPlayerActionAnim(p, nextStep === 3 ? 'slash3' : nextStep === 2 ? 'slash2' : 'slash1', animDur);

  // ก้าวพุ่งฟันเล็กน้อยเพื่อให้ความรู้สึกกระชับแบบ Hades
  const cos = Math.cos(p.aimAngle);
  const sin = Math.sin(p.aimAngle);
  p.x = clamp(p.x + cos * 8, ARENA_MIN_X, ARENA_MAX_X);
  p.y = clamp(p.y + sin * 8, ARENA_MIN_Y, ARENA_MAX_Y);
  p.facing = cos >= 0 ? 1 : -1;

  state.events.push({
    type: 'slash',
    x: p.x,
    y: p.y,
    angle: p.aimAngle,
    step: nextStep,
    range: spec.range,
    arcDeg: spec.arcDeg
  });

  const halfArcRad = ((spec.arcDeg * Math.PI) / 180) * 0.5;
  let hitAny = false;

  for (const enemy of state.enemies) {
    const dx = enemy.x - p.x;
    const dy = enemy.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist > spec.range + enemy.radius) continue;

    const angToEnemy = Math.atan2(dy, dx);
    const diff = angleDiffRad(angToEnemy, p.aimAngle);
    if (diff <= halfArcRad || dist <= enemy.radius + 26) {
      hitAny = true;
      const nx = dist > 0.01 ? dx / dist : cos;
      const ny = dist > 0.01 ? dy / dist : sin;
      damageEnemy(state, enemy, spec.damage, {
        crit: nextStep === 3,
        knockDirX: nx,
        knockDirY: ny,
        knockSpeed: spec.knockback,
        colorHex: nextStep === 3 ? '#facc15' : '#f8fafc'
      });

      p.sp = Math.min(p.maxSp, p.sp + SP_GAIN_ON_MELEE_HIT);
      p.overdrive = Math.min(p.maxOverdrive, p.overdrive + OVERDRIVE_ON_MELEE_HIT);
    }
  }

  if (hitAny) {
    state.hitstopTimer = Math.max(state.hitstopTimer, spec.hitstop);
    state.screenShake = Math.max(state.screenShake, spec.shake);
  }
  cleanupDefeatedEnemies(state);
}

function executeCardEffect(state: GameState, card: CardInstance): void {
  const p = state.player;
  const power = getCardPower(card);
  const secondary = getCardSecondary(card);
  const cos = Math.cos(p.aimAngle);
  const sin = Math.sin(p.aimAngle);

  switch (card.defId) {
    case 'chain_volt': {
      setPlayerActionAnim(p, 'cast', 0.34);
      // ชิ่งสายฟ้าสูงสุด 4 ตัวใกล้ที่สุดจากผู้เล่น
      const maxTargets = secondary;
      const hitIds = new Set<string>();
      const points: Array<{ x: number; y: number }> = [{ x: p.x, y: p.y - 28 }];
      let originX = p.x;
      let originY = p.y;

      for (let i = 0; i < maxTargets; i++) {
        let best: EnemyState | null = null;
        let bestDist = i === 0 ? 440 : 300;
        for (const en of state.enemies) {
          if (hitIds.has(en.id) || en.hp <= 0) continue;
          const d = Math.hypot(en.x - originX, en.y - originY);
          if (d < bestDist) {
            bestDist = d;
            best = en;
          }
        }
        if (!best) break;
        hitIds.add(best.id);
        points.push({ x: best.x, y: best.y - 26 });
        damageEnemy(state, best, power, {
          crit: card.upgraded,
          stun: 0.5,
          colorHex: '#38bdf8'
        });
        originX = best.x;
        originY = best.y;
      }

      // ถ้าไม่มีศัตรูในระยะ ยิงสายฟ้าพุ่งไปตามทิศเล็งเพื่อความสวยงาม
      if (points.length === 1) {
        points.push({ x: p.x + cos * 220, y: p.y + sin * 220 - 20 });
      }
      state.events.push({ type: 'chainLightning', points });
      state.screenShake = Math.max(state.screenShake, 6);
      state.hitstopTimer = Math.max(state.hitstopTimer, 0.032);
      break;
    }

    case 'crimson_cyclone': {
      setPlayerActionAnim(p, 'cyclone', 0.42);
      const radius = secondary;
      state.events.push({ type: 'cyclone', x: p.x, y: p.y, radius });
      for (const en of state.enemies) {
        const dx = en.x - p.x;
        const dy = en.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= radius + en.radius) {
          const nx = dist > 0.01 ? dx / dist : cos;
          const ny = dist > 0.01 ? dy / dist : sin;
          damageEnemy(state, en, power, {
            crit: true,
            knockDirX: nx,
            knockDirY: ny,
            knockSpeed: 230,
            colorHex: '#f43f5e'
          });
        }
      }
      state.screenShake = Math.max(state.screenShake, 8);
      state.hitstopTimer = Math.max(state.hitstopTimer, 0.045);
      break;
    }

    case 'phantom_piercer': {
      setPlayerActionAnim(p, 'pierce', 0.32);
      const dist = secondary;
      const fromX = p.x;
      const fromY = p.y;
      const toX = clamp(p.x + cos * dist, ARENA_MIN_X, ARENA_MAX_X);
      const toY = clamp(p.y + sin * dist, ARENA_MIN_Y, ARENA_MAX_Y);
      p.x = toX;
      p.y = toY;
      p.iframeTimer = Math.max(p.iframeTimer, 0.30);
      p.facing = cos >= 0 ? 1 : -1;

      for (const en of state.enemies) {
        if (pointToSegmentDist(en.x, en.y, fromX, fromY, toX, toY) <= en.radius + 36) {
          damageEnemy(state, en, power, {
            crit: true,
            knockDirX: cos,
            knockDirY: sin,
            knockSpeed: 120,
            colorHex: '#c084fc'
          });
        }
      }
      state.events.push({ type: 'piercer', fromX, fromY, toX, toY });
      state.events.push({ type: 'dash', x: fromX, y: fromY, dirX: cos, dirY: sin, isPiercer: true });
      state.screenShake = Math.max(state.screenShake, 6);
      break;
    }

    case 'iron_counter': {
      setPlayerActionAnim(p, 'guard', 0.38);
      p.shield += power;
      p.shieldTimer = 4.0;
      p.reflectDamage = Math.max(p.reflectDamage, secondary);
      state.events.push({ type: 'shieldBlock', x: p.x, y: p.y, reflected: 0 });
      break;
    }

    case 'blaze_arc': {
      setPlayerActionAnim(p, 'cleave', 0.34);
      const speed = 620;
      state.projectiles.push({
        id: allocId(state, 'proj'),
        x: p.x + cos * 26,
        y: p.y + sin * 26,
        vx: cos * speed,
        vy: sin * speed,
        angle: p.aimAngle,
        radius: 44,
        damage: power,
        burnDps: secondary / 3,
        burnDuration: 3.0,
        distanceTraveled: 0,
        maxDistance: 340,
        hitEnemyIds: [],
        colorHex: '#fb923c'
      });
      state.events.push({ type: 'blazeArc', x: p.x, y: p.y, angle: p.aimAngle });
      state.screenShake = Math.max(state.screenShake, 5);
      break;
    }

    case 'adrenaline': {
      setPlayerActionAnim(p, 'cast', 0.3);
      p.hasteTimer = Math.max(p.hasteTimer, 4.0);
      p.sp = Math.min(p.maxSp, p.sp + secondary);
      // เติมช่องมือที่ว่างทันที
      for (let i = 0; i < 4; i++) {
        if (state.deck.hand[i] === null) drawCardIntoSlot(state, i);
      }
      break;
    }

    case 'thunder_step': {
      setPlayerActionAnim(p, 'pierce', 0.32);
      const fromX = p.x;
      const fromY = p.y;
      const toX = clamp(p.x + cos * 195, ARENA_MIN_X, ARENA_MAX_X);
      const toY = clamp(p.y + sin * 195, ARENA_MIN_Y, ARENA_MAX_Y);
      p.x = toX;
      p.y = toY;
      p.iframeTimer = Math.max(p.iframeTimer, 0.26);
      p.facing = cos >= 0 ? 1 : -1;

      const radius = secondary;
      for (const en of state.enemies) {
        if (Math.hypot(en.x - toX, en.y - toY) <= radius + en.radius) {
          damageEnemy(state, en, power, {
            crit: true,
            stun: 0.45,
            colorHex: '#60a5fa'
          });
        }
      }
      state.events.push({ type: 'thunderStep', fromX, fromY, toX, toY, radius });
      state.screenShake = Math.max(state.screenShake, 7);
      break;
    }

    case 'blood_fang': {
      setPlayerActionAnim(p, 'cleave', 0.36);
      const range = 150;
      const halfArc = (150 * Math.PI) / 360;
      state.events.push({ type: 'slash', x: p.x, y: p.y, angle: p.aimAngle, step: 3, range, arcDeg: 150 });
      for (const en of state.enemies) {
        const dx = en.x - p.x;
        const dy = en.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= range + en.radius && (angleDiffRad(Math.atan2(dy, dx), p.aimAngle) <= halfArc || dist <= en.radius + 32)) {
          damageEnemy(state, en, power, {
            crit: true,
            knockDirX: dist > 0.01 ? dx / dist : cos,
            knockDirY: dist > 0.01 ? dy / dist : sin,
            knockSpeed: 130,
            colorHex: '#fb7185'
          });
        }
      }
      const healed = Math.min(p.maxHp - p.hp, secondary);
      p.hp = Math.min(p.maxHp, p.hp + secondary);
      state.events.push({ type: 'heal', x: p.x, y: p.y, amount: Math.max(secondary, healed) });
      state.hitstopTimer = Math.max(state.hitstopTimer, 0.04);
      break;
    }

    case 'blade_storm': {
      setPlayerActionAnim(p, 'cyclone', 0.46);
      const radius = 220;
      state.events.push({ type: 'cyclone', x: p.x, y: p.y, radius });
      for (const en of state.enemies) {
        const dx = en.x - p.x;
        const dy = en.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= radius + en.radius) {
          damageEnemy(state, en, power, {
            crit: true,
            knockDirX: dist > 0.01 ? dx / dist : cos,
            knockDirY: dist > 0.01 ? dy / dist : sin,
            knockSpeed: 240,
            colorHex: '#f59e0b'
          });
        }
      }
      p.overdrive = Math.min(p.maxOverdrive, p.overdrive + secondary);
      state.screenShake = Math.max(state.screenShake, 11);
      state.hitstopTimer = Math.max(state.hitstopTimer, 0.055);
      break;
    }

    case 'overcharge': {
      setPlayerActionAnim(p, 'cast', 0.32);
      p.overdrive = Math.min(p.maxOverdrive, p.overdrive + power);
      p.shield += secondary;
      p.shieldTimer = Math.max(p.shieldTimer, 4.0);
      for (let i = 0; i < 4; i++) {
        if (state.deck.hand[i] === null) drawCardIntoSlot(state, i);
      }
      break;
    }

    case 'overdrive_ult':
      break;
  }

  cleanupDefeatedEnemies(state);
}

function detonateOverdriveBlast(state: GameState): void {
  const targets = state.enemies.map((e) => ({ x: e.x, y: e.y }));
  state.events.push({
    type: 'overdriveBlast',
    x: state.player.x,
    y: state.player.y,
    targets
  });

  // ล้างวงเตือนที่กำลังจะระเบิดทั้งหมดเพื่อจังหวะพลิกเกมสุดมันส์
  state.telegraphs = [];
  for (const en of state.enemies) {
    en.telegraphId = null;
    en.windupTimer = 0;
    damageEnemy(state, en, OVERDRIVE_BLAST_DAMAGE, {
      crit: true,
      stun: OVERDRIVE_STUN_DURATION,
      colorHex: '#facc15'
    });
  }
  state.screenShake = 16;
  state.hitstopTimer = 0.06;
  cleanupDefeatedEnemies(state);
}

function updateProjectiles(state: GameState, dt: number): void {
  const remaining = [];
  for (const proj of state.projectiles) {
    const stepX = proj.vx * dt;
    const stepY = proj.vy * dt;
    proj.x += stepX;
    proj.y += stepY;
    proj.distanceTraveled += Math.hypot(stepX, stepY);

    for (const en of state.enemies) {
      if (proj.hitEnemyIds.includes(en.id)) continue;
      if (Math.hypot(en.x - proj.x, en.y - proj.y) <= proj.radius + en.radius) {
        proj.hitEnemyIds.push(en.id);
        damageEnemy(state, en, proj.damage, {
          crit: true,
          colorHex: proj.colorHex
        });
        en.burnTimer = Math.max(en.burnTimer, proj.burnDuration);
        en.burnDps = Math.max(en.burnDps, proj.burnDps);
      }
    }

    const insideArena =
      proj.x >= ARENA_MIN_X - 40 &&
      proj.x <= ARENA_MAX_X + 40 &&
      proj.y >= ARENA_MIN_Y - 40 &&
      proj.y <= ARENA_MAX_Y + 40;

    if (proj.distanceTraveled < proj.maxDistance && insideArena) {
      remaining.push(proj);
    }
  }
  state.projectiles = remaining;
  cleanupDefeatedEnemies(state);
}

function updateTelegraphs(state: GameState, dt: number): void {
  const p = state.player;
  const active: TelegraphZone[] = [];

  for (const tg of state.telegraphs) {
    tg.elapsed += dt;
    const owner = state.enemies.find((e) => e.id === tg.enemyId);

    if (tg.kind === 'ring') {
      const progress = clamp(tg.elapsed / tg.duration, 0, 1);
      tg.ringCurrentRadius = 36 + (tg.ringMaxRadius - 36) * progress;
      const dist = Math.hypot(p.x - tg.x, p.y - tg.y);
      if (!tg.hitPlayer && Math.abs(dist - tg.ringCurrentRadius) <= tg.ringThickness * 0.5 + p.radius * 0.4) {
        if (p.iframeTimer <= 0) {
          tg.hitPlayer = true;
          damagePlayer(state, tg.damage, owner);
        }
      }
      if (tg.elapsed < tg.duration) {
        active.push(tg);
      } else {
        state.events.push({ type: 'telegraphDetonate', kind: 'ring', x: tg.x, y: tg.y, radius: tg.ringMaxRadius });
      }
      continue;
    }

    if (tg.elapsed >= tg.duration && !tg.detonated) {
      tg.detonated = true;
      if (owner && owner.telegraphId === tg.id) {
        owner.telegraphId = null;
      }

      if (tg.kind === 'circle') {
        const dist = Math.hypot(p.x - tg.x, p.y - tg.y);
        if (dist <= tg.radius + p.radius * 0.6) {
          damagePlayer(state, tg.damage, owner);
        }
        if (owner && owner.hp > 0) {
          owner.strikeKind = 'slam';
          owner.strikeAnimDuration = 0.34;
          owner.strikeAnimTimer = 0.34;
        }
        state.events.push({ type: 'telegraphDetonate', kind: 'circle', x: tg.x, y: tg.y, radius: tg.radius });
        state.screenShake = Math.max(state.screenShake, 7);
      } else if (tg.kind === 'line') {
        const endX = tg.x + Math.cos(tg.angle) * tg.length;
        const endY = tg.y + Math.sin(tg.angle) * tg.length;
        const dist = pointToSegmentDist(p.x, p.y, tg.x, tg.y, endX, endY);
        if (dist <= tg.width * 0.5 + p.radius * 0.5) {
          damagePlayer(state, tg.damage, owner);
        }
        if (owner && owner.hp > 0) {
          owner.x = clamp(endX, ARENA_MIN_X + 20, ARENA_MAX_X - 20);
          owner.y = clamp(endY, ARENA_MIN_Y + 20, ARENA_MAX_Y - 20);
          owner.strikeKind = 'dash';
          owner.strikeAnimDuration = 0.3;
          owner.strikeAnimTimer = 0.3;
        }
        state.events.push({ type: 'telegraphDetonate', kind: 'line', x: endX, y: endY, radius: tg.width });
        state.screenShake = Math.max(state.screenShake, 6);
      }
      continue;
    }

    active.push(tg);
  }

  state.telegraphs = active;
}

function updateEnemies(state: GameState, dt: number): void {
  const p = state.player;

  for (const en of state.enemies) {
    en.animTime += dt;
    en.vx = 0;
    en.vy = 0;
    if (en.hitFlashTimer > 0) en.hitFlashTimer = Math.max(0, en.hitFlashTimer - dt);
    if (en.strikeAnimTimer > 0) en.strikeAnimTimer = Math.max(0, en.strikeAnimTimer - dt);

    // ไฟเผาต่อเนื่องจาก Blaze Arc
    if (en.burnTimer > 0) {
      en.burnTimer = Math.max(0, en.burnTimer - dt);
      en.burnTickAccum += dt;
      if (en.burnTickAccum >= 0.5) {
        en.burnTickAccum -= 0.5;
        damageEnemy(state, en, Math.max(2, en.burnDps * 0.5), {
          crit: false,
          colorHex: '#fb923c',
          countsForCombo: false
        });
      }
      if (en.hp <= 0) continue;
    }

    // แรงกระเด็น Knockback
    if (Math.hypot(en.knockVx, en.knockVy) > 5) {
      en.x = clamp(en.x + en.knockVx * dt, ARENA_MIN_X + 16, ARENA_MAX_X - 16);
      en.y = clamp(en.y + en.knockVy * dt, ARENA_MIN_Y + 16, ARENA_MAX_Y - 16);
      const decay = Math.exp(-10 * dt);
      en.knockVx *= decay;
      en.knockVy *= decay;
    } else {
      en.knockVx = 0;
      en.knockVy = 0;
    }

    if (en.stunTimer > 0) {
      en.stunTimer = Math.max(0, en.stunTimer - dt);
      continue;
    }

    // บอสเข้าเฟส 2 ทันทีเมื่อ HP <= 50%
    if (en.kind === 'boss' && en.bossPhase === 1 && en.hp <= en.maxHp * 0.5) {
      en.bossPhase = 2;
      en.strikeKind = 'roar';
      en.strikeAnimDuration = 0.45;
      en.strikeAnimTimer = 0.45;
      state.events.push({ type: 'bossPhase2', x: en.x, y: en.y });
      state.screenShake = Math.max(state.screenShake, 12);
      spawnRingTelegraph(state, en, 380, 48, 1.25, 24);
      en.attackCooldown = 1.4;
      continue;
    }

    if (en.attackCooldown > 0) en.attackCooldown = Math.max(0, en.attackCooldown - dt);

    const dx = p.x - en.x;
    const dy = p.y - en.y;
    const dist = Math.hypot(dx, dy);
    en.facing = dx >= 0 ? 1 : -1;

    // ระหว่างชาร์จท่าโจมตี (windup) จะหยุดยืนนิ่งรอปล่อยท่า
    if (en.windupTimer > 0) {
      en.windupTimer = Math.max(0, en.windupTimer - dt);
      if (en.kind === 'brawler' && en.windupTimer === 0) {
        if (dist <= 88) {
          damagePlayer(state, en.damage, en);
        }
        en.strikeKind = 'punch';
        en.strikeAnimDuration = 0.28;
        en.strikeAnimTimer = 0.28;
        en.attackCooldown = 1.25;
      }
      continue;
    }

    if (en.kind === 'brawler') {
      if (dist <= 68 && en.attackCooldown <= 0) {
        en.windupDuration = 0.35;
        en.windupTimer = 0.35;
        en.strikeKind = 'punch';
      } else if (dist > 44) {
        en.vx = (dx / dist) * en.speed;
        en.vy = (dy / dist) * en.speed;
        en.x = clamp(en.x + en.vx * dt, ARENA_MIN_X + 16, ARENA_MAX_X - 16);
        en.y = clamp(en.y + en.vy * dt, ARENA_MIN_Y + 16, ARENA_MAX_Y - 16);
      }
    } else if (en.kind === 'bruiser') {
      if (dist <= 120 && en.attackCooldown <= 0) {
        spawnCircleTelegraph(state, en, p.x, p.y, 92, 0.85, en.damage);
        en.windupDuration = 0.85;
        en.windupTimer = 0.85;
        en.strikeKind = 'slam';
        en.attackCooldown = 2.35;
      } else if (dist > 60) {
        en.vx = (dx / dist) * en.speed;
        en.vy = (dy / dist) * en.speed;
        en.x = clamp(en.x + en.vx * dt, ARENA_MIN_X + 16, ARENA_MAX_X - 16);
        en.y = clamp(en.y + en.vy * dt, ARENA_MIN_Y + 16, ARENA_MAX_Y - 16);
      }
    } else if (en.kind === 'striker') {
      if (dist <= 275 && en.attackCooldown <= 0) {
        spawnLineTelegraph(state, en, Math.atan2(dy, dx), 290, 46, 0.75, en.damage);
        en.windupDuration = 0.75;
        en.windupTimer = 0.75;
        en.strikeKind = 'dash';
        en.attackCooldown = 2.25;
      } else if (dist > 80) {
        en.vx = (dx / dist) * en.speed;
        en.vy = (dy / dist) * en.speed;
        en.x = clamp(en.x + en.vx * dt, ARENA_MIN_X + 16, ARENA_MAX_X - 16);
        en.y = clamp(en.y + en.vy * dt, ARENA_MIN_Y + 16, ARENA_MAX_Y - 16);
      }
    } else if (en.kind === 'boss') {
      if (en.attackCooldown <= 0) {
        if (en.bossPhase === 1) {
          if (en.bossPatternIndex % 2 === 0) {
            spawnCircleTelegraph(state, en, p.x, p.y, 122, 0.85, en.damage);
            en.windupDuration = 0.85;
            en.windupTimer = 0.85;
            en.strikeKind = 'slam';
          } else {
            spawnLineTelegraph(state, en, Math.atan2(dy, dx), 340, 56, 0.75, 22);
            en.windupDuration = 0.75;
            en.windupTimer = 0.75;
            en.strikeKind = 'dash';
          }
          en.bossPatternIndex += 1;
          en.attackCooldown = 1.95;
        } else {
          const pat = en.bossPatternIndex % 3;
          if (pat === 0) {
            spawnRingTelegraph(state, en, 380, 48, 1.25, 24);
            en.windupDuration = 0.65;
            en.windupTimer = 0.65;
            en.strikeKind = 'roar';
          } else if (pat === 1) {
            spawnCircleTelegraph(state, en, p.x, p.y, 134, 0.78, 28);
            en.windupDuration = 0.78;
            en.windupTimer = 0.78;
            en.strikeKind = 'slam';
          } else {
            spawnLineTelegraph(state, en, Math.atan2(dy, dx), 360, 58, 0.7, 24);
            en.windupDuration = 0.7;
            en.windupTimer = 0.7;
            en.strikeKind = 'dash';
          }
          en.bossPatternIndex += 1;
          en.attackCooldown = 1.55;
        }
      } else if (dist > 95) {
        en.vx = (dx / dist) * en.speed;
        en.vy = (dy / dist) * en.speed;
        en.x = clamp(en.x + en.vx * dt, ARENA_MIN_X + 24, ARENA_MAX_X - 24);
        en.y = clamp(en.y + en.vy * dt, ARENA_MIN_Y + 24, ARENA_MAX_Y - 24);
      }
    }
  }

  // ดันศัตรูไม่ให้ซ้อนทับกันจนดูเป็นก้อนเดียว
  for (let i = 0; i < state.enemies.length; i++) {
    for (let j = i + 1; j < state.enemies.length; j++) {
      const a = state.enemies[i];
      const b = state.enemies[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const minD = a.radius + b.radius + 4;
      if (d > 0.001 && d < minD) {
        const push = (minD - d) * 0.35;
        const nx = dx / d;
        const ny = dy / d;
        a.x = clamp(a.x - nx * push, ARENA_MIN_X + 16, ARENA_MAX_X - 16);
        a.y = clamp(a.y - ny * push, ARENA_MIN_Y + 16, ARENA_MAX_Y - 16);
        b.x = clamp(b.x + nx * push, ARENA_MIN_X + 16, ARENA_MAX_X - 16);
        b.y = clamp(b.y + ny * push, ARENA_MIN_Y + 16, ARENA_MAX_Y - 16);
      }
    }
  }

  cleanupDefeatedEnemies(state);
}

// ---------- Public API ----------

export function createEmptyInput(): InputState {
  return {
    moveX: 0,
    moveY: 0,
    aimX: 640,
    aimY: 380,
    attackHeld: false,
    attackJustPressed: false,
    dashJustPressed: false,
    cardSlotJustPressed: null,
    overdriveJustPressed: false
  };
}

export function createInitialState(seed = 20261225): GameState {
  const state: GameState = {
    seed,
    rngState: seed >>> 0,
    phase: 'title',
    time: 0,
    hitstopTimer: 0,
    cutInTimer: 0,
    cutInPendingBlast: false,
    screenShake: 0,
    nextEntityId: 1,
    player: createInitialPlayer(),
    deck: {
      masterDeck: [],
      drawPile: [],
      hand: [null, null, null, null],
      slotRefillTimers: [0, 0, 0, 0],
      discardPile: []
    },
    enemies: [],
    telegraphs: [],
    projectiles: [],
    nodes: createRunNodes(),
    currentNodeId: 'gate_courtyard',
    currentWave: 1,
    totalWaves: 2,
    waveSpawnDelay: 0,
    draftOptions: [],
    draftSource: 'combat',
    shopUpgradesRemaining: 0,
    events: [],
    stats: {
      enemiesDefeated: 0,
      cardsPlayed: 0,
      overdrivesUsed: 0,
      maxCombo: 0,
      damageDealt: 0,
      elapsedTime: 0
    }
  };
  state.deck.masterDeck = createStarterMasterDeck(state);
  resetCombatDeck(state);
  return state;
}

export function startRun(state: GameState): void {
  const firstNode = state.nodes[0];
  state.nodes.forEach((n) => {
    n.cleared = false;
  });
  state.player = createInitialPlayer();
  state.deck.masterDeck = createStarterMasterDeck(state);
  state.stats = {
    enemiesDefeated: 0,
    cardsPlayed: 0,
    overdrivesUsed: 0,
    maxCombo: 0,
    damageDealt: 0,
    elapsedTime: 0
  };
  state.events = [];
  enterCombatNode(state, firstNode);
}

export function playCardSlot(state: GameState, slotIndex: number): boolean {
  if (state.phase !== 'combat' || state.cutInTimer > 0) {
    state.events.push({ type: 'cardDenied', slot: slotIndex, reason: 'busy' });
    return false;
  }
  if (slotIndex < 0 || slotIndex > 3) return false;
  const card = state.deck.hand[slotIndex];
  if (!card) {
    state.events.push({ type: 'cardDenied', slot: slotIndex, reason: 'empty' });
    return false;
  }
  const def = CARD_CATALOG[card.defId];
  if (state.player.sp < def.cost) {
    state.events.push({ type: 'cardDenied', slot: slotIndex, reason: 'no_sp' });
    return false;
  }

  state.player.sp = Math.max(0, state.player.sp - def.cost);
  state.player.overdrive = Math.min(state.player.maxOverdrive, state.player.overdrive + OVERDRIVE_ON_CARD_PLAY);
  state.stats.cardsPlayed += 1;

  state.deck.hand[slotIndex] = null;
  state.deck.discardPile.push(card);
  state.deck.slotRefillTimers[slotIndex] = CARD_REFILL_DELAY;

  state.events.push({
    type: 'cardPlayed',
    slot: slotIndex,
    cardId: card.defId,
    upgraded: card.upgraded
  });

  executeCardEffect(state, card);
  return true;
}

export function triggerOverdrive(state: GameState): boolean {
  if (state.phase !== 'combat' || state.cutInTimer > 0) return false;
  if (state.player.overdrive < state.player.maxOverdrive) return false;

  state.player.overdrive = 0;
  state.cutInTimer = CUTIN_DURATION;
  state.cutInPendingBlast = true;
  state.stats.overdrivesUsed += 1;
  state.events.push({
    type: 'cutInStart',
    titleTh: '⚡ OVERDRIVE! อัสนีบาตทลายสถาบัน!'
  });
  return true;
}

export function pickDraftCard(state: GameState, optionIndex: number): boolean {
  if (state.phase !== 'draft') return false;
  const chosen = state.draftOptions[optionIndex];
  if (!chosen) return false;

  state.deck.masterDeck.push({
    uid: allocId(state, 'card'),
    defId: chosen.defId,
    upgraded: chosen.upgraded
  });
  state.draftOptions = [];
  state.phase = 'map';
  return true;
}

export function upgradeDeckCard(state: GameState, cardUid: string): boolean {
  if (state.phase !== 'shop' || state.shopUpgradesRemaining <= 0) return false;
  const target = state.deck.masterDeck.find((c) => c.uid === cardUid && !c.upgraded);
  if (!target) return false;
  target.upgraded = true;
  state.shopUpgradesRemaining -= 1;
  return true;
}

export function finishShop(state: GameState): void {
  if (state.phase !== 'shop') return;
  state.phase = 'map';
}

export function getReachableNodeIds(state: GameState): string[] {
  const current = state.nodes.find((n) => n.id === state.currentNodeId);
  if (!current || !current.cleared) return [];
  return [...current.nextIds];
}

export function selectNextNode(state: GameState, nodeId: string): boolean {
  if (state.phase !== 'map') return false;
  const reachable = getReachableNodeIds(state);
  if (!reachable.includes(nodeId)) return false;

  const target = state.nodes.find((n) => n.id === nodeId);
  if (!target) return false;

  state.currentNodeId = target.id;

  if (target.type === 'infirmary') {
    const healAmount = Math.round(state.player.maxHp * 0.5);
    state.player.hp = Math.min(state.player.maxHp, state.player.hp + healAmount);
    target.cleared = true;
    state.events.push({ type: 'heal', x: state.player.x, y: state.player.y, amount: healAmount });
    state.draftOptions = generateDraftOptions(state, false, false);
    state.draftSource = 'infirmary';
    state.phase = 'draft';
    return true;
  }

  if (target.type === 'shop') {
    target.cleared = true;
    state.shopUpgradesRemaining = 1;
    state.phase = 'shop';
    return true;
  }

  enterCombatNode(state, target);
  return true;
}

export function stepGame(state: GameState, input: InputState, rawDt: number): void {
  const dt = clamp(rawDt, 0, 0.05);
  state.time += dt;

  // ลดแรงสั่นหน้าจอเสมอ
  if (state.screenShake > 0) {
    state.screenShake = Math.max(0, state.screenShake - dt * 36);
  }

  if (state.phase !== 'combat') return;
  state.stats.elapsedTime += dt;

  // ระหว่างแสดง Anime Cut-in Overdrive 0.7 วิ → แช่แข็งสนามรบทั้งหมด
  if (state.cutInTimer > 0) {
    state.cutInTimer = Math.max(0, state.cutInTimer - dt);
    if (state.cutInTimer === 0 && state.cutInPendingBlast) {
      state.cutInPendingBlast = false;
      detonateOverdriveBlast(state);
    }
    return;
  }

  // Hitstop แช่เฟรมสั้นๆ เพื่อให้แรงฟันสะใจ
  if (state.hitstopTimer > 0) {
    state.hitstopTimer = Math.max(0, state.hitstopTimer - dt);
    return;
  }

  const p = state.player;
  p.animTime += dt;

  // คูลดาวน์และบัฟของผู้เล่น
  if (p.iframeTimer > 0) p.iframeTimer = Math.max(0, p.iframeTimer - dt);
  if (p.dashCooldown > 0) p.dashCooldown = Math.max(0, p.dashCooldown - dt);
  if (p.attackCooldown > 0) p.attackCooldown = Math.max(0, p.attackCooldown - dt);
  if (p.attackAnimTimer > 0) p.attackAnimTimer = Math.max(0, p.attackAnimTimer - dt);
  if (p.actionAnimTimer > 0) {
    p.actionAnimTimer = Math.max(0, p.actionAnimTimer - dt);
    if (p.actionAnimTimer === 0) p.actionAnimKind = 'none';
  }
  if (p.comboResetTimer > 0) {
    p.comboResetTimer = Math.max(0, p.comboResetTimer - dt);
    if (p.comboResetTimer === 0) p.comboStep = 0;
  }
  if (p.hasteTimer > 0) p.hasteTimer = Math.max(0, p.hasteTimer - dt);
  if (p.hitFlashTimer > 0) p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);
  if (p.shieldTimer > 0) {
    p.shieldTimer = Math.max(0, p.shieldTimer - dt);
    if (p.shieldTimer === 0) {
      p.shield = 0;
      p.reflectDamage = 0;
    }
  }
  if (p.comboDecayTimer > 0) {
    p.comboDecayTimer = Math.max(0, p.comboDecayTimer - dt);
    if (p.comboDecayTimer === 0) p.comboCount = 0;
  }

  // เติม SP อัตโนมัติ + เติมการ์ดเข้ามือเมื่อครบ 0.35 วิ
  p.sp = Math.min(p.maxSp, p.sp + SP_REGEN_PER_SEC * dt);
  for (let i = 0; i < 4; i++) {
    if (state.deck.hand[i] === null) {
      state.deck.slotRefillTimers[i] = Math.max(0, state.deck.slotRefillTimers[i] - dt);
      if (state.deck.slotRefillTimers[i] === 0) {
        drawCardIntoSlot(state, i);
      }
    }
  }

  // อัปเดตมุมเล็งตามเมาส์
  const aimDx = input.aimX - p.x;
  const aimDy = input.aimY - p.y;
  if (Math.hypot(aimDx, aimDy) > 2) {
    p.aimAngle = Math.atan2(aimDy, aimDx);
    p.facing = aimDx >= 0 ? 1 : -1;
  }

  // กด Overdrive Ultimate
  if (input.overdriveJustPressed) {
    if (triggerOverdrive(state)) return;
  }

  // กดการ์ดช่อง 1-4
  if (input.cardSlotJustPressed !== null) {
    playCardSlot(state, input.cardSlotJustPressed);
  }

  // กด Dash พุ่งหลบ (มี i-frame อมตะ)
  if (input.dashJustPressed && p.dashCooldown <= 0 && p.dashTimer <= 0) {
    const moveLen = Math.hypot(input.moveX, input.moveY);
    if (moveLen > 0.05) {
      p.dashDirX = input.moveX / moveLen;
      p.dashDirY = input.moveY / moveLen;
    } else {
      p.dashDirX = Math.cos(p.aimAngle);
      p.dashDirY = Math.sin(p.aimAngle);
    }
    p.facing = p.dashDirX >= 0 ? 1 : -1;
    p.dashTimer = DASH_DURATION;
    p.iframeTimer = Math.max(p.iframeTimer, DASH_IFRAME);
    p.dashCooldown = DASH_COOLDOWN;
    p.animState = 'dash';
    state.events.push({ type: 'dash', x: p.x, y: p.y, dirX: p.dashDirX, dirY: p.dashDirY });
  }

  // เคลื่อนที่ผู้เล่น (Dash หรือ เดิน 8 ทิศ)
  if (p.dashTimer > 0) {
    p.dashTimer = Math.max(0, p.dashTimer - dt);
    p.vx = p.dashDirX * DASH_SPEED;
    p.vy = p.dashDirY * DASH_SPEED;
    p.x = clamp(p.x + p.vx * dt, ARENA_MIN_X, ARENA_MAX_X);
    p.y = clamp(p.y + p.vy * dt, ARENA_MIN_Y, ARENA_MAX_Y);
    p.animState = 'dash';
  } else {
    const moveLen = Math.hypot(input.moveX, input.moveY);
    const speed = PLAYER_BASE_SPEED * (p.hasteTimer > 0 ? HASTE_MULTIPLIER : 1);
    if (moveLen > 0.05) {
      const nx = input.moveX / moveLen;
      const ny = input.moveY / moveLen;
      p.vx = nx * speed;
      p.vy = ny * speed;
      p.x = clamp(p.x + p.vx * dt, ARENA_MIN_X, ARENA_MAX_X);
      p.y = clamp(p.y + p.vy * dt, ARENA_MIN_Y, ARENA_MAX_Y);
      if (p.attackAnimTimer <= 0) {
        p.animState = 'run';
        if (Math.abs(nx) > 0.1) p.facing = nx >= 0 ? 1 : -1;
      }
    } else {
      p.vx = 0;
      p.vy = 0;
      p.x = clamp(p.x, ARENA_MIN_X, ARENA_MAX_X);
      p.y = clamp(p.y, ARENA_MIN_Y, ARENA_MAX_Y);
      if (p.attackAnimTimer <= 0) {
        p.animState = 'idle';
      }
    }
  }

  // คอมโบฟัน 3 จังหวะ
  if ((input.attackJustPressed || input.attackHeld) && p.attackCooldown <= 0 && p.dashTimer <= 0) {
    executeMeleeAttack(state);
  }

  // อัปเดตกระสุน, วงเตือนสีแดง และ AI ศัตรู
  updateProjectiles(state, dt);
  updateTelegraphs(state, dt);
  if (state.phase !== 'combat') return;
  updateEnemies(state, dt);
  if (state.phase !== 'combat') return;

  // ตรวจสอบการเคลียร์เวฟ / เคลียร์ห้อง
  if (state.enemies.length === 0) {
    if (state.currentWave < state.totalWaves) {
      if (state.waveSpawnDelay <= 0) {
        state.waveSpawnDelay = 0.65;
        state.events.push({ type: 'waveClear', wave: state.currentWave, totalWaves: state.totalWaves });
      } else {
        state.waveSpawnDelay = Math.max(0, state.waveSpawnDelay - dt);
        if (state.waveSpawnDelay === 0) {
          state.currentWave += 1;
          spawnWave(state, state.currentNodeId, state.currentWave);
        }
      }
    } else {
      const node = state.nodes.find((n) => n.id === state.currentNodeId);
      if (node) node.cleared = true;
      state.telegraphs = [];
      state.projectiles = [];
      state.events.push({ type: 'roomClear', nodeId: state.currentNodeId });

      if (node?.type === 'boss') {
        state.phase = 'victory';
        state.events.push({ type: 'victory' });
      } else {
        if (node?.type === 'elite') {
          p.hp = Math.min(p.maxHp, p.hp + 20);
          state.events.push({ type: 'heal', x: p.x, y: p.y, amount: 20 });
        }
        state.draftOptions = generateDraftOptions(
          state,
          node?.type === 'combat_rare' || node?.type === 'elite',
          node?.type === 'elite'
        );
        state.draftSource = 'combat';
        state.phase = 'draft';
      }
    }
  }
}
