import type { WorldCommand, WorldState } from './types';
import { createPlayerState, createWorldState, stepWorldFrame, FIXED_DT } from './world';

export const teamNames = ['ฟ้า', 'ส้ม'] as const;
export const teamColors = [0x43e3ff, 0xff913f] as const;
export const switchPoint = { x: 41, z: -5 };
export const escortRadius = 3;
export const roundSeconds = 45;
export type Team = 0 | 1;
export interface Run { distance: number; seconds: number }
export interface Rider {
  id: string; name: string; team: Team; points: number; pulse: number;
}
export interface Relay {
  riders: Rider[];
  attacking: Team;
  runs: Run[];
  timer: number;
  countdown: number;
  distance: number;
  detour: boolean;
  switchLock: number;
  moving: boolean;
}
export interface RelayResult {
  riders: Rider[];
  runs: Run[];
  winner: Team | null;
}

export function cartPosition(distance: number, detour: boolean) {
  // Both tracks reach the same endpoint. The south track takes a slower curve.
  const t = Math.min(1, Math.max(0, (distance - 32) / 58));
  return { x: 33 + distance * 0.16, z: detour ? 4 * Math.sin(t * Math.PI) : 0 };
}

export function decideWinner(a: Run, b: Run): Team | null {
  if (a.distance !== b.distance) return a.distance > b.distance ? 0 : 1;
  if (a.distance < 100 || a.seconds === b.seconds) return null;
  return a.seconds < b.seconds ? 0 : 1;
}

function resetRound(room: WorldState, match: Relay): WorldState {
  const arena = createWorldState();
  arena.time = room.time;
  arena.enemies = [];
  arena.flags.introDone = true;
  arena.players = room.players.map((pl, index) => {
    const rider = match.riders[index];
    rider.pulse = 0;
    const p = createPlayerState(pl.id, pl.name, pl.appearance);
    p.equipment.top = 'top_workshop_shirt';
    p.x = rider.team === match.attacking ? 33 : 42;
    p.z = index < 2 ? -1 : 1;
    p.facingAngle = rider.team === match.attacking ? 0 : Math.PI;
    return p;
  });
  arena.player = arena.players[0];
  arena.relay = match;
  return arena;
}

export function startRelay(room: WorldState): WorldState {
  const riders = room.players.map((p, i): Rider => ({
    id: p.id, name: p.name, team: i % 2 === 0 ? 0 : 1, points: 0, pulse: 0
  }));
  return resetRound(room, {
    riders, attacking: 0, runs: [], timer: roundSeconds, countdown: 4,
    distance: 0, detour: false, switchLock: 0, moving: false
  });
}

export function stepRelay(arena: WorldState, commands: WorldCommand[]): RelayResult | null {
  const m = arena.relay!;
  const dt = FIXED_DT;
  if (m.countdown > 0) {
    m.countdown = Math.max(0, m.countdown - dt);
    return null;
  }
  const accepted: WorldCommand[] = [];
  m.switchLock = Math.max(0, m.switchLock - dt);
  for (const r of m.riders) r.pulse = Math.max(0, r.pulse - dt);

  // ประมวลผลท่าผลัก (basicAttack) และสับราง (interact) ก่อนรับคำสั่งเดินในทิคเดียวกัน
  for (const cmd of commands) {
    if (!('actorId' in cmd)) continue;
    const p = arena.players.find(pl => pl.id === cmd.actorId);
    const r = m.riders.find(row => row.id === cmd.actorId);
    if (!p || !r || p.staggerTimer > 0) continue;
    if (cmd.type === 'interact' && !m.switchLock && m.distance < 32 &&
        Math.hypot(p.x - switchPoint.x, p.z - switchPoint.z) <= 2 &&
        m.detour === (r.team === m.attacking)) {
      m.detour = !m.detour;
      m.switchLock = 2;
      arena.events.push({ type: 'relaySwitch', ...switchPoint, detour: m.detour });
    } else if (cmd.type === 'basicAttack' && !r.pulse && !p.dashTimer) {
      r.pulse = 4;
      arena.events.push({ type: 'relayPulse', actorId: p.id, x: p.x, z: p.z, radius: 3.5 });
      for (const rival of m.riders) {
        if (rival.team === r.team) continue;
        const target = arena.players.find(pl => pl.id === rival.id)!;
        const dx = target.x - p.x, dz = target.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d > 3.5 || target.dashIframeTimer > 0) continue;
        target.x += d ? 3.8 * dx / d : 3.8;
        target.z += d ? 3.8 * dz / d : 0;
        target.staggerTimer = 0.6;
        target.hurtFlashTimer = 0.25;
        target.dashTimer = 0;
        target.dashIframeTimer = 0;
        target.path = [];
        r.points += 5;
      }
    }
  }

  for (const cmd of commands) {
    if (!('actorId' in cmd)) continue;
    const p = arena.players.find(pl => pl.id === cmd.actorId);
    if (!p || p.staggerTimer > 0) continue;
    if (cmd.type === 'moveAxis' || cmd.type === 'dash') {
      accepted.push(cmd);
    } else if (cmd.type === 'clickGround') {
      // จำกัดจุดคลิกให้อยู่ในกรอบสนามศึกวิทยุตรงๆ ไม่วิ่ง A* ออกนอกขอบสนาม
      const cx = Math.max(31.5, Math.min(50.5, cmd.x));
      const cz = Math.max(-9, Math.min(9, cmd.z));
      p.autoAttackTarget = false;
      p.path = [{ x: cx, z: cz }];
    }
  }
  stepWorldFrame(arena, accepted, dt);
  const cart = cartPosition(m.distance, m.detour);
  const around: Rider[] = [];
  for (const [i, p] of arena.players.entries()) {
    const cx = Math.max(31.5, Math.min(50.5, p.x));
    const cz = Math.max(-9, Math.min(9, p.z));
    if (cx !== p.x || cz !== p.z) {
      p.x = cx;
      p.z = cz;
      p.vx = 0;
      p.vz = 0;
      p.path = [];
    }
    if (!p.staggerTimer && Math.hypot(p.x - cart.x, p.z - cart.z) <= escortRadius) {
      around.push(m.riders[i]);
    }
  }
  const escort = around.filter(r => r.team === m.attacking);
  const blocking = around.length - escort.length;
  m.moving = escort.length > blocking;
  if (m.moving) {
    const slow = m.detour && m.distance >= 32 && m.distance < 90;
    m.distance = Math.min(100, m.distance + dt * (slow ? 2.6 : 4.5));
  }
  for (const r of around) {
    if (r.team === m.attacking || escort.length) r.points += dt * 2;
  }
  m.timer -= dt;
  if (m.distance < 100 && m.timer > 0.00001) return null;

  m.runs.push({distance: Math.round(m.distance * 100) / 100, seconds: Math.round((roundSeconds - m.timer) * 100) / 100});
  if (m.attacking === 0) {
    Object.assign(arena, resetRound(arena, {
      ...m, attacking: 1, countdown: 4, timer: roundSeconds, distance: 0,
      detour: false, moving: false, switchLock: 0
    }));
    return null;
  }
  return { riders: m.riders, runs: m.runs, winner: decideWinner(m.runs[0], m.runs[1]) };
}
