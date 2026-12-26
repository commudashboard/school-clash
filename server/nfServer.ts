// Authoritative Co-op Server (2–8 คน) สำหรับ "คืนคลื่นซ้อน" (Night Frequency Phase 2)
// รันแกนจำลอง src/nf/* บน Node.js 60Hz: ตรวจสอบตำแหน่ง ระยะโจมตี คูลดาวน์ การใช้รอยเสียง [Q] ร่วมกัน
// ป้องกัน JSON/NaN/Prototype/DoS, ตรวจระยะ NPC, แบ่งรางวัลให้สายรักษาและป้องกัน, และบันทึกโปรไฟล์แบบ Atomic debounced

import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { Accounts } from './accounts';
import { EntityDiff, PARTY_LIMIT } from '../src/nf/snapshots';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { PlazaHub, rewardWinner, type Peer } from './plaza';
import type { Membership } from '../src/nf/community';
import { startRelay, stepRelay, type RelayResult } from '../src/nf/relay';
import { syncPlayerDerivedCaps } from '../src/nf/combat';
import { getItemDef } from '../src/nf/data/items';
import { WORLD_BOUNDS, WORLD_NPCS } from '../src/nf/data/mapData';
import { expFor, LEVEL_CAP, loadTraining, type Training } from '../src/nf/training';
import { addPlayerToWorld, createWorldState, removePlayerFromWorld, stepWorldFrame } from '../src/nf/world';
import type {
  AppearanceConfig,
  EquipmentLoadout,
  FactionId,
  InventoryEntry,
  ModelPartSource,
  PlayerStats,
  QuestStage,
  SkillModId,
  WorldCommand,
  WorldFlags,
  WorldState,
  ZoneId
} from '../src/nf/types';

