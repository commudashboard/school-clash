// โครงสร้างข้อมูลกลางของเกม "คืนคลื่นซ้อน" (Night Frequency)
// แยกขาดจาก Three.js และ DOM 100% เพื่อรองรับ Unit Test และ Multiplayer Server ในระยะที่ 2

export type ZoneId = 'courtyard' | 'market' | 'futsal';

export type FactionId = 'bridge_crew' | 'sound_archivists' | 'taillight_unit';

export type EquipmentSlot = 'weapon' | 'top' | 'bottom' | 'shoes' | 'back';

export type ModelPartSource = 'suit' | 'casual' | 'punk' | 'swat' | 'adventurer';

export type MaterialKind = 'flesh' | 'metal' | 'wood';

export type AttackShape = 'fan' | 'rect' | 'circle';

export type SkillModId = 'none' | 'wide_arc' | 'long_trace';

export type EnemyArchetype =
  | 'dummy'
  | 'courier'
  | 'welder'
  | 'announcer'
  | 'boss_stationmaster'
  | 'boss_speaker';

export type QuestStage =
  | 'intro_bua'
  | 'practice_trace'
  | 'market_breaker'
  | 'upgrade_baton'
  | 'defeat_boss'
  | 'deliver_tape'
  | 'completed';

export interface Vec2 {
  x: number;
  z: number;
}

export interface Aabb2D {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** ถ้าเป็นประตูทางลัด จะเปิดให้เดินผ่านได้เมื่อสับเบรกเกอร์แล้ว */
  isShortcutGate?: boolean;
  label?: string;
}

export interface AppearanceConfig {
  hairSource: ModelPartSource;
  hairColor: string;
  skinTone: string;
  bodyScale: number; // 0.94 .. 1.08
  faction: FactionId;
}

export interface EquipmentStats {
  atk?: number;
  def?: number;
  maxHp?: number;
  moveSpeed?: number;
  staminaRegen?: number;
}

export interface ItemDef {
  id: string;
  nameTh: string;
  descTh: string;
  category: 'equipment' | 'material' | 'quest';
  slot?: EquipmentSlot;
  rarity: 'common' | 'rare' | 'epic';
  stats?: EquipmentStats;
  /** สำหรับชิ้นส่วน 3D ที่เปลี่ยนรูปร่างบนตัวละครจริง */
  partSource?: ModelPartSource;
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  weaponGlowHex?: number;
  weaponTier?: number; // 0, 1, 2
  hasBackpack?: boolean;
}

export interface InventoryEntry {
  itemId: string;
  qty: number;
}

export interface EquipmentLoadout {
  weapon: string;
  top: string;
  bottom: string;
  shoes: string;
  back: string | null;
}

export interface AttackSpec {
  id: string;
  nameTh: string;
  shape: AttackShape;
  damage: number;
  staminaCost: number;
  cooldown: number;
  reach: number;
  arcDeg: number;
  width: number;
  pushBack: number;
  windup: number;
  active: number;
  recovery: number;
  heavy: boolean;
  createsTrace: boolean;
  interrupts: boolean;
  lungeDist: number;
  animKey: 'baton_l' | 'baton_r' | 'baton_heavy' | 'skill_elbow' | 'skill_sweep';
}

export type CombatPhase = 'idle' | 'windup' | 'active' | 'recovery';

export interface ActiveAttackState {
  specId: string;
  phase: CombatPhase;
  elapsed: number;
  windup: number;
  active: number;
  recovery: number;
  angle: number;
  reach: number;
  arcDeg: number;
  width: number;
  damage: number;
  pushBack: number;
  heavy: boolean;
  createsTrace: boolean;
  interrupts: boolean;
  lungeSpeed: number;
  animKey: AttackSpec['animKey'];
  hitIds: string[];
  hitLanded: boolean;
}

