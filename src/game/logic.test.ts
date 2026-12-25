// ชุดทดสอบ Unit Test สำหรับ Pure Deterministic Logic ของ RAN Academy: Overdrive
// ครอบคลุม: PRNG, เดิน 8 ทิศ, Dash i-frame, คอมโบ 3 จังหวะ + Hitstop, การ์ดสด 4 ใบ,
// Overdrive Cut-in 0.7s, ศัตรู/วงเตือนแดง, บอส 2 เฟส, 3-Card Draft และแผนที่ 5 โหนด

import { describe, it, expect } from 'vitest';
import logicSrc from './logic.ts?raw';
import cardsSrc from './cards.ts?raw';
import {
  ARENA_MAX_X,
  ARENA_MAX_Y,
  ARENA_MIN_X,
  ARENA_MIN_Y,
  createEmptyInput,
  createInitialState,
  finishShop,
  getReachableNodeIds,
  pickDraftCard,
  playCardSlot,
  selectNextNode,
  startRun,
  stepGame,
  triggerOverdrive,
  upgradeDeckCard
} from './logic';
import { CARD_CATALOG, getCardPower } from './cards';
import type { EnemyState, GameState } from './types';

function createCombatState(seed = 1337): GameState {
  const state = createInitialState(seed);
  startRun(state);
  return state;
}

function makeDummyEnemy(overrides: Partial<EnemyState> = {}): EnemyState {
  return {
    id: 'test-enemy-1',
    kind: 'brawler',
    nameTh: 'นักเรียนสายหมัด',
    x: 700,
    y: 380,
    vx: 0,
    vy: 0,
    knockVx: 0,
    knockVy: 0,
    radius: 24,
    facing: -1,
    hp: 100,
    maxHp: 100,
    speed: 140,
    damage: 12,
    attackCooldown: 1.5,
    windupTimer: 0,
    windupDuration: 0.35,
    strikeAnimTimer: 0,
    strikeAnimDuration: 0.25,
    strikeKind: 'punch',
    dashTimer: 0,
    dashDirX: 0,
    dashDirY: 0,
    stunTimer: 0,
    burnTimer: 0,
    burnDps: 0,
    burnTickAccum: 0,
    hitFlashTimer: 0,
    animTime: 0,
    bossPhase: 1,
    bossPatternIndex: 0,
    telegraphId: null,
    ...overrides
  };
}