const parsedPort = Number(process.env.PORT ?? 8787);
const PORT = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort < 65536 ? parsedPort : 8787;
const DATA_DIR = resolve(process.env.NF_DATA_DIR || resolve(process.cwd(), 'server'));
mkdirSync(DATA_DIR, { recursive: true });
const prefix = process.env.NF_TEST === '1' ? 'test-' : '';
const PROFILE_PATH = resolve(DATA_DIR, prefix + 'profiles.json');
const accounts = new Accounts(resolve(DATA_DIR, prefix + 'accounts.sqlite'));
const trustedOrigins = new Set([
  'http://127.0.0.1:5173', 'http://localhost:5173',
  'http://127.0.0.1:4173', 'http://localhost:4173',
  ...(process.env.NF_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean)
]);
const MAX_ROOMS = 32;
const MAX_CMDS_PER_SEC = 28;
const VALID_PART_SOURCES = new Set<ModelPartSource>(['suit', 'casual', 'punk', 'swat', 'adventurer']);
const VALID_FACTIONS = new Set<FactionId>(['bridge_crew', 'sound_archivists', 'taillight_unit']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const PROFILE_KEY_RE = /^[a-zA-Z0-9_-]{3,48}$/;

interface SavedProfile {
  membership?: Membership;
  name: string;
  appearance: AppearanceConfig;
  level: number;
  exp: number;
  expToNext: number;
  statPoints: number;
  stats: PlayerStats;
  sweepMod: SkillModId;
  weaponUpgradeLevel: number;
  training?: Training;
  shareTraceWithParty: boolean;
  equipment: EquipmentLoadout;
  inventory: InventoryEntry[];
  credits?: number;
  storage?: InventoryEntry[];
  learnedBooks?: string[];
  claimedRewards?: string[];
  questStage?: QuestStage;
  flags?: WorldFlags;
}

const QUEST_ORDER: readonly QuestStage[] = [
  'intro_bua',
  'practice_trace',
  'market_breaker',
  'upgrade_baton',
  'defeat_boss',
  'deliver_tape',
  'completed'
];

const PIER_QUEST_ORDER = ['none', 'hunt_smugglers', 'defeat_crane', 'done'] as const;

function mergeQuestProgress(prev: SavedProfile | undefined, curStage: QuestStage, curFlags: WorldFlags): { questStage: QuestStage; flags: WorldFlags } {
  const pf = prev?.flags;
  const prevIdx = prev?.questStage ? QUEST_ORDER.indexOf(prev.questStage) : 0;
  const curIdx = QUEST_ORDER.indexOf(curStage);
  const questStage = curIdx >= prevIdx ? curStage : (prev?.questStage ?? curStage);

  const prevPierIdx = pf?.pierQuestStage ? PIER_QUEST_ORDER.indexOf(pf.pierQuestStage) : 0;
  const curPierIdx = PIER_QUEST_ORDER.indexOf(curFlags.pierQuestStage);
  const pierQuestStage = curPierIdx >= prevPierIdx ? curFlags.pierQuestStage : (pf?.pierQuestStage ?? curFlags.pierQuestStage);

  const rewardedStages = Array.from(
    new Set([
      ...(Array.isArray(pf?.rewardedStages) ? pf.rewardedStages : []),
      ...(Array.isArray(curFlags.rewardedStages) ? curFlags.rewardedStages : [])
    ])
  );
  return {
    questStage,
    flags: {
      introElapsed: Math.max(pf?.introElapsed ?? 0, curFlags.introElapsed),
      introDone: Boolean(pf?.introDone || curFlags.introDone),
      breakerFlipped: Boolean(pf?.breakerFlipped || curFlags.breakerFlipped),
      dummyTracePracticed: Boolean(pf?.dummyTracePracticed || curFlags.dummyTracePracticed),
      batonUpgraded: Boolean(pf?.batonUpgraded || curFlags.batonUpgraded),
      bossDefeated: Boolean(pf?.bossDefeated || curFlags.bossDefeated),
      tapeDelivered: Boolean(pf?.tapeDelivered || curFlags.tapeDelivered),
      fonMet: Boolean(pf?.fonMet || curFlags.fonMet),
      pierBossDefeated: Boolean(pf?.pierBossDefeated || curFlags.pierBossDefeated),
      pierQuestStage,
      pierSmugglersKilled: Math.max(pf?.pierSmugglersKilled ?? 0, curFlags.pierSmugglersKilled ?? 0),
      platformSwitchNTimer: 0,
      platformSwitchSTimer: 0,
      platformVaultClaimed: Boolean(pf?.platformVaultClaimed || curFlags.platformVaultClaimed),
      rewardedStages
    }
  };
}

interface ConnectedClient {
  compact: boolean;
  membership: Membership;
  lastAction: number;
  ws: WebSocket;
  playerId: string;
  profileKey: string;
  roomCode: string;
  moveCmd: { x: number; z: number; aimAngle?: number } | null;
  cmdWindowStart: number;
  cmdCountInWindow: number;
}

interface CoopRoom {
  arena?: WorldState;
  ready: Set<string>;
  result?: RelayResult;
  code: string;
  state: WorldState;
  clients: Map<string, ConnectedClient>;
  pendingCommands: WorldCommand[];
  tickHandle: ReturnType<typeof setInterval>;
  broadcastTick: number;
  fullSync: boolean;
}

const rooms = new Map<string, CoopRoom>();
const hub = new PlazaHub();
const profiles = new Map<string, SavedProfile>();
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let persisting = false;
let persistAgain = false;

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function sanitizeAppearance(raw: unknown): Partial<AppearanceConfig> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const src = raw as Record<string, unknown>;
  const out: Partial<AppearanceConfig> = {};

  if (typeof src.hairSource === 'string' && VALID_PART_SOURCES.has(src.hairSource as ModelPartSource)) {
    out.hairSource = src.hairSource as ModelPartSource;
  }
  if (typeof src.hairColor === 'string' && HEX_COLOR_RE.test(src.hairColor)) {
    out.hairColor = src.hairColor;
  }
  if (typeof src.skinTone === 'string' && HEX_COLOR_RE.test(src.skinTone)) {
    out.skinTone = src.skinTone;
  }
  if (isFiniteNum(src.bodyScale)) {
    out.bodyScale = Math.max(0.94, Math.min(1.08, src.bodyScale));
  }
  if (typeof src.faction === 'string' && VALID_FACTIONS.has(src.faction as FactionId)) {
    out.faction = src.faction as FactionId;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeGuestKey(raw: unknown): string {
  if (typeof raw === 'string' && PROFILE_KEY_RE.test(raw)) {
    return raw;
  }
  return 'p_' + crypto.randomUUID();
}

function isProfileActive(key: string): boolean {
  for (const room of rooms.values()) {
    for (const c of room.clients.values()) {
      if (c.profileKey === key) return true;
    }
  }
  return false;
}

function loadProfiles(): void {
  try {
    if (!existsSync(PROFILE_PATH)) return;
    const raw = JSON.parse(readFileSync(PROFILE_PATH, 'utf8')) as unknown;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Invalid profiles file');
    for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
      // Account keys contain a colon, which can never be supplied as a guest key.
      if (!PROFILE_KEY_RE.test(key) && !/^acct:[a-f0-9-]{36}$/.test(key)) continue;
      if (!val || typeof val !== 'object' || Array.isArray(val)) continue;
      const rec = val as Partial<SavedProfile>;
      if (typeof rec.name !== 'string' || !Array.isArray(rec.inventory) || !rec.equipment) continue;
      profiles.set(key, rec as SavedProfile);
    }
  } catch (cause) {
    throw new Error('อ่านไฟล์โปรไฟล์ไม่ได้ หยุดเพื่อรักษาเซฟเดิม', {cause});
  }
}

async function flushProfilesToDisk(): Promise<void> {
  if (persisting) {
    persistAgain = true;
    return;
  }
  persisting = true;
  try {
    const obj: Record<string, SavedProfile> = Object.create(null);
    for (const [k, v] of profiles.entries()) obj[k] = v;
    await mkdir(dirname(PROFILE_PATH), { recursive: true });
    const tmpPath = `${PROFILE_PATH}.tmp`;
    await writeFile(tmpPath, JSON.stringify(obj, null, 2), 'utf8');
    await rename(tmpPath, PROFILE_PATH);
  } catch (err) {
    console.error('เขียนไฟล์โปรไฟล์ไม่สำเร็จ', err);
  } finally {
    persisting = false;
    if (persistAgain) {
      persistAgain = false;
      void flushProfilesToDisk();
    }
  }
}

function schedulePersistProfiles(): void {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void flushProfilesToDisk();
  }, 400);
}

