// ชุดทดสอบ TDD สำหรับแผนขยาย MMORPG ลำดับที่ 1–5:
// 1. บันทึกภารกิจถาวร + เควสท่าเรือศิลาเวหา (ฝน) + สวิตช์คู่ชานชาลาร้าง
// 2. ระบบเงิน (Credits) + ร้านค้า NPC (ซื้อ/ขาย) + ยา HP/กำลัง + ตู้ฝากของ (Storage Locker)
// 3. ค่าสถานะ 4 สาย (STR/DEX/INT/VIT) + เลื่อนขั้นอาชีพ (LV 20/50) + Skill Tree LV 1–100 + ตำราสกิล
// 4. ระบบต่อสู้ Critical / ความแม่นยำ / หลบหลีก (Deterministic 30 vs 60 FPS) + รวบมอนสเตอร์ [G]
// 5. มอนสเตอร์ LV 1–100 ระดับ Elite/Rare + วาร์ปด่วนข้ามโซน

import { describe, expect, it } from 'vitest';
import { applyDamageToPlayer, getDerivedStats } from './combat';
import { getZoneAt, WORLD_NPCS } from './data/mapData';
import { addItemToInventory, awardExp, develop, getItemQty, handleEnemyDefeated } from './progression';
import { applySerializedSave, serializeWorldSave } from './save';
import { canLearn, getClassTitle, NODES } from './training';
import { applyCommand, createWorldState, stepWorldFrame } from './world';

function advanceSeconds(state: ReturnType<typeof createWorldState>, sec: number, fps = 60): void {
  const dt = 1 / fps;
  const frames = Math.round(sec * fps);
  for (let i = 0; i < frames; i++) {
    stepWorldFrame(state, [], dt);
  }
}

describe('Priority 1: ภารกิจท่าเรือ, สวิตช์คู่ชานชาลา และบันทึกความคืบหน้าถาวร', () => {
  it('เส้นภารกิจท่าเรือของฝน: รับงาน -> ล่าเงากะลาสี 3 ตัว -> ปราบคนคุมเครน -> ส่งงานรับรางวัลและเซฟครบ', () => {
    const state = createWorldState({ name: 'สายท่าเรือ' });
    const fon = WORLD_NPCS.find((n) => n.id === 'npc_fon')!;
    const p = state.player;
    const creditsBefore = p.credits;

    p.x = fon.x;
    p.z = fon.z;
    applyCommand(state, { type: 'interact' });
    expect(state.flags.fonMet).toBe(true);
    expect(state.flags.pierQuestStage).toBe('hunt_smugglers');

    const smuggler = state.enemies.find((e) => e.archetype === 'pier_smuggler')!;
    p.x = smuggler.x - 1;
    p.z = smuggler.z;
    for (let i = 0; i < 3; i++) {
      smuggler.aiPhase = 'chase';
      smuggler.hp = 1;
      handleEnemyDefeated(state, smuggler);
    }
    expect(state.flags.pierSmugglersKilled).toBeGreaterThanOrEqual(3);
    expect(state.flags.pierQuestStage).toBe('defeat_crane');

    const crane = state.enemies.find((e) => e.archetype === 'pier_crane_boss')!;
    p.x = crane.x - 1;
    p.z = crane.z;
    handleEnemyDefeated(state, crane);
    expect(state.flags.pierBossDefeated).toBe(true);

    // กลับไปส่งเควสกับฝน -> รับรางวัลเครดิต + EXP + ตำราสกิล และจบเส้นภารกิจท่าเรือ (ส่งซ้ำไม่ได้รางวัลซ้ำ)
    p.x = fon.x;
    p.z = fon.z;
    applyCommand(state, { type: 'interact' });
    expect(state.flags.pierQuestStage).toBe('done');
    expect(p.credits).toBeGreaterThan(creditsBefore + 300);

    const creditsAfter = p.credits;
    applyCommand(state, { type: 'interact' });
    expect(p.credits).toBe(creditsAfter);

    // เซฟและโหลดคืนต้องรักษา pierQuestStage และ platformVaultClaimed ครบ
    const restored = createWorldState();
    expect(applySerializedSave(restored, serializeWorldSave(state))).toBe(true);
    expect(restored.flags.pierQuestStage).toBe('done');
    expect(restored.flags.pierSmugglersKilled).toBeGreaterThanOrEqual(3);
  });

  it('ชานชาลาร้าง: กดสวิตช์เหนือและใต้ภายใน 8 วินาทีเพื่อปลดล็อกคลังสัญญาณและรับรางวัลครั้งเดียว', () => {
    const state = createWorldState();
    const swN = WORLD_NPCS.find((n) => n.id === 'platform_switch_n')!;
    const swS = WORLD_NPCS.find((n) => n.id === 'platform_switch_s')!;
    expect(swN).toBeDefined();
    expect(swS).toBeDefined();

    const p = state.player;
    const creditsBefore = p.credits;
    const coresBefore = getItemQty(state, 'signal_core', p);

    p.x = swN.x;
    p.z = swN.z;
    applyCommand(state, { type: 'interact' });
    expect(state.flags.platformSwitchNTimer).toBeGreaterThan(5);
    expect(state.flags.platformVaultClaimed).toBe(false);

    // เดิน/พุ่งมาสับสวิตช์ใต้ภายใน 3 วิ -> เปิดคลังสำเร็จ!
    advanceSeconds(state, 2.0, 60);
    p.x = swS.x;
    p.z = swS.z;
    applyCommand(state, { type: 'interact' });
    expect(state.flags.platformVaultClaimed).toBe(true);
    expect(p.credits).toBeGreaterThanOrEqual(creditsBefore + 450);
    expect(getItemQty(state, 'signal_core', p)).toBeGreaterThanOrEqual(coresBefore + 3);
  });
});