describe('RAN Academy: Overdrive — Pure Deterministic Engine', () => {
  it('ไม่มีการ import pixi.js / three หรือเรียก Math.random() ใน src/game/*', () => {
    expect(logicSrc).not.toMatch(/pixi\.js/i);
    expect(logicSrc).not.toMatch(/from\s+['"]three['"]/i);
    expect(logicSrc).not.toMatch(/Math\.random\s*\(/);
    expect(cardsSrc).not.toMatch(/Math\.random\s*\(/);
  });

  it('สร้างสถานะเริ่มต้นตามสเปก (HP 120, SP 3/6, Overdrive 0, เด็ค 10 ใบ, มือ 4 ใบ, แผนที่ 5 เทียร์)', () => {
    const s1 = createCombatState(999);
    const s2 = createCombatState(999);

    expect(s1.phase).toBe('combat');
    expect(s1.player.hp).toBe(120);
    expect(s1.player.maxHp).toBe(120);
    expect(s1.player.sp).toBe(3);
    expect(s1.player.maxSp).toBe(6);
    expect(s1.player.overdrive).toBe(0);

    // เด็คเริ่มต้น 10 ใบ = บนมือ 4 ใบ + กองจั่ว 6 ใบ
    expect(s1.deck.masterDeck).toHaveLength(10);
    expect(s1.deck.hand.filter(Boolean)).toHaveLength(4);
    expect(s1.deck.drawPile).toHaveLength(6);

    // Seed เดียวกันต้องสับไพ่เหมือนกันเป๊ะ (Deterministic Mulberry32)
    expect(s1.deck.hand.map((c) => c?.defId)).toEqual(s2.deck.hand.map((c) => c?.defId));

    // โหนดแผนที่โรงเรียนมีครบ 5 เทียร์ (7 โหนดรวมทางแยก)
    const tiers = new Set(s1.nodes.map((n) => n.tier));
    expect(tiers.size).toBe(5);
    expect(s1.enemies.length).toBeGreaterThan(0);
  });

  it('เคลื่อนที่ 8 ทิศคุมขอบสนาม และ Dash พุ่งระยะ ~155px พร้อม i-frame อมตะกันดาเมจ', () => {
    const state = createCombatState(42);
    state.enemies = [];
    state.player.x = 400;
    state.player.y = 360;

    // กดเดินขึ้นซ้ายนาน 0.25 วินาที
    const walkInput = createEmptyInput();
    walkInput.moveX = -1;
    walkInput.moveY = -1;
    for (let i = 0; i < 15; i++) {
      stepGame(state, walkInput, 1 / 60);
    }
    expect(state.player.x).toBeLessThan(360);
    expect(state.player.y).toBeLessThan(320);

    // กดเดินชิดขอบซ้ายบนนานมาก ต้องไม่หลุดขอบสนาม
    for (let i = 0; i < 180; i++) {
      stepGame(state, walkInput, 1 / 60);
    }
    expect(state.player.x).toBeGreaterThanOrEqual(ARENA_MIN_X);
    expect(state.player.y).toBeGreaterThanOrEqual(ARENA_MIN_Y);

    // ทดสอบ Dash ไปทางขวา ~155px และกันดาเมจขณะมี i-frame
    state.player.x = 400;
    state.player.y = 380;
    state.player.hp = 120;
    state.telegraphs.push({
      id: 'tg-iframe-test',
      enemyId: 'dummy',
      kind: 'circle',
      x: 470,
      y: 380,
      angle: 0,
      radius: 120,
      length: 0,
      width: 0,
      ringCurrentRadius: 0,
      ringMaxRadius: 0,
      ringThickness: 0,
      elapsed: 0.78,
      duration: 0.85,
      damage: 25,
      detonated: false,
      hitPlayer: false
    });

    const dashInput = createEmptyInput();
    dashInput.moveX = 1;
    dashInput.dashJustPressed = true;
    stepGame(state, dashInput, 1 / 60);
    expect(state.player.iframeTimer).toBeGreaterThan(0.18);
    expect(state.player.dashCooldown).toBeGreaterThan(0.7);

    const idle = createEmptyInput();
    for (let i = 0; i < 12; i++) {
      stepGame(state, idle, 1 / 60);
    }
    const dist = state.player.x - 400;
    expect(dist).toBeGreaterThan(130);
    expect(dist).toBeLessThan(185);
    // ระเบิดวงเตือนระหว่าง i-frame ต้องไม่เสียเลือด
    expect(state.player.hp).toBe(120);

    // ตรวจขอบล่างขวาด้วย
    state.player.x = ARENA_MAX_X + 200;
    state.player.y = ARENA_MAX_Y + 200;
    stepGame(state, idle, 1 / 60);
    expect(state.player.x).toBeLessThanOrEqual(ARENA_MAX_X);
    expect(state.player.y).toBeLessThanOrEqual(ARENA_MAX_Y);
  });

  it('คอมโบฟัน 3 จังหวะ (14 → 16 → 26 DMG) เพิ่ม SP +0.35, Overdrive +5% และเกิด Hitstop ในจังหวะ 3', () => {
    const state = createCombatState(77);
    state.player.x = 500;
    state.player.y = 380;
    state.player.sp = 1;
    state.player.overdrive = 0;

    const target = makeDummyEnemy({ x: 565, y: 380, hp: 200, maxHp: 200, speed: 0, attackCooldown: 99 });
    state.enemies = [target];

    const attackInput = createEmptyInput();
    attackInput.aimX = 620;
    attackInput.aimY = 380;

    // จังหวะ 1: 14 DMG
    attackInput.attackJustPressed = true;
    stepGame(state, attackInput, 1 / 60);
    expect(target.hp).toBe(200 - 14);
    expect(state.player.comboStep).toBe(1);
    expect(state.player.overdrive).toBe(5);
    expect(state.player.sp).toBeGreaterThan(1.34);

    // รอคูลดาวน์ฟันจังหวะ 1 หมด แล้วฟันจังหวะ 2: 16 DMG
    attackInput.attackJustPressed = false;
    for (let i = 0; i < 16; i++) stepGame(state, attackInput, 1 / 60);
    target.x = 565; // ดึงกลับเข้าจุดวัดระยะ
    attackInput.attackJustPressed = true;
    stepGame(state, attackInput, 1 / 60);
    expect(target.hp).toBe(200 - 14 - 16);
    expect(state.player.comboStep).toBe(2);
    expect(state.player.overdrive).toBe(10);

    // รอคูลดาวน์ฟันจังหวะ 2 หมด แล้วฟันจังหวะ 3 Finisher: 26 DMG + Hitstop + Knockback
    attackInput.attackJustPressed = false;
    for (let i = 0; i < 16; i++) stepGame(state, attackInput, 1 / 60);
    target.x = 565;
    attackInput.attackJustPressed = true;
    stepGame(state, attackInput, 1 / 60);
    expect(target.hp).toBe(200 - 14 - 16 - 26);
    expect(state.player.comboStep).toBe(3);
    expect(state.player.overdrive).toBe(15);
    expect(state.hitstopTimer).toBeGreaterThanOrEqual(0.045);
    expect(target.knockVx).toBeGreaterThan(80);
  });

  it('เล่นการ์ดสด 1-4 หัก SP ถูกต้อง, ปฏิเสธเมื่อ SP ไม่พอ, และจั่วใบใหม่หลัง 0.35 วิพร้อมสับกองทิ้ง', () => {
    const state = createCombatState(101);
    state.player.x = 500;
    state.player.y = 380;
    state.player.sp = 5;
    state.player.overdrive = 0;

    // วางการ์ดที่ต้องการทดสอบในมือโดยตรง
    state.deck.hand = [
      { uid: 'c1', defId: 'chain_volt', upgraded: false },
      { uid: 'c2', defId: 'iron_counter', upgraded: false },
      { uid: 'c3', defId: 'blaze_arc', upgraded: false },
      { uid: 'c4', defId: 'crimson_cyclone', upgraded: false }
    ];
    state.deck.drawPile = [];
    state.deck.discardPile = [{ uid: 'c5', defId: 'phantom_piercer', upgraded: false }];

    const e1 = makeDummyEnemy({ id: 'e1', x: 590, y: 380, hp: 100, speed: 0, attackCooldown: 99 });
    const e2 = makeDummyEnemy({ id: 'e2', x: 660, y: 390, hp: 100, speed: 0, attackCooldown: 99 });
    state.enemies = [e1, e2];

    // ใช้ Chain Volt (2 SP) → ชิ่งโดนทั้ง 2 ตัว (34 DMG + สตัน 0.5s) และได้ Overdrive +10%
    const okVolt = playCardSlot(state, 0);
    expect(okVolt).toBe(true);
    expect(state.player.sp).toBe(3);
    expect(state.player.overdrive).toBe(10);
    expect(e1.hp).toBe(100 - CARD_CATALOG.chain_volt.basePower);
    expect(e2.hp).toBe(100 - CARD_CATALOG.chain_volt.basePower);
    expect(e1.stunTimer).toBeGreaterThanOrEqual(0.45);
    expect(state.deck.hand[0]).toBeNull();

    // ใช้ Iron Counter (1 SP) → ได้เกราะ 28 Shield
    const okShield = playCardSlot(state, 1);
    expect(okShield).toBe(true);
    expect(state.player.shield).toBe(28);
    expect(state.player.sp).toBe(2);

    // ลด SP เหลือ 1 แล้วพยายามเล่น Blaze Arc (2 SP) → ต้องปฏิเสธและส่ง event cardDenied
    state.player.sp = 1;
    state.events = [];
    const denied = playCardSlot(state, 2);
    expect(denied).toBe(false);
    expect(state.events.some((ev) => ev.type === 'cardDenied' && ev.reason === 'no_sp')).toBe(true);

    // เดินเวลา 0.40 วิ → ช่อง 0 ต้องจั่วใบใหม่ขึ้นมาจากกองทิ้งที่สับอัตโนมัติ
    const idle = createEmptyInput();
    for (let i = 0; i < 25; i++) stepGame(state, idle, 1 / 60);
    expect(state.deck.hand[0]).not.toBeNull();
  });

  it('Blaze Arc ส่งคลื่นไฟสร้างดาเมจ + เผาไหม้ต่อเนื่อง และ Iron Counter ดูดซับพร้อมสะท้อนดาเมจ', () => {
    const state = createCombatState(202);
    state.player.x = 400;
    state.player.y = 380;
    state.player.aimAngle = 0;
    state.player.sp = 6;
    state.deck.hand[0] = { uid: 'b1', defId: 'blaze_arc', upgraded: false };
    state.deck.hand[1] = { uid: 's1', defId: 'iron_counter', upgraded: false };

    const enemy = makeDummyEnemy({ id: 'burn-target', x: 540, y: 380, hp: 150, maxHp: 150, speed: 0, attackCooldown: 99 });
    state.enemies = [enemy];

    expect(playCardSlot(state, 0)).toBe(true);
    expect(state.projectiles).toHaveLength(1);

    const idle = createEmptyInput();
    // เดินเวลา 0.4 วิให้คลื่นไฟพุ่งโดนศัตรู
    for (let i = 0; i < 24; i++) stepGame(state, idle, 1 / 60);
    const hpAfterHit = enemy.hp;
    expect(hpAfterHit).toBeLessThanOrEqual(150 - 38);
    expect(enemy.burnTimer).toBeGreaterThan(2);

    // เดินเวลาอีก 1.2 วิ → ดาเมจไฟเผาต้องลดเลือดเพิ่ม
    for (let i = 0; i < 72; i++) stepGame(state, idle, 1 / 60);
    expect(enemy.hp).toBeLessThan(hpAfterHit);

    // ทดสอบเกราะ Iron Counter กันดาเมจจากวงเตือนแดง
    expect(playCardSlot(state, 1)).toBe(true);
    state.player.hp = 120;
    state.telegraphs.push({
      id: 'tg-shield-test',
      enemyId: enemy.id,
      kind: 'circle',
      x: state.player.x,
      y: state.player.y,
      angle: 0,
      radius: 90,
      length: 0,
      width: 0,
      ringCurrentRadius: 0,
      ringMaxRadius: 0,
      ringThickness: 0,
      elapsed: 0.84,
      duration: 0.85,
      damage: 22,
      detonated: false,
      hitPlayer: false
    });
    const enemyHpBeforeReflect = enemy.hp;
    stepGame(state, idle, 0.02);
    expect(state.player.hp).toBe(120); // เกราะ 28 กันดาเมจ 22 ได้หมด
    expect(state.player.shield).toBe(6);
    expect(enemy.hp).toBeLessThan(enemyHpBeforeReflect); // สะท้อนดาเมจกลับ
  });

  it('Overdrive Ultimate บล็อกเมื่อเกจ < 100%, เมื่อเต็ม 100% หยุดเวลา Cut-in 0.7 วิ แล้วระเบิด 110 DMG + สตันทั้งลาน', () => {
    const state = createCombatState(303);
    const e1 = makeDummyEnemy({ id: 'o1', x: 300, y: 260, hp: 150, maxHp: 150, speed: 0, attackCooldown: 99 });
    const e2 = makeDummyEnemy({ id: 'o2', x: 1000, y: 500, hp: 90, maxHp: 90, speed: 0, attackCooldown: 99 });
    state.enemies = [e1, e2];

    state.player.overdrive = 99;
    expect(triggerOverdrive(state)).toBe(false);

    state.player.overdrive = 100;
    expect(triggerOverdrive(state)).toBe(true);
    expect(state.cutInTimer).toBeCloseTo(0.7, 2);
    expect(state.player.overdrive).toBe(0);
    expect(state.events.some((ev) => ev.type === 'cutInStart')).toBe(true);

    // ระหว่าง Cut-in ศัตรูยังไม่โดนดาเมจและเกมหยุดนิ่ง
    const idle = createEmptyInput();
    for (let i = 0; i < 20; i++) stepGame(state, idle, 1 / 60);
    expect(e1.hp).toBe(150);

    // เมื่อครบ 0.7 วิ ระเบิด 110 DMG ใส่ทุกตัว (e2 ตายทันที, e1 เหลือ 40 และติดสตัน 1.5s)
    for (let i = 0; i < 30; i++) stepGame(state, idle, 1 / 60);
    expect(state.cutInTimer).toBe(0);
    expect(state.enemies).toHaveLength(1);
    expect(state.enemies[0].id).toBe('o1');
    expect(state.enemies[0].hp).toBe(40);
    expect(state.enemies[0].stunTimer).toBeGreaterThan(1.0);
  });

  it('รุ่นพี่ Bruiser สร้างวงเตือนสีแดง 0.85 วิก่อนทุบพื้น 22 DMG และบอสเปลี่ยนเฟส 2 ที่ HP < 50% พร้อมคลื่นวงแหวน', () => {
    const state = createCombatState(404);
    state.player.x = 500;
    state.player.y = 380;
    state.player.hp = 120;

    // Bruiser อยู่ในระยะทุบพื้น
    const bruiser = makeDummyEnemy({
      id: 'br-1',
      kind: 'bruiser',
      nameTh: 'รุ่นพี่ไม้เบสบอล',
      x: 545,
      y: 380,
      hp: 105,
      maxHp: 105,
      speed: 105,
      damage: 22,
      attackCooldown: 0
    });
    state.enemies = [bruiser];

    const idle = createEmptyInput();
    stepGame(state, idle, 1 / 60);
    expect(state.telegraphs.some((t) => t.kind === 'circle' && t.enemyId === 'br-1')).toBe(true);

    // เดินเวลาเกิน 0.85 วิ โดยผู้เล่นยืนนิ่ง → ต้องโดน 22 DMG
    for (let i = 0; i < 55; i++) stepGame(state, idle, 1 / 60);
    expect(state.player.hp).toBe(120 - 22);

    // ทดสอบบอสเข้าสู่เฟส 2 เมื่อ HP < 50%
    const boss = makeDummyEnemy({
      id: 'boss-1',
      kind: 'boss',
      nameTh: 'พี่สิงห์เหล็ก',
      x: 720,
      y: 380,
      hp: 250,
      maxHp: 520,
      speed: 115,
      damage: 26,
      attackCooldown: 0,
      bossPhase: 1
    });
    state.enemies = [boss];
    state.telegraphs = [];
    state.events = [];

    stepGame(state, idle, 1 / 60);
    expect(boss.bossPhase).toBe(2);
    expect(state.events.some((ev) => ev.type === 'bossPhase2')).toBe(true);
    expect(state.telegraphs.some((t) => t.kind === 'ring')).toBe(true);
  });

  it('เคลียร์ห้อง → 3-Card Draft → เลือกแผนที่ 5 โหนด (ห้องพยาบาล / ร้านอัปเกรด +40%) → ชนะบอสขึ้น Victory', () => {
    const state = createCombatState(505);
    // เคลียร์เวฟสุดท้ายของโหนด 1
    state.currentWave = state.totalWaves;
    state.enemies = [];
    const idle = createEmptyInput();
    stepGame(state, idle, 1 / 60);

    expect(state.phase).toBe('draft');
    expect(state.draftOptions).toHaveLength(3);

    // เลือกการ์ดใบที่ 1 → เข้าเด็คหลัก (11 ใบ) แล้วเปิดหน้าแผนที่ 5 โหนด
    expect(pickDraftCard(state, 0)).toBe(true);
    expect(state.deck.masterDeck).toHaveLength(11);
    expect(state.phase).toBe('map');

    const nextIds = getReachableNodeIds(state);
    expect(nextIds).toContain('infirmary');
    expect(nextIds).toContain('cafeteria');

    // เข้าห้องพยาบาล → ฟื้น HP 50% และได้เลือกการ์ดอีก 1 ใบ
    state.player.hp = 40;
    expect(selectNextNode(state, 'infirmary')).toBe(true);
    expect(state.player.hp).toBe(100); // 40 + 60
    expect(state.phase).toBe('draft');
    expect(pickDraftCard(state, 1)).toBe(true);
    expect(state.phase).toBe('map');

    // ข้ามไปโหนดโถงทางเดินกลาง แล้วไปร้านสหกรณ์เพื่อทดสอบอัปเกรดการ์ด +40%
    expect(selectNextNode(state, 'main_hallway')).toBe(true);
    state.currentWave = state.totalWaves;
    state.enemies = [];
    stepGame(state, idle, 1 / 60);
    expect(pickDraftCard(state, 0)).toBe(true);

    expect(selectNextNode(state, 'coop_shop')).toBe(true);
    expect(state.phase).toBe('shop');

    const cardToUpgrade = state.deck.masterDeck[0];
    const baseDmg = getCardPower(cardToUpgrade);
    expect(upgradeDeckCard(state, cardToUpgrade.uid)).toBe(true);
    expect(cardToUpgrade.upgraded).toBe(true);
    expect(getCardPower(cardToUpgrade)).toBe(Math.round(baseDmg * 1.4));
    finishShop(state);
    expect(state.phase).toBe('map');

    // เข้าสู่โหนด 5 บอสดาดฟ้า แล้วปราบบอส → Victory
    expect(selectNextNode(state, 'rooftop_boss')).toBe(true);
    expect(state.enemies.some((e) => e.kind === 'boss')).toBe(true);
    state.currentWave = state.totalWaves;
    state.enemies = [];
    stepGame(state, idle, 1 / 60);
    expect(state.phase).toBe('victory');
  });

  it('ส่งสถานะแอนิเมชันต่อสู้ครบทุกท่า (คอมโบ 1-2-3, การ์ดสกิลหมุน/ร่าย และท่าฟาดของศัตรูหลังง้าง)', () => {
    const state = createCombatState(808);
    state.player.x = 500;
    state.player.y = 380;
    state.player.sp = 6;
    state.deck.hand = [
      { uid: 'a1', defId: 'crimson_cyclone', upgraded: false },
      { uid: 'a2', defId: 'chain_volt', upgraded: false },
      { uid: 'a3', defId: 'iron_counter', upgraded: false },
      { uid: 'a4', defId: 'phantom_piercer', upgraded: false }
    ];

    const bruiser = makeDummyEnemy({
      id: 'anim-br',
      kind: 'bruiser',
      x: 560,
      y: 380,
      hp: 200,
      maxHp: 200,
      attackCooldown: 0
    });
    state.enemies = [bruiser];

    // ฟันคอมโบ 1 → ต้องได้ actionAnimKind = 'slash1' และ attackAnimDuration >= 0.24
    const inp = createEmptyInput();
    inp.aimX = 620;
    inp.aimY = 380;
    inp.attackJustPressed = true;
    stepGame(state, inp, 1 / 60);
    expect(state.player.actionAnimKind).toBe('slash1');
    expect(state.player.attackAnimDuration).toBeGreaterThanOrEqual(0.24);
    expect(state.player.actionAnimTimer).toBeGreaterThan(0.2);

    // ใช้การ์ดพายุฟันกวาด → actionAnimKind = 'cyclone'
    expect(playCardSlot(state, 0)).toBe(true);
    expect(state.player.actionAnimKind).toBe('cyclone');
    expect(state.player.actionAnimTimer).toBeGreaterThan(0.25);

    // ใช้การ์ดฟ้าผ่าลูกโซ่ → actionAnimKind = 'cast'
    expect(playCardSlot(state, 1)).toBe(true);
    expect(state.player.actionAnimKind).toBe('cast');

    // รีเซ็ตสตันและระยะ Bruiser เพื่อทดสอบจังหวะง้าง 0.85 วิ → ฟาดลงพื้น ('slam')
    bruiser.stunTimer = 0;
    bruiser.knockVx = 0;
    bruiser.knockVy = 0;
    bruiser.x = 560;
    bruiser.y = 380;
    bruiser.attackCooldown = 0;
    state.hitstopTimer = 0;
    const idle = createEmptyInput();
    for (let i = 0; i < 55; i++) stepGame(state, idle, 1 / 60);
    expect(bruiser.strikeKind).toBe('slam');
    expect(bruiser.strikeAnimTimer).toBeGreaterThan(0);
  });
});
