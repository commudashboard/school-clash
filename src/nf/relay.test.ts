import { describe, it, expect } from 'vitest';
import { addPlayerToWorld, createWorldState } from './world';
import { decideWinner, startRelay, stepRelay, switchPoint } from './relay';

function pair() {
  const room = createWorldState();
  addPlayerToWorld(room,'p2','ฝน');
  const arena = startRelay(room);
  arena.relay!.countdown = 0;
  return {room, arena};
}

describe('ส่งสัญญาณกลับบ้าน', () => {
  it('uses a 2v2 majority, respects team immunity and drops commands during countdown', () => {
    const {room} = pair();
    addPlayerToWorld(room, 'p3', 'ต้น');
    addPlayerToWorld(room, 'p4', 'น้อย');
    const arena = startRelay(room);
    const m = arena.relay!;
    const pulse = { type: 'basicAttack', actorId: arena.player.id } as const;
    stepRelay(arena, [pulse]);
    expect(m.riders[0].pulse).toBe(0);
    m.countdown = 0;
    arena.players[1].x = 34;
    stepRelay(arena, []);
    expect(m.moving).toBe(true);
    arena.players[3].x = 34;
    stepRelay(arena, []);
    expect(m.moving).toBe(false);
    stepRelay(arena, [pulse]);
    expect(arena.players[2].staggerTimer).toBe(0);
    expect(arena.players[3].staggerTimer).toBeGreaterThan(0);
    expect(m.moving).toBe(true);
  });
  it('swaps roles and ends after both runs, keeping the original party untouched', () => {
    const {room, arena} = pair();
    const before = structuredClone(room);
    let result;
    for (let i=0; i<6100 && !result; i++) {
      const match = arena.relay!;
      if (match.attacking === 0) {
        arena.player.x = 33 + match.distance * 0.16;
        arena.players[1].z = 8;
      }
      result = stepRelay(arena, []);
    }
    expect(result?.runs[0].distance).toBe(100);
    expect(result?.runs[1].distance).toBeLessThan(100);
    expect(result?.winner).toBe(0);
    expect(result?.riders[0].points).toBeGreaterThan(30);
    expect(room).toEqual(before);
  });
  it('checks switch proximity, team, lock and branch deadline', () => {
    const {arena} = pair();
    const m = arena.relay!;
    const press = () => stepRelay(arena,[{type:'interact', actorId:'p2'}]);
    press();
    expect(m.detour).toBe(false);
    Object.assign(arena.players[1], switchPoint);
    press();
    expect(m.detour).toBe(true);
    Object.assign(arena.player,switchPoint);
    const reset = () => stepRelay(arena,[{type:'interact',actorId:arena.player.id}]);
    reset();
    expect(m.detour).toBe(true);
    m.switchLock=0;
    reset();
    expect(m.detour).toBe(false);
    m.distance=32;
    m.switchLock=0;
    press();
    expect(m.detour).toBe(false);
  });
  it('blocks an evenly contested cart and enforces pulse cooldown and loadouts', () => {
    const {arena} = pair();
    arena.players[1].x=34;
    stepRelay(arena, []);
    expect(arena.relay!.moving).toBe(false);
    const actorId = arena.player.id;
    const pulse = () => stepRelay(arena,[{ type:'basicAttack', actorId },{type:'equipItem', actorId, itemId:'weapon_rail_spike'}]);
    pulse();
    expect(arena.relay!.moving).toBe(true);
    pulse();
    expect(arena.relay!.riders[0].points).toBeLessThan(6);
    expect(arena.player.weaponKind).toBe('baton');
  });
  it('breaks finish ties only by time', () => {
    expect(decideWinner({distance:100,seconds:32},{distance:100,seconds:30})).toBe(1);
    expect(decideWinner({distance:22,seconds:45},{distance:22,seconds:45})).toBeNull();
  });
  it('clamps out-of-bounds clickGround inside the arena and cancels rival dash on pulse', () => {
    const { arena } = pair();
    stepRelay(arena, [{ type: 'clickGround', actorId: arena.player.id, x: 95, z: -20 }]);
    expect(arena.player.path.length).toBe(1);
    expect(arena.player.path[0].x).toBeLessThanOrEqual(50.5);
    expect(arena.player.path[0].z).toBeGreaterThanOrEqual(-9);

    arena.players[1].x = arena.player.x + 2.0;
    arena.players[1].z = arena.player.z;
    arena.players[1].dashTimer = 0.2;
    arena.players[1].dashIframeTimer = 0;
    arena.events.length = 0;
    stepRelay(arena, [{ type: 'basicAttack', actorId: arena.player.id }]);
    expect(arena.players[1].staggerTimer).toBeGreaterThan(0);
    expect(arena.players[1].dashTimer).toBe(0);
    expect(arena.events.some((ev) => ev.type === 'relayPulse' && ev.actorId === arena.player.id)).toBe(true);

    Object.assign(arena.players[1], switchPoint);
    arena.players[1].staggerTimer = 0;
    arena.events.length = 0;
    stepRelay(arena, [{ type: 'interact', actorId: 'p2' }]);
    expect(arena.events.some((ev) => ev.type === 'relaySwitch' && ev.detour === true)).toBe(true);
  });
});