export interface SoundTraceState {
  id: string;
  ownerId: string;
  x: number;
  z: number;
  angle: number;
  shape: AttackShape;
  reach: number;
  arcDeg: number;
  width: number;
  sourceDamage: number;
  replayDamage: number;
  remaining: number;
  maxDuration: number;
  armed: boolean;
  armTimer: number;
  consumed: boolean;
  /** เพื่อรองรับ Multiplayer Phase 2: อนุญาตให้เพื่อนในปาร์ตี้กด Q ใช้รอยร่วมได้ */
  sharedWithParty: boolean;
}

export interface DangerTelegraph {
  id: string;
  sourceEnemyId: string;
  shape: 'rect' | 'circle' | 'fan';
  x: number;
  z: number;
  angle: number;
  length: number;
  width: number;
  radius: number;
  elapsed: number;
  duration: number;
  damage: number;
  isBossEcho?: boolean;
  fired?: boolean;
}

export interface PendingBossEcho {
  id: string;
  speakerId: string;
  x: number;
  z: number;
  angle: number;
  length: number;
  width: number;
  delayTimer: number;
  damage: number;
}

export interface PlayerStats {
  power: number;     // แรงโจมตี
  agility: number;   // ความคล่องตัว
  endurance: number; // ความทนทาน
}

export interface PlayerState {
  id: string;
  name: string;
  appearance: AppearanceConfig;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facingAngle: number;
  radius: number;

  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  staminaDelay: number;

  level: number;
  exp: number;
  expToNext: number;
  statPoints: number;
  stats: PlayerStats;
  sweepMod: SkillModId;
  weaponUpgradeLevel: number; // 0 = เดิม, 1 = เสริมครั้งแรกกับลุงเมฆ, 2 = แต่งจากตลับเทปบอส

  comboStep: 0 | 1 | 2 | 3;
  comboResetTimer: number;
  attack: ActiveAttackState | null;
  skill1Cd: number;
  skill2Cd: number;

  dashTimer: number;
  dashDuration: number;
  dashIframeTimer: number;
  dashDirX: number;
  dashDirZ: number;
  dashSpeed: number;

  /** หยุดท่าผู้ตีเอง 0.05 วิเฉพาะท่าหนักโดน — ไม่หยุดเวลาโลก (Multiplayer-safe) */
  localHitstopTimer: number;
  hurtFlashTimer: number;
  staggerTimer: number;

  /** การเดินคลิกพื้น / ไล่ตีเป้า */
  path: Vec2[];
  targetEnemyId: string | null;
  autoAttackTarget: boolean;

  equipment: EquipmentLoadout;
  inventory: InventoryEntry[];
}

export type EnemyAiPhase =
  | 'patrol'
  | 'chase'
  | 'windup'
  | 'attack'
  | 'recover'
  | 'return'
  | 'stagger'
  | 'dead';

export interface EnemyState {
  id: string;
  archetype: EnemyArchetype;
  nameTh: string;
  zone: ZoneId;
  material: MaterialKind;
  x: number;
  z: number;
  vx: number;
  vz: number;
  facingAngle: number;
  radius: number;
  spawnX: number;
  spawnZ: number;
  patrolX: number;
  patrolZ: number;
  patrolForward: boolean;

  hp: number;
  maxHp: number;
  armor: number;
  shieldBuff: number;
  shieldBuffTimer: number;
  frontalBlockRatio: number; // เงาช่างเชื่อมกันด้านหน้า 0.7

  aiPhase: EnemyAiPhase;
  aiTimer: number;
  attackCooldown: number;
  specialCooldown: number;
  zigzagPhase: number;
  chargeDirX: number;
  chargeDirZ: number;
  hitFlashTimer: number;
  staggerTimer: number;
  respawnTimer: number;
  bossPhase: 1 | 2;
  /** ลำโพงมุมสนามของบอส */
  isDestructibleProp?: boolean;
  currentTelegraphId: string | null;
  /** กันตีซ้ำใน 1 แอตแทกของศัตรู */
  hitPlayerThisSwing: boolean;
}

export interface LootDrop {
  id: string;
  itemId: string;
  qty: number;
  x: number;
  z: number;
  age: number;
}

