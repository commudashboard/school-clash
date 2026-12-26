// ชุดทดสอบ Unit Test แกนจำลอง "คืนคลื่นซ้อน" (Night Frequency — Phase 1)
// ทดสอบครบตามข้อ 10 ของสเปก: ฟาดพลาด, ตีหลายตัว, กด Q ซ้ำ, รอยหมดอายุ, ตาย/ฟื้น, โหลดเซฟ, ส่งภารกิจซ้ำ และ 30 vs 60 FPS

import { describe, expect, it } from 'vitest';
import { getDerivedStats } from './combat';
import { WORLD_NPCS } from './data/mapData';
import { findPath } from './nav';
import { addItemToInventory, getItemQty } from './progression';
import { applySerializedSave, serializeWorldSave } from './save';
import { addPlayerToWorld, createWorldState, removePlayerFromWorld, stepWorldFrame } from './world';
import aiSrc from './ai.ts?raw';
import combatSrc from './combat.ts?raw';
import worldSrc from './world.ts?raw';

function advanceSeconds(state: ReturnType<typeof createWorldState>, sec: number, fps = 60): void {
  const dt = 1 / fps;
  const frames = Math.round(sec * fps);
  for (let i = 0; i < frames; i++) {
    stepWorldFrame(state, [], dt);
  }
}

