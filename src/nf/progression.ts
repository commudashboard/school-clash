// ระบบเติบโต LV 1–5, แต้มสเตตัส + คืนแต้มฟรีที่หุ่นซ้อม, ดัดแปลงสกิล LV 3, กระเป๋า & สวมใส่ชุด 3D, และภารกิจหลัก

import { syncPlayerDerivedCaps } from './combat';
import { ENEMY_TEMPLATES } from './data/enemies';
import { getItemDef } from './data/items';
import { PLAYER_RESPAWN, WORLD_NPCS } from './data/mapData';
import { QUEST_STAGES } from './data/quests';
import type { EnemyState, PlayerStats, QuestStage, SkillModId, WorldState } from './types';

export const MAX_PHASE1_LEVEL = 5;
export const EXP_TABLE: readonly number[] = [0, 110, 175, 260, 360, 9999];

export function getItemQty(state: WorldState, itemId: string): number {
  const entry = state.player.inventory.find((i) => i.itemId === itemId);
  return entry ? entry.qty : 0;
}

export function addItemToInventory(state: WorldState, itemId: string, qty = 1): void {
  if (qty <= 0) return;
  const def = getItemDef(itemId);
  if (!def) return;
  const existing = state.player.inventory.find((i) => i.itemId === itemId);
  if (existing) {
    // อุปกรณ์สวมใส่ถือชิ้นเดียวไม่ซ้ำ
    if (def.category === 'equipment') return;
    existing.qty += qty;
  } else {
    state.player.inventory.push({ itemId, qty: def.category === 'equipment' ? 1 : qty });
  }
}

export function removeItemFromInventory(state: WorldState, itemId: string, qty: number): boolean {
  const existing = state.player.inventory.find((i) => i.itemId === itemId);
  if (!existing || existing.qty < qty) return false;
  existing.qty -= qty;
  if (existing.qty <= 0) {
    state.player.inventory = state.player.inventory.filter((i) => i.itemId !== itemId);
  }
  return true;
}

export function awardExp(state: WorldState, amount: number): void {
  const p = state.player;
  if (amount <= 0 || p.level >= MAX_PHASE1_LEVEL) return;
  p.exp += amount;
  while (p.level < MAX_PHASE1_LEVEL && p.exp >= p.expToNext) {
    p.exp -= p.expToNext;
    p.level += 1;
    p.expToNext = EXP_TABLE[p.level] ?? 9999;
    p.statPoints += 2;
    syncPlayerDerivedCaps(p);
    p.hp = p.maxHp;
    p.stamina = p.maxStamina;
    state.events.push({ type: 'levelUp', level: p.level });
  }
}

export function allocateStatPoint(state: WorldState, stat: keyof PlayerStats): boolean {
  const p = state.player;
  if (p.statPoints <= 0) return false;
  p.statPoints -= 1;
  p.stats[stat] += 1;
  syncPlayerDerivedCaps(p);
  return true;
}

export function respecStatPoints(state: WorldState): boolean {
  const p = state.player;
  const spent = p.stats.power + p.stats.agility + p.stats.endurance;
  if (spent === 0 && p.sweepMod === 'none') return false;
  p.statPoints += spent;
  p.stats = { power: 0, agility: 0, endurance: 0 };
  p.sweepMod = 'none';
  syncPlayerDerivedCaps(p);
  state.events.push({ type: 'toast', textTh: 'คืนแต้มสถานะและดัดแปลงท่าทั้งหมดฟรีเรียบร้อย!' });
  return true;
}

export function chooseSweepMod(state: WorldState, mod: Exclude<SkillModId, 'none'>): boolean {
  const p = state.player;
  if (p.level < 3) return false;
  p.sweepMod = mod;
  state.events.push({
    type: 'toast',
    textTh: mod === 'wide_arc'
      ? 'ดัดแปลง “กวาดปากซอย”: มุมกวาดกว้างขึ้น +30° (180°)'
      : 'ดัดแปลง “กวาดปากซอย”: รอยเสียงอยู่นานขึ้น +1 วินาที (4 วิ)'
  });
  return true;
}

