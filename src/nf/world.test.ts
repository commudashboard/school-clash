// ชุดทดสอบ Unit Test แกนจำลอง "คืนคลื่นซ้อน" (Night Frequency — Phase 1)
// ทดสอบครบตามข้อ 10 ของสเปก: ฟาดพลาด, ตีหลายตัว, กด Q ซ้ำ, รอยหมดอายุ, ตาย/ฟื้น, โหลดเซฟ, ส่งภารกิจซ้ำ และ 30 vs 60 FPS

import { describe, expect, it } from 'vitest';
import { getDerivedStats } from './combat';
import { WORLD_NPCS } from './data/mapData';
import { findPath } from './nav';
import { addItemToInventory, getItemQty } from './progression';
import { applySerializedSave, serializeWorldSave } from './save';
import { createWorldState, stepWorldFrame } from './world';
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
});
