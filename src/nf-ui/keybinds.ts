// จัดการการตั้งค่าปุ่มควบคุมเอง (Custom Keybinds) และลำดับช่องสกิลลากสลับบน Hotbar (Hotbar Drag & Drop)

export type ControlAction =
  | 'attack'
  | 'skill1'
  | 'skill2'
  | 'skill3'
  | 'skill4'
  | 'dash'
  | 'trace'
  | 'interact'
  | 'potionHp'
  | 'potionStamina'
  | 'gatherPull';

export type SkillSlotNum = 1 | 2 | 3 | 4;

export interface ControlsConfig {
  keys: Record<ControlAction, string>;
  hotbarOrder: [SkillSlotNum, SkillSlotNum, SkillSlotNum, SkillSlotNum];
}

export const CONTROL_LABELS_TH: Record<ControlAction, string> = {
  attack: 'โจมตีปกติ',
  skill1: 'ช่องสกิลที่ 1',
  skill2: 'ช่องสกิลที่ 2',
  skill3: 'ช่องสกิลที่ 3',
  skill4: 'ช่องสกิลที่ 4',
  dash: 'พุ่งหลบ (อมตะ)',
  trace: 'จุดรอยเสียง',
  interact: 'โต้ตอบ / เก็บของ',
  potionHp: 'ใช้ยา HP ด่วน',
  potionStamina: 'ใช้ยากำลังด่วน',
  gatherPull: 'รวบมอนสเตอร์ (12m)'
};

const STORAGE_KEY = 'nf_controls_v1';

export function defaultControls(): ControlsConfig {
  return {
    keys: {
      attack: 'KeyJ',
      skill1: 'Digit1',
      skill2: 'Digit2',
      skill3: 'Digit3',
      skill4: 'Digit4',
      dash: 'Space',
      trace: 'KeyQ',
      interact: 'KeyF',
      potionHp: 'KeyR',
      potionStamina: 'KeyT',
      gatherPull: 'KeyG'
    },
    hotbarOrder: [1, 2, 3, 4]
  };
}

export const RESERVED_KEY_CODES = new Set([
  'Escape',
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyI',
  'KeyK',
  'KeyM',
  'KeyP',
  'Tab',
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight'
]);

export function rebindControlKey(cfg: ControlsConfig, action: ControlAction, code: string): ControlsConfig | null {
  if (!/^[A-Za-z0-9]{1,20}$/.test(code) || RESERVED_KEY_CODES.has(code)) {
    return null;
  }
  const nextKeys = { ...cfg.keys };
  const prevCode = nextKeys[action];
  // หากปุ่มนี้ถูกใช้อยู่ในคำสั่งอื่น ให้สลับปุ่มกันเพื่อไม่ให้มีปุ่มซ้ำหรือคำสั่งใช้งานไม่ได้
  for (const other of Object.keys(nextKeys) as ControlAction[]) {
    if (other !== action && nextKeys[other] === code) {
      nextKeys[other] = prevCode;
      break;
    }
  }
  nextKeys[action] = code;
  return {
    keys: nextKeys,
    hotbarOrder: [...cfg.hotbarOrder] as ControlsConfig['hotbarOrder']
  };
}

export function loadControls(): ControlsConfig {
  const def = defaultControls();
  try {
    if (typeof localStorage === 'undefined') return def;
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<ControlsConfig>;
    if (parsed.keys && typeof parsed.keys === 'object') {
      let cur = def;
      for (const action of Object.keys(def.keys) as ControlAction[]) {
        const code = parsed.keys[action];
        if (typeof code === 'string') {
          const updated = rebindControlKey(cur, action, code);
          if (updated) cur = updated;
        }
      }
      def.keys = cur.keys;
    }
    if (Array.isArray(parsed.hotbarOrder) && parsed.hotbarOrder.length === 4) {
      const set = new Set(parsed.hotbarOrder);
      if (set.size === 4 && [1, 2, 3, 4].every((n) => set.has(n as SkillSlotNum))) {
        def.hotbarOrder = [...parsed.hotbarOrder] as [SkillSlotNum, SkillSlotNum, SkillSlotNum, SkillSlotNum];
      }
    }
  } catch {
    // คืนค่าเริ่มต้นหากข้อมูลเสียหาย
  }
  return def;
}

export function saveControls(cfg: ControlsConfig): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

export function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'Space') return 'SPACE';
  return code.toUpperCase();
}