function savePlayerProfile(room: CoopRoom, client: ConnectedClient, mergeWorldQuests = true): void {
  const pl = room.state.players.find((p) => p.id === client.playerId);
  if (!pl) return;
  const prev = profiles.get(client.profileKey);
  // บันทึก questStage/flags ของห้องเฉพาะผู้เป็นหัวหน้าห้อง (state.player.id) เพื่อไม่ให้ผู้เล่นใหม่ที่เพิ่งจอยห้องคนอื่นโดนทับเควส!
  const isHost = room.state.player.id === client.playerId;
  const merged = mergeWorldQuests && isHost
    ? mergeQuestProgress(prev, room.state.questStage, room.state.flags)
    : { questStage: prev?.questStage, flags: prev?.flags };
  profiles.set(client.profileKey, {
    membership: client.membership,
    name: pl.name,
    appearance: { ...pl.appearance },
    level: pl.level,
    exp: pl.exp,
    expToNext: pl.expToNext,
    statPoints: pl.statPoints,
    stats: { ...pl.stats },
    sweepMod: pl.sweepMod,
    weaponUpgradeLevel: pl.weaponUpgradeLevel,
    training: loadTraining(pl.training, pl.level),
    shareTraceWithParty: pl.shareTraceWithParty,
    equipment: { ...pl.equipment },
    inventory: pl.inventory.map((i) => ({ ...i })),
    credits: pl.credits,
    storage: pl.storage.map((s) => ({ ...s })),
    learnedBooks: [...pl.learnedBooks],
    claimedRewards: [...pl.claimedRewards],
    questStage: merged.questStage,
    flags: merged.flags
  });
  schedulePersistProfiles();
}

function applyProfileToPlayer(room: CoopRoom, playerId: string, profileKey: string, restoreWorldQuests = false): boolean {
  const saved = profiles.get(profileKey);
  if (!saved) return false;
  const pl = room.state.players.find((p) => p.id === playerId);
  if (!pl) return false;
  pl.name = saved.name.slice(0, 18);
  const cleanApp = sanitizeAppearance(saved.appearance);
  if (cleanApp) pl.appearance = { ...pl.appearance, ...cleanApp };
  if (isFiniteNum(saved.level)) pl.level = Math.max(1, Math.min(LEVEL_CAP, Math.floor(saved.level)));
  if (isFiniteNum(saved.exp)) pl.exp = Math.max(0, Math.floor(saved.exp));
  pl.expToNext = expFor(pl.level);
  pl.training = loadTraining(saved.training, pl.level);
  if (isFiniteNum(saved.statPoints)) pl.statPoints = Math.max(0, Math.floor(saved.statPoints));
  if (saved.stats) {
    pl.stats = {
      power: Math.max(0, Math.floor(saved.stats.power || 0)),
      agility: Math.max(0, Math.floor(saved.stats.agility || 0)),
      endurance: Math.max(0, Math.floor(saved.stats.endurance || 0)),
      intellect: Math.max(0, Math.floor((saved.stats as Partial<PlayerStats>).intellect || 0))
    };
  }
  if (saved.sweepMod === 'none' || saved.sweepMod === 'wide_arc' || saved.sweepMod === 'long_trace') {
    pl.sweepMod = saved.sweepMod;
  }
  if (isFiniteNum(saved.weaponUpgradeLevel)) {
    pl.weaponUpgradeLevel = Math.max(0, Math.min(2, Math.floor(saved.weaponUpgradeLevel)));
  }
  if (typeof saved.shareTraceWithParty === 'boolean') {
    pl.shareTraceWithParty = saved.shareTraceWithParty;
  }
  if (saved.equipment) pl.equipment = { ...pl.equipment, ...saved.equipment };
  if (Array.isArray(saved.inventory)) {
    pl.inventory = saved.inventory
      .filter((i) => i && typeof i.itemId === 'string' && isFiniteNum(i.qty) && Math.floor(i.qty) >= 1)
      .map((i) => ({ itemId: i.itemId, qty: Math.floor(i.qty) }));
  }
  if (isFiniteNum(saved.credits) && saved.credits >= 0) {
    pl.credits = Math.floor(saved.credits);
  }
  if (Array.isArray(saved.storage)) {
    pl.storage = saved.storage
      .filter((i) => i && typeof i.itemId === 'string' && isFiniteNum(i.qty) && Math.floor(i.qty) >= 1)
      .slice(0, 30)
      .map((i) => ({ itemId: i.itemId, qty: Math.floor(i.qty) }));
  }
  if (Array.isArray(saved.learnedBooks)) {
    pl.learnedBooks = Array.from(
      new Set(saved.learnedBooks.filter((b): b is string => typeof b === 'string' && getItemDef(b)?.category === 'book'))
    );
  }
  if (Array.isArray(saved.claimedRewards)) {
    pl.claimedRewards = Array.from(
      new Set(saved.claimedRewards.filter((c): c is string => typeof c === 'string' && c.length <= 48))
    );
  }
  if (restoreWorldQuests && saved.flags) {
    const restored = mergeQuestProgress(saved, room.state.questStage, room.state.flags);
    room.state.questStage = restored.questStage;
    room.state.flags = { ...restored.flags, introDone: true };
    if (room.state.flags.bossDefeated) {
      for (const e of room.state.enemies) {
        if (e.archetype === 'boss_stationmaster' || e.archetype === 'boss_speaker') {
          e.hp = 0;
          e.aiPhase = 'dead';
        }
      }
      if (!room.state.flags.tapeDelivered && pl.weaponUpgradeLevel < 2) {
        if (!pl.inventory.some((i) => i.itemId === 'boss_tape')) {
          pl.inventory.push({ itemId: 'boss_tape', qty: 1 });
        }
        if (room.state.questStage === 'defeat_boss') {
          room.state.questStage = 'deliver_tape';
        }
      }
    }
    if (room.state.flags.pierBossDefeated) {
      for (const e of room.state.enemies) {
        if (e.archetype === 'pier_crane_boss') {
          e.hp = 0;
          e.aiPhase = 'dead';
        }
      }
    }
  }
  syncPlayerDerivedCaps(pl);
  pl.hp = pl.maxHp;
  pl.stamina = pl.maxStamina;
  return true;
}

