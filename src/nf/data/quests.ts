// เส้นภารกิจหลักระยะที่ 1 (ความยาวเล่นครบวงจร 10–15 นาที)
// รับวิทยุจากพี่บัว -> ทดลองรอยเสียง Q กับหุ่นซ้อม -> สับเบรกเกอร์ตลาด -> เสริมกระบองกับลุงเมฆ -> ปราบบอส -> ส่งเทปพี่บัว

import type { QuestStage } from '../types';

export interface QuestStageInfo {
  stage: QuestStage;
  objectiveTh: string;
  targetX: number;
  targetZ: number;
  expReward: number;
}

export const QUEST_STAGES: Record<QuestStage, QuestStageInfo> = {
  intro_bua: {
    stage: 'intro_bua',
    objectiveTh: 'เดินตามสายสีเหลืองไปคุยกับ “พี่บัว” [F] ที่ลานวิทยุ',
    targetX: -5.4,
    targetZ: 2.2,
    expReward: 40
  },
  practice_trace: {
    stage: 'practice_trace',
    objectiveTh: 'ลองตีหุ่นซ้อมด้วยท่าหนัก (ตีครบ 3 จังหวะ หรือกด [2]) แล้วกด [Q] เล่นรอยเสียงซ้ำ',
    targetX: -1.2,
    targetZ: -5.5,
    expReward: 60
  },
  market_breaker: {
    stage: 'market_breaker',
    objectiveTh: 'เข้า “ตลาดใต้ราง” สับเบรกเกอร์ [F] เปิดทางลัด และเก็บเศษโลหะให้ครบ 5 ชิ้น',
    targetX: 20.0,
    targetZ: -11.6,
    expReward: 95
  },
  upgrade_baton: {
    stage: 'upgrade_baton',
    objectiveTh: 'นำเศษโลหะ 5 ชิ้นกลับมาให้ “ลุงเมฆ” [F] เสริมกระบองพับคู่ (และเช็กแต้มเลเวล 3 กด [K])',
    targetX: -14.2,
    targetZ: -1.0,
    expReward: 80
  },
  defeat_boss: {
    stage: 'defeat_boss',
    objectiveTh: 'มุ่งหน้าไป “สนามฟุตซอลริมคลอง” ปราบบอส “นายสถานีเที่ยวสุดท้าย” และเก็บตลับเทป',
    targetX: 44.5,
    targetZ: 0.0,
    expReward: 120
  },
  deliver_tape: {
    stage: 'deliver_tape',
    objectiveTh: 'นำ “ตลับเทปสถานีร้าง 22.17” กลับมาส่งให้ “พี่บัว” [F] ที่ลานวิทยุ',
    targetX: -5.4,
    targetZ: 2.2,
    expReward: 150
  },
  completed: {
    stage: 'completed',
    objectiveTh: 'มุ่งหน้าไป “ท่าเรือศิลาเวหา” ทางตะวันออกพบ “ฝน” [F] ท้าดวลเงาคนคุมเครน หรือชวนเพื่อน Co-op [P]!',
    targetX: 58.6,
    targetZ: -7.2,
    expReward: 0
  }
};

export function getQuestObjective(
  stage: QuestStage,
  scrapCount: number,
  breakerFlipped: boolean,
  pierQuestStage?: string,
  pierKills = 0,
  pierBossDefeated = false
): string {
  if (stage === 'market_breaker') {
    const brk = breakerFlipped ? 'เบรกเกอร์เปิดแล้ว ✓' : 'สับเบรกเกอร์ [F] ทางเหนือตลาด';
    return `ตลาดใต้ราง: ${brk} · เศษโลหะ ${Math.min(5, scrapCount)}/5 ชิ้น`;
  }
  if (stage === 'completed') {
    if (pierQuestStage === 'hunt_smugglers') {
      return `ท่าเรือศิลาเวหา (ฝน): ปราบเงากะลาสี ${Math.min(3, pierKills)}/3 ตัว`;
    }
    if (pierQuestStage === 'defeat_crane') {
      return pierBossDefeated
        ? 'ท่าเรือศิลาเวหา: กลับไปรายงาน “ฝน” [F] รับรางวัลตำราสกิล!'
        : 'ท่าเรือศิลาเวหา (ฝน): ปราบมินิบอส “เงาคนคุมเครนท่าเรือ” ฝั่งตะวันออก';
    }
    if (pierQuestStage === 'done') {
      return 'ลุยชานชาลาร้าง สาย 05 (LV 55–100): สับสวิตช์คู่ เหนือ–ใต้ เปิดคลังสัญญาณ หรือล่าเงาหายาก!';
    }
  }
  return QUEST_STAGES[stage].objectiveTh;
}
