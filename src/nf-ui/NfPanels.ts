// หน้าต่าง UI ภาษาไทย:
// 1. หน้าสร้างตัวละคร (เปิดเข้าเล่นทันที + ซูมเห็นโมเดล 3D เปลี่ยนชุด/ทรงผม/สีผิวแบบสดๆ ด้านซ้าย)
// 2. กระเป๋าเก็บของ & สวมใส่เปลี่ยนชุด 3D จริง 6 ช่อง [I] (เสื้อ, กางเกง, รองเท้า, กระเป๋าหลัง, อาวุธ)
// 3. หน้าทักษะ & อัปแต้มสถานะพร้อม Preview ก่อน–หลัง + เลือกดัดแปลงท่า LV 3 [K]
// 4. แผนที่ 3 โซนต่อเนื่อง [M]
// 5. กล่องบทสนทนา NPC (พี่บัว / ลุงเมฆ / หุ่นซ้อม)

import { getDerivedStats } from '../nf/combat';
import { FACTIONS, getItemDef } from '../nf/data/items';
import { getItemQty } from '../nf/progression';
import type {
  AppearanceConfig,
  DialoguePrompt,
  ModelPartSource,
  PlayerStats,
  SkillModId,
  WorldState
} from '../nf/types';

export type ActivePanelKind = 'create' | 'inventory' | 'skills' | 'map' | null;

export interface PanelCallbacks {
  onStartNewGame: () => void;
  onLoadSavedGame: () => void;
  onUpdateAppearance: (name: string | undefined, appearance: Partial<AppearanceConfig>) => void;
  onEquipItem: (itemId: string) => void;
  onUnequipBack: () => void;
  onRotateHero: () => void;
  onAllocateStat: (stat: keyof PlayerStats) => void;
  onChooseSweepMod: (mod: Exclude<SkillModId, 'none'>) => void;
  onDialogueAction: (kind: NonNullable<DialoguePrompt['actionKind']>) => void;
  onClosePanel: () => void;
  onCloseDialogue: () => void;
}

const HAIR_OPTIONS: ReadonlyArray<{ id: ModelPartSource; label: string }> = [
  { id: 'suit', label: 'รองทรงวิทยาลัย' },
  { id: 'casual', label: 'ผมประบ่าลำลอง' },
  { id: 'punk', label: 'ผมตั้งสายลุย' },
  { id: 'adventurer', label: 'ผมยาวรวบ' }
];

const HAIR_COLORS = ['#1c1826', '#3b2416', '#5a2a27', '#1e3a5f', '#78350f', '#cbd5e1'];
const SKIN_TONES = ['#f7d7be', '#efc19c', '#dfa579', '#b87d56', '#8d5a3b'];

function formatStatsBadge(itemId: string): string {
  const def = getItemDef(itemId);
  if (!def?.stats) return '';
  const parts: string[] = [];
  if (def.stats.atk) parts.push(`+ATK ${def.stats.atk}`);
  if (def.stats.def) parts.push(`+DEF ${def.stats.def}`);
  if (def.stats.maxHp) parts.push(`+HP ${def.stats.maxHp}`);
  if (def.stats.moveSpeed) parts.push(`+เร็ว ${def.stats.moveSpeed.toFixed(2)}`);
  if (def.stats.staminaRegen) parts.push(`+ฟื้นกำลัง ${def.stats.staminaRegen}/วิ`);
  return parts.join(' · ');
}

export class NfPanels {
  public activePanel: ActivePanelKind = 'create';
  public activeDialogue: DialoguePrompt | null = null;

  constructor(
    private readonly root: HTMLElement,
    private readonly cb: PanelCallbacks
  ) {}

  public openPanel(kind: ActivePanelKind, state: WorldState, hasSave: boolean): void {
    this.activePanel = kind;
    this.render(state, hasSave);
  }

  public showDialogue(dlg: DialoguePrompt, state: WorldState): void {
    this.activeDialogue = dlg;
    this.render(state, false);
  }

  public closeDialogue(state: WorldState): void {
    this.activeDialogue = null;
    this.render(state, false);
  }