function generateRoomCode(): string | null {
  for (let i = 0; i < 200; i++) {
    const code = String(1000 + Math.floor(Math.random() * 9000));
    if (!rooms.has(code)) return code;
  }
  for (let codeNum = 1000; codeNum <= 9999; codeNum++) {
    const code = String(codeNum);
    if (!rooms.has(code)) return code;
  }
  return null;
}

function pushSystemChat(room: CoopRoom, text: string): void {
  room.state.chatLog.push({
    id: `sys_${room.state.nextEntityId++}`,
    sender: '📻 ระบบปาร์ตี้',
    text,
    time: room.state.time
  });
  while (room.state.chatLog.length > 24) room.state.chatLog.shift();
}

function sendJson(ws: WebSocket, msg: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function isPlayerNearNpc(room: CoopRoom, playerId: string, npcId: string): boolean {
  const pl = room.state.players.find((p) => p.id === playerId);
  const npc = WORLD_NPCS.find((n) => n.id === npcId);
  if (!pl || !npc) return false;
  return Math.hypot(pl.x - npc.x, pl.z - npc.z) <= npc.interactRadius + 1.0;
}

function asPeer(room: CoopRoom, c: ConnectedClient): Peer {
  return {
    p: room.state.players.find(p => p.id === c.playerId)!,
    membership: c.membership, world: room.state, playing: !!room.arena,
    save: () => savePlayerProfile(room, c),
    notify: message => sendJson(c.ws, {type: 'notice', message})
  };
}

function online() {
  return Array.from(rooms.values()).flatMap(room => Array.from(room.clients.values(), c => asPeer(room, c)));
}

function publish() {
  const now = Date.now();
  const common = hub.publicBoard(online(), profiles.values(), now);
  for (const room of rooms.values()) {
    for (const c of room.clients.values()) {
      sendJson(c.ws, { type: 'plaza', data: {
        ...common, ...hub.myBoard(c.membership, now), ready: [...room.ready], result: room.result
      }});
    }
  }
}

function handleCommunity(room: CoopRoom, c: ConnectedClient, msg: Record<string, unknown>) {
  const now = Date.now();
  if (room.arena || now - c.lastAction < 160) return;
  c.lastAction = now;
  const me = asPeer(room, c);
  if (msg.action === 'ready') {
    const size = room.clients.size;
    if (size !== 2 && size !== 4) return me.notify('ต้องมีผู้เล่น 2 หรือ 4 คนในห้อง');
    if (!room.ready.delete(c.playerId)) room.ready.add(c.playerId);
    if (room.ready.size === size) {
      room.ready.clear();
      room.pendingCommands = [];
      room.result = undefined;
      room.arena = startRelay(room.state);
      for (const pl of room.clients.values()) pl.moveCmd = null;
    }
  } else {
    const message = hub.act(me, online(), msg, now);
    if (message) me.notify(message);
  }
  publish();
}

function finishRelay(room: CoopRoom, result: RelayResult) {
  room.arena = undefined;
  room.result = result;
  for (const c of room.clients.values()) {
    const peer = asPeer(room, c);
    c.moveCmd = null;
    const rider = result.riders.find(r => r.id === c.playerId)!;
    c.membership.best = Math.max(c.membership.best, Math.floor(rider.points));
    if (rider.team === result.winner) rewardWinner(peer, Date.now());
    peer.save();
  }
  publish();
}

function detachClientFromRoom(client: ConnectedClient): void {
  const room = rooms.get(client.roomCode);
  if (!room) return;
  room.ready.clear();
  if (room.arena) {
    room.arena = undefined;
    room.pendingCommands = [];
    for (const c of room.clients.values()) {
      c.moveCmd = null;
      asPeer(room, c).notify('ยกเลิกการแข่งขันเพราะมีผู้เล่นออกจากห้อง');
    }
  }
  room.pendingCommands = room.pendingCommands.filter(cmd => !('actorId' in cmd && cmd.actorId === client.playerId));
  hub.withdraw(client.membership);
  const pl = room.state.players.find((p) => p.id === client.playerId);
  const leftName = pl?.name ?? 'สมาชิก';
  savePlayerProfile(room, client);
  room.clients.delete(client.playerId);
  if (room.clients.size === 0) {
    clearInterval(room.tickHandle);
    rooms.delete(room.code);
  } else {
    removePlayerFromWorld(room.state, client.playerId);
    pushSystemChat(room, `${leftName} ออกจากทีมแล้ว (${room.state.players.length}/8 คน)`);
  }
  publish();
}

function createRoom(hostName: string, appearance?: Partial<AppearanceConfig>): CoopRoom | null {
  if (rooms.size >= MAX_ROOMS) return null;
  const code = generateRoomCode();
  if (!code) return null;

  const state = createWorldState({ name: hostName, appearance });
  state.flags.introDone = true;

  let lastStep = performance.now();
  const players = new EntityDiff<WorldState['players'][number]>();
  const enemies = new EntityDiff<WorldState['enemies'][number]>();
  let baselineAt = 0;
  let previousWorld: WorldState | undefined;
  const room: CoopRoom = {
    ready: new Set(),
    code,
    state,
    clients: new Map(),
    pendingCommands: [],
    broadcastTick: 0,
    fullSync: true,
    tickHandle: setInterval(() => {
      try {
        // Keep movement, cooldowns and the race clock at 60 simulated steps per second
        // even when the host OS rounds setInterval to a coarser timer.
        const now = performance.now();
        lastStep = Math.max(lastStep, now - 100);
        const steps = Math.floor((now - lastStep) * 60 / 1000);
        if (!steps) return;
        lastStep += steps * 1000 / 60;
        const cmds: WorldCommand[] = [];
        for (const c of room.clients.values()) {
          if (c.moveCmd) {
            cmds.push({
              type: 'moveAxis',
              actorId: c.playerId,
              x: c.moveCmd.x,
              z: c.moveCmd.z,
              aimAngle: c.moveCmd.aimAngle
            });
          }
        }
        const held = cmds.slice();
        if (room.pendingCommands.length > 0) {
          cmds.push(...room.pendingCommands.splice(0, room.pendingCommands.length));
        }

        if (room.arena) {
          for (let step = 0; step < steps; step++) {
            const result = stepRelay(room.arena, step ? held : cmds);
            if (result) {
              finishRelay(room, result);
              break;
            }
          }
        } else {
          const hadOffer = [...room.clients.values()].some((c) => hub.hasOffer(c.membership));
          stepWorldFrame(room.state, cmds, steps / 60);
          if (
            cmds.some((cmd) => cmd.type === 'updateAppearance') ||
            (hadOffer && cmds.some((cmd) => cmd.type === 'equipItem' || cmd.type === 'sellItem' || cmd.type === 'storageDeposit'))
          ) {
            publish();
          }
        }
        const world = room.arena ?? room.state;
        const events = world.events.splice(0);

        room.broadcastTick += steps;
        // ส่ง Snapshot 20Hz หรือทันทีที่มีอีเวนต์สำคัญ
        if (room.broadcastTick >= 3 || events.length > 0) {
          room.broadcastTick %= 3;
          const snapshot = {
            type: 'snapshot',
            roomCode: room.code,
            state: {
              relay: world.relay ?? null,
              time: world.time,
              players: world.players,
              enemies: world.enemies,
              loot: world.loot,
              soundTraces: world.soundTraces,
              tripwires: world.tripwires,
              telegraphs: world.telegraphs,
              tideTime: world.tideTime,
              tideLevel: world.tideLevel,
              tideHigh: world.tideHigh,
              chatLog: world.chatLog,
              questStage: world.questStage,
              flags: world.flags
            },
            events
          };
          const full = room.fullSync || now >= baselineAt || previousWorld !== world;
          if (full) baselineAt = now + 1000;
          previousWorld = world;
          room.fullSync = false;
          const updates = {players:players.encode(world.players,full), enemies:enemies.encode(world.enemies,full)};
          let raw: string | undefined;
          let compact: string | undefined;
          for (const c of room.clients.values()) {
            if (c.ws.readyState !== WebSocket.OPEN) continue;
            if (c.ws.bufferedAmount > 2 * 1024 * 1024) {
              c.ws.close(1013,'Slow connection');
              continue;
            }
            if (full || !c.compact) c.ws.send(raw ??= JSON.stringify(snapshot));
            else c.ws.send(compact ??= JSON.stringify({...snapshot,delta:true,state:{...snapshot.state,...updates}}));
          }
        }

        // บันทึกโปรไฟล์ฝั่งเซิร์ฟเวอร์แบบ debounced เมื่อมีเลเวลอัป เก็บของ ซื้อขาย ฝากถอน หรือเควสคืบหน้า
        if (
          events.some((e) => e.type === 'levelUp' || e.type === 'lootPickup' || e.type === 'questAdvance' || e.type === 'enemyKo' || e.type === 'breakerFlipped' || e.type === 'platformVaultOpened') ||
          cmds.some((cmd) =>
            [
              'allocateStat',
              'equipItem',
              'unequipBack',
              'chooseSweepMod',
              'respecStats',
              'develop',
              'upgradeBaton',
              'deliverTape',
              'toggleShareTrace',
              'updateAppearance',
              'useConsumable',
              'buyItem',
              'sellItem',
              'storageDeposit',
              'storageWithdraw',
              'promoteJob',
              'interact'
            ].includes(cmd.type)
          )
        ) {
          for (const c of room.clients.values()) savePlayerProfile(room, c);
        }
      } catch (err) {
        console.error(`[Room ${room.code}] tick error:`, err);
      }
    }, 1000 / 60)
  };

  rooms.set(code, room);
  return room;
}

function sanitizeClientCommand(room: CoopRoom, raw: unknown, actorId: string): WorldCommand | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const cmd = raw as Record<string, unknown>;
  const type = cmd.type;
  if (typeof type !== 'string') return null;

  // บังคับ actorId ให้ตรงกับ Socket ที่เชื่อมต่อเสมอ และตรวจ Finite Numbers + ระยะ NPC!
  switch (type) {
    case 'clickGround':
      if (!isFiniteNum(cmd.x) || !isFiniteNum(cmd.z)) return null;
      return {
        type, actorId,
        x: Math.max(WORLD_BOUNDS.minX, Math.min(WORLD_BOUNDS.maxX, cmd.x)),
        z: Math.max(WORLD_BOUNDS.minZ, Math.min(WORLD_BOUNDS.maxZ, cmd.z))
      };
    case 'selectTarget':
      return { type, actorId, enemyId: typeof cmd.enemyId === 'string' ? cmd.enemyId.slice(0, 64) : null, autoAttack: Boolean(cmd.autoAttack) };
    case 'cycleTarget':
    case 'triggerTrace':
    case 'toggleShareTrace':
    case 'interact':
    case 'unequipBack':
      return { type, actorId };
    case 'respecStats':
      if (!isPlayerNearNpc(room, actorId, 'interact_dummy')) return null;
      return { type, actorId };
    case 'upgradeBaton':
      if (!isPlayerNearNpc(room, actorId, 'npc_mek')) return null;
      return { type, actorId };
    case 'deliverTape':
      if (!isPlayerNearNpc(room, actorId, 'npc_bua')) return null;
      return { type, actorId };
    case 'basicAttack':
      return { type, actorId, aimAngle: isFiniteNum(cmd.aimAngle) ? cmd.aimAngle : undefined };
    case 'useSkill': {
      const slot = cmd.slot;
      if (slot !== 1 && slot !== 2 && slot !== 3 && slot !== 4) return null;
      return { type, actorId, slot, aimAngle: isFiniteNum(cmd.aimAngle) ? cmd.aimAngle : undefined };
    }
    case 'dash':
      return {
        type,
        actorId,
        dirX: isFiniteNum(cmd.dirX) ? Math.max(-1, Math.min(1, cmd.dirX)) : undefined,
        dirZ: isFiniteNum(cmd.dirZ) ? Math.max(-1, Math.min(1, cmd.dirZ)) : undefined
      };
    case 'develop': {
      const choice = cmd.choice;
      if (
        choice === 'weapon' ||
        choice === 'armor' ||
        choice === 'reset' ||
        (typeof choice === 'number' && Number.isInteger(choice) && choice >= 0 && choice <= 9)
      ) {
        return { type, actorId, choice: choice as import('../src/nf/training').Choice };
      }
      return null;
    }
    case 'allocateStat':
      if (cmd.stat !== 'power' && cmd.stat !== 'agility' && cmd.stat !== 'endurance' && cmd.stat !== 'intellect') return null;
      return { type, actorId, stat: cmd.stat };
    case 'useConsumable':
      if (typeof cmd.itemId !== 'string' || cmd.itemId.length > 48) return null;
      return { type, actorId, itemId: cmd.itemId };
    case 'buyItem':
    case 'sellItem': {
      if (typeof cmd.itemId !== 'string' || cmd.itemId.length > 48) return null;
      if (!isPlayerNearNpc(room, actorId, 'npc_mek') && !isPlayerNearNpc(room, actorId, 'npc_fon')) {
        const cli = room.clients.get(actorId);
        if (cli) sendJson(cli.ws, { type: 'notice', message: 'กรุณายืนใกล้ร้านลุงเมฆหรือฝนเพื่อซื้อ/ขายของ' });
        return null;
      }
      const rawQty = cmd.qty === undefined ? 1 : cmd.qty;
      if (!isFiniteNum(rawQty) || Math.floor(rawQty) < 1) return null;
      const qty = Math.min(99, Math.floor(rawQty));
      return { type, actorId, itemId: cmd.itemId, qty };
    }
    case 'storageDeposit':
    case 'storageWithdraw': {
      if (typeof cmd.itemId !== 'string' || cmd.itemId.length > 48) return null;
      if (!isPlayerNearNpc(room, actorId, 'storage_locker')) {
        const cli = room.clients.get(actorId);
        if (cli) sendJson(cli.ws, { type: 'notice', message: 'กรุณายืนใกล้ตู้ฝากของวิทยาลัยจึงจะฝาก/ถอนได้' });
        return null;
      }
      const rawQty = cmd.qty === undefined ? 1 : cmd.qty;
      if (!isFiniteNum(rawQty) || Math.floor(rawQty) < 1) return null;
      const maxQty = type === 'storageWithdraw' ? 9999 : 99;
      const qty = Math.min(maxQty, Math.floor(rawQty));
      return { type, actorId, itemId: cmd.itemId, qty };
    }
    case 'promoteJob': {
      const branch = cmd.branch === 'a' || cmd.branch === 'b' ? cmd.branch : undefined;
      return { type, actorId, branch };
    }
    case 'gatherPull':
      return { type, actorId };
    case 'warpZone': {
      const validZones: readonly ZoneId[] = ['courtyard', 'market', 'futsal', 'pier', 'platform'];
      if (typeof cmd.zone !== 'string' || !validZones.includes(cmd.zone as ZoneId)) return null;
      return { type, actorId, zone: cmd.zone as ZoneId };
    }
    case 'chooseSweepMod':
      if (cmd.mod !== 'wide_arc' && cmd.mod !== 'long_trace') return null;
      return { type, actorId, mod: cmd.mod };
    case 'equipItem':
      if (typeof cmd.itemId !== 'string' || cmd.itemId.length > 48) return null;
      return { type, actorId, itemId: cmd.itemId };
    case 'sendChat':
      if (typeof cmd.text !== 'string') return null;
      return { type, actorId, text: cmd.text.slice(0, 120) };
    case 'updateAppearance':
      return {
        type,
        actorId,
        name: typeof cmd.name === 'string' ? cmd.name.slice(0, 18) : undefined,
        appearance: sanitizeAppearance(cmd.appearance)
      };
    default:
      return null;
  }
}

