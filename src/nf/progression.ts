// ระบบเติบโต LV 1–100 ทักษะประจำสาย อุปกรณ์ และรางวัลปาร์ตี้

import { syncPlayerDerivedCaps } from './combat';
import { ENEMY_TEMPLATES } from './data/enemies';
import { getItemBuyPrice, getItemDef, getItemSellPrice, SHOP_ITEM_IDS } from './data/items';
import { getZoneAt, PLAYER_RESPAWN, WORLD_NPCS, ZONE_WARP_POINTS } from './data/mapData';
import { QUEST_STAGES } from './data/quests';
import type { EnemyState, PlayerState, PlayerStats, QuestStage, SkillModId, WorldState, ZoneId } from './types';

import {
  canLearn,
  expFor,
  forgeCost,
  FORGE_CAP,
  getClassTitle,
  JOB_PROMOTIONS,
  JOB_TIER2_KILLS,
  JOB_TIER2_LEVEL,
  JOB_TIER3_KILLS,
  JOB_TIER3_LEVEL,
  LEVEL_CAP,
  NODES,
  type Choice
} from './training';

export function develop(state:WorldState, choice:Choice, actor:PlayerState): boolean {
  const path = actor.training.paths[actor.weaponKind];
  if (actor.attack || actor.dashTimer > 0 || state.relay) {
    state.events.push({type:'toast',playerId:actor.id,textTh:'หยุดโจมตีหรือพุ่งก่อนปรับอุปกรณ์และทักษะ'});
    return false;
  }
  let textTh: string;
  if (choice==='weapon' || choice==='armor') {
    const rank = choice==='weapon' ? path.forge : actor.training.armor;
    const {scrap,cores} = forgeCost(rank);
    if (rank>=FORGE_CAP || getItemQty(state,'scrap_metal',actor)<scrap || getItemQty(state,'signal_core',actor)<cores) return false;
    removeItemFromInventory(state,'scrap_metal',scrap,actor);
    removeItemFromInventory(state,'signal_core',cores,actor);
    if (choice==='weapon') path.forge++;
    else actor.training.armor++;
    textTh = (choice==='weapon'?'ตีบวกสายอาวุธ':'ตีบวกเกราะ') + ' +' + (rank+1);
  } else if (choice==='reset') {
    path.mask = 0;
    textTh = 'คืนทักษะประจำสายแล้ว';
  } else {
    const node = NODES[choice];
    if (!node || !canLearn(path.mask,choice) || actor.level<node.level || path.kills<node.kills) return false;
    path.mask |= 1<<choice;
    textTh = 'เรียน ' + node.name + ' · ' + node.text;
  }
  syncPlayerDerivedCaps(actor);
  state.events.push({type:'toast',playerId:actor.id,textTh});
  return true;
}

export function getItemQty(state: WorldState, itemId: string, actor: PlayerState = state.player): number {
  const entry = actor.inventory.find((i) => i.itemId === itemId);
  return entry ? entry.qty : 0;
}

export function addItemToInventory(
  state: WorldState,
  itemId: string,
  qty = 1,
  actor: PlayerState = state.player
): void {
  if (!Number.isFinite(qty) || qty < 1) return;
  const cleanQty = Math.floor(qty);
  const def = getItemDef(itemId);
  if (!def) return;
  const existing = actor.inventory.find((i) => i.itemId === itemId);
  if (existing) {
    if (def.category === 'equipment') return;
    existing.qty += cleanQty;
  } else {
    actor.inventory.push({ itemId, qty: def.category === 'equipment' ? 1 : cleanQty });
  }
}

export function removeItemFromInventory(
  state: WorldState,
  itemId: string,
  qty: number,
  actor: PlayerState = state.player
): boolean {
  if (!Number.isFinite(qty) || qty < 1) return false;
  const cleanQty = Math.floor(qty);
  const existing = actor.inventory.find((i) => i.itemId === itemId);
  if (!existing || existing.qty < cleanQty) return false;
  existing.qty -= cleanQty;
  if (existing.qty <= 0) {
    actor.inventory = actor.inventory.filter((i) => i.itemId !== itemId);
  }
  return true;
}

export function awardExp(state: WorldState, amount: number, actor: PlayerState = state.player): void {
  if (amount <= 0 || actor.level >= LEVEL_CAP) return;
  actor.exp += amount;
  while (actor.level < LEVEL_CAP && actor.exp >= actor.expToNext) {
    actor.exp -= actor.expToNext;
    actor.level += 1;
    actor.expToNext = expFor(actor.level);
    if (actor.level === LEVEL_CAP) actor.exp = 0;
    actor.statPoints += 2;
    syncPlayerDerivedCaps(actor);
    actor.hp = actor.maxHp;
    actor.stamina = actor.maxStamina;
    state.events.push({ type: 'levelUp', playerId: actor.id, level: actor.level });
  }
}

export function allocateStatPoint(
  state: WorldState,
  stat: keyof PlayerStats,
  actor: PlayerState = state.player
): boolean {
  if (actor.statPoints <= 0) return false;
  actor.statPoints -= 1;
  actor.stats[stat] += 1;
  syncPlayerDerivedCaps(actor);
  return true;
}

export function respecStatPoints(state: WorldState, actor: PlayerState = state.player): boolean {
  const spent = actor.stats.power + actor.stats.agility + actor.stats.endurance + (actor.stats.intellect ?? 0);
  if (spent === 0 && actor.sweepMod === 'none') return false;
  actor.statPoints += spent;
  actor.stats = { power: 0, agility: 0, endurance: 0, intellect: 0 };
  actor.sweepMod = 'none';
  syncPlayerDerivedCaps(actor);
  state.events.push({ type: 'toast', playerId: actor.id, textTh: 'คืนแต้มสถานะและดัดแปลงท่าทั้งหมดฟรีเรียบร้อย!' });
  return true;
}

export function promotePlayerJob(
  state: WorldState,
  branch: 'a' | 'b' | undefined,
  actor: PlayerState = state.player
): boolean {
  if (state.relay) return false;
  const kind = actor.weaponKind;
  const path = actor.training.paths[kind];
  const job = actor.training.jobs[kind];
  const spec = JOB_PROMOTIONS[kind];

  if (job.tier === 1) {
    if (branch !== 'a' && branch !== 'b') return false;
    if (actor.level < JOB_TIER2_LEVEL || path.kills < JOB_TIER2_KILLS) {
      state.events.push({
        type: 'toast',
        playerId: actor.id,
        textTh: `ต้องถึง LV ${JOB_TIER2_LEVEL} และกำจัดศัตรูด้วยสายนี้ครบ ${JOB_TIER2_KILLS} ตัว`
      });
      return false;
    }
    job.tier = 2;
    job.branch = branch;
    syncPlayerDerivedCaps(actor);
    actor.hp = actor.maxHp;
    state.events.push({
      type: 'toast',
      playerId: actor.id,
      textTh: `🎖️ เลื่อนขั้นอาชีพขั้น 2: ${getClassTitle(actor)}!`
    });
    return true;
  }

  if (job.tier === 2) {
    if (actor.level < JOB_TIER3_LEVEL || path.kills < JOB_TIER3_KILLS) {
      state.events.push({
        type: 'toast',
        playerId: actor.id,
        textTh: `ต้องถึง LV ${JOB_TIER3_LEVEL} และกำจัดศัตรูด้วยสายนี้ครบ ${JOB_TIER3_KILLS} ตัว`
      });
      return false;
    }
    job.tier = 3;
    syncPlayerDerivedCaps(actor);
    actor.hp = actor.maxHp;
    state.events.push({
      type: 'toast',
      playerId: actor.id,
      textTh: `👑 เลื่อนขั้นอาชีพขั้น 3: ${spec.tier3.nameTh}!`
    });
    return true;
  }

  return false;
}