export interface NpcDef {
  id: string;
  nameTh: string;
  roleTh: string;
  zone: ZoneId;
  x: number;
  z: number;
  facingAngle: number;
  interactRadius: number;
  kind: 'npc' | 'dummy' | 'breaker' | 'prop';
  modelSource?: ModelPartSource;
}

export interface WorldFlags {
  introElapsed: number;
  introDone: boolean;
  breakerFlipped: boolean;
  dummyTracePracticed: boolean;
  batonUpgraded: boolean;
  bossDefeated: boolean;
  tapeDelivered: boolean;
  rewardedStages: QuestStage[];
}

export interface DialoguePrompt {
  speaker: string;
  role: string;
  lines: string[];
  actionLabel?: string;
  actionKind?: 'upgrade_baton' | 'respec_stats' | 'deliver_tape' | 'open_shop' | 'close';
}

export type WorldEvent =
  | { type: 'attackStart'; actorId: string; animKey: AttackSpec['animKey']; heavy: boolean; x: number; z: number; angle: number }
  | { type: 'attackWhiff'; x: number; z: number; angle: number }
  | { type: 'hit'; x: number; z: number; damage: number; material: MaterialKind; heavy: boolean; blockedFront: boolean; isTraceReplay: boolean; targetId: string }
  | { type: 'interrupt'; x: number; z: number; targetId: string }
  | { type: 'playerHurt'; x: number; z: number; damage: number }
  | { type: 'dash'; x: number; z: number; angle: number }
  | { type: 'traceCreated'; traceId: string; x: number; z: number; angle: number }
  | { type: 'traceArmed'; traceId: string; x: number; z: number }
  | { type: 'traceFired'; traceId: string; x: number; z: number; angle: number; reach: number; arcDeg: number; hitCount: number }
  | { type: 'enemyKo'; enemyId: string; archetype: EnemyArchetype; x: number; z: number; exp: number }
  | { type: 'lootPickup'; itemId: string; nameTh: string; qty: number; x: number; z: number }
  | { type: 'levelUp'; level: number }
  | { type: 'breakerFlipped'; x: number; z: number }
  | { type: 'bossPhase2'; x: number; z: number }
  | { type: 'bossRailBlast'; x: number; z: number; angle: number; length: number; width: number; isEcho: boolean }
  | { type: 'speakerBroken'; speakerId: string; x: number; z: number }
  | { type: 'questAdvance'; stage: QuestStage; toastTh: string }
  | { type: 'playerRespawn'; x: number; z: number }
  | { type: 'radioAnnouncement'; textTh: string }
  | { type: 'toast'; textTh: string }
  | { type: 'dialogue'; dialogue: DialoguePrompt };

export type WorldCommand =
  | { type: 'moveAxis'; x: number; z: number; aimAngle?: number }
  | { type: 'clickGround'; x: number; z: number }
  | { type: 'selectTarget'; enemyId: string | null; autoAttack?: boolean }
  | { type: 'cycleTarget' }
  | { type: 'basicAttack'; aimAngle?: number }
  | { type: 'useSkill'; slot: 1 | 2; aimAngle?: number }
  | { type: 'dash'; dirX?: number; dirZ?: number }
  | { type: 'triggerTrace' }
  | { type: 'interact' }
  | { type: 'allocateStat'; stat: keyof PlayerStats }
  | { type: 'respecStats' }
  | { type: 'chooseSweepMod'; mod: Exclude<SkillModId, 'none'> }
  | { type: 'equipItem'; itemId: string }
  | { type: 'unequipBack' }
  | { type: 'upgradeBaton' }
  | { type: 'deliverTape' }
  | { type: 'updateAppearance'; name?: string; appearance?: Partial<AppearanceConfig> };

export interface WorldState {
  version: number;
  time: number;
  accumulator: number;
  rngState: number;
  player: PlayerState;
  enemies: EnemyState[];
  loot: LootDrop[];
  soundTrace: SoundTraceState | null;
  telegraphs: DangerTelegraph[];
  bossEchoes: PendingBossEcho[];
  questStage: QuestStage;
  flags: WorldFlags;
  events: WorldEvent[];
  screenShakeEnabled: boolean;
  screenShake: number;
  nextEntityId: number;
}
