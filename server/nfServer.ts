// Authoritative Co-op Server (2–4 คน) สำหรับ "คืนคลื่นซ้อน" (Night Frequency Phase 2)
// รันแกนจำลอง src/nf/* บน Node.js 60Hz: ตรวจสอบตำแหน่ง ระยะโจมตี คูลดาวน์ การใช้รอยเสียง [Q] ร่วมกัน
// ป้องกัน JSON/NaN/Prototype/DoS, ตรวจระยะ NPC, แบ่งรางวัลให้สายรักษาและป้องกัน, และบันทึกโปรไฟล์แบบ Atomic debounced

import { existsSync, readFileSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { syncPlayerDerivedCaps } from '../src/nf/combat';
import { WORLD_NPCS } from '../src/nf/data/mapData';
import { addPlayerToWorld, createWorldState, removePlayerFromWorld, stepWorldFrame } from '../src/nf/world';
import type {
  AppearanceConfig,
  EquipmentLoadout,
  FactionId,
  InventoryEntry,
  ModelPartSource,
  PlayerStats,
  SkillModId,
  WorldCommand,
  WorldState
} from '../src/nf/types';

const parsedPort = Number(process.env.PORT ?? 8787);
const PORT = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort < 65536 ? parsedPort : 8787;
const PROFILE_PATH = resolve(process.cwd(), 'server', 'profiles.json');
const MAX_ROOMS = 32;
const MAX_CMDS_PER_SEC = 28;
const VALID_PART_SOURCES = new Set<ModelPartSource>(['suit', 'casual', 'punk', 'swat', 'adventurer']);
const VALID_FACTIONS = new Set<FactionId>(['bridge_crew', 'sound_archivists', 'taillight_unit']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const PROFILE_KEY_RE = /^[a-zA-Z0-9_-]{3,48}$/;

interface SavedProfile {
  name: string;
  appearance: AppearanceConfig;
  level: number;
  exp: number;
  expToNext: number;
  statPoints: number;
  stats: PlayerStats;
  sweepMod: SkillModId;
  weaponUpgradeLevel: number;
  shareTraceWithParty: boolean;
  equipment: EquipmentLoadout;
  inventory: InventoryEntry[];
}

interface ConnectedClient {
  ws: WebSocket;
  playerId: string;
  profileKey: string;
  roomCode: string;
  moveCmd: { x: number; z: number; aimAngle?: number } | null;
  cmdWindowStart: number;
  cmdCountInWindow: number;
}

interface CoopRoom {
  code: string;
  state: WorldState;
  clients: Map<string, ConnectedClient>;
  pendingCommands: WorldCommand[];
  tickHandle: ReturnType<typeof setInterval>;
  broadcastTick: number;
}

const rooms = new Map<string, CoopRoom>();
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

function sanitizeProfileKey(raw: unknown, fallbackName: string): string {
  if (typeof raw === 'string' && PROFILE_KEY_RE.test(raw)) {
    return raw;
  }
  const safe = fallbackName.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'guest';
  return `p_${safe}_${Math.floor(Math.random() * 10000)}`;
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
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
    for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
      if (!PROFILE_KEY_RE.test(key) || !val || typeof val !== 'object' || Array.isArray(val)) continue;
      const rec = val as Partial<SavedProfile>;
      if (typeof rec.name !== 'string' || !Array.isArray(rec.inventory) || !rec.equipment) continue;
      profiles.set(key, rec as SavedProfile);
    }
  } catch {
    profiles.clear();
  }
}

