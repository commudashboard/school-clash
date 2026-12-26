// โครงสร้างข้อมูลกลางของเกม "คืนคลื่นซ้อน" (Night Frequency — Phase 1 + Phase 2 Co-op & 4 Weapons)
// แยกขาดจาก Three.js และ DOM 100% เพื่อรันบน Vitest และ Node.js Authoritative Server ได้ตรงกัน

export type ZoneId = 'courtyard' | 'market' | 'futsal' | 'pier' | 'platform';

export type FactionId = 'bridge_crew' | 'sound_archivists' | 'taillight_unit';

export type WeaponKind = 'baton' | 'railgun' | 'shield' | 'tuning_fork';

export type EquipmentSlot = 'weapon' | 'top' | 'bottom' | 'shoes' | 'back';

export type ModelPartSource = 'suit' | 'casual' | 'punk' | 'swat' | 'adventurer';

export type MaterialKind = 'flesh' | 'metal' | 'wood';

export type AttackShape = 'fan' | 'rect' | 'circle';

export type SkillModId = 'none' | 'wide_arc' | 'long_trace';

export type EnemyTier = 'normal' | 'elite' | 'rare' | 'boss';

export type PierQuestStage = 'none' | 'hunt_smugglers' | 'defeat_crane' | 'done';

export type EnemyArchetype =
  | 'dummy'
  | 'courier'
  | 'welder'
  | 'announcer'
  | 'boss_stationmaster'
  | 'boss_speaker'
  | 'pier_smuggler'
  | 'signal_guard'
  | 'pier_crane_boss'
  | 'market_elite_bruiser'
  | 'pier_elite_captain'
  | 'platform_conductor_elite'
  | 'platform_phantom_rare';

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
  /** ถ้าเป็นทางเดินริมน้ำท่าเรือ จะจมน้ำเดินผ่านไม่ได้ช่วงน้ำขึ้น (tideHigh === true) */
  isTidalSubmerged?: boolean;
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
  category: 'equipment' | 'material' | 'quest' | 'consumable' | 'book';
  slot?: EquipmentSlot;
  rarity: 'common' | 'rare' | 'epic';
  stats?: EquipmentStats;
  /** ราคาซื้อ/ขายที่ร้านค้า NPC (เครดิตคลื่น ₡) */
  price?: number;
  sellPrice?: number;
  /** ผลของยาฟื้นพลัง / ตำราสกิล */
  healHp?: number;
  restoreStamina?: number;
  bookBonusTh?: string;
  /** ประเภทอาวุธเมื่อเป็นช่อง weapon */
  weaponKind?: WeaponKind;
  /** สำหรับชิ้นส่วน 3D ที่เปลี่ยนรูปร่างบนตัวละครจริง */
  partSource?: ModelPartSource;
  primaryColor?: string;
  secondaryColor?: string;
  accentColor?: string;
  weaponGlowHex?: number;
  weaponTier?: number; // 0, 1, 2
  hasBackpack?: boolean;
  /** รองรับโยนไฟล์ .glb จาก Tripo3D มาติดกระดูกในอนาคต */
  customModelUrl?: string;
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

export type AnimAttackKey =
  | 'baton_l'
  | 'baton_r'
  | 'baton_heavy'
  | 'skill_elbow'
  | 'skill_sweep'
  | 'skill_parry'
  | 'skill_spin'
  | 'rail_shot'
  | 'rail_pierce'
  | 'shield_bash'
  | 'shield_slam'
  | 'shield_guard'
  | 'fork_pulse'
  | 'fork_cast';

export interface AttackSpec {
  id: string;
  nameTh: string;
  descTh?: string;
  weaponKind: WeaponKind;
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
  animKey: AnimAttackKey;
  /** คุณสมบัติพิเศษของอาวุธ 4 สาย (Phase 2) */
  pullInward?: number;
  doubleHit?: boolean;
  parryDuration?: number;
  slowRatio?: number;
  slowDuration?: number;
  maxTargets?: number;
  stopsAtWall?: boolean;
  spawnsTripwire?: boolean;
  recallsSpikes?: boolean;
  guardDuration?: number;
  guardBlockRatio?: number;
  guardReflect?: number;
  tauntRadius?: number;
  tauntDuration?: number;
  selfShield?: number;
  bastionDuration?: number;
  targetCentered?: boolean;
  healPartyAmount?: number;
  cleanseRadius?: number;
  weakenRatio?: number;
  weakenDuration?: number;
  partyShieldAmount?: number;
  partyShieldDuration?: number;
}