const SOULBOUND_WEAPONS = new Set([
  'weapon_baton_base',
  'weapon_baton_mek',
  'weapon_baton_echo',
  'weapon_rail_spike',
  'weapon_wheel_shield',
  'weapon_tuning_fork'
]);

function isItemEquipped(actor: PlayerState, itemId: string): boolean {
  const eq = actor.equipment;
  return eq.weapon === itemId || eq.top === itemId || eq.bottom === itemId || eq.shoes === itemId || eq.back === itemId;
}

export function isSoulboundItem(itemId: string): boolean {
  return SOULBOUND_WEAPONS.has(itemId);
}

export function useConsumableItem(state: WorldState, itemId: string, actor: PlayerState = state.player): boolean {
  if (state.relay) return false;
  const def = getItemDef(itemId);
  if (!def || getItemQty(state, itemId, actor) <= 0) return false;

  if (def.category === 'book') {
    if (actor.learnedBooks.includes(itemId)) {
      state.events.push({ type: 'toast', playerId: actor.id, textTh: `เรียน “${def.nameTh}” ไปแล้ว` });
      return false;
    }
    removeItemFromInventory(state, itemId, 1, actor);
    actor.learnedBooks.push(itemId);
    syncPlayerDerivedCaps(actor);
    actor.hp = Math.min(actor.maxHp, actor.hp + (itemId === 'book_iron_guard' ? 90 : 0));
    state.events.push({ type: 'toast', playerId: actor.id, textTh: `📖 เรียนตำรา “${def.nameTh}” สำเร็จ! (${def.bookBonusTh ?? ''})` });
    return true;
  }

  if (def.category !== 'consumable') return false;
  if (actor.potionCd > 0) return false;

  const healsHp = (def.healHp ?? 0) > 0;
  const restoresSt = (def.restoreStamina ?? 0) > 0;
  if (healsHp && !restoresSt && actor.hp >= actor.maxHp) return false;
  if (restoresSt && !healsHp && actor.stamina >= actor.maxStamina) return false;
  if (healsHp && restoresSt && actor.hp >= actor.maxHp && actor.stamina >= actor.maxStamina) return false;

  if (!removeItemFromInventory(state, itemId, 1, actor)) return false;
  if (healsHp) actor.hp = Math.min(actor.maxHp, actor.hp + (def.healHp ?? 0));
  if (restoresSt) actor.stamina = Math.min(actor.maxStamina, actor.stamina + (def.restoreStamina ?? 0));
  actor.potionCd = 1.5;

  const parts: string[] = [];
  if (healsHp) parts.push(`+${def.healHp} HP`);
  if (restoresSt) parts.push(`+${def.restoreStamina} ST`);
  state.events.push({ type: 'toast', playerId: actor.id, textTh: `🧪 ใช้ ${def.nameTh} (${parts.join(' · ')})` });
  return true;
}

export function buyShopItem(state: WorldState, itemId: string, qty = 1, actor: PlayerState = state.player): boolean {
  if (state.relay || !SHOP_ITEM_IDS.includes(itemId)) return false;
  const def = getItemDef(itemId);
  if (!def) return false;
  const cleanQty = def.category === 'equipment' ? 1 : Math.floor(qty);
  if (!Number.isFinite(cleanQty) || cleanQty < 1 || cleanQty > 99) return false;
  if (def.category === 'equipment' && getItemQty(state, itemId, actor) > 0) {
    state.events.push({ type: 'toast', playerId: actor.id, textTh: 'มีอุปกรณ์ชิ้นนี้อยู่ในกระเป๋าแล้ว' });
    return false;
  }
  const total = getItemBuyPrice(itemId) * cleanQty;
  if (total <= 0 || actor.credits < total) {
    state.events.push({ type: 'toast', playerId: actor.id, textTh: `เครดิตคลื่นไม่พอ (ต้องการ ${total} ₡)` });
    return false;
  }
  actor.credits -= total;
  addItemToInventory(state, itemId, cleanQty, actor);
  state.events.push({
    type: 'toast',
    playerId: actor.id,
    textTh: `🛒 ซื้อ ${def.nameTh}${cleanQty > 1 ? ` ×${cleanQty}` : ''} (-${total} ₡)`
  });
  return true;
}

export function sellInventoryItem(state: WorldState, itemId: string, qty = 1, actor: PlayerState = state.player): boolean {
  if (state.relay) return false;
  const def = getItemDef(itemId);
  if (!def || def.category === 'quest') return false;
  if (SOULBOUND_WEAPONS.has(itemId)) {
    state.events.push({ type: 'toast', playerId: actor.id, textTh: 'อาวุธประจำสายอาชีพไม่สามารถขายได้' });
    return false;
  }
  if (isItemEquipped(actor, itemId)) {
    state.events.push({ type: 'toast', playerId: actor.id, textTh: 'ถอดหรือเปลี่ยนอุปกรณ์ก่อนขาย' });
    return false;
  }
  const have = getItemQty(state, itemId, actor);
  if (!Number.isFinite(qty)) return false;
  const cleanQty = Math.floor(qty);
  if (cleanQty < 1 || cleanQty > have) return false;
  const unitPrice = getItemSellPrice(itemId);
  if (unitPrice <= 0) return false;

  if (!removeItemFromInventory(state, itemId, cleanQty, actor)) return false;
  const earned = unitPrice * cleanQty;
  actor.credits += earned;
  state.events.push({
    type: 'toast',
    playerId: actor.id,
    textTh: `💰 ขาย ${def.nameTh}${cleanQty > 1 ? ` ×${cleanQty}` : ''} (+${earned} ₡)`
  });
  return true;
}