  public render(state: WorldState, hasSave: boolean): void {
    this.root.innerHTML = '';

    if (this.activePanel === 'create') {
      this.renderCharacterCreator(state, hasSave);
      return;
    }

    if (this.activePanel === 'inventory') {
      this.renderInventory(state);
    } else if (this.activePanel === 'skills') {
      this.renderSkills(state);
    } else if (this.activePanel === 'map') {
      this.renderMap(state);
    }

    if (this.activeDialogue) {
      this.renderDialogue(this.activeDialogue);
    }
  }

  private renderCharacterCreator(state: WorldState, hasSave: boolean): void {
    const p = state.player;
    const panel = document.createElement('div');
    panel.className = 'nf-side-panel';
    panel.innerHTML = `
      <div class="nf-panel-head">
        <div>
          <h2 class="nf-panel-title">📻 คืนคลื่นซ้อน · 22.17 น.</h2>
          <div style="font-size:12px;color:#94a3b8;">วิทยาลัยกลางคืน เมืองท่าศิลาเวหา — สร้างตัวละครนักศึกษาฝึกงาน</div>
        </div>
        <button class="nf-mini-btn" data-act="rotate">🔄 หมุนตัว 3D</button>
      </div>

      ${hasSave ? `<button class="nf-secondary-btn" data-act="load-save">▶ เล่นต่อจากเซฟเดิมในเครื่อง</button>` : ''}

      <div>
        <div class="nf-section-lbl">ชื่อนักศึกษา</div>
        <input class="nf-input" data-el="name-input" maxlength="18" placeholder="กรอกชื่อของคุณ..." />
      </div>

      <div>
        <div class="nf-section-lbl">กลุ่มอาสา (เลือกชุดเริ่มต้น ไม่มีโบนัสพลังถาวร)</div>
        <div class="nf-chip-row" data-el="faction-row"></div>
      </div>

      <div>
        <div class="nf-section-lbl">ทรงผม</div>
        <div class="nf-chip-row" data-el="hair-row"></div>
      </div>

      <div>
        <div class="nf-section-lbl">สีผม & สีผิว</div>
        <div class="nf-chip-row" data-el="hair-colors" style="margin-bottom:6px;"></div>
        <div class="nf-chip-row" data-el="skin-tones"></div>
      </div>

      <div>
        <div class="nf-section-lbl">เสื้อ / กางเกง / รองเท้าเริ่มต้น (เปลี่ยนชุด 3D ทันที!)</div>
        <div class="nf-chip-row" data-el="starter-gear"></div>
      </div>

      <div>
        <div class="nf-section-lbl">รูปร่าง (ความสูง: ${Math.round(p.appearance.bodyScale * 100)}%)</div>
        <input type="range" min="94" max="108" value="${Math.round(p.appearance.bodyScale * 100)}" data-el="scale-slider" style="width:100%;" />
      </div>

      <button class="nf-primary-btn" data-act="start-new">⚡ เข้าสู่ลานวิทยุวิทยาลัย (เล่นทันที)</button>
    `;

    this.root.appendChild(panel);

    const nameInput = panel.querySelector<HTMLInputElement>('[data-el="name-input"]')!;
    nameInput.value = p.name;
    nameInput.addEventListener('input', () => {
      this.cb.onUpdateAppearance(nameInput.value, {});
    });

    panel.querySelector('[data-act="rotate"]')?.addEventListener('click', () => this.cb.onRotateHero());
    panel.querySelector('[data-act="load-save"]')?.addEventListener('click', () => this.cb.onLoadSavedGame());
    panel.querySelector('[data-act="start-new"]')?.addEventListener('click', () => {
      this.cb.onUpdateAppearance(nameInput.value || 'กานต์', {});
      this.cb.onStartNewGame();
    });

    // กลุ่มอาสา 3 กลุ่ม
    const fRow = panel.querySelector('[data-el="faction-row"]')!;
    for (const f of FACTIONS) {
      const btn = document.createElement('button');
      btn.className = `nf-chip ${p.appearance.faction === f.id ? 'selected' : ''}`;
      btn.textContent = `${f.nameTh} (${f.emblemTh.split(' ')[0]})`;
      btn.title = `${f.baseTh}: ${f.descTh}`;
      btn.addEventListener('click', () => {
        this.cb.onUpdateAppearance(undefined, { faction: f.id });
        this.cb.onEquipItem(f.starterTopId);
        this.render(state, hasSave);
      });
      fRow.appendChild(btn);
    }

    // ทรงผม 3D
    const hRow = panel.querySelector('[data-el="hair-row"]')!;
    for (const h of HAIR_OPTIONS) {
      const btn = document.createElement('button');
      btn.className = `nf-chip ${p.appearance.hairSource === h.id ? 'selected' : ''}`;
      btn.textContent = h.label;
      btn.addEventListener('click', () => {
        this.cb.onUpdateAppearance(undefined, { hairSource: h.id });
        this.render(state, hasSave);
      });
      hRow.appendChild(btn);
    }

    // สีผม
    const hcRow = panel.querySelector('[data-el="hair-colors"]')!;
    for (const hex of HAIR_COLORS) {
      const sw = document.createElement('button');
      sw.className = `nf-swatch ${p.appearance.hairColor === hex ? 'selected' : ''}`;
      sw.style.background = hex;
      sw.addEventListener('click', () => {
        this.cb.onUpdateAppearance(undefined, { hairColor: hex });
        this.render(state, hasSave);
      });
      hcRow.appendChild(sw);
    }

    // สีผิว
    const skRow = panel.querySelector('[data-el="skin-tones"]')!;
    for (const hex of SKIN_TONES) {
      const sw = document.createElement('button');
      sw.className = `nf-swatch ${p.appearance.skinTone === hex ? 'selected' : ''}`;
      sw.style.background = hex;
      sw.addEventListener('click', () => {
        this.cb.onUpdateAppearance(undefined, { skinTone: hex });
        this.render(state, hasSave);
      });
      skRow.appendChild(sw);
    }

    // สลับเสื้อ/กางเกงตั้งต้นดู 3D สดๆ
    const gRow = panel.querySelector('[data-el="starter-gear"]')!;
    const starterChoices = [
      'top_workshop_shirt',
      'top_indigo_vest',
      'top_taillight_jacket',
      'bottom_campus_jeans',
      'bottom_slack_navy'
    ];
    for (const id of starterChoices) {
      const def = getItemDef(id);
      if (!def) continue;
      const eq = p.equipment;
      const isEq = eq.top === id || eq.bottom === id;
      const btn = document.createElement('button');
      btn.className = `nf-chip ${isEq ? 'selected' : ''}`;
      btn.textContent = def.nameTh;
      btn.addEventListener('click', () => {
        this.cb.onEquipItem(id);
        this.render(state, hasSave);
      });
      gRow.appendChild(btn);
    }

    const slider = panel.querySelector<HTMLInputElement>('[data-el="scale-slider"]')!;
    slider.addEventListener('input', () => {
      this.cb.onUpdateAppearance(undefined, { bodyScale: Number(slider.value) / 100 });
    });
  }