export type CombatPhase = 'idle' | 'windup' | 'active' | 'recovery';

export interface ActiveAttackState {
  kind: 'basic' | 'skill';
  spec: AttackSpec;
  specId: string;
  phase: CombatPhase;
  elapsed: number;
  windup: number;
  active: number;
  recovery: number;
  angle: number;
  originX: number;
  originZ: number;
  targetX: number;
  targetZ: number;
  reach: number;
  arcDeg: number;
  width: number;
  damage: number;
  pushBack: number;
  heavy: boolean;
  createsTrace: boolean;
  interrupts: boolean;
  lungeSpeed: number;
  animKey: AnimAttackKey;
  hitIds: string[];
  secondPulseDone: boolean;
  hitLanded: boolean;
  specialApplied: boolean;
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
  armedByPlayerId?: string;
  consumed: boolean;
  /** ระยะเล่นเป็นทีม: อนุญาตให้เพื่อนกด Q ใช้รอยร่วมได้ (เกิดผลครั้งเดียวเท่านั้น!) */
  sharedWithParty: boolean;
}

export interface TripwireZone {
  id: string;
  ownerId: string;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  remaining: number;
  maxDuration: number;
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
  power: number;     // STR — แรงโจมตี & แรงคริ
  agility: number;   // DEX — ความคล่องตัว, ความแม่นยำ, โอกาสคริ, หลบหลีก
  endurance: number; // VIT — ความทนทาน, HP, DEF
  intellect: number; // INT — คลื่นสัญญาณ, พลังสกิล, กำลังสูงสุด, ฮีล/โล่
}

export interface SupportContribution {
  damage: number;
  healing: number;
  blocked: number;
}

export interface PlayerState {
  id: string;
  name: string;
  isBot?: boolean;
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
  weaponUpgradeLevel: number;
  training: import('./training').Training;
  bufferedStrike?: { until: number; aimAngle?: number };
  weaponKind: WeaponKind;

  comboStep: 0 | 1 | 2 | 3;
  comboResetTimer: number;
  attack: ActiveAttackState | null;
  skill1Cd: number;
  skill2Cd: number;
  skill3Cd: number;
  skill4Cd: number;

  /** สถานะป้องกัน/ปาร์ตี้ Phase 2 */
  parryTimer: number;
  guardTimer: number;
  guardBlockRatio: number;
  guardReflect: number;
  bastionTimer: number;
  shieldHp: number;
  shieldTimer: number;
  shareTraceWithParty: boolean;
  contribution: SupportContribution;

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
  /** เงินเครดิตคลื่น (₡), ตู้ฝากของส่วนตัว, ตำราสกิลที่เรียนแล้ว, รางวัลที่รับแล้วรายบุคคล, คูลดาวน์ยา/รวบมอน/วาร์ป */
  credits: number;
  storage: InventoryEntry[];
  learnedBooks: string[];
  claimedRewards: string[];
  potionCd: number;
  gatherCd: number;
  warpCd: number;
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
  level: number;
  tier: EnemyTier;
  zone: ZoneId;
  material: MaterialKind;
  evasion: number;
  accuracy: number;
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
  frontalBlockRatio: number;

  /** ดีบัฟจากอาวุธ 4 สาย (หมุดหน่วง, เสียงต่ำ, เรียกสายตา) */
  slowRatio: number;
  slowTimer: number;
  weakenRatio: number;
  weakenTimer: number;
  tauntTargetId: string | null;
  tauntTimer: number;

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
  isDestructibleProp?: boolean;
  currentTelegraphId: string | null;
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
  fonMet: boolean;
  pierBossDefeated: boolean;
  pierQuestStage: PierQuestStage;
  pierSmugglersKilled: number;
  platformSwitchNTimer: number;
  platformSwitchSTimer: number;
  platformVaultClaimed: boolean;
  rewardedStages: QuestStage[];
}