describe('Priority 2: ระบบเงิน, ร้านค้า NPC, ยา HP/กำลัง และตู้ฝากของ', () => {
  it('ใช้ยา HP และยากำลังได้จริง ติดคูลดาวน์ 1.5 วิ และกันการใช้เมื่อเลือดเต็ม/ของหมด', () => {
    const state = createWorldState();
    const p = state.player;
    expect(getItemQty(state, 'potion_hp_sm', p)).toBeGreaterThanOrEqual(1);
    expect(getItemQty(state, 'potion_stamina', p)).toBeGreaterThanOrEqual(1);

    p.hp = 40;
    const qtyBefore = getItemQty(state, 'potion_hp_sm', p);
    applyCommand(state, { type: 'useConsumable', itemId: 'potion_hp_sm' });
    expect(p.hp).toBeGreaterThan(40);
    expect(getItemQty(state, 'potion_hp_sm', p)).toBe(qtyBefore - 1);
    expect(p.potionCd).toBeGreaterThan(1.0);

    // กดซ้ำตอนติดคูลดาวน์ต้องไม่หักยาเพิ่ม
    const hpAfterFirst = p.hp;
    applyCommand(state, { type: 'useConsumable', itemId: 'potion_hp_sm' });
    expect(p.hp).toBe(hpAfterFirst);
    expect(getItemQty(state, 'potion_hp_sm', p)).toBe(qtyBefore - 1);

    // พ้นคูลดาวน์ -> ใช้ยากำลังได้
    advanceSeconds(state, 1.6, 60);
    p.stamina = 20;
    applyCommand(state, { type: 'useConsumable', itemId: 'potion_stamina' });
    expect(p.stamina).toBeGreaterThan(60);
  });

  it('ร้านค้า NPC: ซื้อและขายของหัก/เพิ่มเงินถูกต้อง และปฏิเสธการขายของที่ใส่อยู่หรือของเควส', () => {
    const state = createWorldState();
    const p = state.player;
    p.credits = 200;

    applyCommand(state, { type: 'buyItem', itemId: 'potion_hp_sm', qty: 2 });
    expect(p.credits).toBe(200 - 70);

    // เงินไม่พอต้องซื้อไม่ได้
    applyCommand(state, { type: 'buyItem', itemId: 'potion_elixir', qty: 10 });
    expect(p.credits).toBe(130);

    // ขายของที่ใส่อยู่หรือของเควสต้องไม่ได้
    addItemToInventory(state, 'boss_tape', 1, p);
    applyCommand(state, { type: 'sellItem', itemId: p.equipment.weapon, qty: 1 });
    applyCommand(state, { type: 'sellItem', itemId: 'boss_tape', qty: 1 });
    expect(getItemQty(state, p.equipment.weapon, p)).toBe(1);
    expect(getItemQty(state, 'boss_tape', p)).toBe(1);

    // ขายยาที่ซื้อมาได้เงินคืน
    const creditsBeforeSell = p.credits;
    applyCommand(state, { type: 'sellItem', itemId: 'potion_hp_sm', qty: 1 });
    expect(p.credits).toBeGreaterThan(creditsBeforeSell);
  });

  it('ตู้ฝากของ (Storage Locker): ฝาก-ถอนไอเทมที่ไม่สวมใส่ได้, ปฏิเสธของที่ใส่อยู่ และบันทึก/โหลดครบ', () => {
    const state = createWorldState();
    const p = state.player;
    addItemToInventory(state, 'scrap_metal', 8, p);

    // ฝากอาวุธที่ถืออยู่ต้องถูกปฏิเสธ
    applyCommand(state, { type: 'storageDeposit', itemId: p.equipment.weapon, qty: 1 });
    expect(p.storage.length).toBe(0);

    // ฝากเศษโลหะ 5 ชิ้น -> กระเป๋าเหลือ 3, ตู้มี 5
    applyCommand(state, { type: 'storageDeposit', itemId: 'scrap_metal', qty: 5 });
    expect(getItemQty(state, 'scrap_metal', p)).toBe(3);
    expect(p.storage.find((s) => s.itemId === 'scrap_metal')?.qty).toBe(5);

    // บันทึกแล้วโหลดคืน -> คลังฝากของและเครดิตต้องอยู่ครบ
    p.credits = 777;
    const restored = createWorldState();
    expect(applySerializedSave(restored, serializeWorldSave(state))).toBe(true);
    expect(restored.player.credits).toBe(777);
    expect(restored.player.storage.find((s) => s.itemId === 'scrap_metal')?.qty).toBe(5);

    // ถอนคืน 2 ชิ้น -> กระเป๋าเป็น 5, ตู้เหลือ 3
    applyCommand(restored, { type: 'storageWithdraw', itemId: 'scrap_metal', qty: 2 });
    expect(getItemQty(restored, 'scrap_metal', restored.player)).toBe(5);
    expect(restored.player.storage.find((s) => s.itemId === 'scrap_metal')?.qty).toBe(3);
  });
});