loadProfiles();
const wss = new WebSocketServer({
  host: '127.0.0.1', port: PORT, maxPayload: 32 * 1024,
  verifyClient: ({ req }: {req: import('node:http').IncomingMessage}) =>
    req.headers.origin === undefined || trustedOrigins.has(req.headers.origin)
});
const waitingForPong = new WeakSet<WebSocket>();
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.readyState !== WebSocket.OPEN) continue;
    if (waitingForPong.has(ws)) ws.terminate();
    else {
      waitingForPong.add(ws);
      ws.ping();
    }
  }
}, 20000);
wss.on('close', () => { clearInterval(heartbeat); accounts.close(); });
let nextPlayerNum = 2;

const MAX_CONNECTIONS = 128;

wss.on('connection', (ws) => {
  if (wss.clients.size > MAX_CONNECTIONS) {
    ws.close(1013, 'Server busy');
    return;
  }
  let activeClient: ConnectedClient | null = null;
  let identity: {username: string; key: string} | undefined;
  let verifying = false;
  let lastSessionOpAt = 0;
  ws.on('pong', () => waitingForPong.delete(ws));

  ws.on('error', () => {
    // prevent unhandled socket error crashes
  });

  ws.on('message', async (buf) => {
    if (verifying) return;
    try {
      const parsed = JSON.parse(buf.toString('utf8')) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
      const msg = parsed as Record<string, unknown>;

      if (msg.type === 'login' || msg.type === 'register') {
        if (activeClient || identity) return;
        const now = Date.now();
        if (now - lastSessionOpAt < 350) return sendJson(ws, { type: 'error', message: 'โปรดรอสักครู่ก่อนลองใหม่' });
        lastSessionOpAt = now;
        verifying = true;
        try {
          const result = await accounts.authenticate(msg.type, msg.username, msg.password);
          if (ws.readyState !== WebSocket.OPEN) return;
          if ('error' in result) return sendJson(ws, { type: 'error', message: result.error });
          identity = result.account;
          const saved = profiles.get(identity.key);
          sendJson(ws, {
            type: 'authenticated', username: identity.username,
            character: saved ? { name: saved.name, level: saved.level, wins: saved.membership?.wins ?? 0 } : null
          });
        } catch {
          sendJson(ws, {type: 'error', message: 'เปิดบัญชีไม่ได้ในขณะนี้ โปรดลองใหม่'});
        } finally {
          verifying = false;
        }
        return;
      }

      if (msg.type === 'createRoom' || msg.type === 'joinRoom') {
        const now = Date.now();
        if (now - lastSessionOpAt < 350) {
          return sendJson(ws, { type: 'error', message: 'โปรดรอสักครู่ก่อนสร้างหรือเปลี่ยนห้อง' });
        }
        lastSessionOpAt = now;
        if (activeClient) {
          detachClientFromRoom(activeClient);
          activeClient = null;
        }

        if (msg.accountOnly && !identity) {
          return sendJson(ws, {type:'error', message:'กรุณาเข้าสู่ระบบอีกครั้ง'});
        }
        let profileKey = identity?.key ?? sanitizeGuestKey(msg.profileKey);
        if (isProfileActive(profileKey)) {
          if (identity) return sendJson(ws, {type:'error', message:'ตัวละครนี้อยู่ในห้องอื่นแล้ว กรุณาออกจากห้องเดิมก่อน'});
          profileKey = 'p_' + crypto.randomUUID();
        }
        const name = profiles.get(profileKey)?.name ??
          (typeof msg.name === 'string' && msg.name.trim() ? msg.name.trim().slice(0, 18) : 'นักศึกษาฝึกงาน');
        const appearance = sanitizeAppearance(msg.appearance);

        let room: CoopRoom | null | undefined;
        let playerId: string;

        if (msg.type === 'createRoom') {
          room = createRoom(name, appearance);
          if (!room) {
            sendJson(ws, { type: 'error', message: 'เซิร์ฟเวอร์เต็มจำนวนห้องแล้ว กรุณาลองใหม่' });
            return;
          }
          playerId = room.state.player.id;
        } else {
          const code = typeof msg.roomCode === 'string' ? msg.roomCode.trim().slice(0, 6) : '';
          room = rooms.get(code);
          if (!room) {
            sendJson(ws, { type: 'error', message: `ไม่พบห้องรหัส ${code}` });
            return;
          }
          if (room.arena) {
            sendJson(ws, {type: 'error', message: 'ห้องกำลังแข่งขัน กรุณารอจนจบรอบ'});
            return;
          }
          if (room.state.players.length >= PARTY_LIMIT) {
            sendJson(ws, { type: 'error', message: `ห้อง ${code} เต็มแล้ว (สูงสุด 8 คน)` });
            return;
          }
          playerId = `player_${nextPlayerNum++}`;
          addPlayerToWorld(room.state, playerId, name, appearance);
        }

        const loadedExisting = applyProfileToPlayer(room, playerId, profileKey, msg.type === 'createRoom');
        if (!loadedExisting && typeof msg.weaponId === 'string' && msg.weaponId.length <= 48) {
          room.pendingCommands.push({ type: 'equipItem', actorId: playerId, itemId: msg.weaponId });
        }

        room.fullSync = true;
        activeClient = {
          compact: msg.delta === true,
          membership: profiles.get(profileKey)?.membership ?? {club: '', wins: 0, best: 0},
          lastAction: 0,
          ws,
          playerId,
          profileKey,
          roomCode: room.code,
          moveCmd: null,
          cmdWindowStart: Date.now(),
          cmdCountInWindow: 0
        };
        room.clients.set(playerId, activeClient);
        room.ready.clear();
        savePlayerProfile(room, activeClient, msg.type === 'createRoom');
        pushSystemChat(room, `${name} เข้าร่วมทีม (ห้อง ${room.code} · ${room.state.players.length}/8 คน)`);
        sendJson(ws, { type: 'joined', roomCode: room.code, playerId, profileKey: identity ? undefined : profileKey });
        publish();
        return;
      }

      if (!activeClient) return;
      const room = rooms.get(activeClient.roomCode);
      if (!room) return;

      if (msg.type === 'community') {
        handleCommunity(room, activeClient, msg);
        return;
      }

      if (msg.type === 'moveAxis') {
        const x = isFiniteNum(msg.x) ? Math.max(-1, Math.min(1, msg.x)) : 0;
        const z = isFiniteNum(msg.z) ? Math.max(-1, Math.min(1, msg.z)) : 0;
        const aimAngle = isFiniteNum(msg.aimAngle) ? msg.aimAngle : undefined;
        activeClient.moveCmd = { x, z, aimAngle };
        return;
      }

      if (msg.type === 'cmd') {
        const now = Date.now();
        if (now - activeClient.cmdWindowStart >= 1000) {
          activeClient.cmdWindowStart = now;
          activeClient.cmdCountInWindow = 0;
        }
        if (activeClient.cmdCountInWindow >= MAX_CMDS_PER_SEC) return;
        activeClient.cmdCountInWindow++;

        const clean = sanitizeClientCommand(room, msg.command, activeClient.playerId);
        if (clean && room.pendingCommands.length < 120) {
          room.pendingCommands.push(clean);
        }
      }
    } catch {
      // ignore malformed messages
    }
  });

  ws.on('close', () => {
    if (!activeClient) return;
    detachClientFromRoom(activeClient);
    activeClient = null;
  });
});

wss.on('listening', () => console.log(`📻 Night Frequency Authoritative Co-op Server listening on ws://127.0.0.1:${PORT}`));

let shuttingDown = false;
async function gracefulShutdown(): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  for (const room of rooms.values()) {
    clearInterval(room.tickHandle);
    for (const c of room.clients.values()) savePlayerProfile(room, c);
  }
  await flushProfilesToDisk();
  wss.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGINT', () => { void gracefulShutdown(); });
process.on('SIGTERM', () => { void gracefulShutdown(); });