export interface DialoguePrompt {
  speaker: string;
  role: string;
  lines: string[];
  actionLabel?: string;
  actionKind?: 'upgrade_baton' | 'respec_stats' | 'deliver_tape' | 'open_coop' | 'open_shop' | 'open_storage' | 'close';
}

export interface ChatMessage {
  id: string;
  sender: string;
  text: string;
  time: number;
}

export type WorldEvent =
  | { type: 'attackStart'; actorId: string; weaponKind: WeaponKind; animKey: AnimAttackKey; shape: AttackShape; reach: number; arcDeg: number; width: number; heavy: boolean; x: number; z: number; targetX: number; targetZ: number; angle: number; isAlly?: boolean }
  | { type: 'attackWhiff'; actorId: string; x: number; z: number; angle: number }
  | { type: 'hit'; actorId: string; x: number; z: number; damage: number; material: MaterialKind; heavy: boolean; blockedFront: boolean; isTraceReplay: boolean; isReflect?: boolean; isCrit?: boolean; targetId: string }
  | { type: 'attackMiss'; actorId: string; x: number; z: number; targetId: string }
  | { type: 'playerDodge'; playerId: string; x: number; z: number }
  | { type: 'gatherPull'; actorId: string; x: number; z: number; radius: number; pulled: number }
  | { type: 'zoneWarp'; playerId: string; zone: ZoneId; x: number; z: number }
  | { type: 'platformVaultOpened'; x: number; z: number }
  | { type: 'parryCounter'; actorId: string; x: number; z: number; restoredStamina: number }
  | { type: 'partyHeal'; actorId: string; x: number; z: number; amount: number; radius: number }
  | { type: 'partyShield'; actorId: string; x: number; z: number; amount: number; radius: number }
  | { type: 'tauntPulse'; actorId: string; x: number; z: number; radius: number }
  | { type: 'tripwirePlaced'; actorId: string; ax: number; az: number; bx: number; bz: number }
  | { type: 'spikesRecalled'; actorId: string; fromX: number; fromZ: number; toX: number; toZ: number }
  | { type: 'interrupt'; x: number; z: number; targetId: string }
  | { type: 'playerHurt'; playerId: string; x: number; z: number; damage: number; blocked?: boolean }
  | { type: 'dash'; actorId: string; x: number; z: number; angle: number }
  | { type: 'traceCreated'; ownerId: string; traceId: string; x: number; z: number; angle: number }
  | { type: 'traceArmed'; actorId: string; traceId: string; x: number; z: number }
  | { type: 'traceFired'; traceId: string; shape: AttackShape; x: number; z: number; angle: number; reach: number; arcDeg: number; width: number; hitCount: number }
  | { type: 'enemyKo'; enemyId: string; archetype: EnemyArchetype; x: number; z: number; exp: number }
  | { type: 'lootPickup'; playerId: string; itemId: string; nameTh: string; qty: number; x: number; z: number }
  | { type: 'levelUp'; playerId: string; level: number }
  | { type: 'breakerFlipped'; x: number; z: number }
  | { type: 'relaySwitch'; x: number; z: number; detour: boolean }
  | { type: 'relayPulse'; actorId: string; x: number; z: number; radius: number }
  | { type: 'bossPhase2'; x: number; z: number }
  | { type: 'bossRailBlast'; x: number; z: number; angle: number; length: number; width: number; isEcho: boolean }
  | { type: 'speakerBroken'; speakerId: string; x: number; z: number }
  | { type: 'questAdvance'; stage: QuestStage; toastTh: string }
  | { type: 'playerRespawn'; playerId: string; x: number; z: number }
  | { type: 'radioAnnouncement'; textTh: string }
  | { type: 'toast'; textTh: string; playerId?: string }
  | { type: 'dialogue'; dialogue: DialoguePrompt; playerId?: string };