export function depositToStorage(state: WorldState, itemId: string, qty = 1, actor: PlayerState = state.player): boolean {
  if (state.relay) return false;
  const def = getItemDef(itemId);
  if (!def || def.category === 'quest' || isItemEquipped(actor, itemId)) return false;
  if (SOULBOUND_WEAPONS.has(itemId)) {
    state.events.push({ type: 'toast', playerId: actor.id, textTh: 'อาวุธประจำสายอาชีพติดตัวตลอด ไม่ต้องฝากตู้' });
    return false;
  }
  const have = getItemQty(state, itemId, actor);
  if (!Number.isFinite(qty)) return false;
  const cleanQty = def.category === 'equipment' ? 1 : Math.floor(qty);
  if (cleanQty < 1 || cleanQty > have) return false;

  const existing = actor.storage.find((s) => s.itemId === itemId);
  if (!existing && actor.storage.length >= 30) {
    state.events.push({ type: 'toast', playerId: actor.id, textTh: 'ตู้ฝากของเต็มแล้ว (สูงสุด 30 ช่อง)' });
    return false;
  }
  if (existing && def.category === 'equipment') return false;
  if (!removeItemFromInventory(state, itemId, cleanQty, actor)) return false;

  if (existing) existing.qty += cleanQty;
  else actor.storage.push({ itemId, qty: cleanQty });

  state.events.push({
    type: 'toast',
    playerId: actor.id,
    textTh: `🗄️ ฝาก ${def.nameTh}${cleanQty > 1 ? ` ×${cleanQty}` : ''} เข้าตู้แล้ว`
  });
  return true;
}

export function withdrawFromStorage(state: WorldState, itemId: string, qty = 1, actor: PlayerState = state.player): boolean {
  if (state.relay) return false;
  const def = getItemDef(itemId);
  if (!def) return false;
  const entry = actor.storage.find((s) => s.itemId === itemId);
  if (!entry) return false;
  if (!Number.isFinite(qty)) return false;
  const cleanQty = def.category === 'equipment' ? 1 : Math.floor(qty);
  if (cleanQty < 1 || cleanQty > entry.qty) return false;
  if (def.category === 'equipment' && getItemQty(state, itemId, actor) > 0) return false;

  entry.qty -= cleanQty;
  if (entry.qty <= 0) {
    actor.storage = actor.storage.filter((s) => s.itemId !== itemId);
  }
  addItemToInventory(state, itemId, cleanQty, actor);
  state.events.push({
    type: 'toast',
    playerId: actor.id,
    textTh: `🎒 ถอน ${def.nameTh}${cleanQty > 1 ? ` ×${cleanQty}` : ''} กลับเข้ากระเป๋าแล้ว`
  });
  return true;
}

export function isZoneWarpUnlocked(state: WorldState, zone: ZoneId, actor: PlayerState = state.player): boolean {
  if (zone === 'courtyard' || zone === 'market') return true;
  if (zone === 'futsal') return actor.level >= 5 || state.flags.breakerFlipped || state.flags.bossDefeated;
  if (zone === 'pier') return actor.level >= 15 || state.flags.bossDefeated || state.flags.fonMet || state.flags.pierBossDefeated;
  if (zone === 'platform') return actor.level >= 30 || state.flags.pierBossDefeated || state.flags.pierQuestStage === 'done';
  return false;
}

export function warpPlayerToZone(state: WorldState, zone: ZoneId, actor: PlayerState = state.player): boolean {
  if (state.relay || actor.attack || actor.dashTimer > 0 || actor.staggerTimer > 0) return false;
  if (actor.warpCd > 0) {
    state.events.push({ type: 'toast', playerId: actor.id, textTh: `วาร์ปติดคูลดาวน์ (${actor.warpCd.toFixed(1)} วิ)` });
    return false;
  }
  if (getZoneAt(actor.x) === zone) return false;
  const inDanger =
    state.telegraphs.some((t) => Math.hypot(t.x - actor.x, t.z - actor.z) <= 6.5) ||
    state.enemies.some(
      (e) =>
        e.aiPhase !== 'dead' &&
        e.aiPhase !== 'patrol' &&
        e.aiPhase !== 'return' &&
        e.archetype !== 'dummy' &&
        Math.hypot(e.x - actor.x, e.z - actor.z) <= 6.5
    );
  if (inDanger) {
    state.events.push({ type: 'toast', playerId: actor.id, textTh: 'ไม่สามารถวาร์ปขณะมีศัตรูประชิดตัว!' });
    return false;
  }
  if (!isZoneWarpUnlocked(state, zone, actor)) {
    const req = ZONE_WARP_POINTS[zone].minLevel;
    state.events.push({ type: 'toast', playerId: actor.id, textTh: `ยังไม่ได้ปลดล็อกโซนนี้ (ต้องการ LV ${req} หรือผ่านภารกิจก่อนหน้า)` });
    return false;
  }
  const dest = ZONE_WARP_POINTS[zone];
  actor.x = dest.x;
  actor.z = dest.z;
  actor.vx = 0;
  actor.vz = 0;
  actor.path = [];
  actor.targetEnemyId = null;
  actor.autoAttackTarget = false;
  actor.warpCd = 5.0;
  state.events.push({ type: 'zoneWarp', playerId: actor.id, zone, x: dest.x, z: dest.z });
  state.events.push({ type: 'toast', playerId: actor.id, textTh: `⚡ วาร์ปสู่ ${dest.labelTh}` });
  return true;
}

export function chooseSweepMod(
  state: WorldState,
  mod: Exclude<SkillModId, 'none'>,
  actor: PlayerState = state.player
): boolean {
  if (actor.level < 3) return false;
  actor.sweepMod = mod;
  state.events.push({
    type: 'toast',
    playerId: actor.id,
    textTh: mod === 'wide_arc'
      ? 'ดัดแปลง “กวาดปากซอย”: มุมกวาดกว้างขึ้น +30° (180°)'
      : 'ดัดแปลง “กวาดปากซอย”: รอยเสียงอยู่นานขึ้น +1 วินาที (4 วิ)'
  });
  return true;
}

export function equipInventoryItem(
  state: WorldState,
  itemId: string,
  actor: PlayerState = state.player
): boolean {
  const def = getItemDef(itemId);
  if (!def || def.category !== 'equipment' || !def.slot) return false;
  if (getItemQty(state, itemId, actor) <= 0) return false;
  if (def.slot === 'weapon' && actor.attack) return false;

  const prevWeaponKind = actor.weaponKind;
  const eq = actor.equipment;
  if (def.slot === 'back') eq.back = itemId;
  else eq[def.slot] = itemId;

  syncPlayerDerivedCaps(actor);
  if (def.slot === 'weapon' && actor.weaponKind !== prevWeaponKind) {
    actor.comboStep = 0;
    actor.comboResetTimer = 0;
    actor.bufferedStrike = undefined;
    actor.parryTimer = 0;
    actor.guardTimer = 0;
    actor.bastionTimer = 0;
  }
  state.events.push({ type: 'toast', playerId: actor.id, textTh: `สวมใส่ “${def.nameTh}” แล้ว!` });
  return true;
}

export function unequipBackSlot(state: WorldState, actor: PlayerState = state.player): void {
  actor.equipment.back = null;
  syncPlayerDerivedCaps(actor);
}

function advanceQuestStage(state: WorldState, completedStage: QuestStage, nextStage: QuestStage, toastTh: string): void {
  const claimKey = `stage:${completedStage}`;
  if (!state.flags.rewardedStages.includes(completedStage)) {
    state.flags.rewardedStages.push(completedStage);
    const reward = QUEST_STAGES[completedStage].expReward;
    if (reward > 0) {
      for (const pl of state.players) {
        if (!pl.claimedRewards.includes(claimKey)) {
          pl.claimedRewards.push(claimKey);
          awardExp(state, reward, pl);
        }
      }
    }
  }
  state.questStage = nextStage;
  state.events.push({ type: 'questAdvance', stage: nextStage, toastTh });
}