  private renderInventory(state: WorldState): void {
    const p = state.player;
    const d = getDerivedStats(p);
    const eq = p.equipment;
    const scrap = getItemQty(state, 'scrap_metal');

    const panel = document.createElement('div');
    panel.className = 'nf-side-panel';
    panel.innerHTML = `
      <div class="nf-panel-head">
        <h2 class="nf-panel-title">🎒 กระเป๋า & อุปกรณ์สวมใส่ 3D [I]</h2>
        <div style="display:flex;gap:6px;">
          <button class="nf-mini-btn" data-act="rotate">🔄 หมุนดูชุด 3D</button>
          <button class="nf-close-btn" data-act="close">ปิด [Esc]</button>
        </div>
      </div>

      <div class="nf-stat-summary">
        <div><div class="num">${d.maxHp}</div><div class="lbl">พลังชีวิต</div></div>
        <div><div class="num">+${d.atkBonus}</div><div class="lbl">โบนัสโจมตี</div></div>
        <div><div class="num">${d.defense}</div><div class="lbl">ป้องกัน</div></div>
        <div><div class="num">${d.moveSpeed.toFixed(1)}m/s</div><div class="lbl">ความเร็ว</div></div>
      </div>

      <div>
        <div class="nf-section-lbl">อุปกรณ์ที่สวมใส่อยู่ (เปลี่ยนแล้วรูปร่าง 3D เปลี่ยนทันที)</div>
        <div class="nf-equip-grid">
          <div class="nf-slot-card"><div class="nf-slot-lbl">⚔️ อาวุธ</div><div class="nf-slot-val">${getItemDef(eq.weapon)?.nameTh ?? '-'}</div></div>
          <div class="nf-slot-card"><div class="nf-slot-lbl">👕 เสื้อ</div><div class="nf-slot-val">${getItemDef(eq.top)?.nameTh ?? '-'}</div></div>
          <div class="nf-slot-card"><div class="nf-slot-lbl">👖 กางเกง</div><div class="nf-slot-val">${getItemDef(eq.bottom)?.nameTh ?? '-'}</div></div>
          <div class="nf-slot-card"><div class="nf-slot-lbl">👟 รองเท้า</div><div class="nf-slot-val">${getItemDef(eq.shoes)?.nameTh ?? '-'}</div></div>
          <div class="nf-slot-card" style="grid-column:1 / -1;display:flex;justify-content:space-between;align-items:center;">
            <div>
              <div class="nf-slot-lbl">🎒 กระเป๋าหลัง / เครื่องประดับ</div>
              <div class="nf-slot-val">${eq.back ? (getItemDef(eq.back)?.nameTh ?? '-') : 'ไม่ได้สวมใส่'}</div>
            </div>
            ${eq.back ? `<button class="nf-mini-btn" data-act="unequip-back">ถอดเป้</button>` : ''}
          </div>
        </div>
      </div>

      <div>
        <div class="nf-section-lbl">ของในกระเป๋า (เศษโลหะ: ${scrap}/5 ชิ้น)</div>
        <div class="nf-bag-list" data-el="bag-list"></div>
      </div>
    `;

    this.root.appendChild(panel);
    panel.querySelector('[data-act="close"]')?.addEventListener('click', () => this.cb.onClosePanel());
    panel.querySelector('[data-act="rotate"]')?.addEventListener('click', () => this.cb.onRotateHero());
    panel.querySelector('[data-act="unequip-back"]')?.addEventListener('click', () => {
      this.cb.onUnequipBack();
      this.render(state, false);
    });

    const bagList = panel.querySelector('[data-el="bag-list"]')!;
    for (const entry of p.inventory) {
      const def = getItemDef(entry.itemId);
      if (!def) continue;
      const isEquipped =
        eq.weapon === entry.itemId ||
        eq.top === entry.itemId ||
        eq.bottom === entry.itemId ||
        eq.shoes === entry.itemId ||
        eq.back === entry.itemId;

      const row = document.createElement('div');
      row.className = `nf-bag-row ${def.rarity} ${isEquipped ? 'equipped' : ''}`;
      const statStr = formatStatsBadge(entry.itemId);

      row.innerHTML = `
        <div>
          <div class="nf-bag-name">${def.nameTh} ${entry.qty > 1 ? `×${entry.qty}` : ''}</div>
          <div class="nf-bag-desc">${statStr ? `${statStr} · ` : ''}${def.descTh}</div>
        </div>
      `;

      if (def.category === 'equipment') {
        const btn = document.createElement('button');
        btn.className = 'nf-mini-btn';
        btn.disabled = isEquipped;
        btn.textContent = isEquipped ? 'ใส่อยู่ ✓' : 'สวมใส่';
        btn.addEventListener('click', () => {
          this.cb.onEquipItem(entry.itemId);
          this.render(state, false);
        });
        row.appendChild(btn);
      }

      bagList.appendChild(row);
    }
  }