export type WorldCommand =
  | { type: 'moveAxis'; actorId?: string; x: number; z: number; aimAngle?: number }
  | { type: 'clickGround'; actorId?: string; x: number; z: number }
  | { type: 'selectTarget'; actorId?: string; enemyId: string | null; autoAttack?: boolean }
  | { type: 'cycleTarget'; actorId?: string }
  | { type: 'basicAttack'; actorId?: string; aimAngle?: number }
  | { type: 'useSkill'; actorId?: string; slot: 1 | 2 | 3 | 4; aimAngle?: number }
  | { type: 'dash'; actorId?: string; dirX?: number; dirZ?: number }
  | { type: 'triggerTrace'; actorId?: string }
  | { type: 'toggleShareTrace'; actorId?: string }
  | { type: 'interact'; actorId?: string }
  | { type: 'develop'; actorId?: string; choice: import('./training').Choice }
  | { type: 'allocateStat'; actorId?: string; stat: keyof PlayerStats }
  | { type: 'respecStats'; actorId?: string }
  | { type: 'chooseSweepMod'; actorId?: string; mod: Exclude<SkillModId, 'none'> }
  | { type: 'equipItem'; actorId?: string; itemId: string }
  | { type: 'unequipBack'; actorId?: string }
  | { type: 'upgradeBaton'; actorId?: string }
  | { type: 'deliverTape'; actorId?: string }
  | { type: 'updateAppearance'; actorId?: string; name?: string; appearance?: Partial<AppearanceConfig> }
  | { type: 'sendChat'; actorId?: string; text: string }
  | { type: 'toggleAllyVfx' }
  | { type: 'useConsumable'; actorId?: string; itemId: string }
  | { type: 'buyItem'; actorId?: string; itemId: string; qty?: number }
  | { type: 'sellItem'; actorId?: string; itemId: string; qty?: number }
  | { type: 'storageDeposit'; actorId?: string; itemId: string; qty?: number }
  | { type: 'storageWithdraw'; actorId?: string; itemId: string; qty?: number }
  | { type: 'promoteJob'; actorId?: string; branch?: 'a' | 'b' }
  | { type: 'gatherPull'; actorId?: string }
  | { type: 'warpZone'; actorId?: string; zone: ZoneId };

export interface WorldState {
  relay?: import('./relay').Relay | null;
  plaza?: import('./community').Plaza;
  version: number;
  time: number;
  accumulator: number;
  rngState: number;
  /** ผู้เล่นหลักของเครื่องนี้ (alias ไปยัง players[0] เพื่อให้โค้ดและเทสต์ระยะ 1 ใช้ต่อได้ 100%) */
  player: PlayerState;
  /** รายชื่อผู้เล่นทั้งหมดในห้อง 1–8 คน (รองรับ Authoritative Co-op Server!) */
  players: PlayerState[];
  enemies: EnemyState[];
  loot: LootDrop[];
  /** รอยเสียงของผู้เล่นหลัก (sync กับ soundTraces สำหรับระยะ 1) */
  soundTrace: SoundTraceState | null;
  /** รอยเสียงทั้งหมดในห้อง (รองรับเพื่อนในปาร์ตี้กด Q ใช้รอยที่แชร์ได้!) */
  soundTraces: SoundTraceState[];
  tripwires: TripwireZone[];
  telegraphs: DangerTelegraph[];
  bossEchoes: PendingBossEcho[];
  /** ระบบระดับน้ำขึ้น–ลงในโซนท่าเรือศิลาเวหา (0 = น้ำลงเดินทางต่ำได้, 1 = น้ำขึ้นท่วมทางต่ำ) */
  tideTime: number;
  tideLevel: number;
  tideHigh: boolean;
  allyVfxReduced: boolean;
  chatLog: ChatMessage[];
  questStage: QuestStage;
  flags: WorldFlags;
  events: WorldEvent[];
  screenShakeEnabled: boolean;
  screenShake: number;
  nextEntityId: number;
}
