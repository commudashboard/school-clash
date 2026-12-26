import { describe, expect, it } from 'vitest';
import { strikePose } from '../nf-render/strikePose';
import { getDerivedStats } from './combat';
import { getZoneAt } from './data/mapData';
import { addItemToInventory, awardExp, develop, getItemQty, handleEnemyDefeated } from './progression';
import { applySerializedSave, serializeWorldSave } from './save';
import { EntityDiff, RoomReader } from './snapshots';
import { expFor, loadTraining, skillCooldown } from './training';
import { addPlayerToWorld, applyCommand, createWorldState, FIXED_DT, stepWorldFrame } from './world';

describe('battle rhythm and progress',()=>{
  it.each(['baton','railgun','shield','tuning_fork'] as const)('returns %s to neutral at the end of every combo step',kind=>{
    for (const step of [1,2,3]) {
      for (const t of [0,1]) {
        for (const v of Object.values(strikePose(kind,step,t))) expect(v).toBeCloseTo(0);
      }
      expect(Math.abs(strikePose(kind,step,.35).yaw)).toBeGreaterThan(.1);
    }
  });

  it('buffers a single J press late in recovery and cancels it on a skill',()=>{
    for (const cancel of [true,false]) {
      const state = createWorldState();
      const p = state.player;
      applyCommand(state,{type:'basicAttack'});
      for(let i=0;i<16;i++) stepWorldFrame(state,[],FIXED_DT);
      expect(p.attack?.phase).toBe('recovery');
      stepWorldFrame(state,[{type:'basicAttack'}],FIXED_DT);
      expect(p.bufferedStrike).toBeDefined();
      if(cancel) applyCommand(state,{type:'useSkill',slot:3});
      for(let i=0;i<8;i++) stepWorldFrame(state,[],FIXED_DT);
      expect(p.bufferedStrike).toBeUndefined();
      expect(p.comboStep).toBe(cancel?0:2);
    }
  });

  it('requires prerequisites, keeps branches exclusive and trains weapon families independently',()=>{
    const state = createWorldState();
    const p = state.player;
    const base = getDerivedStats(p);
    expect(develop(state,0,p)).toBe(false);
    awardExp(state,1500);
    p.training.paths.baton.kills = 10;
    expect(develop(state,1,p)).toBe(false);
    expect(develop(state,0,p)).toBe(true);
    expect(develop(state,1,p)).toBe(true);
    expect(develop(state,2,p)).toBe(false);
    expect(develop(state,3,p)).toBe(true);
    expect(skillCooldown(p,5)).toBe(4.5);
    expect(getDerivedStats(p).atkBonus).toBe(base.atkBonus+6);
    applyCommand(state,{type:'equipItem',itemId:'weapon_wheel_shield'});
    expect(skillCooldown(p,5)).toBe(5);
    expect(develop(state,0,p)).toBe(false);
    applyCommand(state,{type:'equipItem',itemId:'weapon_baton_base'});
    develop(state,'reset',p);
    develop(state,0,p);
    develop(state,2,p);
    expect(getDerivedStats(p).defense).toBe(base.defense+3);
    const restored = createWorldState();
    expect(applySerializedSave(restored,serializeWorldSave(state))).toBe(true);
    expect(restored.player.training).toEqual(p.training);
    expect(restored.player.level).toBe(6);
  });

  it('migrates legacy saves, validates training and caps progress at Lv.100',()=>{
    const s = createWorldState();
    expect(applySerializedSave(s,JSON.stringify({version:1,name:'old',level:5,expToNext:9999}))).toBe(true);
    expect(s.player.expToNext).toBe(expFor(5));
    expect(s.player.training).toEqual(loadTraining());
    awardExp(s,1e7);
    expect(s.player.level).toBe(100);
    expect(s.player.exp).toBe(0);
    const invalid = loadTraining();
    invalid.paths.railgun.mask=15;
    invalid.armor=80;
    expect(loadTraining(invalid).paths.railgun.mask).toBe(0);
    expect(loadTraining(invalid).armor).toBe(15);
  });

  it('awards nearby teammates a core and mastery, checks both costs, saves +15',()=>{
    const state=createWorldState();
    const p=state.player;
    const other=addPlayerToWorld(state,'ally','เพื่อน')!;
    const enemy=state.enemies.find(e=>e.archetype==='signal_guard')!;
    p.x=other.x=enemy.x-1;
    p.z=other.z=enemy.z;
    handleEnemyDefeated(state,enemy);
    for (const pl of [p,other]) {
      expect(pl.training.paths.baton.kills).toBe(1);
      expect(getItemQty(state,'signal_core',pl)).toBe(1);
    }
    expect(develop(state,'weapon',p)).toBe(false);
    expect(getItemQty(state,'signal_core')).toBe(1);
    addItemToInventory(state,'scrap_metal',200);
    addItemToInventory(state,'signal_core',40);
    const stats=getDerivedStats(p);
    for(let i=0;i<15;i++) expect(develop(state,'weapon',p)).toBe(true);
    expect(getItemQty(state,'scrap_metal')).toBe(65);
    expect(getItemQty(state,'signal_core')).toBe(11);
    expect(develop(state,'weapon',p)).toBe(false);
    expect(develop(state,'armor',p)).toBe(true);
    expect(getDerivedStats(p).atkBonus).toBe(stats.atkBonus+15);
    expect(getDerivedStats(p).defense).toBe(stats.defense+1);
    const restored=createWorldState();
    applySerializedSave(restored,serializeWorldSave(state));
    expect(restored.player.training).toEqual(p.training);
  });

  it('walks to the platform and resolves a telegraphed guard attack',()=>{
    const s=createWorldState();
    const guard=s.enemies.find(e=>e.id==='platform_guard_w')!;
    s.enemies=[guard];
    const p=s.player;
    p.x=75;
    p.z=1;
    applyCommand(s,{type:'clickGround',x:85,z:1});
    const hp=p.hp;
    let warned=false;
    for(let i=0;i<240;i++) {
      stepWorldFrame(s,[],FIXED_DT);
      if(s.telegraphs.some(t=>t.sourceEnemyId===guard.id)) warned=true;
      if(p.hp<hp) break;
    }
    expect(getZoneAt(p.x)).toBe('platform');
    expect(warned).toBe(true);
    expect(p.hp).toBeLessThan(hp);
  });

  it('reconstructs nested mutations, joins, exits and baseline resets over the wire',()=>{
    const s=createWorldState();
    const diff=new EntityDiff<typeof s.player>();
    const reader=new RoomReader();
    function check(full:boolean) {
      const frame=JSON.parse(JSON.stringify({players:diff.encode(s.players,full)}));
      const actual=reader.decode(frame,!full);
      expect(actual.players).toEqual(JSON.parse(JSON.stringify(s.players)));
    }
    check(true);
    s.player.training.armor=4;
    s.player.inventory[0].qty=5;
    addPlayerToWorld(s,'p2','แจน');
    check(false);
    s.players.shift();
    check(false);
    check(true);
  });
});
