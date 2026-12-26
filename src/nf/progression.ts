// ระบบเติบโต LV 1–100 ทักษะประจำสาย อุปกรณ์ และรางวัลปาร์ตี้

import { syncPlayerDerivedCaps } from './combat';
import { ENEMY_TEMPLATES } from './data/enemies';
import { getItemDef } from './data/items';
import { PLAYER_RESPAWN, WORLD_NPCS } from './data/mapData';
import { QUEST_STAGES } from './data/quests';
import type { EnemyState, PlayerState, PlayerStats, QuestStage, SkillModId, WorldState } from './types';

import { canLearn, expFor, forgeCost, FORGE_CAP, LEVEL_CAP, NODES, type Choice } from './training';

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
  if (qty <= 0) return;
  const def = getItemDef(itemId);
  if (!def) return;
  const existing = actor.inventory.find((i) => i.itemId === itemId);
  if (existing) {
    if (def.category === 'equipment') return;
    existing.qty += qty;
  } else {
    actor.inventory.push({ itemId, qty: def.category === 'equipment' ? 1 : qty });
  }
}

export function removeItemFromInventory(
  state: WorldState,
  itemId: string,
  qty: number,
  actor: PlayerState = state.player
): boolean {
  const existing = actor.inventory.find((i) => i.itemId === itemId);
  if (!existing || existing.qty < qty) return false;
  existing.qty -= qty;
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
  const spent = actor.stats.power + actor.stats.agility + actor.stats.endurance;
  if (spent === 0 && actor.sweepMod === 'none') return false;
  actor.statPoints += spent;
  actor.stats = { power: 0, agility: 0, endurance: 0 };
  actor.sweepMod = 'none';
  syncPlayerDerivedCaps(actor);
  state.events.push({ type: 'toast', playerId: actor.id, textTh: 'คืนแต้มสถานะและดัดแปลงท่าทั้งหมดฟรีเรียบร้อย!' });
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
  if (!state.flags.rewardedStages.includes(completedStage)) {
    state.flags.rewardedStages.push(completedStage);
    const reward = QUEST_STAGES[completedStage].expReward;
    if (reward > 0) {
      for (const pl of state.players) awardExp(state, reward, pl);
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

  // แบ่งรางวัลให้สายรักษาและป้องกันด้วย: ทุกคนในปาร์ตี้ที่อยู่ในระยะต่อสู้ <= 24m รับ EXP/แกนสัญญาณ/เศษโลหะเต็ม (กัน AFK นั่งในเขตปลอดภัย!)
  for (const pl of state.players) {
    const inRange = Math.hypot(pl.x - enemy.x, pl.z - enemy.z) <= 24.0;
    if (inRange || state.players.length === 1) {
      awardExp(state, tpl.expReward, pl);
      if (tpl.expReward > 0 && inRange && enemy.archetype !== 'boss_speaker') {
        pl.training.paths[pl.weaponKind].kills++;
        const cores = enemy.archetype==='pier_crane_boss' || enemy.archetype==='boss_stationmaster' ? 3
          : enemy.archetype==='welder' || enemy.archetype==='pier_smuggler' || enemy.zone==='platform' ? 1 : 0;
        if (cores) {
          addItemToInventory(state,'signal_core',cores,pl);
          state.events.push({type:'toast',playerId:pl.id,textTh:'ได้รับแกนสัญญาณ ×'+cores+' · ตีบวกที่ [I]'});
        }
      }
      // Co-op เพื่อนร่วมทีม (ไม่ใช่ host) รับเศษโลหะโดยตรงเมื่ออยู่ในระยะสู้จริง
      if (state.players.length > 1 && pl.id !== state.player.id && enemy.archetype !== 'boss_speaker') {
        addItemToInventory(state, 'scrap_metal', enemy.archetype === 'welder' ? 2 : 1, pl);
      }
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
    for (const [dropId, ox, oz] of pierDrops) {
      if (state.players.length > 1) {
        for (const pl of state.players) {
          if (pl.id !== state.player.id) addItemToInventory(state, dropId, 1, pl);
        }
      }
      if (state.players.some((pl) => getItemQty(state, dropId, pl) === 0)) {
        state.loot.push({
          id: `loot_${state.nextEntityId++}`,
          itemId: dropId,
          qty: 1,
          x: enemy.x + ox,
          z: enemy.z + oz,
          age: 0
        });
      }
    }
    state.events.push({ type: 'toast', textTh: '⚓ ปราบ “เงาคนคุมเครนท่าเรือ” สำเร็จ! เก็บชุดระดับ Epic บนพื้นได้เลย' });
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
    const tideTxt = state.tideHigh ? 'ตอนนี้กำลัง “น้ำขึ้น” ทางเดินไม้ต่ำเหนือ–ใต้จมน้ำ ต้องข้ามสะพานเครนกลาง!' : 'ตอนนี้ “น้ำลง” ทางเดินไม้ต่ำเหนือ–ใต้เปิดให้ลอบอ้อมได้!';
    state.events.push({
      type: 'dialogue',
      playerId: actor.id,
      dialogue: {
        speaker: 'ฝน',
        role: 'นักวิ่งส่งเทป · ท่าเรือศิลาเวหา',
        lines: [
          `มาถึงท่าเรือแล้วเหรอ ${actor.name}! ฉันทิ้งเบาะแสเทปไว้ตามโกดัง — ระวังระดับน้ำทะเลที่เปลี่ยนทุก 24 วิด้วยนะ`,
          tideTxt,
          'สุดปลายท่ามี “เงาคนคุมเครนท่าเรือ” เฝ้าสัญญาณอยู่ ถ้ามาเป็นปาร์ตี้ 2–8 คน [P] ให้สายโล่ล้อเหล็กกด [3] เรียกสายตา แล้วสายส้อมเสียงกด [1] ปรับคลื่นฮีลทีมจะผ่านสบายมาก!'
        ],
        actionLabel: '👥 เปิดหน้าต่างปาร์ตี้ Co-op [P]',
        actionKind: 'open_coop'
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
          role: 'ช่างประกอบอาวุธ (4 สาย)',
          lines: [
            'ลองสลับอาวุธทั้ง 4 สายในกระเป๋า [I] ดูหรือยัง? เครื่องยิงหมุดแม่เหล็กยิงทะลุแนวไกล 12m, โล่ล้อเหล็กชนดึงมอน, ส่วนส้อมเสียงยาวฮีลทั้งทีมได้!'
          ]
        }
      });
    } else {
      state.events.push({
        type: 'dialogue',
        playerId: actor.id,
        dialogue: {
          speaker: 'ลุงเมฆ',
          role: 'ช่างประกอบอาวุธ (4 สาย)',
          lines: [
            `ถ้าจะให้ลุงเสริมกระบองพับคู่ ลองเก็บเศษโลหะจากตลาดใต้รางมาให้ครบ 5 ชิ้น (ตอนนี้มี ${scrap}/5 ชิ้น)`,
            'ลุงเตรียมอาวุธครบทั้ง 4 สายไว้ให้ทดลองในกระเป๋า [I] แล้ว ลองสับเปลี่ยนสู้กับหุ่นซ้อมได้เลย!'
          ]
        }
      });
    }
    return true;
  }

  if (bestNpc.id === 'storage_locker') {
    state.events.push({
      type: 'toast',
      playerId: actor.id,
      textTh: 'กด [I] เพื่อเปิดกระเป๋าเก็บของและเปลี่ยนอาวุธ 4 สาย / เสื้อ / กางเกง / รองเท้า / เป้ 3D ได้ทันที!'
    });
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
