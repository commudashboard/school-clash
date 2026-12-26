// ระบบบันทึกและโหลดความคืบหน้าในเครื่อง + เซิร์ฟเวอร์ (Version 1 compatible)

import { syncPlayerDerivedCaps } from './combat';
import { getItemDef } from './data/items';
import { expFor, LEVEL_CAP, loadTraining, type Training } from './training';
import type {
  AppearanceConfig,
  EquipmentLoadout,
  InventoryEntry,
  PlayerStats,
  QuestStage,
  SkillModId,
  WorldFlags,
  WorldState
} from './types';

export const NF_SAVE_STORAGE_KEY = 'night_frequency_save_v1';

export interface SavePayloadV1 {
  version: 1;
  savedAt: number;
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
  equipment: EquipmentLoadout;
  inventory: InventoryEntry[];
  credits?: number;
  storage?: InventoryEntry[];
  learnedBooks?: string[];
  claimedRewards?: string[];
  questStage: QuestStage;
  flags: WorldFlags;
  screenShakeEnabled: boolean;
  allyVfxReduced?: boolean;
  shareTraceWithParty?: boolean;
}

export function serializeWorldSave(state: WorldState): string {
  const p = state.player;
  const payload: SavePayloadV1 = {
    version: 1,
    savedAt: Date.now(),
    name: p.name,
    appearance: { ...p.appearance },
    level: p.level,
    exp: p.exp,
    expToNext: p.expToNext,
    statPoints: p.statPoints,
    stats: { ...p.stats },
    sweepMod: p.sweepMod,
    weaponUpgradeLevel: p.weaponUpgradeLevel,
    training: p.training,
    equipment: { ...p.equipment },
    inventory: p.inventory.map((e) => ({ ...e })),
    credits: p.credits,
    storage: p.storage.map((e) => ({ ...e })),
    learnedBooks: [...p.learnedBooks],
    claimedRewards: [...p.claimedRewards],
    questStage: state.questStage,
    flags: {
      ...state.flags,
      rewardedStages: [...state.flags.rewardedStages]
    },
    screenShakeEnabled: state.screenShakeEnabled,
    allyVfxReduced: state.allyVfxReduced,
    shareTraceWithParty: p.shareTraceWithParty
  };
  return JSON.stringify(payload);
}

