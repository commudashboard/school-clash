import { describe, expect, it } from 'vitest';
import { getWeaponKit } from './data/weapons';
import { createWorldState, FIXED_DT, stepWorldFrame } from './world';

const weapons = ['weapon_baton_base', 'weapon_wheel_shield', 'weapon_rail_spike', 'weapon_tuning_fork'];
const auto = {type: 'selectTarget', enemyId: 'enemy_dummy', autoAttack: true} as const;

function training(itemId = weapons[0], distance = 1.2) {
  const state = createWorldState();
  const dummy = state.enemies.find(e => e.id === auto.enemyId)!;
  state.enemies = [dummy];
  const p = state.player;
  p.x = dummy.x - distance;
  p.z = dummy.z;
  stepWorldFrame(state, [{type:'equipItem', itemId}], FIXED_DT);
  expect(p.equipment.weapon).toBe(itemId);
  const start = {x:p.x, z:p.z};
  function ticks(count: number) {
    for (let i=0; i<count; i++) stepWorldFrame(state, [], FIXED_DT);
  }
  return {state, p, start, dummy, ticks};
}

describe('stationary normal attacks and skill priority', () => {
  it.each(weapons)('stays planted through repeated combos with %s', itemId => {
    const {state, p, start} = training(itemId);
    p.path = [{x:0,z:0}];
    p.vx = 4;
    stepWorldFrame(state, [auto], FIXED_DT);
    for (let i=0; i<180; i++) {
      stepWorldFrame(state, [], FIXED_DT);
      expect([p.x, p.z, p.vx, p.vz]).toEqual([start.x, start.z, 0, 0]);
    }
    expect(p.path).toEqual([]);
    expect(state.events.filter(e=>e.type==='hit').length).toBeGreaterThanOrEqual(4);
    expect(state.events.some(e=>e.type==='hit' && e.heavy)).toBe(true);
  });

  it('walks into range, stops for combos and skills, then follows a retreating target', () => {
    const {state, p, start, dummy, ticks} = training(weapons[0], 6);
    stepWorldFrame(state,[auto],FIXED_DT);
    expect(p.x).toBeGreaterThan(start.x);
    expect(p.attack).toBeNull();
    ticks(65);
    expect(state.events.some(e=>e.type==='hit')).toBe(true);
    const stopped = {x:p.x,z:p.z,vx:0,vz:0,path:[]};
    expect(p.x).toBeLessThan(dummy.x - p.radius - dummy.radius);
    ticks(90);
    expect(p).toMatchObject(stopped);
    stepWorldFrame(state,[{type:'useSkill',slot:3}],FIXED_DT);
    expect(p.attack?.kind).toBe('skill');
    ticks(45);
    expect(p.attack?.kind).toBe('basic');
    expect(p).toMatchObject(stopped);
    dummy.z += 4;
    ticks(90);
    expect(p.z).toBeGreaterThan(stopped.z);
    expect(p.attack?.kind).toBe('basic');
  });

  it('closes the gap and damages a live market enemy with one target click', () => {
    const state = createWorldState();
    const enemy = state.enemies.find(e=>e.id==='market_courier_1')!;
    state.enemies = [enemy];
    const p = state.player;
    p.x = 6;
    p.z = enemy.z = 6.2;
    enemy.x = 11;
    const hp = enemy.hp;
    stepWorldFrame(state,[{...auto, enemyId:enemy.id}],FIXED_DT);
    for (let i=0; i<120 && enemy.hp===hp; i++) stepWorldFrame(state,[],FIXED_DT);
    expect(p.x).toBeGreaterThan(6);
    expect(enemy.hp).toBeLessThan(hp);
    expect(p).toMatchObject({vx:0, vz:0, path:[]});
  });

  it('replans around a fence even when within weapon reach through the wall', () => {
    const {state, p, dummy, ticks} = training(weapons[2]);
    p.x = 2;
    p.z = dummy.z = -4;
    dummy.x = 6;
    stepWorldFrame(state,[auto],FIXED_DT);
    expect(p.attack).toBeNull();
    expect(p.path.length).toBeGreaterThan(0);
    ticks(200);
    expect(state.events.some(e=>e.type==='hit')).toBe(true);
    expect(p.path).toEqual([]);
  });

  it('updates the destination while walking and stops if the target dies', () => {
    const {state, p, dummy, ticks} = training(weapons[0], 8);
    stepWorldFrame(state,[auto],FIXED_DT);
    dummy.z += 4;
    ticks(8);
    expect(p.z).toBeGreaterThan(dummy.z - 4);
    dummy.aiPhase = 'dead';
    ticks(1);
    expect(p).toMatchObject({autoAttackTarget:false, targetEnemyId:null, path:[], vx:0, vz:0});
  });

  it.each([
    {type:'moveAxis',x:-1,z:0},
    {type:'clickGround',x:-10,z:-5.5},
    {type:'selectTarget',enemyId:null},
  ] as const)('cancels the approach with $type', command => {
    const {state, p, ticks} = training(weapons[0], 6);
    stepWorldFrame(state,[auto],FIXED_DT);
    const x = p.x;
    stepWorldFrame(state,[command],FIXED_DT);
    ticks(100);
    expect(p.autoAttackTarget).toBe(false);
    expect(p.path).toEqual([]);
    expect(p.x).toBeLessThanOrEqual(x);
    expect(p.attack).toBeNull();
  });

  it.each(weapons)('all four slots can take priority over manual attacks with %s', itemId => {
    for (const slot of [1,2,3,4] as const) {
      const {state, p, start} = training(itemId);
      const spec = getWeaponKit(p.weaponKind).skills[slot - 1];
      stepWorldFrame(state,[{type:'basicAttack',aimAngle:0}],1/144);
      expect(p.attack?.kind).toBe('basic');
      expect(p).toMatchObject(start);
      stepWorldFrame(state,[{type:'useSkill',slot,aimAngle:0}],FIXED_DT);
      expect(p.attack).toMatchObject({kind:'skill',specId:spec.id});
      expect(p.stamina).toBe(p.maxStamina - spec.staminaCost);
      expect(p.comboStep).toBe(0);
    }
  });

  it.each([['windup',2], ['active',8], ['recovery',15]] as const)(
    'interrupts a basic in %s without duplicating damage and resumes auto-attack',
    (phase, frames) => {
      const {state, p, start, ticks} = training();
      stepWorldFrame(state,[auto],FIXED_DT);
      ticks(frames);
      expect(p.attack?.phase).toBe(phase);
      stepWorldFrame(state,[{type:'useSkill',slot:3}],FIXED_DT);
      expect(p.parryTimer).toBeGreaterThan(0);
      expect(p.skill3Cd).toBeGreaterThan(0);
      expect(p.attack?.kind).toBe('skill');
      ticks(32);
      expect(state.events.filter(e=>e.type==='hit')).toHaveLength(phase==='windup' ? 0 : 1);
      ticks(12);
      expect(p.attack?.kind).toBe('basic');
      expect(p).toMatchObject(start);
      ticks(130);
      expect(p.stamina).toBeGreaterThan(85);
    }
  );

  it('does not cancel for an unavailable skill or replace an ongoing skill', () => {
    const {state, p, start, ticks} = training();
    stepWorldFrame(state,[auto],FIXED_DT);
    const swing = p.attack;
    p.stamina = 0;
    stepWorldFrame(state,[{type:'useSkill',slot:2}],FIXED_DT);
    expect(p.attack).toBe(swing);
    p.stamina = 100;
    p.skill2Cd = 1;
    stepWorldFrame(state,[{type:'useSkill',slot:2}],FIXED_DT);
    expect(p.attack).toBe(swing);
    expect(p.stamina).toBe(100);
    stepWorldFrame(state,[{type:'useSkill',slot:1},{type:'useSkill',slot:4}],FIXED_DT);
    ticks(8);
    expect(p.skill4Cd).toBe(0);
    expect(p.x).toBeGreaterThan(start.x);
  });
});