async function flushProfilesToDisk(): Promise<void> {
  if (persisting) {
    persistAgain = true;
    return;
  }
  persisting = true;
  try {
    const obj: Record<string, SavedProfile> = {};
    for (const [k, v] of profiles.entries()) obj[k] = v;
    await mkdir(dirname(PROFILE_PATH), { recursive: true });
    const tmpPath = `${PROFILE_PATH}.tmp`;
    await writeFile(tmpPath, JSON.stringify(obj, null, 2), 'utf8');
    await rename(tmpPath, PROFILE_PATH);
  } catch {
    // ignore disk errors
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

function savePlayerProfile(room: CoopRoom, client: ConnectedClient): void {
  const pl = room.state.players.find((p) => p.id === client.playerId);
  if (!pl) return;
  profiles.set(client.profileKey, {
    name: pl.name,
    appearance: { ...pl.appearance },
    level: pl.level,
    exp: pl.exp,
    expToNext: pl.expToNext,
    statPoints: pl.statPoints,
    stats: { ...pl.stats },
    sweepMod: pl.sweepMod,
    weaponUpgradeLevel: pl.weaponUpgradeLevel,
    shareTraceWithParty: pl.shareTraceWithParty,
    equipment: { ...pl.equipment },
    inventory: pl.inventory.map((i) => ({ ...i }))
  });
  schedulePersistProfiles();
}

function applyProfileToPlayer(room: CoopRoom, playerId: string, profileKey: string): boolean {
  const saved = profiles.get(profileKey);
  if (!saved) return false;
  const pl = room.state.players.find((p) => p.id === playerId);
  if (!pl) return false;
  pl.name = saved.name.slice(0, 18);
  const cleanApp = sanitizeAppearance(saved.appearance);
  if (cleanApp) pl.appearance = { ...pl.appearance, ...cleanApp };
  if (isFiniteNum(saved.level)) pl.level = Math.max(1, Math.min(5, Math.floor(saved.level)));
  if (isFiniteNum(saved.exp)) pl.exp = Math.max(0, Math.floor(saved.exp));
  if (isFiniteNum(saved.expToNext) && saved.expToNext > 0) pl.expToNext = Math.floor(saved.expToNext);
  if (isFiniteNum(saved.statPoints)) pl.statPoints = Math.max(0, Math.floor(saved.statPoints));
  if (saved.stats) {
    pl.stats = {
      power: Math.max(0, Math.floor(saved.stats.power || 0)),
      agility: Math.max(0, Math.floor(saved.stats.agility || 0)),
      endurance: Math.max(0, Math.floor(saved.stats.endurance || 0))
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
      .filter((i) => i && typeof i.itemId === 'string' && isFiniteNum(i.qty) && i.qty > 0)
      .map((i) => ({ itemId: i.itemId, qty: Math.floor(i.qty) }));
  }
  syncPlayerDerivedCaps(pl);
  pl.hp = pl.maxHp;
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

function detachClientFromRoom(client: ConnectedClient): void {
  const room = rooms.get(client.roomCode);
  if (!room) return;
  const pl = room.state.players.find((p) => p.id === client.playerId);
  const leftName = pl?.name ?? 'สมาชิก';
  savePlayerProfile(room, client);
  room.clients.delete(client.playerId);
  if (room.clients.size === 0) {
    clearInterval(room.tickHandle);
    rooms.delete(room.code);
  } else {
    removePlayerFromWorld(room.state, client.playerId);
    pushSystemChat(room, `${leftName} ออกจากทีมแล้ว (${room.state.players.length}/4 คน)`);
  }
}

function createRoom(hostName: string, appearance?: Partial<AppearanceConfig>): CoopRoom | null {
  if (rooms.size >= MAX_ROOMS) return null;
  const code = generateRoomCode();
  if (!code) return null;

  const state = createWorldState({ name: hostName, appearance });
  state.flags.introDone = true;

  const room: CoopRoom = {
    code,
    state,
    clients: new Map(),
    pendingCommands: [],
    broadcastTick: 0,
    tickHandle: setInterval(() => {
      try {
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
        if (room.pendingCommands.length > 0) {
          cmds.push(...room.pendingCommands.splice(0, room.pendingCommands.length));
        }

        stepWorldFrame(room.state, cmds, 1 / 60);
        const events = room.state.events.splice(0, room.state.events.length);

        room.broadcastTick++;
        // ส่ง Snapshot 20Hz หรือทันทีที่มีอีเวนต์สำคัญ
        if (room.broadcastTick % 3 === 0 || events.length > 0) {
          const snapshot = {
            type: 'snapshot',
            roomCode: room.code,
            state: {
              time: room.state.time,
              players: room.state.players,
              enemies: room.state.enemies,
              loot: room.state.loot,
              soundTraces: room.state.soundTraces,
              tripwires: room.state.tripwires,
              telegraphs: room.state.telegraphs,
              tideTime: room.state.tideTime,
              tideLevel: room.state.tideLevel,
              tideHigh: room.state.tideHigh,
              chatLog: room.state.chatLog,
              questStage: room.state.questStage,
              flags: room.state.flags
            },
            events
          };
          const raw = JSON.stringify(snapshot);
          for (const c of room.clients.values()) {
            if (c.ws.readyState === WebSocket.OPEN) c.ws.send(raw);
          }
        }

        // บันทึกโปรไฟล์ฝั่งเซิร์ฟเวอร์แบบ debounced เมื่อมีเลเวลอัปหรือเก็บของ
        if (events.some((e) => e.type === 'levelUp' || e.type === 'lootPickup' || e.type === 'questAdvance')) {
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
      return { type, actorId, x: Math.max(-25, Math.min(82, cmd.x)), z: Math.max(-18, Math.min(18, cmd.z)) };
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
    case 'allocateStat':
      if (cmd.stat !== 'power' && cmd.stat !== 'agility' && cmd.stat !== 'endurance') return null;
      return { type, actorId, stat: cmd.stat };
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
const wss = new WebSocketServer({ host: '127.0.0.1', port: PORT, maxPayload: 32 * 1024 });
let nextPlayerNum = 2;

wss.on('connection', (ws) => {
  let activeClient: ConnectedClient | null = null;

  ws.on('error', () => {
    // prevent unhandled socket error crashes
  });

  ws.on('message', (buf) => {
    try {
      const parsed = JSON.parse(buf.toString('utf8')) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
      const msg = parsed as Record<string, unknown>;

      if (msg.type === 'createRoom' || msg.type === 'joinRoom') {
        if (activeClient) {
          detachClientFromRoom(activeClient);
          activeClient = null;
        }

        const name = typeof msg.name === 'string' && msg.name.trim() ? msg.name.trim().slice(0, 18) : 'นักศึกษาฝึกงาน';
        let profileKey = sanitizeProfileKey(msg.profileKey, name);
        if (isProfileActive(profileKey)) {
          profileKey = `${profileKey.slice(0, 40)}_s${nextPlayerNum}`;
        }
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
          if (room.state.players.length >= 4) {
            sendJson(ws, { type: 'error', message: `ห้อง ${code} เต็มแล้ว (สูงสุด 4 คน)` });
            return;
          }
          playerId = `player_${nextPlayerNum++}`;
          addPlayerToWorld(room.state, playerId, name, appearance);
        }

        const loadedExisting = applyProfileToPlayer(room, playerId, profileKey);
        if (!loadedExisting && typeof msg.weaponId === 'string' && msg.weaponId.length <= 48) {
          room.pendingCommands.push({ type: 'equipItem', actorId: playerId, itemId: msg.weaponId });
        }

        activeClient = {
          ws,
          playerId,
          profileKey,
          roomCode: room.code,
          moveCmd: null,
          cmdWindowStart: Date.now(),
          cmdCountInWindow: 0
        };
        room.clients.set(playerId, activeClient);
        pushSystemChat(room, `${name} เข้าร่วมทีม (ห้อง ${room.code} · ${room.state.players.length}/4 คน)`);
        sendJson(ws, { type: 'joined', roomCode: room.code, playerId });
        return;
      }

      if (!activeClient) return;
      const room = rooms.get(activeClient.roomCode);
      if (!room) return;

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

console.log(`📻 Night Frequency Authoritative Co-op Server listening on ws://127.0.0.1:${PORT}`);