export function applySerializedSave(state: WorldState, rawJson: string): boolean {
  try {
    const parsed = JSON.parse(rawJson) as Partial<SavePayloadV1>;
    if (!parsed || parsed.version !== 1 || typeof parsed.name !== 'string') return false;

    const p = state.player;
    p.name = parsed.name.trim().slice(0, 18) || 'นักศึกษาฝึกงาน';
    if (parsed.appearance) {
      p.appearance = { ...p.appearance, ...parsed.appearance };
    }
    if (typeof parsed.level === 'number' && parsed.level >= 1 && parsed.level <= LEVEL_CAP) {
      p.level = Math.floor(parsed.level);
    }
    if (typeof parsed.exp === 'number' && parsed.exp >= 0) p.exp = Math.floor(parsed.exp);
    p.expToNext = expFor(p.level);
    p.training = loadTraining(parsed.training,p.level);
    if (typeof parsed.statPoints === 'number' && parsed.statPoints >= 0) p.statPoints = Math.floor(parsed.statPoints);
    if (parsed.stats) {
      p.stats = {
        power: Math.max(0, Math.floor(parsed.stats.power || 0)),
        agility: Math.max(0, Math.floor(parsed.stats.agility || 0)),
        endurance: Math.max(0, Math.floor(parsed.stats.endurance || 0)),
        intellect: Math.max(0, Math.floor((parsed.stats as Partial<PlayerStats>).intellect || 0))
      };
    }
    if (parsed.sweepMod === 'none' || parsed.sweepMod === 'wide_arc' || parsed.sweepMod === 'long_trace') {
      p.sweepMod = parsed.sweepMod;
    }
    if (typeof parsed.weaponUpgradeLevel === 'number') {
      p.weaponUpgradeLevel = Math.max(0, Math.min(2, Math.floor(parsed.weaponUpgradeLevel)));
    }
    if (parsed.equipment) {
      p.equipment = { ...p.equipment, ...parsed.equipment };
    }
    if (Array.isArray(parsed.inventory)) {
      p.inventory = parsed.inventory
        .filter((e) => e && typeof e.itemId === 'string' && typeof e.qty === 'number' && Number.isFinite(e.qty) && Math.floor(e.qty) >= 1)
        .map((e) => ({ itemId: e.itemId, qty: Math.floor(e.qty) }));
    }
    if (typeof parsed.credits === 'number' && Number.isFinite(parsed.credits) && parsed.credits >= 0) {
      p.credits = Math.floor(parsed.credits);
    }
    if (Array.isArray(parsed.storage)) {
      p.storage = parsed.storage
        .filter((e) => e && typeof e.itemId === 'string' && typeof e.qty === 'number' && Number.isFinite(e.qty) && Math.floor(e.qty) >= 1)
        .slice(0, 30)
        .map((e) => ({ itemId: e.itemId, qty: Math.floor(e.qty) }));
    }
    // ให้เซฟเก่าจาก Phase 1 ได้รับอาวุธอีก 3 สายของ Phase 2 (เฉพาะที่ยังไม่อยู่ทั้งในกระเป๋าและตู้ฝากของ!)
    for (const wId of ['weapon_rail_spike', 'weapon_wheel_shield', 'weapon_tuning_fork']) {
      if (!p.inventory.some((e) => e.itemId === wId) && !p.storage.some((e) => e.itemId === wId)) {
        p.inventory.push({ itemId: wId, qty: 1 });
      }
    }
    if (Array.isArray(parsed.learnedBooks)) {
      p.learnedBooks = Array.from(
        new Set(parsed.learnedBooks.filter((b): b is string => typeof b === 'string' && getItemDef(b)?.category === 'book'))
      );
    }
    if (Array.isArray(parsed.claimedRewards)) {
      p.claimedRewards = Array.from(
        new Set(parsed.claimedRewards.filter((c): c is string => typeof c === 'string' && c.length <= 48))
      );
    }
    if (parsed.questStage) {
      state.questStage = parsed.questStage;
    }
    if (parsed.flags) {
      state.flags = {
        ...state.flags,
        ...parsed.flags,
        pierQuestStage:
          parsed.flags.pierQuestStage === 'hunt_smugglers' ||
          parsed.flags.pierQuestStage === 'defeat_crane' ||
          parsed.flags.pierQuestStage === 'done'
            ? parsed.flags.pierQuestStage
            : 'none',
        pierSmugglersKilled: typeof parsed.flags.pierSmugglersKilled === 'number' ? Math.max(0, Math.floor(parsed.flags.pierSmugglersKilled)) : 0,
        platformSwitchNTimer: 0,
        platformSwitchSTimer: 0,
        platformVaultClaimed: Boolean(parsed.flags.platformVaultClaimed),
        rewardedStages: Array.isArray(parsed.flags.rewardedStages) ? [...parsed.flags.rewardedStages] : []
      };
    }
    // ป้องกัน Softlock: หากปราบบอสแล้วแต่หลุดก่อนเก็บตลับเทป คืนตลับเทปให้อัตโนมัติเมื่อโหลดเซฟ
    if (state.flags.bossDefeated && !state.flags.tapeDelivered && p.weaponUpgradeLevel < 2) {
      if (!p.inventory.some((e) => e.itemId === 'boss_tape')) {
        p.inventory.push({ itemId: 'boss_tape', qty: 1 });
      }
      if (state.questStage === 'defeat_boss') {
        state.questStage = 'deliver_tape';
      }
    }
    if (typeof parsed.screenShakeEnabled === 'boolean') {
      state.screenShakeEnabled = parsed.screenShakeEnabled;
    }
    if (typeof parsed.allyVfxReduced === 'boolean') {
      state.allyVfxReduced = parsed.allyVfxReduced;
    }
    if (typeof parsed.shareTraceWithParty === 'boolean') {
      p.shareTraceWithParty = parsed.shareTraceWithParty;
    }

    syncPlayerDerivedCaps(p);
    p.hp = p.maxHp;
    p.stamina = p.maxStamina;

    if (state.flags.bossDefeated) {
      for (const e of state.enemies) {
        if (e.archetype === 'boss_stationmaster' || e.archetype === 'boss_speaker') {
          e.hp = 0;
          e.aiPhase = 'dead';
        }
      }
    }
    if (state.flags.pierBossDefeated) {
      for (const e of state.enemies) {
        if (e.archetype === 'pier_crane_boss') {
          e.hp = 0;
          e.aiPhase = 'dead';
        }
      }
    }

    return true;
  } catch {
    return false;
  }
}

export function saveWorldToLocalStorage(state: WorldState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(NF_SAVE_STORAGE_KEY, serializeWorldSave(state));
  } catch {
    // ignore
  }
}

export function hasLocalSave(): boolean {
  try {
    return typeof localStorage !== 'undefined' && Boolean(localStorage.getItem(NF_SAVE_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function loadWorldFromLocalStorage(state: WorldState): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(NF_SAVE_STORAGE_KEY);
    if (!raw) return false;
    return applySerializedSave(state, raw);
  } catch {
    return false;
  }
}

export function clearLocalSave(): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(NF_SAVE_STORAGE_KEY);
  } catch {
    // ignore
  }
}