export function markDummyTracePracticed(state: WorldState): void {
  if (state.flags.dummyTracePracticed) return;
  state.flags.dummyTracePracticed = true;
  if (state.questStage === 'practice_trace') {
    advanceQuestStage(
      state,
      'practice_trace',
      'market_breaker',
      'ยอดเยี่ยม! รอยเสียงทำงานแล้ว — มุ่งหน้าเข้าตลาดใต้รางทางทิศตะวันออก'
    );
  }
}

export function checkMarketQuestReady(state: WorldState, actor: PlayerState = state.player): void {
  if (state.questStage === 'market_breaker' && state.flags.breakerFlipped && getItemQty(state, 'scrap_metal', actor) >= 5) {
    advanceQuestStage(
      state,
      'market_breaker',
      'upgrade_baton',
      'เปิดทางลัดและได้เศษโลหะครบ 5 ชิ้นแล้ว! กลับไปหาลุงเมฆเสริมกระบอง'
    );
  }
}

export function tryUpgradeBatonAtMek(state: WorldState, actor: PlayerState = state.player): boolean {
  if (actor.weaponUpgradeLevel >= 1) {
    state.events.push({ type: 'toast', playerId: actor.id, textTh: 'ลุงเมฆเสริมกระบองครั้งแรกให้แล้ว!' });
    return false;
  }
  if (!removeItemFromInventory(state, 'scrap_metal', 5, actor)) {
    const have = getItemQty(state, 'scrap_metal', actor);
    state.events.push({ type: 'toast', playerId: actor.id, textTh: `ยังขาดเศษโลหะ (มี ${have}/5 ชิ้น)` });
    return false;
  }
  state.flags.batonUpgraded = true;
  actor.weaponUpgradeLevel = Math.max(1, actor.weaponUpgradeLevel);
  addItemToInventory(state, 'weapon_baton_mek', 1, actor);
  equipInventoryItem(state, 'weapon_baton_mek', actor);
  addItemToInventory(state, 'shoes_work_boots', 1, actor);

  if (state.questStage === 'upgrade_baton' || state.questStage === 'market_breaker') {
    advanceQuestStage(
      state,
      'upgrade_baton',
      'defeat_boss',
      'เสริมกระบองพับคู่ +1 สำเร็จ! มุ่งหน้าสู่สนามฟุตซอลริมคลองเพื่อหยุดนายสถานี'
    );
  }
  return true;
}

export function tryDeliverTapeToBua(state: WorldState, actor: PlayerState = state.player): boolean {
  if (actor.weaponUpgradeLevel >= 2) {
    state.events.push({
      type: 'dialogue',
      playerId: actor.id,
      dialogue: {
        speaker: 'พี่บัว',
        role: 'ผู้ดูแลวิทยุชุมชน',
        lines: [
          'เสียงในเทปนั่น... คือเสียงพี่เองที่กำลังเรียกขอความช่วยเหลือจากชานชาลาร้างเมื่อสิบปีก่อน',
          'ตอนนี้เส้นทางไป “ท่าเรือศิลาเวหา” ทางตะวันออกของสนามฟุตซอลเปิดแล้ว ไปพบ “ฝน” ที่นั่นได้เลยนะ (ระวังระดับน้ำขึ้น-ลงด้วย!)'
        ]
      }
    });
    return false;
  }
  if (getItemQty(state, 'boss_tape', actor) <= 0) return false;

  const firstDelivery = !state.flags.tapeDelivered;
  state.flags.tapeDelivered = true;
  removeItemFromInventory(state, 'boss_tape', 1, actor);
  addItemToInventory(state, 'weapon_baton_echo', 1, actor);
  addItemToInventory(state, 'top_station_coat', 1, actor);
  actor.weaponUpgradeLevel = 2;

  if (firstDelivery) {
    advanceQuestStage(
      state,
      'deliver_tape',
      'completed',
      'ส่งตลับเทปสำเร็จ! ปลดล็อก “กระบองแกนคลื่น +2” และเส้นทางสำรวจ “ท่าเรือศิลาเวหา”'
    );
  }

  state.events.push({
    type: 'dialogue',
    playerId: actor.id,
    dialogue: {
      speaker: 'พี่บัว (เปิดตลับเทปสถานีร้าง 22.17)',
      role: 'เสียงซ่าจากเครื่องเล่นเทป...',
      lines: [
        '“...ซ่า... นี่บัวเองนะ ใครก็ได้ยินไหม! พี่ติดอยู่ชานชาลาฝั่งใต้ รถไฟเที่ยวสุดท้ายไม่ยอมเปิดประตู...!”',
        'พี่บัวชะงักมือลงบนโต๊ะวิทยุ — นั่นคือเสียงของพี่บัวเอง ทั้งที่พี่ยืนอยู่ตรงนี้กับคุณ',
        '“ขอบคุณที่นำเทปนี้กลับมา... ตอนนี้ฝนส่งสัญญาณมาจากท่าเรือศิลาเวหาทางตะวันออกของสนามฟุตซอล ลองชวนเพื่อนในปาร์ตี้ [P] แล้วลองอาวุธทั้ง 4 สายออกไปลุยท่าเรือได้เลย!”'
      ]
    }
  });
  return true;
}