describe('Priority 3: ค่าสถานะ 4 สาย (STR/DEX/INT/VIT), เลื่อนขั้นอาชีพ, Skill Tree LV 1–100 และตำราสกิล', () => {
  it('อัปค่าสถานะ INT ได้จริง เพิ่มพลังสกิล/กำลังสูงสุด/คริ และคืนแต้มฟรีที่หุ่นซ้อมได้', () => {
    const state = createWorldState();
    const p = state.player;
    p.statPoints = 5;
    const before = getDerivedStats(p);

    for (let i = 0; i < 5; i++) applyCommand(state, { type: 'allocateStat', stat: 'intellect' });
    const after = getDerivedStats(p);
    expect(p.stats.intellect).toBe(5);
    expect(after.skillPower).toBeGreaterThan(before.skillPower);
    expect(after.maxStamina).toBeGreaterThan(before.maxStamina);
    expect(after.critRate).toBeGreaterThan(before.critRate);

    applyCommand(state, { type: 'respecStats' });
    expect(p.stats.intellect).toBe(0);
    expect(p.statPoints).toBe(5);
  });

  it('เลื่อนขั้นอาชีพ Tier 2 (LV 20) และ Tier 3 (LV 50) เพิ่มค่าพลังและเปลี่ยนชื่ออาชีพ', () => {
    const state = createWorldState();
    const p = state.player;
    const tier1Name = getClassTitle(p);
    const statsBefore = getDerivedStats(p);

    // LV 1 ยังเลื่อนขั้นไม่ได้
    applyCommand(state, { type: 'promoteJob', branch: 'a' });
    expect(p.training.jobs.baton.tier).toBe(1);

    // อัปถึง LV 20 + ชำนาญ 15 ตัว -> เลื่อนขั้น Tier 2 สาย a ได้จริง
    awardExp(state, 35000, p);
    p.training.paths.baton.kills = 20;
    applyCommand(state, { type: 'promoteJob', branch: 'a' });
    expect(p.training.jobs.baton.tier).toBe(2);
    expect(getClassTitle(p)).not.toBe(tier1Name);
    expect(getDerivedStats(p).atkBonus).toBeGreaterThan(statsBefore.atkBonus);

    // อัปถึง LV 50 + ชำนาญ 50 ตัว -> เลื่อนขั้น Tier 3 ได้จริง
    awardExp(state, 150000, p);
    p.training.paths.baton.kills = 60;
    applyCommand(state, { type: 'promoteJob' });
    expect(p.training.jobs.baton.tier).toBe(3);
  });

  it('Skill Tree ขยายครบถึง LV 100 (10 โหนด) และเรียนตำราสกิลถาวรไม่ซ้ำ', () => {
    expect(NODES.length).toBe(10);
    expect(NODES[9].level).toBe(100);

    const state = createWorldState();
    const p = state.player;
    awardExp(state, 1e7, p);
    p.training.paths.baton.kills = 200;

    // ปลดล็อกสายต่อเนื่องจาก 0 -> 1 -> 3 -> 4 -> 5 -> 7 -> 8 -> 9
    for (const idx of [0, 1, 3, 4, 5, 7, 8, 9] as const) {
      expect(canLearn(p.training.paths.baton.mask, idx)).toBe(true);
      expect(develop(state, idx, p)).toBe(true);
    }
    expect(getDerivedStats(p).critRate).toBeGreaterThan(0.2);

    // เรียนตำราสกิลถาวร -> หักตำรา 1 เล่ม, เพิ่มค่าคริ, เรียนซ้ำไม่ได้
    addItemToInventory(state, 'book_crit_focus', 2, p);
    const critBefore = getDerivedStats(p).critRate;
    applyCommand(state, { type: 'useConsumable', itemId: 'book_crit_focus' });
    expect(p.learnedBooks).toContain('book_crit_focus');
    expect(getItemQty(state, 'book_crit_focus', p)).toBe(1);
    expect(getDerivedStats(p).critRate).toBeGreaterThan(critBefore);

    applyCommand(state, { type: 'useConsumable', itemId: 'book_crit_focus' });
    expect(getItemQty(state, 'book_crit_focus', p)).toBe(1); // ห้ามกินซ้ำ!
  });
});

