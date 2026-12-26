import type { PlayerState, WeaponKind } from './types';

export const LEVEL_CAP = 100;
export const FORGE_CAP = 15;
export const JOB_TIER2_LEVEL = 20;
export const JOB_TIER2_KILLS = 15;
export const JOB_TIER3_LEVEL = 50;
export const JOB_TIER3_KILLS = 50;

export const CLASSES = {
  baton: 'นักสู้ประชิด',
  railgun: 'พลยิงหมุด',
  shield: 'ผู้พิทักษ์',
  tuning_fork: 'นักประสานเสียง'
} satisfies Record<WeaponKind, string>;

export type JobBranch = 'a' | 'b' | null;

export interface JobProgress {
  tier: 1 | 2 | 3;
  branch: JobBranch;
}

export interface JobBonus {
  atk: number;
  def: number;
  maxHp: number;
  maxStamina: number;
  skillPower: number;
  critRate: number;
  critMult: number;
  accuracy: number;
  evasion: number;
  cdMult: number;
  healBonus: number;
  reflectBonus: number;
}

export interface JobPromotionSpec {
  tier2A: { nameTh: string; descTh: string; bonus: Partial<JobBonus> };
  tier2B: { nameTh: string; descTh: string; bonus: Partial<JobBonus> };
  tier3: { nameTh: string; descTh: string; bonus: Partial<JobBonus> };
}

export const JOB_PROMOTIONS: Record<WeaponKind, JobPromotionSpec> = {
  baton: {
    tier2A: { nameTh: 'จอมหมัดคลื่นซ้อน', descTh: 'สายคริประชิด · โจมตี +8 · คริ +12%', bonus: { atk: 8, critRate: 0.12 } },
    tier2B: { nameTh: 'นักสกัดแนวหน้า', descTh: 'สายทนทาน · ป้องกัน +10 · HP +80 · หลบหลีก +6', bonus: { def: 10, maxHp: 80, evasion: 6 } },
    tier3: { nameTh: 'ปรมาจารย์กระบองคลื่น', descTh: 'ขั้น 3 · โจมตี +14 · แรงคริ +25% · HP +120', bonus: { atk: 14, critMult: 0.25, maxHp: 120 } }
  },
  railgun: {
    tier2A: { nameTh: 'มือสไนเปอร์รางเหล็ก', descTh: 'สายเจาะเกราะ · โจมตี +10 · แรงคริ +15% · แม่นยำ +12', bonus: { atk: 10, critMult: 0.15, accuracy: 12 } },
    tier2B: { nameTh: 'วิศวกรกับดักคลื่น', descTh: 'สายคุมพื้นที่ · พลังสกิล +14 · ลด CD 10%', bonus: { skillPower: 14, cdMult: 0.9 } },
    tier3: { nameTh: 'จอมปืนแม่เหล็ก 22.17', descTh: 'ขั้น 3 · โจมตี +15 · คริ +10% · แม่นยำ +15', bonus: { atk: 15, critRate: 0.1, accuracy: 15 } }
  },
  shield: {
    tier2A: { nameTh: 'ป้อมเหล็กไร้พ่าย', descTh: 'สายแทงก์เต็มตัว · ป้องกัน +15 · HP +120', bonus: { def: 15, maxHp: 120 } },
    tier2B: { nameTh: 'อัศวินสะท้อนคลื่น', descTh: 'สายสวนกลับ · โจมตี +8 · สะท้อน +12 · HP +60', bonus: { atk: 8, reflectBonus: 12, maxHp: 60 } },
    tier3: { nameTh: 'ราชันโล่ศิลาเวหา', descTh: 'ขั้น 3 · ป้องกัน +18 · HP +180 · โจมตี +8', bonus: { def: 18, maxHp: 180, atk: 8 } }
  },
  tuning_fork: {
    tier2A: { nameTh: 'นักบำบัดคลื่นเสียง', descTh: 'สายฮีล/โล่ · พลังฮีล/โล่ +18 · กำลังสูงสุด +30', bonus: { healBonus: 18, maxStamina: 30 } },
    tier2B: { nameTh: 'จอมเวทความถี่', descTh: 'สายสกิลคลื่น · พลังสกิล +14 · คริ +10%', bonus: { skillPower: 14, critRate: 0.1 } },
    tier3: { nameTh: 'มหาปราชญ์คลื่น 22.17', descTh: 'ขั้น 3 · พลังสกิล +20 · ฮีล/โล่ +16 · ลด CD 10%', bonus: { skillPower: 20, healBonus: 16, cdMult: 0.9 } }
  }
};

// ขยาย Skill Tree ครบถึง LV 100 (คงโครงสร้างโหนด 0..3 เดิมไว้ 100% เพื่อรองรับเซฟและเทสต์เดิม!)
export const NODES = [
  { name: 'ฝึกพื้นฐาน', level: 2, kills: 2, text: 'โจมตี +2' },
  { name: 'บุกทะลวง', level: 4, kills: 5, text: 'โจมตี +4' },
  { name: 'ตั้งรับ', level: 4, kills: 5, text: 'ป้องกัน +3' },
  { name: 'ชำนาญจังหวะ', level: 6, kills: 10, text: 'ลดคูลดาวน์สกิล 10%' },
  { name: 'สายตาคมกริบ', level: 15, kills: 20, text: 'แม่นยำ +12 · โอกาสคริ +6%' },
  { name: 'คลื่นวิกฤต', level: 25, kills: 35, text: 'แรงคริ +25% · โจมตี +8' },
  { name: 'เกราะคลื่นนิรันดร์', level: 40, kills: 55, text: 'ป้องกัน +10 · HP +120 · หลบหลีก +8' },
  { name: 'จังหวะโอเวอร์คล็อก', level: 60, kills: 85, text: 'ลดคูลดาวน์อีก 10% · พลังสกิล +15' },
  { name: 'แก่นคลื่นขั้นสูง', level: 80, kills: 120, text: 'โจมตี +18 · คริ +8% · แรงคริ +20%' },
  { name: 'เจ้าแห่งคืน 22.17', level: 100, kills: 160, text: 'โจมตี +25 · ป้องกัน +15 · HP +200 · คริ +10%' }
] as const;