// แบ่งรางวัล EXP & ไอเทมให้เพื่อนร่วมปาร์ตี้ทุกคนที่มีส่วนร่วม (ทั้งคนตี, คนฮีลส้อมเสียง, และคนแทงก์โล่ล้อเหล็ก!)
export function handleEnemyDefeated(state: WorldState, enemy: EnemyState): void {
  const tpl = ENEMY_TEMPLATES[enemy.archetype];
  enemy.aiPhase = 'dead';
  enemy.vx = 0;
  enemy.vz = 0;
  enemy.respawnTimer = tpl.respawnSec;
  enemy.currentTelegraphId = null;
  state.telegraphs = state.telegraphs.filter((t) => t.sourceEnemyId !== enemy.id);

  for (const pl of state.players) {
    if (pl.targetEnemyId === enemy.id) {
      if (pl.autoAttackTarget) pl.path = [];
      pl.targetEnemyId = null;
      pl.autoAttackTarget = false;
    }
  }

  // แบ่งรางวัลให้สายรักษาและป้องกันด้วย: ทุกคนในปาร์ตี้ที่อยู่ในระยะต่อสู้ <= 24m รับ EXP/เครดิต/แกนสัญญาณ/เศษโลหะเต็ม (กัน AFK นั่งในเขตปลอดภัย!)
  for (const pl of state.players) {
    const inRange = Math.hypot(pl.x - enemy.x, pl.z - enemy.z) <= 24.0;
    if (inRange || state.players.length === 1) {
      awardExp(state, tpl.expReward, pl);
      if (tpl.creditReward > 0 && inRange) {
        pl.credits += tpl.creditReward;
      }
      if (tpl.expReward > 0 && inRange && enemy.archetype !== 'boss_speaker') {
        pl.training.paths[pl.weaponKind].kills++;
        const cores =
          enemy.archetype === 'pier_crane_boss' || enemy.archetype === 'boss_stationmaster' || enemy.tier === 'rare'
            ? 3
            : enemy.tier === 'elite'
              ? 2
              : enemy.archetype === 'welder' || enemy.archetype === 'pier_smuggler' || enemy.zone === 'platform'
                ? 1
                : 0;
        if (cores) {
          addItemToInventory(state, 'signal_core', cores, pl);
          state.events.push({ type: 'toast', playerId: pl.id, textTh: 'ได้รับแกนสัญญาณ ×' + cores + ' · ตีบวกที่ [I]' });
        }
        // ของรางวัลพิเศษจากมอนระดับ Elite / Rare
        if (enemy.tier === 'elite') {
          addItemToInventory(state, 'potion_hp_lg', 1, pl);
          const bookId =
            enemy.archetype === 'market_elite_bruiser'
              ? 'book_crit_focus'
              : enemy.archetype === 'pier_elite_captain'
                ? 'book_iron_guard'
                : 'book_wave_mastery';
          if (!pl.learnedBooks.includes(bookId) && getItemQty(state, bookId, pl) === 0) {
            addItemToInventory(state, bookId, 1, pl);
            state.events.push({ type: 'toast', playerId: pl.id, textTh: `⭐ ดรอปตำราสกิลจากมอน Elite! เปิด [I] เพื่อเรียน` });
          }
        } else if (enemy.tier === 'rare') {
          addItemToInventory(state, 'potion_elixir', 2, pl);
          for (const bk of ['book_crit_focus', 'book_evasion_step', 'book_wave_mastery', 'book_iron_guard']) {
            if (!pl.learnedBooks.includes(bk) && getItemQty(state, bk, pl) === 0) {
              addItemToInventory(state, bk, 1, pl);
              break;
            }
          }
          state.events.push({ type: 'toast', playerId: pl.id, textTh: `💎 ปราบเงาหายาก LV ${enemy.level} สำเร็จ! (+${tpl.creditReward} ₡)` });
        }
      }
      // Co-op เพื่อนร่วมทีม (ไม่ใช่ host) รับเศษโลหะโดยตรงเมื่ออยู่ในระยะสู้จริง
      if (state.players.length > 1 && pl.id !== state.player.id && enemy.archetype !== 'boss_speaker') {
        addItemToInventory(state, 'scrap_metal', enemy.archetype === 'welder' || enemy.tier === 'elite' ? 2 : 1, pl);
      }
    }
  }

  // อัปเดตความคืบหน้าเส้นภารกิจท่าเรือของฝน (ล่าเงากะลาสี 3 ตัว -> ปราบคนคุมเครน)
  if ((enemy.archetype === 'pier_smuggler' || enemy.archetype === 'pier_elite_captain') && state.flags.pierQuestStage === 'hunt_smugglers') {
    state.flags.pierSmugglersKilled += 1;
    if (state.flags.pierSmugglersKilled >= 3) {
      state.flags.pierQuestStage = 'defeat_crane';
      state.events.push({
        type: 'toast',
        textTh: '⚓ ปราบเงากะลาสีครบ 3 ตัวแล้ว! ลุยปราบ “เงาคนคุมเครนท่าเรือ” ฝั่งตะวันออกได้เลย'
      });
    }
  }

  state.events.push({
    type: 'enemyKo',
    enemyId: enemy.id,
    archetype: enemy.archetype,
    x: enemy.x,
    z: enemy.z,
    exp: tpl.expReward
  });

  if (enemy.archetype === 'boss_speaker') {
    state.events.push({ type: 'speakerBroken', speakerId: enemy.id, x: enemy.x, z: enemy.z });
    return;
  }

  if (enemy.archetype === 'boss_stationmaster') {
    state.flags.bossDefeated = true;
    state.bossEchoes = [];
    state.loot.push({
      id: `loot_${state.nextEntityId++}`,
      itemId: 'boss_tape',
      qty: 1,
      x: enemy.x,
      z: enemy.z,
      age: 0
    });
    // Co-op: มอบตลับเทปให้เพื่อนร่วมปาร์ตี้ด้วยเพื่อไม่ให้เควสค้างหากคนเก็บหลุด!
    if (state.players.length > 1) {
      for (const pl of state.players) {
        if (pl.id !== state.player.id) {
          addItemToInventory(state, 'boss_tape', 1, pl);
          addItemToInventory(state, 'top_station_coat', 1, pl);
        }
      }
    }
    if (state.players.some((pl) => getItemQty(state, 'top_station_coat', pl) === 0)) {
      state.loot.push({
        id: `loot_${state.nextEntityId++}`,
        itemId: 'top_station_coat',
        qty: 1,
        x: enemy.x + 0.9,
        z: enemy.z + 0.5,
        age: 0
      });
    }
    return;
  }

  if (enemy.archetype === 'pier_crane_boss') {
    state.flags.pierBossDefeated = true;
    const pierDrops: readonly [string, number, number][] = [
      ['top_archivist_coat', -0.8, 0.5],
      ['bottom_pier_waders', 0.0, 0.6],
      ['back_coil_pack', 0.8, -0.6]
    ];
    for (const [dropId] of pierDrops) {
      for (const pl of state.players) {
        if (Math.hypot(pl.x - enemy.x, pl.z - enemy.z) <= 24.0 || state.players.length === 1) {
          addItemToInventory(state, dropId, 1, pl);
        }
      }
    }
    state.events.push({ type: 'toast', textTh: '⚓ ปราบ “เงาคนคุมเครนท่าเรือ” สำเร็จ! ได้รับชุดระดับ Epic 3 ชิ้นเข้ากระเป๋าแล้ว' });
    return;
  }

  const scrapQty = enemy.archetype === 'welder' || enemy.archetype === 'pier_smuggler' ? 2 : 1;
  state.loot.push({
    id: `loot_${state.nextEntityId++}`,
    itemId: 'scrap_metal',
    qty: scrapQty,
    x: enemy.x,
    z: enemy.z,
    age: 0
  });

  const anyMissing = (id: string) => state.players.some((pl) => getItemQty(state, id, pl) === 0);
  let gearDrop: string | null = null;
  if (enemy.archetype === 'welder' && anyMissing('top_welder_armor')) {
    gearDrop = 'top_welder_armor';
  } else if (enemy.archetype === 'welder' && anyMissing('bottom_tactical_guards')) {
    gearDrop = 'bottom_tactical_guards';
  } else if (enemy.archetype === 'courier' && anyMissing('bottom_punk_cargo')) {
    gearDrop = 'bottom_punk_cargo';
  } else if (enemy.archetype === 'courier' && anyMissing('shoes_runner_night')) {
    gearDrop = 'shoes_runner_night';
  } else if (enemy.archetype === 'announcer' && anyMissing('back_signal_pack')) {
    gearDrop = 'back_signal_pack';
  } else if (enemy.archetype === 'pier_smuggler' && anyMissing('top_bridge_elite')) {
    gearDrop = 'top_bridge_elite';
  }

  if (gearDrop) {
    state.loot.push({
      id: `loot_${state.nextEntityId++}`,
      itemId: gearDrop,
      qty: 1,
      x: enemy.x + 0.65,
      z: enemy.z - 0.45,
      age: 0
    });
  }
}

