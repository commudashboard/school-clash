// ระบบบันทึกและโหลดความคืบหน้าในเครื่อง + เซิร์ฟเวอร์ (Version 1 compatible)

import { syncPlayerDerivedCaps } from './combat';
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
        endurance: Math.max(0, Math.floor(parsed.stats.endurance || 0))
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
        .filter((e) => e && typeof e.itemId === 'string' && typeof e.qty === 'number' && e.qty > 0)
        .map((e) => ({ itemId: e.itemId, qty: Math.floor(e.qty) }));
      // ให้เซฟเก่าจาก Phase 1 ได้รับอาวุธอีก 3 สายของ Phase 2 ในกระเป๋าอัตโนมัติด้วย!
      for (const wId of ['weapon_rail_spike', 'weapon_wheel_shield', 'weapon_tuning_fork']) {
        if (!p.inventory.some((e) => e.itemId === wId)) {
          p.inventory.push({ itemId: wId, qty: 1 });
        }
      }
    }
    if (parsed.questStage) {
      state.questStage = parsed.questStage;
    }
    if (parsed.flags) {
      state.flags = {
        ...state.flags,
        ...parsed.flags,
        rewardedStages: Array.isArray(parsed.flags.rewardedStages) ? [...parsed.flags.rewardedStages] : []
      };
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