export type Choice = 'weapon' | 'armor' | 'reset' | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export interface Training {
  paths: Record<WeaponKind, { kills: number; mask: number; forge: number }>;
  jobs: Record<WeaponKind, JobProgress>;
  armor: number;
}

function bounded(value: unknown, max: number) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.min(max, Math.floor(value))) : 0;
}

export function canLearn(mask: number, i: number): boolean {
  if ((mask & (1 << i)) !== 0) return false;
  if (i === 0) return mask === 0;
  if (i === 1 || i === 2) return mask === 1;
  if (i === 3) return mask === 3 || mask === 5;
  if (i === 4) return (mask & 8) !== 0;
  if (i === 5 || i === 6) return (mask & 16) !== 0 && (mask & (32 | 64)) === 0;
  if (i === 7) return (mask & (32 | 64)) !== 0;
  if (i === 8) return (mask & 128) !== 0;
  if (i === 9) return (mask & 256) !== 0;
  return false;
}

export function loadTraining(raw?: Partial<Training>, level = 1): Training {
  const branch = (kind: WeaponKind) => {
    const rec = raw?.paths?.[kind];
    const kills = bounded(rec?.kills, 999999);
    let mask = 0;
    NODES.forEach((node, i) => {
      if (((rec?.mask ?? 0) & (1 << i)) && level >= node.level && kills >= node.kills && canLearn(mask, i)) {
        mask |= 1 << i;
      }
    });
    return { kills, mask, forge: bounded(rec?.forge, FORGE_CAP) };
  };

  const jobOf = (kind: WeaponKind, kills: number): JobProgress => {
    const rec = raw?.jobs?.[kind];
    const b: JobBranch = rec?.branch === 'a' || rec?.branch === 'b' ? rec.branch : null;
    let tier: 1 | 2 | 3 = 1;
    if (rec && b && (rec.tier === 2 || rec.tier === 3) && level >= JOB_TIER2_LEVEL && kills >= JOB_TIER2_KILLS) {
      tier = 2;
      if (rec.tier === 3 && level >= JOB_TIER3_LEVEL && kills >= JOB_TIER3_KILLS) {
        tier = 3;
      }
    }
    return { tier, branch: tier >= 2 ? b : null };
  };

  const paths = {
    baton: branch('baton'),
    railgun: branch('railgun'),
    shield: branch('shield'),
    tuning_fork: branch('tuning_fork')
  };

  return {
    paths,
    jobs: {
      baton: jobOf('baton', paths.baton.kills),
      railgun: jobOf('railgun', paths.railgun.kills),
      shield: jobOf('shield', paths.shield.kills),
      tuning_fork: jobOf('tuning_fork', paths.tuning_fork.kills)
    },
    armor: bounded(raw?.armor, FORGE_CAP)
  };
}

export function getClassTitle(p: PlayerState): string {
  const job = p.training.jobs?.[p.weaponKind];
  const spec = JOB_PROMOTIONS[p.weaponKind];
  if (!job || job.tier === 1) return CLASSES[p.weaponKind];
  if (job.tier === 3) return spec.tier3.nameTh;
  return job.branch === 'b' ? spec.tier2B.nameTh : spec.tier2A.nameTh;
}

export function getJobBonuses(p: PlayerState): JobBonus {
  const out: JobBonus = {
    atk: 0,
    def: 0,
    maxHp: 0,
    maxStamina: 0,
    skillPower: 0,
    critRate: 0,
    critMult: 0,
    accuracy: 0,
    evasion: 0,
    cdMult: 1,
    healBonus: 0,
    reflectBonus: 0
  };
  const job = p.training.jobs?.[p.weaponKind];
  if (!job || job.tier === 1) return out;

  const spec = JOB_PROMOTIONS[p.weaponKind];
  const add = (part: Partial<JobBonus>) => {
    out.atk += part.atk ?? 0;
    out.def += part.def ?? 0;
    out.maxHp += part.maxHp ?? 0;
    out.maxStamina += part.maxStamina ?? 0;
    out.skillPower += part.skillPower ?? 0;
    out.critRate += part.critRate ?? 0;
    out.critMult += part.critMult ?? 0;
    out.accuracy += part.accuracy ?? 0;
    out.evasion += part.evasion ?? 0;
    if (part.cdMult) out.cdMult *= part.cdMult;
    out.healBonus += part.healBonus ?? 0;
    out.reflectBonus += part.reflectBonus ?? 0;
  };
  add(job.branch === 'b' ? spec.tier2B.bonus : spec.tier2A.bonus);
  if (job.tier === 3) add(spec.tier3.bonus);
  return out;
}

export function skillCooldown(p: PlayerState, seconds: number) {
  const mask = p.training.paths[p.weaponKind].mask;
  let mult = 1;
  if (mask & 8) mult *= 0.9;
  if (mask & 128) mult *= 0.9;
  mult *= getJobBonuses(p).cdMult;
  return Math.round(seconds * mult * 10) / 10;
}

export function forgeCost(rank: number) {
  return { scrap: 2 + rank, cores: 1 + Math.floor(rank / 5) };
}

export function expFor(level: number) {
  return [0, 110, 175, 260, 360][level] ?? (460 + (level - 5) * 45);
}