export function pickupNearbyLoot(state: WorldState, radius = 2.4, actor: PlayerState = state.player): boolean {
  let pickedAny = false;
  const remaining: typeof state.loot = [];

  for (const drop of state.loot) {
    if (Math.hypot(drop.x - actor.x, drop.z - actor.z) <= radius) {
      addItemToInventory(state, drop.itemId, drop.qty, actor);
      const def = getItemDef(drop.itemId);
      state.events.push({
        type: 'lootPickup',
        playerId: actor.id,
        itemId: drop.itemId,
        nameTh: def?.nameTh ?? drop.itemId,
        qty: drop.qty,
        x: drop.x,
        z: drop.z
      });
      pickedAny = true;

      if (drop.itemId === 'boss_tape' && state.questStage === 'defeat_boss') {
        advanceQuestStage(
          state,
          'defeat_boss',
          'deliver_tape',
          'เก็บ “ตลับเทปสถานีร้าง 22.17” แล้ว! นำกลับไปให้พี่บัวที่ลานวิทยุ'
        );
      }
    } else {
      remaining.push(drop);
    }
  }
  state.loot = remaining;

  if (pickedAny) {
    checkMarketQuestReady(state, actor);
  }
  return pickedAny;
}

export function interactNearest(state: WorldState, actor: PlayerState = state.player): boolean {
  if (pickupNearbyLoot(state, 2.5, actor)) return true;

  let bestNpc = null;
  let bestDist = Infinity;
  for (const npc of WORLD_NPCS) {
    const d = Math.hypot(npc.x - actor.x, npc.z - actor.z);
    if (d <= npc.interactRadius && d < bestDist) {
      bestDist = d;
      bestNpc = npc;
    }
  }
  if (!bestNpc) return false;

  if (bestNpc.id === 'market_breaker') {
    if (!state.flags.breakerFlipped) {
      state.flags.breakerFlipped = true;
      state.events.push({ type: 'breakerFlipped', x: bestNpc.x, z: bestNpc.z });
      state.events.push({ type: 'toast', textTh: 'สับเบรกเกอร์แล้ว! ประตูทางลัดกลับลานวิทยุเปิดออกแล้ว' });
      checkMarketQuestReady(state, actor);
    } else {
      state.events.push({ type: 'toast', playerId: actor.id, textTh: 'เบรกเกอร์ทำงานอยู่ ประตูทางลัดเปิดใช้งานได้ตลอด' });
    }
    return true;
  }

  if (bestNpc.id === 'interact_dummy') {
    state.events.push({
      type: 'dialogue',
      playerId: actor.id,
      dialogue: {
        speaker: 'หุ่นซ้อมวิทยุ',
        role: 'จุดฝึกอาวุธ 4 สาย & คืนแต้มฟรี',
        lines: [
          'สลับลองอาวุธทั้ง 4 สายได้ทันทีในกระเป๋า [I]: กระบองพับคู่ · เครื่องยิงหมุดแม่เหล็ก · โล่ล้อเหล็ก · ส้อมเสียงยาว',
          'หากอัปแต้มสถานะหรือเลือกดัดแปลงสกิลผิด กดคืนแต้มได้ฟรีที่นี่ตลอดเวลา'
        ],
        actionLabel: '🔄 คืนแต้มสถานะและสกิลฟรี',
        actionKind: 'respec_stats'
      }
    });
    return true;
  }

  if (bestNpc.id === 'npc_fon') {
    state.flags.fonMet = true;
    const tideTxt = state.tideHigh
      ? 'ตอนนี้กำลัง “น้ำขึ้น” ทางเดินไม้ต่ำเหนือ–ใต้จมน้ำ ต้องข้ามสะพานเครนกลาง!'
      : 'ตอนนี้ “น้ำลง” ทางเดินไม้ต่ำเหนือ–ใต้เปิดให้ลอบอ้อมได้!';

    if (state.flags.pierQuestStage === 'none') {
      state.flags.pierQuestStage = state.flags.pierBossDefeated ? 'defeat_crane' : 'hunt_smugglers';
      state.events.push({
        type: 'toast',
        playerId: actor.id,
        textTh: '⚓ รับภารกิจท่าเรือจาก “ฝน”: ปราบเงากะลาสี 3 ตัวแล้วท้าดวลคนคุมเครน!'
      });
    }

    if (state.flags.pierQuestStage === 'defeat_crane' && state.flags.pierBossDefeated) {
      state.flags.pierQuestStage = 'done';
      for (const pl of state.players) {
        if (!pl.claimedRewards.includes('pier_quest_done')) {
          pl.claimedRewards.push('pier_quest_done');
          pl.credits += 350;
          awardExp(state, 600, pl);
          if (!pl.learnedBooks.includes('book_evasion_step') && getItemQty(state, 'book_evasion_step', pl) === 0) {
            addItemToInventory(state, 'book_evasion_step', 1, pl);
          }
        }
      }
      state.events.push({
        type: 'toast',
        textTh: '🎉 จบภารกิจท่าเรือศิลาเวหา! รับ +350 ₡, +600 EXP และ “ตำราก้าวเงาหลบหลีก”'
      });
      state.events.push({
        type: 'dialogue',
        playerId: actor.id,
        dialogue: {
          speaker: 'ฝน',
          role: 'นักวิ่งส่งเทป · ท่าเรือศิลาเวหา (จบภารกิจท่าเรือ)',
          lines: [
            `สุดยอดมาก ${actor.name}! สัญญาณที่ท่าเรือสงบลงแล้ว นี่คือค่าตอบแทน +350 ₡ และตำราก้าวเงาหลบหลีก`,
            'ต่อไปลองบุก “ชานชาลาร้าง · สาย 05” ทางตะวันออก สับสวิตช์คู่ เหนือ–ใต้ ภายใน 8 วิ เพื่อเปิดคลังสัญญาณลับได้เลย!'
          ],
          actionLabel: '🛒 เปิดร้านเสบียง & ตำราสกิล',
          actionKind: 'open_shop'
        }
      });
      return true;
    }

    const statusLine =
      state.flags.pierQuestStage === 'hunt_smugglers'
        ? `ภารกิจท่าเรือ: ช่วยเคลียร์เงากะลาสีริมท่าเรือให้ครบ 3 ตัวก่อนนะ (ตอนนี้ ${state.flags.pierSmugglersKilled}/3)`
        : state.flags.pierQuestStage === 'defeat_crane'
          ? 'ภารกิจท่าเรือ: ลุยข้ามสะพานไปปราบ “เงาคนคุมเครนท่าเรือ” ฝั่งตะวันออกแล้วกลับมาหาฉัน!'
          : 'ท่าเรือปลอดภัยแล้ว! ซื้อยาหรือตำราสกิลเตรียมบุกชานชาลาร้าง LV 55–100 ได้เลย';

    state.events.push({
      type: 'dialogue',
      playerId: actor.id,
      dialogue: {
        speaker: 'ฝน',
        role: 'นักวิ่งส่งเทป · ท่าเรือศิลาเวหา',
        lines: [statusLine, tideTxt],
        actionLabel: '🛒 เปิดร้านเสบียง & ตำราสกิล',
        actionKind: 'open_shop'
      }
    });
    return true;
  }

  if (bestNpc.id === 'npc_bua') {
    if (state.questStage === 'intro_bua') {
      if (getItemQty(state, 'back_radio_pack', actor) === 0) {
        addItemToInventory(state, 'back_radio_pack', 1, actor);
        equipInventoryItem(state, 'back_radio_pack', actor);
      }
      advanceQuestStage(
        state,
        'intro_bua',
        'practice_trace',
        'ได้รับเป้วิทยุสนามจากพี่บัว! ลองสร้างรอยเสียง [Q] กับหุ่นซ้อมด้านข้าง'
      );
      state.events.push({
        type: 'dialogue',
        playerId: actor.id,
        dialogue: {
          speaker: 'พี่บัว',
          role: 'ผู้ดูแลวิทยุชุมชน',
          lines: [
            `ดีแล้วที่ไม่ขานรับชื่อตัวเอง ${actor.name}... คลื่น 22.17 น. จากสถานีร้างคืนนี้แรงผิดปกติ`,
            'เอาเป้วิทยุสนามนี่ติดหลังไว้ก่อนนะ จากนั้นไปลองฟาดหุ่นซ้อมด้วยท่าหนักแล้วกด [Q] เพื่อซ้อนคลื่นรอยเสียง — และเปิดกระเป๋า [I] ลองเปลี่ยนอาวุธทั้ง 4 สายได้เลย'
          ]
        }
      });
      return true;
    }

    if (actor.weaponUpgradeLevel < 2 && getItemQty(state, 'boss_tape', actor) > 0) {
      state.events.push({
        type: 'dialogue',
        playerId: actor.id,
        dialogue: {
          speaker: 'พี่บัว',
          role: 'ผู้ดูแลวิทยุชุมชน',
          lines: [
            'นั่นมันตลับเทปจากสนามฟุตซอลใช่ไหม? ส่งมาให้พี่เปิดบนเครื่องเล่นโต๊ะวิทยุนี้เลย!'
          ],
          actionLabel: '📼 ส่งตลับเทปและเปิดฟัง',
          actionKind: 'deliver_tape'
        }
      });
      return true;
    }

    if (actor.weaponUpgradeLevel >= 2 || state.flags.tapeDelivered) {
      tryDeliverTapeToBua(state, actor);
      return true;
    }

    state.events.push({
      type: 'dialogue',
      playerId: actor.id,
      dialogue: {
        speaker: 'พี่บัว',
        role: 'ผู้ดูแลวิทยุชุมชน',
        lines: [
          `ภารกิจตอนนี้: ${QUEST_STAGES[state.questStage].objectiveTh}`,
          'ในปาร์ตี้ 2–8 คน [P] คุณสามารถเปิด “แชร์รอยเสียง Q” ให้เพื่อนช่วยกดระเบิดคลื่นประสานกันได้ด้วยนะ!'
        ]
      }
    });
    return true;
  }

  if (bestNpc.id === 'npc_mek') {
    const scrap = getItemQty(state, 'scrap_metal', actor);
    if (actor.weaponUpgradeLevel < 1 && scrap >= 5) {
      state.events.push({
        type: 'dialogue',
        playerId: actor.id,
        dialogue: {
          speaker: 'ลุงเมฆ',
          role: 'ช่างประกอบอาวุธ (4 สาย)',
          lines: [
            `ได้เศษโลหะมาครบ ${scrap} ชิ้นแล้วนี่! มา เดี๋ยวลุงเสริมแกนเหล็กให้กระบองพับคู่ของเอ็งเอง รับรองติด 100%`,
            'ลุงประกอบอาวุธครบทั้ง 4 สาย (กระบองพับคู่ / เครื่องยิงหมุดแม่เหล็ก / โล่ล้อเหล็ก / ส้อมเสียงยาว) ใส่ไว้ในกระเป๋า [I] ให้ลองสลับใช้ได้ตลอดนะ'
          ],
          actionLabel: '🔧 เสริมกระบองพับคู่ +1 (ใช้เศษโลหะ 5 ชิ้น)',
          actionKind: 'upgrade_baton'
        }
      });
    } else if (actor.weaponUpgradeLevel >= 1) {
      state.events.push({
        type: 'dialogue',
        playerId: actor.id,
        dialogue: {
          speaker: 'ลุงเมฆ',
          role: 'ช่างประกอบอาวุธ & ร้านเสบียงลานวิทยุ',
          lines: [
            'อยากซื้อยาฟื้นพลัง, แกนสัญญาณ, ตำราสกิล หรือขายของเกินในกระเป๋า เปิดร้านกับลุงได้เลย!'
          ],
          actionLabel: '🛒 เปิดร้านค้าลุงเมฆ (ซื้อ/ขาย)',
          actionKind: 'open_shop'
        }
      });
    } else {
      state.events.push({
        type: 'dialogue',
        playerId: actor.id,
        dialogue: {
          speaker: 'ลุงเมฆ',
          role: 'ช่างประกอบอาวุธ & ร้านเสบียงลานวิทยุ',
          lines: [
            `ถ้าจะให้ลุงเสริมกระบองพับคู่ ลองเก็บเศษโลหะจากตลาดใต้รางมาให้ครบ 5 ชิ้น (ตอนนี้มี ${scrap}/5 ชิ้น)`,
            'ระหว่างนี้แวะซื้อยา HP/ยากำลัง หรือขายของในร้านลุงได้ตลอดนะ!'
          ],
          actionLabel: '🛒 เปิดร้านค้าลุงเมฆ (ซื้อ/ขาย)',
          actionKind: 'open_shop'
        }
      });
    }
    return true;
  }

  if (bestNpc.id === 'storage_locker') {
    state.events.push({
      type: 'dialogue',
      playerId: actor.id,
      dialogue: {
        speaker: 'ตู้ฝากของวิทยาลัย (ส่วนตัว)',
        role: 'ฝาก–ถอนไอเทม 30 ช่อง · บันทึกถาวรทั้งออฟไลน์และออนไลน์',
        lines: [
          `ของในตู้ตอนนี้: ${actor.storage.length}/30 ช่อง · เครดิตคลื่นในตัว: ${actor.credits} ₡`,
          'ฝากวัตถุดิบ ยา หรืออุปกรณ์สำรองไว้ที่นี่ได้อย่างปลอดภัย แม้ปิดห้อง Co-op ของก็ยังอยู่ครบ'
        ],
        actionLabel: '🗄️ เปิดตู้ฝากของ',
        actionKind: 'open_storage'
      }
    });
    return true;
  }

  if (bestNpc.id === 'platform_switch_n' || bestNpc.id === 'platform_switch_s') {
    if (state.flags.platformVaultClaimed) {
      state.events.push({ type: 'toast', playerId: actor.id, textTh: 'คลังสัญญาณชานชาลาเปิดและรับรางวัลเรียบร้อยแล้ว!' });
      return true;
    }
    const isNorth = bestNpc.id === 'platform_switch_n';
    if (isNorth) state.flags.platformSwitchNTimer = 8.0;
    else state.flags.platformSwitchSTimer = 8.0;

    if (state.flags.platformSwitchNTimer > 0 && state.flags.platformSwitchSTimer > 0) {
      state.flags.platformVaultClaimed = true;
      state.flags.platformSwitchNTimer = 0;
      state.flags.platformSwitchSTimer = 0;
      for (const pl of state.players) {
        if ((pl.x >= 76 || pl.id === actor.id) && !pl.claimedRewards.includes('platform_vault')) {
          pl.claimedRewards.push('platform_vault');
          pl.credits += 450;
          addItemToInventory(state, 'signal_core', 3, pl);
          if (!pl.learnedBooks.includes('book_wave_mastery') && getItemQty(state, 'book_wave_mastery', pl) === 0) {
            addItemToInventory(state, 'book_wave_mastery', 1, pl);
          }
        }
      }
      state.events.push({ type: 'platformVaultOpened', x: 86.0, z: 0.0 });
      state.events.push({
        type: 'toast',
        textTh: '🔓 ประสานสวิตช์คู่ เหนือ–ใต้ สำเร็จ! เปิดคลังสัญญาณรับ +450 ₡, แกนสัญญาณ ×3 และตำราขยายคลื่นสกิล!'
      });
    } else {
      state.events.push({
        type: 'toast',
        textTh: isNorth
          ? '⚡ สับสวิตช์ฝั่งเหนือแล้ว! รีบสับสวิตช์ฝั่งใต้ภายใน 8 วิ (หรือแบ่งทีม Co-op กดพร้อมกัน)'
          : '⚡ สับสวิตช์ฝั่งใต้แล้ว! รีบสับสวิตช์ฝั่งเหนือภายใน 8 วิ (หรือแบ่งทีม Co-op กดพร้อมกัน)'
      });
    }
    return true;
  }

  if (bestNpc.id === 'party_board') {
    state.events.push({
      type: 'dialogue',
      playerId: actor.id,
      dialogue: {
        speaker: 'กระดานนัดทีมอาสา Co-op (2–8 คน)',
        role: '3 กลุ่มอาสา · เซิร์ฟเวอร์ Authoritative',
        lines: [
          '• ช่างสะพาน (ตราประแจ / ผ้าโพกแขนส้ม) · นักจดเสียง (ตราม้วนเทป / เสื้อกั๊กคราม) · หน่วยไฟท้าย (ตราโคม / แถบสะท้อนเขียว)',
          'กด [P] เพื่อสร้างหรือเข้าร่วมห้อง Co-op 2–8 คน แชร์รอยเสียง [Q] และแบ่งรางวัลให้สายฮีล/สายแทงก์อย่างเป็นธรรม!'
        ],
        actionLabel: '👥 เปิดหน้าต่าง Co-op [P]',
        actionKind: 'open_coop'
      }
    });
    return true;
  }

  return false;
}