export function equipInventoryItem(state: WorldState, itemId: string): boolean {
  const def = getItemDef(itemId);
  if (!def || def.category !== 'equipment' || !def.slot) return false;
  if (getItemQty(state, itemId) <= 0) return false;

  const eq = state.player.equipment;
  if (def.slot === 'back') eq.back = itemId;
  else eq[def.slot] = itemId;

  syncPlayerDerivedCaps(state.player);
  state.events.push({ type: 'toast', textTh: `สวมใส่ “${def.nameTh}” แล้ว!` });
  return true;
}

export function unequipBackSlot(state: WorldState): void {
  state.player.equipment.back = null;
  syncPlayerDerivedCaps(state.player);
}

// กันรับรางวัลภารกิจซ้ำ 100%
function advanceQuestStage(state: WorldState, completedStage: QuestStage, nextStage: QuestStage, toastTh: string): void {
  if (!state.flags.rewardedStages.includes(completedStage)) {
    state.flags.rewardedStages.push(completedStage);
    const reward = QUEST_STAGES[completedStage].expReward;
    if (reward > 0) awardExp(state, reward);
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

export function checkMarketQuestReady(state: WorldState): void {
  if (state.questStage === 'market_breaker' && state.flags.breakerFlipped && getItemQty(state, 'scrap_metal') >= 5) {
    advanceQuestStage(
      state,
      'market_breaker',
      'upgrade_baton',
      'เปิดทางลัดและได้เศษโลหะครบ 5 ชิ้นแล้ว! กลับไปหาลุงเมฆเสริมกระบอง'
    );
  }
}

export function tryUpgradeBatonAtMek(state: WorldState): boolean {
  if (state.flags.batonUpgraded) {
    state.events.push({ type: 'toast', textTh: 'ลุงเมฆเสริมกระบองครั้งแรกให้แล้ว!' });
    return false;
  }
  if (!removeItemFromInventory(state, 'scrap_metal', 5)) {
    const have = getItemQty(state, 'scrap_metal');
    state.events.push({ type: 'toast', textTh: `ยังขาดเศษโลหะ (มี ${have}/5 ชิ้น)` });
    return false;
  }
  state.flags.batonUpgraded = true;
  state.player.weaponUpgradeLevel = Math.max(1, state.player.weaponUpgradeLevel);
  addItemToInventory(state, 'weapon_baton_mek', 1);
  equipInventoryItem(state, 'weapon_baton_mek');

  // ลุงเมฆแถมรองเท้าบู๊ตช่างให้ลองเปลี่ยนชุด 3D ด้วย!
  addItemToInventory(state, 'shoes_work_boots', 1);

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

export function tryDeliverTapeToBua(state: WorldState): boolean {
  if (state.flags.tapeDelivered) {
    state.events.push({
      type: 'dialogue',
      dialogue: {
        speaker: 'พี่บัว',
        role: 'ผู้ดูแลวิทยุชุมชน',
        lines: [
          'เสียงในเทปนั่น... คือเสียงพี่เองที่กำลังเรียกขอความช่วยเหลือจากชานชาลาร้างเมื่อสิบปีก่อน',
          'ขอบใจมากนะ ตอนนี้เราได้เบาะแสแล้ว เตรียมตัวให้พร้อมสำหรับเส้นทางท่าเรือและชานชาลาร้างในระยะต่อไปได้เลย'
        ]
      }
    });
    return false;
  }
  if (getItemQty(state, 'boss_tape') <= 0) return false;

  state.flags.tapeDelivered = true;
  removeItemFromInventory(state, 'boss_tape', 1);
  // มอบกระบองแกนคลื่น +2 และเสื้อคลุมนายสถานี (ถ้ายังไม่มี)
  addItemToInventory(state, 'weapon_baton_echo', 1);
  addItemToInventory(state, 'top_station_coat', 1);
  state.player.weaponUpgradeLevel = 2;

  advanceQuestStage(
    state,
    'deliver_tape',
    'completed',
    'ส่งตลับเทปสำเร็จ! ปลดล็อก “กระบองแกนคลื่น +2” และ “เสื้อคลุมนายสถานี” ในกระเป๋า [I]'
  );

  state.events.push({
    type: 'dialogue',
    dialogue: {
      speaker: 'พี่บัว (เปิดตลับเทปสถานีร้าง 22.17)',
      role: 'เสียงซ่าจากเครื่องเล่นเทป...',
      lines: [
        '“...ซ่า... นี่บัวเองนะ ใครก็ได้ยินไหม! พี่ติดอยู่ชานชาลาฝั่งใต้ รถไฟเที่ยวสุดท้ายไม่ยอมเปิดประตู...!”',
        'พี่บัวชะงักมือลงบนโต๊ะวิทยุ — นั่นคือเสียงของพี่บัวเอง ทั้งที่พี่ยืนอยู่ตรงนี้กับคุณ',
        '“ขอบคุณที่นำเทปนี้กลับมา... รับชิ้นส่วนแต่งกระบอง +2 กับเสื้อคลุมนายสถานีไปเก็บไว้ในกระเป๋า [I] นะ เรื่องนี้ยังไม่จบแค่นี้แน่”'
      ]
    }
  });
  return true;
}

export function handleEnemyDefeated(state: WorldState, enemy: EnemyState): void {
  const tpl = ENEMY_TEMPLATES[enemy.archetype];
  enemy.aiPhase = 'dead';
  enemy.vx = 0;
  enemy.vz = 0;
  enemy.respawnTimer = tpl.respawnSec;
  enemy.currentTelegraphId = null;
  state.telegraphs = state.telegraphs.filter((t) => t.sourceEnemyId !== enemy.id);

  if (state.player.targetEnemyId === enemy.id) {
    state.player.targetEnemyId = null;
    state.player.autoAttackTarget = false;
  }

  awardExp(state, tpl.expReward);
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
    if (getItemQty(state, 'top_station_coat') === 0) {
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

  // ศัตรูทั่วไปในตลาดดรอปเศษโลหะ (ช่างเชื่อมดรอป 2 ชิ้น) + อุปกรณ์สวมใส่ 3D ให้ลองเปลี่ยนชุด!
  const scrapQty = enemy.archetype === 'welder' ? 2 : 1;
  state.loot.push({
    id: `loot_${state.nextEntityId++}`,
    itemId: 'scrap_metal',
    qty: scrapQty,
    x: enemy.x,
    z: enemy.z,
    age: 0
  });

  // ดรอปชุด 3D ที่ยังไม่มี เพื่อให้ผู้เล่นได้ของเปลี่ยนเสื้อ/กางเกง/รองเท้า/กระเป๋าทันทีในตลาด!
  let gearDrop: string | null = null;
  if (enemy.archetype === 'welder' && getItemQty(state, 'top_welder_armor') === 0) {
    gearDrop = 'top_welder_armor';
  } else if (enemy.archetype === 'welder' && getItemQty(state, 'bottom_tactical_guards') === 0) {
    gearDrop = 'bottom_tactical_guards';
  } else if (enemy.archetype === 'courier' && getItemQty(state, 'bottom_punk_cargo') === 0) {
    gearDrop = 'bottom_punk_cargo';
  } else if (enemy.archetype === 'courier' && getItemQty(state, 'shoes_runner_night') === 0) {
    gearDrop = 'shoes_runner_night';
  } else if (enemy.archetype === 'announcer' && getItemQty(state, 'back_signal_pack') === 0) {
    gearDrop = 'back_signal_pack';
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

export function pickupNearbyLoot(state: WorldState, radius = 2.4): boolean {
  const p = state.player;
  let pickedAny = false;
  const remaining: typeof state.loot = [];

  for (const drop of state.loot) {
    if (Math.hypot(drop.x - p.x, drop.z - p.z) <= radius) {
      addItemToInventory(state, drop.itemId, drop.qty);
      const def = getItemDef(drop.itemId);
      state.events.push({
        type: 'lootPickup',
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
    checkMarketQuestReady(state);
  }
  return pickedAny;
}

export function interactNearest(state: WorldState): boolean {
  // 1. เก็บของบนพื้นใกล้ตัวก่อน
  if (pickupNearbyLoot(state, 2.5)) return true;

  // 2. หา NPC / เบรกเกอร์ / หุ่นซ้อม ที่ใกล้ที่สุดในระยะโต้ตอบ
  const p = state.player;
  let bestNpc = null;
  let bestDist = Infinity;
  for (const npc of WORLD_NPCS) {
    const d = Math.hypot(npc.x - p.x, npc.z - p.z);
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
      checkMarketQuestReady(state);
    } else {
      state.events.push({ type: 'toast', textTh: 'เบรกเกอร์ทำงานอยู่ ประตูทางลัดเปิดใช้งานได้ตลอด' });
    }
    return true;
  }

  if (bestNpc.id === 'interact_dummy') {
    state.events.push({
      type: 'dialogue',
      dialogue: {
        speaker: 'หุ่นซ้อมวิทยุ',
        role: 'จุดฝึกคอมโบ & คืนแต้มฟรี',
        lines: [
          'ใช้ฝึกตีคอมโบ 3 จังหวะ (ปัดซ้าย → ตีกลับขวา → ฟาดคู่) หรือกด [2] กวาดปากซอย แล้วกด [Q] เล่นรอยเสียงซ้ำ',
          'หากอัปแต้มสถานะหรือเลือกดัดแปลงสกิลผิด สามารถกดคืนแต้มได้ฟรีที่นี่ตลอดเวลา'
        ],
        actionLabel: '🔄 คืนแต้มสถานะและสกิลฟรี',
        actionKind: 'respec_stats'
      }
    });
    return true;
  }

  if (bestNpc.id === 'npc_bua') {
    if (state.questStage === 'intro_bua') {
      if (getItemQty(state, 'back_radio_pack') === 0) {
        addItemToInventory(state, 'back_radio_pack', 1);
        equipInventoryItem(state, 'back_radio_pack');
      }
      advanceQuestStage(
        state,
        'intro_bua',
        'practice_trace',
        'ได้รับเป้วิทยุสนามจากพี่บัว! ลองสร้างรอยเสียง [Q] กับหุ่นซ้อมด้านข้าง'
      );
      state.events.push({
        type: 'dialogue',
        dialogue: {
          speaker: 'พี่บัว',
          role: 'ผู้ดูแลวิทยุชุมชน',
          lines: [
            `ดีแล้วที่ไม่ขานรับชื่อตัวเอง ${p.name}... คลื่น 22.17 น. จากสถานีร้างคืนนี้แรงผิดปกติ`,
            'เอาเป้วิทยุสนามนี่ติดหลังไว้ก่อนนะ จากนั้นไปลองฟาดหุ่นซ้อมด้วยท่าหนัก (ตีครบ 3 จังหวะ หรือกด [2]) แล้วกด [Q] เพื่อซ้อนคลื่นรอยเสียงให้ชินมือก่อนเข้าตลาดใต้ราง'
          ]
        }
      });
      return true;
    }

    if (state.questStage === 'deliver_tape' && getItemQty(state, 'boss_tape') > 0) {
      state.events.push({
        type: 'dialogue',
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

    if (state.flags.tapeDelivered) {
      tryDeliverTapeToBua(state);
      return true;
    }

    state.events.push({
      type: 'dialogue',
      dialogue: {
        speaker: 'พี่บัว',
        role: 'ผู้ดูแลวิทยุชุมชน',
        lines: [
          `ภารกิจตอนนี้: ${QUEST_STAGES[state.questStage].objectiveTh}`,
          'จำไว้นะ ถ้าเจอมอนสเตอร์ถือแผ่นเหล็กข้างหน้า ให้ทิ้งรอยเสียง [Q] ล่อแล้วหลบอ้อมไปตีด้านหลัง'
        ]
      }
    });
    return true;
  }

  if (bestNpc.id === 'npc_mek') {
    const scrap = getItemQty(state, 'scrap_metal');
    if (!state.flags.batonUpgraded && scrap >= 5) {
      state.events.push({
        type: 'dialogue',
        dialogue: {
          speaker: 'ลุงเมฆ',
          role: 'ช่างประกอบอาวุธ',
          lines: [
            `ได้เศษโลหะมาครบ ${scrap} ชิ้นแล้วนี่! มา เดี๋ยวลุงเสริมแกนเหล็กให้กระบองพับคู่ของเอ็งเอง รับรองติด 100%`,
            'ลุงแถมรองเท้าบู๊ตช่างหัวเหล็กให้ด้วย เอาไปลองเปลี่ยนใส่ในกระเป๋า [I] ดูนะ'
          ],
          actionLabel: '🔧 เสริมกระบองพับคู่ +1 (ใช้เศษโลหะ 5 ชิ้น)',
          actionKind: 'upgrade_baton'
        }
      });
    } else if (state.flags.batonUpgraded) {
      state.events.push({
        type: 'dialogue',
        dialogue: {
          speaker: 'ลุงเมฆ',
          role: 'ช่างประกอบอาวุธ',
          lines: [
            'กระบองเสริมเหล็ก +1 ใช้งานคล่องมือไหม? ถ้าสู้กับนายสถานีที่สนามฟุตซอล อย่าลืมทุบลำโพงสองมุมสนามตอนมันเปิดเสียงซ้ำล่ะ!',
            'ระยะต่อไปลุงจะเปิดแบบแปลนเครื่องยิงหมุดแม่เหล็ก โล่ล้อเหล็ก และส้อมเสียงยาวให้ลองด้วย'
          ]
        }
      });
    } else {
      state.events.push({
        type: 'dialogue',
        dialogue: {
          speaker: 'ลุงเมฆ',
          role: 'ช่างประกอบอาวุธ',
          lines: [
            `ถ้าจะให้ลุงเสริมกระบองพับคู่ ลองเข้าไปเก็บเศษโลหะจากพวกเงาค้างในตลาดใต้รางมาให้ครบ 5 ชิ้น (ตอนนี้มี ${scrap}/5 ชิ้น)`,
            'อย่าลืมสับเบรกเกอร์ทางเหนือของตลาดด้วย จะได้เปิดประตูทางลัดวิ่งกลับมาหาลุงไวๆ'
          ]
        }
      });
    }
    return true;
  }

  if (bestNpc.id === 'storage_locker') {
    state.events.push({
      type: 'toast',
      textTh: 'กด [I] เพื่อเปิดกระเป๋าเก็บของและเปลี่ยนเสื้อ/กางเกง/รองเท้า/กระเป๋า 3D ได้ทันที!'
    });
    return true;
  }

  if (bestNpc.id === 'party_board') {
    state.events.push({
      type: 'dialogue',
      dialogue: {
        speaker: 'กระดานนัดทีมอาสา เมืองท่าศิลาเวหา',
        role: '3 กลุ่มอาสา · เตรียมรองรับปาร์ตี้ 2–4 คนในระยะที่ 2',
        lines: [
          '• ช่างสะพาน (ตราประแจ / ผ้าโพกแขนส้ม): ฐานใต้ทางรถไฟ — ต้องการปิดต้นกำเนิดคลื่นทันที',
          '• นักจดเสียง (ตราม้วนเทป / เสื้อกั๊กคราม): ร้านแผ่นเสียง — เก็บหลักฐานเสียงเพื่อตามหาคนหาย',
          '• หน่วยไฟท้าย (ตราโคม / แถบสะท้อนเขียว): ท่าเรือ — เปิดทางอพยพทุกซอยให้ครบก่อน'
        ]
      }
    });
    return true;
  }

  return false;
}

export function respawnPlayerAtCourtyard(state: WorldState): void {
  const p = state.player;
  p.x = PLAYER_RESPAWN.x;
  p.z = PLAYER_RESPAWN.z;
  p.vx = 0;
  p.vz = 0;
  p.path = [];
  p.attack = null;
  p.dashTimer = 0;
  p.dashIframeTimer = 0;
  p.targetEnemyId = null;
  p.autoAttackTarget = false;
  p.hp = p.maxHp;
  p.stamina = p.maxStamina;
  state.soundTrace = null;
  state.telegraphs = [];
  state.bossEchoes = [];

  // พ่ายแพ้แล้วบอสและลำโพงเริ่มใหม่เต็มเลือด แต่ผู้เล่นเก็บของ/เลเวล/ภารกิจไว้ครบทั้งหมด!
  for (const enemy of state.enemies) {
    if (enemy.archetype === 'boss_stationmaster' || enemy.archetype === 'boss_speaker') {
      enemy.hp = enemy.maxHp;
      enemy.x = enemy.spawnX;
      enemy.z = enemy.spawnZ;
      enemy.aiPhase = 'patrol';
      enemy.bossPhase = 1;
      enemy.attackCooldown = 1.2;
      enemy.currentTelegraphId = null;
    } else if (enemy.aiPhase !== 'dead' && enemy.archetype !== 'dummy') {
      enemy.aiPhase = 'return';
      enemy.currentTelegraphId = null;
    }
  }

  state.events.push({ type: 'playerRespawn', x: p.x, z: p.z });
  state.events.push({
    type: 'toast',
    textTh: 'หมดสติ! ฟื้นที่ลานวิทยุพร้อมของที่เก็บได้ทั้งหมด (บอสเริ่มใหม่เต็มเลือด)'
  });
}
