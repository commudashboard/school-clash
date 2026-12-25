// ชนิดข้อมูลแกนกลางของ RAN Academy: Overdrive
// แยกขาดจาก Three.js และ DOM 100% เพื่อให้รัน Unit Test ใน Node/Vitest ได้อย่างแม่นยำ

export type GamePhase =
  | 'title'
  | 'combat'
  | 'draft'
  | 'shop'
  | 'map'
  | 'victory'
  | 'defeat';

export type CardElement = 'volt' | 'crimson' | 'speed' | 'iron' | 'blaze' | 'boost' | 'ultimate';
export type CardRarity = 'starter' | 'common' | 'rare' | 'ultimate';

export type CardId =
  | 'chain_volt'
  | 'crimson_cyclone'
  | 'phantom_piercer'
  | 'iron_counter'
  | 'blaze_arc'
  | 'adrenaline'
  | 'thunder_step'
  | 'blood_fang'
  | 'blade_storm'
  | 'overcharge'
  | 'overdrive_ult';

export interface CardDef {
  id: CardId;
  nameTh: string;
  nameEn: string;
  cost: number;
  element: CardElement;
  rarity: CardRarity;
  icon: string;
  accentHex: string;
  descriptionTh: string;
  basePower: number;
  secondaryValue: number;
}

export interface CardInstance {
  uid: string;
  defId: CardId;
  upgraded: boolean;
}

export interface DeckState {
  masterDeck: CardInstance[];
  drawPile: CardInstance[];
  hand: (CardInstance | null)[];
  slotRefillTimers: number[];
  discardPile: CardInstance[];
}

export type PlayerAnimState = 'idle' | 'run' | 'attack' | 'dash' | 'hurt';

export type PlayerActionAnimKind =
  | 'none'
  | 'slash1'
  | 'slash2'
  | 'slash3'
  | 'cyclone'
  | 'cast'
  | 'pierce'
  | 'guard'
  | 'cleave';

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  aimAngle: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  shield: number;
  shieldTimer: number;
  reflectDamage: number;
  sp: number;
  maxSp: number;
  overdrive: number;
  maxOverdrive: number;
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirY: number;
  iframeTimer: number;
  comboStep: 0 | 1 | 2 | 3;
  comboResetTimer: number;
  attackCooldown: number;
  attackAnimTimer: number;
  attackAnimDuration: number;
  actionAnimKind: PlayerActionAnimKind;
  actionAnimTimer: number;
  actionAnimDuration: number;
  hasteTimer: number;
  hitFlashTimer: number;
  animState: PlayerAnimState;
  animTime: number;
  comboCount: number;
  comboDecayTimer: number;
}

export type EnemyKind = 'brawler' | 'bruiser' | 'striker' | 'boss';
export type EnemyStrikeKind = 'punch' | 'slam' | 'dash' | 'roar';

export interface EnemyState {
  id: string;
  kind: EnemyKind;
  nameTh: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  knockVx: number;
  knockVy: number;
  radius: number;
  facing: 1 | -1;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  attackCooldown: number;
  windupTimer: number;
  windupDuration: number;
  strikeAnimTimer: number;
  strikeAnimDuration: number;
  strikeKind: EnemyStrikeKind;
  dashTimer: number;
  dashDirX: number;
  dashDirY: number;
  stunTimer: number;
  burnTimer: number;
  burnDps: number;
  burnTickAccum: number;
  hitFlashTimer: number;
  animTime: number;
  bossPhase: 1 | 2;
  bossPatternIndex: number;
  telegraphId: string | null;
}

export type TelegraphKind = 'circle' | 'line' | 'ring';

export interface TelegraphZone {
  id: string;
  enemyId: string;
  kind: TelegraphKind;
  x: number;
  y: number;
  angle: number;
  radius: number;
  length: number;
  width: number;
  ringCurrentRadius: number;
  ringMaxRadius: number;
  ringThickness: number;
  elapsed: number;
  duration: number;
  damage: number;
  detonated: boolean;
  hitPlayer: boolean;
}

