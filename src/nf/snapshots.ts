import type { EnemyState, PlayerState, WorldState } from './types';

export const PARTY_LIMIT = 8;
type Delta<T extends {id:string}> = Partial<T> & {id:string};

// WebSocket is ordered. A fresh room-wide baseline is sent on join and at least once per second.
// Retain encoded field values because the simulation mutates arrays and equipment in place.
export class EntityDiff<T extends {id:string}> {
  private old = new Map<string, Map<string,unknown>>();
  encode(rows:T[], full:boolean): Delta<T>[] {
    const next = new Map<string, Map<string,unknown>>();
    const changes = rows.map(row=>{
      const before = full ? undefined : this.old.get(row.id);
      const current = new Map<string,unknown>();
      const out:Record<string,unknown> = {id:row.id};
      for (const [key,value] of Object.entries(row)) {
        const token = typeof value === 'object' && value !== null ? JSON.stringify(value) : value;
        current.set(key,token);
        if (before && token !== before.get(key)) out[key] = value ?? null;
      }
      next.set(row.id,current);
      return before ? out as Delta<T> : row;
    });
    this.old = next;
    return changes;
  }
}

function merge<T extends {id:string}>(rows:Delta<T>[], previous:T[]):T[] {
  const prior = new Map(previous.map(row=>[row.id,row]));
  return rows.map(row=>({...prior.get(row.id),...row} as T));
}

export class RoomReader {
  private players: PlayerState[] = [];
  private enemies: EnemyState[] = [];
  decode(state:Partial<WorldState>, delta:boolean) {
    if (state.players) this.players = delta ? merge(state.players,this.players) : state.players;
    if (state.enemies) this.enemies = delta ? merge(state.enemies,this.enemies) : state.enemies;
    return {...state, players:this.players,enemies:this.enemies};
  }
}
