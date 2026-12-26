import type { PlayerState, WeaponKind } from './types';

export const LEVEL_CAP = 100;
export const FORGE_CAP = 15;
export const CLASSES = {
  baton: 'นักสู้ประชิด', railgun: 'พลยิงหมุด', shield: 'ผู้พิทักษ์', tuning_fork: 'นักประสานเสียง'
} satisfies Record<WeaponKind, string>;

export const NODES = [
  {name:'ฝึกพื้นฐาน', level:2, kills:2, text:'โจมตี +2'},
  {name:'บุกทะลวง', level:4, kills:5, text:'โจมตี +4'},
  {name:'ตั้งรับ', level:4, kills:5, text:'ป้องกัน +3'},
  {name:'ชำนาญจังหวะ', level:6, kills:10, text:'ลดคูลดาวน์สกิล 10%'}
] as const;
export type Choice = 'weapon' | 'armor' | 'reset' | 0 | 1 | 2 | 3;
export interface Training {
  paths: Record<WeaponKind,{kills:number; mask:number; forge:number}>;
  armor: number;
}

function bounded(value: unknown, max: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0,Math.min(max,Math.floor(value))) : 0;
}

export function loadTraining(raw?: Training, level = 1): Training {
  const branch = (kind:WeaponKind) => {
    const rec = raw?.paths?.[kind];
    const kills = bounded(rec?.kills,999999);
    let mask = 0;
    NODES.forEach((node,i)=>{
      if (((rec?.mask ?? 0) & (1<<i)) && level>=node.level && kills>=node.kills && canLearn(mask,i)) mask |= 1<<i;
    });
    return {kills,mask,forge:bounded(rec?.forge,FORGE_CAP)};
  };
  return {paths:{baton:branch('baton'),railgun:branch('railgun'),shield:branch('shield'),tuning_fork:branch('tuning_fork')},armor:bounded(raw?.armor,FORGE_CAP)};
}

export function canLearn(mask:number, i:number): boolean {
  if (i===0) return mask===0;
  if (i===1 || i===2) return mask===1;
  return i===3 && (mask===3 || mask===5);
}

export function skillCooldown(p:PlayerState, seconds:number) {
  return (p.training.paths[p.weaponKind].mask & 8) ? Math.round(seconds*9)/10 : seconds;
}

export function forgeCost(rank:number) {
  return {scrap: 2 + rank, cores: 1 + Math.floor(rank / 5)};
}

export function expFor(level:number) {
  return [0,110,175,260,360][level] ?? (460 + (level-5)*45);
}