  private renderSkills(state: WorldState): void {
    const p = state.player;
    const d = getDerivedStats(p);

    const panel = document.createElement('div');
    panel.className = 'nf-side-panel';
    panel.innerHTML = `
      <div class="nf-panel-head">
        <h2 class="nf-panel-title">⚡ ทักษะ & ค่าสถานะ [K]</h2>
        <button class="nf-close-btn" data-act="close">ปิด [Esc]</button>
      </div>

      <div class="nf-section-lbl">แต้มสถานะคงเหลือ: <span style="color:#facc15;font-size:16px;">${p.statPoints}</span> (คืนแต้มฟรีได้ที่หุ่นซ้อมในลานวิทยุ)</div>
      <div class="nf-bag-list">
        <div class="nf-bag-row">
          <div>
            <div class="nf-bag-name">💪 แรงโจมตี (${p.stats.power})</div>
            <div class="nf-bag-desc">โบนัสดาเมจ: +${d.atkBonus} → <b style="color:#4ade80">+${d.atkBonus + 2}</b></div>
          </div>
          <button class="nf-mini-btn" data-stat="power" ${p.statPoints <= 0 ? 'disabled' : ''}>+1 อัป</button>
        </div>
        <div class="nf-bag-row">
          <div>
            <div class="nf-bag-name">🏃 ความคล่องตัว (${p.stats.agility})</div>
            <div class="nf-bag-desc">ความเร็ว: ${d.moveSpeed.toFixed(1)} → <b style="color:#4ade80">${(d.moveSpeed + 0.2).toFixed(1)} m/s</b> · ฟื้นกำลัง ${d.staminaRegen.toFixed(1)} → <b style="color:#4ade80">${(d.staminaRegen + 0.8).toFixed(1)}/วิ</b></div>
          </div>
          <button class="nf-mini-btn" data-stat="agility" ${p.statPoints <= 0 ? 'disabled' : ''}>+1 อัป</button>
        </div>
        <div class="nf-bag-row">
          <div>
            <div class="nf-bag-name">🛡️ ความทนทาน (${p.stats.endurance})</div>
            <div class="nf-bag-desc">HP สูงสุด: ${d.maxHp} → <b style="color:#4ade80">${d.maxHp + 14}</b> · ป้องกัน ${d.defense} → <b style="color:#4ade80">${d.defense + (Math.floor((p.stats.endurance + 1) * 0.7) - Math.floor(p.stats.endurance * 0.7))}</b></div>
          </div>
          <button class="nf-mini-btn" data-stat="endurance" ${p.statPoints <= 0 ? 'disabled' : ''}>+1 อัป</button>
        </div>
      </div>

      <div class="nf-section-lbl">ดัดแปลงท่า [2] กวาดปากซอย (ปลดล็อกที่เลเวล 3)</div>
      <div class="nf-bag-list">
        <div class="nf-bag-row ${p.sweepMod === 'wide_arc' ? 'equipped' : ''}">
          <div>
            <div class="nf-bag-name">🌀 มุมกวาดกว้างขึ้น +30° (150° → 180°)</div>
            <div class="nf-bag-desc">กวาดศัตรูที่โอบข้างในปากซอยได้ครบวงกว่าเดิม</div>
          </div>
          <button class="nf-mini-btn" data-mod="wide_arc" ${p.level < 3 || p.sweepMod === 'wide_arc' ? 'disabled' : ''}>
            ${p.sweepMod === 'wide_arc' ? 'เลือกอยู่ ✓' : p.level < 3 ? 'ต้อง LV 3' : 'เลือก'}
          </button>
        </div>
        <div class="nf-bag-row ${p.sweepMod === 'long_trace' ? 'equipped' : ''}">
          <div>
            <div class="nf-bag-name">📻 รอยเสียง [Q] อยู่นานขึ้น +1 วิ (3 วิ → 4 วิ)</div>
            <div class="nf-bag-desc">มีเวลาล่อศัตรูหลายตัวหรือเงาช่างเชื่อมเข้าแนวรอยเสียงมากขึ้น</div>
          </div>
          <button class="nf-mini-btn" data-mod="long_trace" ${p.level < 3 || p.sweepMod === 'long_trace' ? 'disabled' : ''}>
            ${p.sweepMod === 'long_trace' ? 'เลือกอยู่ ✓' : p.level < 3 ? 'ต้อง LV 3' : 'เลือก'}
          </button>
        </div>
      </div>

      <div class="nf-section-lbl">รายการท่ากระบองพับคู่ (ระยะที่ 1)</div>
      <div class="nf-bag-list">
        <div class="nf-bag-row">
          <div>
            <div class="nf-bag-name">[J / คลิก] คอมโบ 3 จังหวะ (12 / 14 / 24)</div>
            <div class="nf-bag-desc">จังหวะ 3 หมุนสะโพกฟาดคู่ระยะ 2.2m พัด 120° สร้างรอยเสียง [Q]</div>
          </div>
        </div>
        <div class="nf-bag-row">
          <div>
            <div class="nf-bag-name">[1] ตัดจังหวะ (15 กำลัง · CD 5 วิ)</div>
            <div class="nf-bag-desc">ก้าวเข้าศอก 2.5m ดาเมจ 18 + ขัดท่าศัตรูทั่วไป (เช่น เงาคนประกาศ)</div>
          </div>
        </div>
        <div class="nf-bag-row">
          <div>
            <div class="nf-bag-name">[2] กวาดปากซอย (25 กำลัง · CD 7 วิ)</div>
            <div class="nf-bag-desc">ฟาดพัด ${p.sweepMod === 'wide_arc' ? '180°' : '150°'} ระยะ 3m ดาเมจ 35 ผลัก 0.8m + สร้างรอยเสียง [Q] (เล่นซ้ำ 60%)</div>
          </div>
        </div>
      </div>
    `;

    this.root.appendChild(panel);
    panel.querySelector('[data-act="close"]')?.addEventListener('click', () => this.cb.onClosePanel());
    panel.querySelectorAll<HTMLButtonElement>('[data-stat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onAllocateStat(btn.dataset.stat as keyof PlayerStats);
        this.render(state, false);
      });
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-mod]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.cb.onChooseSweepMod(btn.dataset.mod as Exclude<SkillModId, 'none'>);
        this.render(state, false);
      });
    });
  }

  private renderMap(state: WorldState): void {
    const p = state.player;
    // แปลงพิกัดโลก X (-22..52) -> 20..440, Z (-15..15) -> 20..220
    const mx = (x: number) => 20 + ((x + 22) / 74) * 420;
    const mz = (z: number) => 20 + ((z + 15) / 30) * 200;

    const panel = document.createElement('div');
    panel.className = 'nf-side-panel';
    panel.innerHTML = `
      <div class="nf-panel-head">
        <h2 class="nf-panel-title">🗺️ แผนที่เมืองท่าศิลาเวหา [M]</h2>
        <button class="nf-close-btn" data-act="close">ปิด [Esc]</button>
      </div>

      <svg class="nf-map-svg" viewBox="0 0 460 240">
        <!-- 3 โซนต่อเนื่อง -->
        <rect x="${mx(-22)}" y="20" width="${mx(4) - mx(-22)}" height="200" fill="#172336" stroke="#38bdf8" stroke-width="1.5" />
        <rect x="${mx(4)}" y="20" width="${mx(30) - mx(4)}" height="200" fill="#1e1b24" stroke="#f59e0b" stroke-width="1.5" />
        <rect x="${mx(30)}" y="20" width="${mx(52) - mx(30)}" height="200" fill="#123135" stroke="#4ade80" stroke-width="1.5" />

        <!-- ป้ายชื่อโซน -->
        <text x="${mx(-9)}" y="38" fill="#7dd3fc" font-size="11" text-anchor="middle" font-weight="700">1. ลานวิทยุ (ปลอดภัย)</text>
        <text x="${mx(17)}" y="38" fill="#fcd34d" font-size="11" text-anchor="middle" font-weight="700">2. ตลาดใต้ราง</text>
        <text x="${mx(41)}" y="38" fill="#86efac" font-size="11" text-anchor="middle" font-weight="700">3. สนามฟุตซอลริมคลอง</text>

        <!-- จุดสังเกตหลัก -->
        <circle cx="${mx(-14.4)}" cy="${mz(-9.9)}" r="5" fill="#ef4444" />
        <text x="${mx(-14.4)}" y="${mz(-9.9) + 14}" fill="#fca5a5" font-size="9" text-anchor="middle">เสาอากาศแดง</text>

        <circle cx="${mx(-5.4)}" cy="${mz(2.2)}" r="4.5" fill="#38bdf8" />
        <text x="${mx(-5.4)}" y="${mz(2.2) + 13}" fill="#e0f2fe" font-size="9" text-anchor="middle">พี่บัว</text>

        <circle cx="${mx(-14.2)}" cy="${mz(-1.0)}" r="4.5" fill="#f97316" />
        <text x="${mx(-14.2)}" y="${mz(-1.0) + 13}" fill="#fed7aa" font-size="9" text-anchor="middle">ลุงเมฆ</text>

        <circle cx="${mx(-1.2)}" cy="${mz(-5.5)}" r="4" fill="#facc15" />
        <text x="${mx(-1.2)}" y="${mz(-5.5) + 13}" fill="#fef08a" font-size="9" text-anchor="middle">หุ่นซ้อม</text>

        <rect x="${mx(3.4)}" y="${mz(-9.8)}" width="7" height="${mz(-6.2) - mz(-9.8)}" fill="${state.flags.breakerFlipped ? '#4ade80' : '#ef4444'}" />
        <text x="${mx(4)}" y="${mz(-10.5)}" fill="${state.flags.breakerFlipped ? '#86efac' : '#fca5a5'}" font-size="8" text-anchor="middle">${state.flags.breakerFlipped ? 'ทางลัดเปิด' : 'ทางลัดล็อก'}</text>

        <circle cx="${mx(20.0)}" cy="${mz(-11.6)}" r="4.5" fill="${state.flags.breakerFlipped ? '#4ade80' : '#ef4444'}" />
        <text x="${mx(20.0)}" y="${mz(-11.6) + 13}" fill="#f8fafc" font-size="9" text-anchor="middle">เบรกเกอร์</text>

        <circle cx="${mx(44.5)}" cy="${mz(0)}" r="6" fill="${state.flags.bossDefeated ? '#64748b' : '#f43f5e'}" />
        <text x="${mx(44.5)}" y="${mz(0) + 15}" fill="#fda4af" font-size="9" text-anchor="middle">บอสนายสถานี</text>

        <!-- ตำแหน่งผู้เล่น -->
        <circle cx="${mx(p.x)}" cy="${mz(p.z)}" r="5.5" fill="#facc15" stroke="#fff" stroke-width="2" />
      </svg>

      <div style="font-size:13px;color:#cbd5e1;line-height:1.6;">
        <div>🟡 <b>จุดสีเหลือง:</b> ตำแหน่งปัจจุบันของคุณ (${p.x.toFixed(1)}m, ${p.z.toFixed(1)}m)</div>
        <div>🔴 <b>เสาอากาศแดง:</b> จุดสังเกตเขตปลอดภัย มองเห็นได้จากทุกโซน</div>
        <div>⚡ <b>ทางลัดตลาด:</b> ${state.flags.breakerFlipped ? '<span style="color:#4ade80">เปิดใช้งานแล้ว</span>' : 'สับเบรกเกอร์ทางเหนือของตลาดใต้รางเพื่อเปิดประตู'}</div>
      </div>
    `;

    this.root.appendChild(panel);
    panel.querySelector('[data-act="close"]')?.addEventListener('click', () => this.cb.onClosePanel());
  }

  private renderDialogue(dlg: DialoguePrompt): void {
    const box = document.createElement('div');
    box.className = 'nf-dialogue-box';

    const linesHtml = dlg.lines.map(() => `<p class="nf-dlg-line"></p>`).join('');
    box.innerHTML = `
      <div class="nf-dlg-speaker"></div>
      <div class="nf-dlg-role"></div>
      <div data-el="lines">${linesHtml}</div>
      <div class="nf-dlg-actions">
        ${dlg.actionLabel && dlg.actionKind ? `<button class="nf-mini-btn" data-act="special"></button>` : ''}
        <button class="nf-close-btn" data-act="close-dlg">ปิด [Esc]</button>
      </div>
    `;

    box.querySelector('.nf-dlg-speaker')!.textContent = dlg.speaker;
    box.querySelector('.nf-dlg-role')!.textContent = dlg.role;
    const lineEls = box.querySelectorAll('.nf-dlg-line');
    dlg.lines.forEach((txt, idx) => {
      if (lineEls[idx]) lineEls[idx].textContent = txt;
    });

    const specialBtn = box.querySelector<HTMLButtonElement>('[data-act="special"]');
    if (specialBtn && dlg.actionLabel && dlg.actionKind) {
      specialBtn.textContent = dlg.actionLabel;
      const kind = dlg.actionKind;
      specialBtn.addEventListener('click', () => this.cb.onDialogueAction(kind));
    }

    box.querySelector('[data-act="close-dlg"]')?.addEventListener('click', () => this.cb.onCloseDialogue());
    this.root.appendChild(box);
  }
}