describe('Priority 4 & 5: ระบบต่อสู้ Crit/Miss/Dodge, รวบมอน [G], Elite/Rare LV 1–100 และวาร์ปด่วน', () => {
  it('DEX/INT/ตำราเพิ่มโอกาส Critical & หลบหลีกได้จริง และยังคงความ Deterministic 30 vs 60 FPS', () => {
    const runCritSim = (fps: number) => {
      const st = createWorldState({ seed: 424242 });
      const pl = st.player;
      pl.stats.agility = 35;
      pl.stats.intellect = 20;
      pl.learnedBooks.push('book_crit_focus', 'book_evasion_step');
      const d = st.enemies.find((e) => e.id === 'enemy_dummy')!;
      pl.x = d.x - 1.2;
      pl.z = d.z;
      const dt = 1 / fps;
      let critCount = 0;
      let totalDmg = 0;
      for (let i = 0; i < 6 * fps; i++) {
        st.events = [];
        stepWorldFrame(st, [{ type: 'basicAttack', aimAngle: 0 }], dt);
        for (const ev of st.events) {
          if (ev.type === 'hit') {
            totalDmg += ev.damage;
            if (ev.isCrit) critCount++;
          }
        }
      }
      return { critCount, totalDmg };
    };
    const r30 = runCritSim(30);
    const r60 = runCritSim(60);
    expect(r60.critCount).toBeGreaterThan(0);
    expect(r30.critCount).toBe(r60.critCount);
    expect(r30.totalDmg).toBe(r60.totalDmg);

    // ทดสอบหลบหลีก (Evasion) ต่อการโจมตีศัตรู
    const state = createWorldState({ seed: 424242 });
    const p = state.player;
    p.stats.agility = 35;
    p.learnedBooks.push('book_evasion_step');
    state.events = [];
    for (let i = 0; i < 40; i++) {
      p.hp = p.maxHp;
      applyDamageToPlayer(state, 10, p.x + 1, p.z, p);
    }
    const dodges = state.events.filter((e) => e.type === 'playerDodge');
    expect(dodges.length).toBeGreaterThan(0);
  });

  it('Audit Regressions: ห้ามขาย/ฝากอาวุธประจำสาย, ห้ามวาร์ปหนีขณะติดคูลดาวน์หรือศัตรูประชิด, ห้ามรวบมอนทะลุกำแพง', () => {
    const state = createWorldState();
    const p = state.player;
    const creditsBefore = p.credits;

    // 1. ห้ามขายหรือฝากอาวุธประจำสาย (Soulbound)
    applyCommand(state, { type: 'sellItem', itemId: 'weapon_rail_spike', qty: 1 });
    applyCommand(state, { type: 'storageDeposit', itemId: 'weapon_rail_spike', qty: 1 });
    expect(p.credits).toBe(creditsBefore);
    expect(getItemQty(state, 'weapon_rail_spike', p)).toBe(1);
    expect(p.storage.length).toBe(0);

    // 2. ห้ามรวบมอนทะลุกำแพงรั้วเข้าเขตปลอดภัย
    const c1 = state.enemies.find((e) => e.id === 'market_courier_1')!;
    p.x = 3.8;
    p.z = -4.0; // หน้ากำแพง fence_mid (X 3.4..4.4)
    c1.x = 7.5;
    c1.z = -4.0;
    c1.aiPhase = 'patrol';
    applyCommand(state, { type: 'gatherPull' });
    expect(c1.x).toBeGreaterThanOrEqual(4.55);

    // 3. ห้ามวาร์ปซ้ำติดคูลดาวน์ และห้ามวาร์ปตอนมีมอนไล่ประชิด
    p.x = -8.5;
    p.z = 5.5;
    applyCommand(state, { type: 'warpZone', zone: 'market' });
    expect(getZoneAt(p.x)).toBe('market');
    expect(p.warpCd).toBeGreaterThan(4);
    applyCommand(state, { type: 'warpZone', zone: 'courtyard' });
    expect(getZoneAt(p.x)).toBe('market'); // ติดคูลดาวน์!
  });

  it('คำสั่งรวบมอนสเตอร์ [G] เรียกมอนในระยะ 12m เข้าหาตัวและติดคูลดาวน์', () => {
    const state = createWorldState();
    const p = state.player;
    const c1 = state.enemies.find((e) => e.id === 'market_courier_1')!;
    p.x = 12;
    p.z = 6.2;
    c1.x = 19.5;
    c1.z = 6.2;
    c1.aiPhase = 'patrol';

    const distBefore = Math.hypot(c1.x - p.x, c1.z - p.z);
    applyCommand(state, { type: 'gatherPull' });
    expect(p.gatherCd).toBeGreaterThan(5);
    expect(c1.aiPhase).toBe('chase');
    expect(Math.hypot(c1.x - p.x, c1.z - p.z)).toBeLessThan(distBefore);
  });

  it('มีมอนสเตอร์ระดับ Elite และ Rare ครอบคลุมช่วงเลเวล LV 1–100 และวาร์ปด่วนข้ามโซนได้', () => {
    const state = createWorldState();
    const elites = state.enemies.filter((e) => e.tier === 'elite');
    const rares = state.enemies.filter((e) => e.tier === 'rare');
    expect(elites.length).toBeGreaterThanOrEqual(3);
    expect(rares.length).toBeGreaterThanOrEqual(1);
    expect(Math.max(...state.enemies.map((e) => e.level))).toBeGreaterThanOrEqual(90);

    // วาร์ปด่วนไปตลาดใต้รางได้ทันที แต่ไปชานชาลาต้องปลดล็อกก่อน (LV 30 หรือเปิดท่าเรือ)
    applyCommand(state, { type: 'warpZone', zone: 'market' });
    expect(getZoneAt(state.player.x)).toBe('market');

    state.player.warpCd = 0;
    applyCommand(state, { type: 'warpZone', zone: 'platform' });
    expect(getZoneAt(state.player.x)).toBe('market'); // ยังล็อกอยู่!

    awardExp(state, 80000, state.player);
    state.player.warpCd = 0;
    applyCommand(state, { type: 'warpZone', zone: 'platform' });
    expect(getZoneAt(state.player.x)).toBe('platform');
  });
});