describe('คืนคลื่นซ้อน (Night Frequency) — Pure Deterministic Simulation', () => {
  it('ไม่มีการ import three หรือ DOM ใน src/nf/* เพื่อให้รันบน Node/Server ได้ 100%', () => {
    for (const src of [worldSrc, combatSrc, aiSrc]) {
      expect(src).not.toMatch(/from\s+['"]three['"]/i);
      expect(src).not.toMatch(/\bdocument\./);
    }
  });

  it('ฟาดพลาดมีแค่เสียงแหวกอากาศ ไม่มี hit event และไม่สร้างรอยเสียง', () => {
    const state = createWorldState();
    state.player.x = -12;
    state.player.z = 8;
    state.events = [];

    stepWorldFrame(state, [{ type: 'useSkill', slot: 2, aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 0.85, 60);

    const hits = state.events.filter((e) => e.type === 'hit');
    const whiffs = state.events.filter((e) => e.type === 'attackWhiff');
    expect(hits.length).toBe(0);
    expect(whiffs.length).toBe(1);
    expect(state.soundTrace).toBeNull();
  });

  it('กวาดปากซอยโดนศัตรูหลายตัวพร้อมกันตัวละครั้งเดียว (35 dmg) และสร้างรอยเสียง 60% (21 dmg)', () => {
    const state = createWorldState();
    const c1 = state.enemies.find((e) => e.id === 'market_courier_1')!;
    const c2 = state.enemies.find((e) => e.id === 'market_courier_2')!;
    state.player.x = 12;
    state.player.z = 6;
    c1.x = 13.8;
    c1.z = 6.3;
    c2.x = 14.0;
    c2.z = 5.4;
    state.events = [];

    stepWorldFrame(state, [{ type: 'useSkill', slot: 2, aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 0.85, 60);

    const hits = state.events.filter((e) => e.type === 'hit');
    expect(hits.length).toBe(2);
    expect(c1.hp).toBe(60 - 35);
    expect(c2.hp).toBe(60 - 35);
    expect(state.soundTrace).not.toBeNull();
    expect(state.soundTrace!.replayDamage).toBe(21); // 60% ของ 35
  });

  it('กด Q เล่นรอยเสียงซ้ำจากตำแหน่งเดิมแม้เดินหนีแล้ว, กด Q ซ้ำไม่เกิดผลสองรอบ, และรอยหมดอายุหลัง 3 วิ', () => {
    const state = createWorldState();
    const c1 = state.enemies.find((e) => e.id === 'market_courier_1')!;
    state.player.x = 12;
    state.player.z = 6;
    c1.x = 13.6;
    c1.z = 6.0;

    // 1. สร้างรอยเสียงด้วยกวาดปากซอย
    stepWorldFrame(state, [{ type: 'useSkill', slot: 2, aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 0.85, 60);
    expect(state.soundTrace).not.toBeNull();

    // 2. ผู้เล่นเดินหนีไปไกล แต่ล่อศัตรูอีกตัวมายืนในแนวรอยเดิม
    state.player.x = 6.5;
    state.player.z = 6.0;
    const c2 = state.enemies.find((e) => e.id === 'market_courier_2')!;
    c2.x = 13.4;
    c2.z = 6.0;
    const hpBefore = c2.hp;
    state.events = [];

    // กด Q สองครั้งติดกัน -> ต้องเกิดผลเพียงครั้งเดียวหลังเตือน 0.4 วิ!
    stepWorldFrame(state, [{ type: 'triggerTrace' }, { type: 'triggerTrace' }], 1 / 60);
    advanceSeconds(state, 0.55, 60);

    const fired = state.events.filter((e) => e.type === 'traceFired');
    expect(fired.length).toBe(1);
    expect(c2.hp).toBe(hpBefore - 21);
    expect(state.soundTrace).toBeNull(); // ไม่สร้างรอยเสียงใหม่ซ้อน

    // 3. ทดสอบรอยเสียงหมดอายุหลัง 3 วินาทีเมื่อไม่กด Q
    state.player.skill2Cd = 0;
    state.player.stamina = 100;
    state.player.x = 12;
    state.player.z = 6;
    c1.hp = 60;
    c1.aiPhase = 'chase';
    c1.x = 13.5;
    c1.z = 6.0;
    stepWorldFrame(state, [{ type: 'useSkill', slot: 2, aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 0.85, 60);
    expect(state.soundTrace).not.toBeNull();

    advanceSeconds(state, 3.2, 60);
    expect(state.soundTrace).toBeNull();
  });

  it('Dash ห้ามทะลุกำแพงรั้ว และ A* ผ่านประตูทางลัดได้เฉพาะหลังสับเบรกเกอร์', () => {
    const state = createWorldState();
    state.player.x = 2.6;
    state.player.z = -8.0; // หน้าประตูทางลัดที่ยังล็อกอยู่ (X = 3.4..4.4)

    stepWorldFrame(state, [{ type: 'dash', dirX: 1, dirZ: 0 }], 1 / 60);
    advanceSeconds(state, 0.35, 60);
    expect(state.player.x).toBeLessThan(3.4); // ชนประตูไม่ทะลุ!

    // A* ตอนยังไม่สับเบรกเกอร์ต้องอ้อมลงทางเข้าหลัก (Z ~ 2)
    const pathLocked = findPath(1.5, -8.0, 8.0, -8.0, state.player.radius, false);
    expect(pathLocked.some((pt) => pt.z > -2)).toBe(true);

    // หลังสับเบรกเกอร์ A* วิ่งตรงผ่านประตูทางลัดได้เลย!
    const pathUnlocked = findPath(1.5, -8.0, 8.0, -8.0, state.player.radius, true);
    expect(pathUnlocked.every((pt) => pt.z < -4)).toBe(true);
  });

  it('ตายแล้วฟื้นที่ลานวิทยุ เก็บของ/เลเวลไว้ครบ และบอสเริ่มใหม่เต็มเลือด', () => {
    const state = createWorldState();
    addItemToInventory(state, 'scrap_metal', 4);
    const boss = state.enemies.find((e) => e.id === 'boss_stationmaster')!;
    boss.hp = 180;
    boss.bossPhase = 2;

    // ทำให้ผู้เล่นโดนดาเมจถึงตาย
    state.player.x = 40;
    state.player.z = 0;
    state.player.hp = 10;
    state.telegraphs.push({
      id: 'fatal_tg',
      sourceEnemyId: boss.id,
      shape: 'circle',
      x: 40,
      z: 0,
      angle: 0,
      length: 0,
      width: 0,
      radius: 3,
      elapsed: 0.99,
      duration: 1.0,
      damage: 80
    });
    advanceSeconds(state, 0.05, 60);

    expect(state.player.hp).toBe(state.player.maxHp);
    expect(state.player.x).toBeLessThan(0); // ฟื้นที่ลานวิทยุ
    expect(getItemQty(state, 'scrap_metal')).toBe(4); // ของยังอยู่ครบ
    expect(boss.hp).toBe(boss.maxHp); // บอสเลือดเต็มใหม่
    expect(boss.bossPhase).toBe(1);
  });

  it('เส้นภารกิจหลักครบวงจร + เปลี่ยนชุด 3D + โหลดเซฟ + กันส่งภารกิจซ้ำรับรางวัลซ้ำ', () => {
    const state = createWorldState({ name: 'ต้นกล้า' });
    const bua = WORLD_NPCS.find((n) => n.id === 'npc_bua')!;
    const mek = WORLD_NPCS.find((n) => n.id === 'npc_mek')!;
    const brk = WORLD_NPCS.find((n) => n.id === 'market_breaker')!;
    const dummy = state.enemies.find((e) => e.id === 'enemy_dummy')!;

    // 1. คุยพี่บัว -> ได้เป้วิทยุสนาม & ภารกิจฝึก Q
    state.player.x = bua.x;
    state.player.z = bua.z;
    stepWorldFrame(state, [{ type: 'interact' }], 1 / 60);
    expect(state.questStage).toBe('practice_trace');
    expect(state.player.equipment.back).toBe('back_radio_pack');

    // 2. ฝึกรอยเสียง Q กับหุ่นซ้อม
    state.player.x = dummy.x - 1.4;
    state.player.z = dummy.z;
    stepWorldFrame(state, [{ type: 'useSkill', slot: 2, aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 0.85, 60);
    stepWorldFrame(state, [{ type: 'triggerTrace' }], 1 / 60);
    advanceSeconds(state, 0.55, 60);
    expect(state.questStage).toBe('market_breaker');

    // 3. สับเบรกเกอร์ + เก็บเศษโลหะ 5 ชิ้น -> เปลี่ยนเป็น upgrade_baton
    state.player.x = brk.x;
    state.player.z = brk.z;
    stepWorldFrame(state, [{ type: 'interact' }], 1 / 60);
    expect(state.flags.breakerFlipped).toBe(true);
    addItemToInventory(state, 'scrap_metal', 5);
    state.loot.push({ id: 'l1', itemId: 'top_welder_armor', qty: 1, x: state.player.x, z: state.player.z, age: 0 });
    stepWorldFrame(state, [{ type: 'interact' }], 1 / 60);
    expect(state.questStage).toBe('upgrade_baton');

    // สวมใส่เสื้อเกราะ 3D ใหม่ -> ค่าพลังเปลี่ยนจริง
    const hpBeforeArmor = getDerivedStats(state.player).maxHp;
    stepWorldFrame(state, [{ type: 'equipItem', itemId: 'top_welder_armor' }], 1 / 60);
    expect(state.player.equipment.top).toBe('top_welder_armor');
    expect(getDerivedStats(state.player).maxHp).toBeGreaterThan(hpBeforeArmor);

    // 4. เสริมกระบองกับลุงเมฆ
    state.player.x = mek.x;
    state.player.z = mek.z;
    stepWorldFrame(state, [{ type: 'upgradeBaton' }], 1 / 60);
    expect(state.flags.batonUpgraded).toBe(true);
    expect(state.player.equipment.weapon).toBe('weapon_baton_mek');
    expect(state.questStage).toBe('defeat_boss');

    // 5. ปราบบอส + เก็บเทป + ส่งให้พี่บัว
    const boss = state.enemies.find((e) => e.id === 'boss_stationmaster')!;
    boss.hp = 10;
    state.player.x = boss.x - 1.5;
    state.player.z = boss.z;
    state.player.skill2Cd = 0;
    state.player.stamina = 100;
    stepWorldFrame(state, [{ type: 'useSkill', slot: 2, aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 0.85, 60);
    expect(state.flags.bossDefeated).toBe(true);

    // เดินเก็บตลับเทปที่ดรอป
    state.player.x = boss.x;
    state.player.z = boss.z;
    stepWorldFrame(state, [{ type: 'interact' }], 1 / 60);
    expect(state.questStage).toBe('deliver_tape');

    // ส่งเทปให้พี่บัว -> จบภารกิจระยะ 1 และส่งซ้ำไม่ได้รางวัลซ้ำ!
    state.player.x = bua.x;
    state.player.z = bua.z;
    stepWorldFrame(state, [{ type: 'deliverTape' }], 1 / 60);
    expect(state.questStage).toBe('completed');
    const expAfterComplete = state.player.exp;
    const lvlAfterComplete = state.player.level;

    stepWorldFrame(state, [{ type: 'deliverTape' }], 1 / 60);
    expect(state.player.exp).toBe(expAfterComplete);
    expect(state.player.level).toBe(lvlAfterComplete);

    // 6. ทดสอบ Serialize -> Load Save
    const json = serializeWorldSave(state);
    const loaded = createWorldState();
    expect(applySerializedSave(loaded, json)).toBe(true);
    expect(loaded.player.name).toBe('ต้นกล้า');
    expect(loaded.player.equipment.top).toBe('top_welder_armor');
    expect(loaded.player.equipment.weapon).toBe('weapon_baton_mek');
    expect(loaded.questStage).toBe('completed');
    expect(loaded.flags.breakerFlipped).toBe(true);
  });

  it('เล่นที่ 30 FPS และ 60 FPS ในช่วงเวลา 6 วินาที เกิดจำนวนครั้งโจมตีและดาเมจเท่ากันเป๊ะ', () => {
    const runAtFps = (fps: number) => {
      const st = createWorldState();
      const dummy = st.enemies.find((e) => e.id === 'enemy_dummy')!;
      st.player.x = dummy.x - 1.2;
      st.player.z = dummy.z;
      const dt = 1 / fps;
      const frames = 6 * fps;
      let attacks = 0;
      let totalDmg = 0;

      for (let i = 0; i < frames; i++) {
        st.events = [];
        stepWorldFrame(st, [{ type: 'basicAttack', aimAngle: 0 }], dt);
        for (const ev of st.events) {
          if (ev.type === 'attackStart') attacks++;
          if (ev.type === 'hit') totalDmg += ev.damage;
        }
      }
      return { attacks, totalDmg };
    };

    const r30 = runAtFps(30);
    const r60 = runAtFps(60);
    expect(r30.attacks).toBeGreaterThan(8);
    expect(r30.attacks).toBe(r60.attacks);
    expect(r30.totalDmg).toBe(r60.totalDmg);
  });

  // ===== PHASE 2 TESTS: 4 อาวุธ × 16 สกิล + ท่าเรือน้ำขึ้นลง + Co-op 2–4 คน =====

  it('Phase 2 กระบองสกิล 3 (รับแล้วคืน) ป้องกัน+สวนกลับ+คืนกำลัง และสกิล 4 (ปิดวง) ดึงศัตรูเข้ากลาง', () => {
    const state = createWorldState();
    const c1 = state.enemies.find((e) => e.id === 'market_courier_1')!;
    state.player.x = 12;
    state.player.z = 6;
    c1.x = 13.6;
    c1.z = 6;
    state.player.stamina = 60;

    // กด [3] รับแล้วคืน (ใช้ 15 ST -> เหลือ 45) แล้วโดนโจมตีภายใน 0.6 วิ -> ต้องไม่เสียเลือด, คืน +30 ST, สวนดาเมจ!
    stepWorldFrame(state, [{ type: 'useSkill', slot: 3, aimAngle: 0 }], 1 / 60);
    const hpBefore = state.player.hp;
    const c1HpBefore = c1.hp;
    state.telegraphs.push({
      id: 'test_parry_hit',
      sourceEnemyId: c1.id,
      shape: 'circle',
      x: 12,
      z: 6,
      angle: 0,
      length: 0,
      width: 0,
      radius: 2,
      elapsed: 0.05,
      duration: 0.06,
      damage: 25
    });
    advanceSeconds(state, 0.1, 60);
    expect(state.player.hp).toBe(hpBefore);
    expect(state.player.stamina).toBeGreaterThanOrEqual(70);
    expect(c1.hp).toBeLessThan(c1HpBefore);

    // กด [4] ปิดวง -> ดึงศัตรูเข้ามาใกล้ศูนย์กลางและสร้างรอยเสียงวงกลม
    advanceSeconds(state, 0.7, 60);
    c1.hp = 60;
    c1.x = 14.8;
    c1.z = 6;
    const distBefore = Math.hypot(c1.x - state.player.x, c1.z - state.player.z);
    stepWorldFrame(state, [{ type: 'useSkill', slot: 4, aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 0.9, 60);
    const distAfter = Math.hypot(c1.x - state.player.x, c1.z - state.player.z);
    expect(distAfter).toBeLessThan(distBefore - 0.5);
    expect(state.soundTrace?.shape).toBe('circle');
  });

  it('Phase 2 เครื่องยิงหมุดแม่เหล็กหยุดที่กำแพง, เจาะแนวสร้างรอยเส้นตรง, ปักสายสะดุดและถอนหมุดได้จริง', () => {
    const state = createWorldState();
    stepWorldFrame(state, [{ type: 'equipItem', itemId: 'weapon_rail_spike' }], 1 / 60);
    expect(state.player.weaponKind).toBe('railgun');

    // ยิงใส่กำแพงรั้ว (X = 3.4) จาก X = 1.5 -> ศัตรูหลังกำแพง X = 7.0 ต้องไม่โดน!
    const c1 = state.enemies.find((e) => e.id === 'market_courier_1')!;
    state.player.x = 1.5;
    state.player.z = 6.2;
    c1.x = 7.0;
    c1.z = 6.2;
    stepWorldFrame(state, [{ type: 'useSkill', slot: 1, aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 0.5, 60);
    expect(c1.hp).toBe(60);

    // ยิงเจาะแนว [2] ในซอยโล่งโดน 2 ตัวพร้อมกัน + สร้างรอยเสียงเส้นตรง (rect)
    state.player.x = 10.0;
    state.player.z = 6.2;
    c1.x = 13.5;
    c1.z = 6.2;
    const c2 = state.enemies.find((e) => e.id === 'market_courier_2')!;
    c2.x = 16.5;
    c2.z = 6.2;
    stepWorldFrame(state, [{ type: 'useSkill', slot: 2, aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 1.15, 60);
    expect(c1.hp).toBeLessThan(60);
    expect(c2.hp).toBeLessThan(60);
    expect(state.soundTrace?.shape).toBe('rect');

    // สกิล 3 สายสะดุด + สกิล 4 ถอนหมุดทำดาเมจตามเส้นกลับ
    state.player.stamina = 100;
    stepWorldFrame(state, [{ type: 'useSkill', slot: 3, aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 0.6, 60);
    expect(state.tripwires.length).toBe(1);
    const c1BeforeRecall = c1.hp;
    c1.x = 12.2;
    c1.z = 6.2;
    stepWorldFrame(state, [{ type: 'useSkill', slot: 4, aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 0.65, 60);
    expect(state.tripwires.length).toBe(0);
    expect(c1.hp).toBeLessThan(c1BeforeRecall);
  });

  it('Phase 2 ท่าเรือศิลาเวหา: น้ำลงเดินทางไม้ต่ำเหนือได้ และเมื่อน้ำขึ้น A* เปลี่ยนเส้นทางข้ามสะพานกลางอัตโนมัติ', () => {
    const lowPath = findPath(60.0, -8.5, 73.0, -8.5, 0.48, true, false);
    // ช่วงน้ำลง เดินผ่านทางไม้ต่ำเหนือ (Z < -5) ได้ตรงๆ
    expect(lowPath.every((pt) => pt.z < -4.5)).toBe(true);

    const highPath = findPath(60.0, -8.5, 73.0, -8.5, 0.48, true, true);
    // ช่วงน้ำขึ้น ทางไม้ต่ำจมน้ำ ต้องอ้อมมาข้ามสะพานกลาง (|Z| < 3)
    expect(highPath.some((pt) => Math.abs(pt.z) < 2.8)).toBe(true);
  });

  it('Phase 2 Co-op 2 คน: กด Q ใช้รอยเสียงแชร์พร้อมกันเกิดผลครั้งเดียว + สายฮีลส้อมเสียง & สายโล่ได้รับรางวัลร่วมกัน', () => {
    const state = createWorldState({ name: 'แทงก์' });
    const healer = addPlayerToWorld(state, 'player_2', 'หมอคลื่น')!;

    // ให้ Player 1 ถือโล่ล้อเหล็ก, Player 2 ถือส้อมเสียงยาว
    stepWorldFrame(state, [
      { type: 'equipItem', actorId: 'player_1', itemId: 'weapon_wheel_shield' },
      { type: 'equipItem', actorId: 'player_2', itemId: 'weapon_tuning_fork' }
    ], 1 / 60);
    expect(state.player.weaponKind).toBe('shield');
    expect(healer.weaponKind).toBe('tuning_fork');

    // ตั้งตำแหน่งใกล้ศัตรูในตลาด
    const c1 = state.enemies.find((e) => e.id === 'market_courier_1')!;
    state.player.x = 12;
    state.player.z = 6;
    state.player.hp = 70;
    healer.x = 10.5;
    healer.z = 6;
    c1.x = 13.5;
    c1.z = 6;

    // 1. Player 2 กด [1] ปรับคลื่น ฮีลเพื่อน (ไม่ได้ตีศัตรูเลย!) -> Player 1 เลือดเพิ่ม และ Healer ได้แต้ม healing
    stepWorldFrame(state, [{ type: 'useSkill', actorId: 'player_2', slot: 1, aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 0.6, 60);
    expect(state.player.hp).toBeGreaterThan(70);
    expect(healer.contribution.healing).toBeGreaterThan(0);

    // 2. Player 1 กด [3] เรียกสายตา -> ศัตรูล็อกเป้ามาหาแทงก์ + ได้โล่ตัวเอง
    stepWorldFrame(state, [{ type: 'useSkill', actorId: 'player_1', slot: 3, aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 0.55, 60);
    expect(c1.tauntTargetId).toBe('player_1');
    expect(state.player.shieldHp).toBeGreaterThan(0);

    // 3. Player 1 สร้างรอยเสียงแชร์ด้วยสกิล [4] ป้อมเคลื่อนที่ แล้วทั้ง 2 คนกด Q พร้อมกัน -> เกิดผลเพียง 1 ครั้งเท่านั้น!
    state.player.stamina = 100;
    stepWorldFrame(state, [{ type: 'useSkill', actorId: 'player_1', slot: 4, aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 0.7, 60);
    expect(state.soundTraces.length).toBe(1);
    state.events = [];

    stepWorldFrame(state, [
      { type: 'triggerTrace', actorId: 'player_1' },
      { type: 'triggerTrace', actorId: 'player_2' }
    ], 1 / 60);
    advanceSeconds(state, 0.55, 60);
    const fired = state.events.filter((e) => e.type === 'traceFired');
    expect(fired.length).toBe(1);

    // 4. Player 1 ปิดฉากศัตรู -> Healer (Player 2) ต้องได้รับ EXP และเศษโลหะร่วมกัน!
    const healerExpBefore = healer.exp;
    c1.hp = 5;
    stepWorldFrame(state, [{ type: 'basicAttack', actorId: 'player_1', aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 0.5, 60);
    expect(c1.aiPhase).toBe('dead');
    expect(healer.exp).toBeGreaterThan(healerExpBefore);
    expect(getItemQty(state, 'scrap_metal', healer)).toBeGreaterThan(0);
  });

  it('Phase 2 Audit Regressions: บอสที่ปราบแล้วไม่คืนชีพเมื่อผู้เล่นตายภายหลัง, Host หลุดไม่ทิ้งเงา, และโล่ตั้งแนวกันเฉพาะด้านหน้า', () => {
    const state = createWorldState({ name: 'โฮสต์' });
    const p2 = addPlayerToWorld(state, 'player_2', 'ผู้ช่วย')!;

    // 1. ปราบบอสฟุตซอลแล้ว -> ตายทีหลังที่ท่าเรือ บอสฟุตซอลต้องยังคงตายอยู่!
    const boss = state.enemies.find((e) => e.id === 'boss_stationmaster')!;
    boss.hp = 5;
    state.player.x = boss.x - 1.5;
    state.player.z = boss.z;
    stepWorldFrame(state, [{ type: 'useSkill', slot: 2, aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 0.85, 60);
    expect(state.flags.bossDefeated).toBe(true);
    expect(boss.aiPhase).toBe('dead');

    state.player.x = 60;
    state.player.z = 0;
    state.player.hp = 5;
    state.telegraphs.push({
      id: 'pier_fatal',
      sourceEnemyId: 'pier_crane_boss',
      shape: 'circle',
      x: 60,
      z: 0,
      angle: 0,
      length: 0,
      width: 0,
      radius: 3,
      elapsed: 0.99,
      duration: 1.0,
      damage: 80
    });
    advanceSeconds(state, 0.05, 60);
    expect(boss.aiPhase).toBe('dead');
    expect(boss.hp).toBe(0);

    // 2. Host (player_1) หลุดจากห้อง -> ถูกลบออกจริง และ player_2 ขึ้นเป็น state.player แทน!
    removePlayerFromWorld(state, 'player_1');
    expect(state.players.length).toBe(1);
    expect(state.player.id).toBe(p2.id);

    // 3. โล่ตั้งแนวกันเฉพาะด้านหน้า (facingAngle = 0) และสะท้อนโดยไม่ติด isTraceReplay
    stepWorldFrame(state, [{ type: 'equipItem', actorId: p2.id, itemId: 'weapon_wheel_shield' }], 1 / 60);
    p2.x = 12;
    p2.z = 6;
    p2.facingAngle = 0; // หันไปทาง +X
    const c1 = state.enemies.find((e) => e.id === 'market_courier_1')!;
    c1.x = 14;
    c1.z = 6;
    stepWorldFrame(state, [{ type: 'useSkill', actorId: p2.id, slot: 2, aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 0.2, 60);
    expect(p2.guardTimer).toBeGreaterThan(0);

    // โดนตีจากด้านหน้า (+X) -> ลดดาเมจ 75% และสะท้อน isReflect === true, isTraceReplay === false!
    state.events = [];
    const hpBeforeFront = p2.hp;
    state.telegraphs.push({
      id: 'front_hit',
      sourceEnemyId: c1.id,
      shape: 'circle',
      x: 14,
      z: 6,
      angle: 0,
      length: 0,
      width: 0,
      radius: 3,
      elapsed: 0.05,
      duration: 0.06,
      damage: 40
    });
    advanceSeconds(state, 0.05, 60);
    expect(hpBeforeFront - p2.hp).toBeLessThanOrEqual(12);
    const reflectHit = state.events.find((e) => e.type === 'hit' && e.isReflect);
    expect(reflectHit).toBeDefined();
    expect(reflectHit && reflectHit.type === 'hit' ? reflectHit.isTraceReplay : true).toBe(false);
  });

  it('Phase 3 Audit Regressions: A* ข้าม 5 โซนถึงชานชาลาร้างได้จริง และห้าม AFK ในเขตปลอดภัยฟาร์มเศษโลหะข้ามแมพ', () => {
    // 1. เดินจากมุมตะวันตกเฉียงเหนือของลานวิทยุ (-19, -12) -> โซน 5 ชานชาลาร้าง (100, -10) ตอนเบรกเกอร์ล็อกและน้ำขึ้น
    const longPath = findPath(-19, -12, 100, -10, 0.48, false, true);
    expect(longPath.length).toBeGreaterThan(3);
    expect(longPath[longPath.length - 1].x).toBeGreaterThan(95);

    // 2. เพื่อนที่ยืน AFK ในเขตปลอดภัย (-10, 5) กดสกิลฮีลแล้วรอเพื่อนตีมอนในโซนไกล (> 24m) ต้องไม่ได้ EXP หรือเศษโลหะฟรี
    const state = createWorldState({ name: 'สายลุย' });
    const afk = addPlayerToWorld(state, 'player_2', 'ตัวสำรอง')!;
    stepWorldFrame(state, [{ type: 'equipItem', actorId: 'player_2', itemId: 'weapon_tuning_fork' }], 1 / 60);
    afk.x = -10;
    afk.z = 5;
    stepWorldFrame(state, [{ type: 'useSkill', actorId: 'player_2', slot: 1, aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 0.5, 60);
    expect(afk.contribution.healing).toBe(0);

    const guard = state.enemies.find((e) => e.zone === 'platform')!;
    guard.hp = 5;
    state.player.x = guard.x - 1.4;
    state.player.z = guard.z;
    stepWorldFrame(state, [{ type: 'basicAttack', actorId: 'player_1', aimAngle: 0 }], 1 / 60);
    advanceSeconds(state, 0.5, 60);
    expect(guard.aiPhase).toBe('dead');
    expect(afk.exp).toBe(0);
    expect(getItemQty(state, 'scrap_metal', afk)).toBe(0);
  });
});