export function respawnPlayerAtCourtyard(state: WorldState, actor: PlayerState = state.player): void {
  actor.x = PLAYER_RESPAWN.x;
  actor.z = PLAYER_RESPAWN.z;
  actor.vx = 0;
  actor.vz = 0;
  actor.path = [];
  actor.attack = null;
  actor.bufferedStrike = undefined;
  actor.comboStep = 0;
  actor.comboResetTimer = 0;
  actor.dashTimer = 0;
  actor.dashIframeTimer = 0;
  actor.targetEnemyId = null;
  actor.autoAttackTarget = false;
  actor.hp = actor.maxHp;
  actor.stamina = actor.maxStamina;
  actor.parryTimer = 0;
  actor.guardTimer = 0;
  actor.bastionTimer = 0;

  state.soundTraces = state.soundTraces.filter((t) => t.ownerId !== actor.id);
  if (actor.id === state.player.id) state.soundTrace = null;

  // รีเซ็ตบอสสนามฟุตซอลเฉพาะกรณีที่ยังไม่เคยปราบ และไม่มีผู้เล่นในสนามฟุตซอลเหลืออยู่แล้ว
  const anyAliveAtBoss = state.players.some((pl) => pl.id !== actor.id && pl.hp > 0 && pl.x >= 30 && pl.x < 52);
  if (!anyAliveAtBoss && !state.flags.bossDefeated) {
    state.telegraphs = state.telegraphs.filter((t) => t.x < 30 || t.x >= 52);
    state.bossEchoes = [];
    for (const enemy of state.enemies) {
      if (enemy.archetype === 'boss_stationmaster' || enemy.archetype === 'boss_speaker') {
        enemy.hp = enemy.maxHp;
        enemy.x = enemy.spawnX;
        enemy.z = enemy.spawnZ;
        enemy.aiPhase = 'patrol';
        enemy.bossPhase = 1;
        enemy.attackCooldown = 1.2;
        enemy.currentTelegraphId = null;
      }
    }
  }

  // รีเซ็ตมินิบอสท่าเรือเฉพาะกรณีที่ยังไม่เคยปราบ และไม่มีผู้เล่นในโซนท่าเรือเหลืออยู่แล้ว
  const anyAliveAtPier = state.players.some((pl) => pl.id !== actor.id && pl.hp > 0 && pl.x >= 52 && pl.x < 78);
  if (!anyAliveAtPier && !state.flags.pierBossDefeated) {
    state.telegraphs = state.telegraphs.filter((t) => t.sourceEnemyId !== 'pier_crane_boss');
    for (const enemy of state.enemies) {
      if (enemy.archetype === 'pier_crane_boss') {
        enemy.hp = enemy.maxHp;
        enemy.x = enemy.spawnX;
        enemy.z = enemy.spawnZ;
        enemy.aiPhase = 'patrol';
        enemy.attackCooldown = 1.2;
        enemy.currentTelegraphId = null;
      }
    }
  }

  if (state.players.length === 1) {
    for (const enemy of state.enemies) {
      if (
        enemy.aiPhase !== 'dead' &&
        enemy.archetype !== 'dummy' &&
        enemy.archetype !== 'boss_stationmaster' &&
        enemy.archetype !== 'boss_speaker' &&
        enemy.archetype !== 'pier_crane_boss'
      ) {
        enemy.aiPhase = 'return';
        enemy.currentTelegraphId = null;
      }
    }
  }

  state.events.push({ type: 'playerRespawn', playerId: actor.id, x: actor.x, z: actor.z });
  state.events.push({
    type: 'toast',
    playerId: actor.id,
    textTh: 'หมดสติ! ฟื้นที่ลานวิทยุพร้อมของที่เก็บได้ทั้งหมด'
  });
}