export interface Projectile {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  radius: number;
  damage: number;
  burnDps: number;
  burnDuration: number;
  distanceTraveled: number;
  maxDistance: number;
  hitEnemyIds: string[];
  colorHex: string;
}

export type RunNodeType = 'combat' | 'combat_rare' | 'infirmary' | 'shop' | 'elite' | 'boss';

export interface RunNode {
  id: string;
  tier: number;
  lane: number; // 0 = ซ้าย/กลาง, 1 = ขวา (สำหรับทางแยก)
  type: RunNodeType;
  nameTh: string;
  subtitleTh: string;
  themeTint: number;
  nextIds: string[];
  cleared: boolean;
}

export interface RunStats {
  enemiesDefeated: number;
  cardsPlayed: number;
  overdrivesUsed: number;
  maxCombo: number;
  damageDealt: number;
  elapsedTime: number;
}

export interface InputState {
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  attackHeld: boolean;
  attackJustPressed: boolean;
  dashJustPressed: boolean;
  cardSlotJustPressed: number | null; // 0..3 สำหรับปุ่ม 1..4
  overdriveJustPressed: boolean;
}

export type GameEvent =
  | { type: 'slash'; x: number; y: number; angle: number; step: 1 | 2 | 3; range: number; arcDeg: number }
  | { type: 'dash'; x: number; y: number; dirX: number; dirY: number; isPiercer?: boolean }
  | { type: 'hit'; x: number; y: number; amount: number; crit: boolean; colorHex?: string; enemyId?: string }
  | { type: 'enemyKo'; x: number; y: number; kind: EnemyKind }
  | { type: 'playerHurt'; x: number; y: number; amount: number; blocked: number }
  | { type: 'shieldBlock'; x: number; y: number; reflected: number }
  | { type: 'cardPlayed'; slot: number; cardId: CardId; upgraded: boolean }
  | { type: 'cardDenied'; slot: number; reason: 'no_sp' | 'empty' | 'busy' }
  | { type: 'chainLightning'; points: Array<{ x: number; y: number }> }
  | { type: 'cyclone'; x: number; y: number; radius: number }
  | { type: 'piercer'; fromX: number; fromY: number; toX: number; toY: number }
  | { type: 'blazeArc'; x: number; y: number; angle: number }
  | { type: 'thunderStep'; fromX: number; fromY: number; toX: number; toY: number; radius: number }
  | { type: 'cutInStart'; titleTh: string }
  | { type: 'overdriveBlast'; x: number; y: number; targets: Array<{ x: number; y: number }> }
  | { type: 'telegraphStart'; kind: TelegraphKind; x: number; y: number }
  | { type: 'telegraphDetonate'; kind: TelegraphKind; x: number; y: number; radius: number }
  | { type: 'bossPhase2'; x: number; y: number }
  | { type: 'heal'; x: number; y: number; amount: number }
  | { type: 'waveClear'; wave: number; totalWaves: number }
  | { type: 'roomClear'; nodeId: string }
  | { type: 'victory' }
  | { type: 'defeat' };

export interface GameState {
  seed: number;
  rngState: number;
  phase: GamePhase;
  time: number;
  hitstopTimer: number;
  cutInTimer: number;
  cutInPendingBlast: boolean;
  screenShake: number;
  nextEntityId: number;
  player: PlayerState;
  deck: DeckState;
  enemies: EnemyState[];
  telegraphs: TelegraphZone[];
  projectiles: Projectile[];
  nodes: RunNode[];
  currentNodeId: string;
  currentWave: number;
  totalWaves: number;
  waveSpawnDelay: number;
  draftOptions: CardInstance[];
  draftSource: 'combat' | 'infirmary';
  shopUpgradesRemaining: number;
  events: GameEvent[];
  stats: RunStats;
}
