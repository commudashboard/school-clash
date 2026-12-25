// หน้าต่าง UI ภาษาไทย Phase 2:
// - สร้างตัวละคร, กระเป๋าเปลี่ยนอาวุธ 4 สาย & ชุด 3D [I], ทักษะ & สเตตัส [K], แผนที่ 4 โซน + น้ำขึ้นลง [M], และปาร์ตี้ Co-op 2–4 คน [P]!

import { getDerivedStats } from '../nf/combat';
import { FACTIONS, getItemDef } from '../nf/data/items';
import { getWeaponKit } from '../nf/data/weapons';
import type { NetStatus } from '../nf/netClient';
import { getItemQty } from '../nf/progression';
import type {
  AppearanceConfig,
  DialoguePrompt,
  ModelPartSource,
  PlayerStats,
  SkillModId,
  WorldState
} from '../nf/types';

export type ActivePanelKind = 'create' | 'inventory' | 'skills' | 'map' | 'coop' | null;

export interface PanelCallbacks {
  onStartNewGame: () => void;
  onLoadSavedGame: () => void;
  onUpdateAppearance: (name: string | undefined, appearance: Partial<AppearanceConfig>) => void;
  onEquipItem: (itemId: string) => void;
  onUnequipBack: () => void;
  onRotateHero: () => void;
  onAllocateStat: (stat: keyof PlayerStats) => void;
  onChooseSweepMod: (mod: Exclude<SkillModId, 'none'>) => void;
  onCreateCoopRoom: () => void;
  onJoinCoopRoom: (code: string) => void;
  onLeaveCoopRoom: () => void;
  onToggleShareTrace: () => void;
  onToggleAllyVfx: () => void;
  onDialogueAction: (kind: NonNullable<DialoguePrompt['actionKind']>) => void;
  onClosePanel: () => void;
  onCloseDialogue: () => void;
}

const HAIR_OPTIONS: ReadonlyArray<{ id: ModelPartSource; label: string }> = [
  { id: 'suit', label: 'ชาย · รองทรงวิทยาลัย' },
  { id: 'casual', label: 'หญิง · ผมยาวลำลอง' },
  { id: 'punk', label: 'ชาย · หมวกสตรีท' },
  { id: 'adventurer', label: 'ชาย · กระบังคลื่นวิทยุ' }
];

const HAIR_COLORS = ['#1c1826', '#3b2416', '#5a2a27', '#1e3a5f', '#78350f', '#cbd5e1'];
const SKIN_TONES = ['#f7d7be', '#efc19c', '#dfa579', '#b87d56', '#8d5a3b'];

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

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
  private netStatus: NetStatus = { connected: false, roomCode: null, playerId: null, error: null };

  constructor(
    private readonly root: HTMLElement,
    private readonly cb: PanelCallbacks
  ) {}

  public setNetStatus(status: NetStatus, state: WorldState): void {
    this.netStatus = status;
    if (this.activePanel === 'coop') this.render(state, false);
  }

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
    } else if (this.activePanel === 'coop') {
      this.renderCoop(state);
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
          <h2 class="nf-panel-title">📻 คืนคลื่นซ้อน · 22.17 น. (Phase 2)</h2>
          <div style="font-size:12px;color:#94a3b8;">4 โซนต่อเนื่อง · 4 สายอาวุธ · เปลี่ยนชุด 3D จริง · ปาร์ตี้ Co-op 2–4 คน</div>
        </div>
        <button class="nf-mini-btn" data-act="rotate">🔄 หมุนตัว 3D</button>
      </div>

      ${hasSave ? `<button class="nf-secondary-btn" data-act="load-save">▶ เล่นต่อจากเซฟเดิมในเครื่อง</button>` : ''}

      <div>
        <div class="nf-section-lbl">ชื่อนักศึกษา</div>
        <input class="nf-input" data-el="name-input" maxlength="18" placeholder="กรอกชื่อของคุณ..." />
      </div>

      <div>
        <div class="nf-section-lbl">กลุ่มอาสา (เลือกชุดและตราเริ่มต้น ไม่มีโบนัสพลังถาวร)</div>
        <div class="nf-chip-row" data-el="faction-row"></div>
      </div>

      <div>
        <div class="nf-section-lbl">อาวุธฝึกเริ่มต้น (สลับได้ทุกสายในกระเป๋า [I] ตลอดเวลา)</div>
        <div class="nf-chip-row" data-el="weapon-row"></div>
      </div>

      <div>
        <div class="nf-section-lbl">ทรงผม · สีผม · สีผิว</div>
        <div class="nf-chip-row" data-el="hair-row" style="margin-bottom:6px;"></div>
        <div class="nf-chip-row" data-el="hair-colors" style="margin-bottom:6px;"></div>
        <div class="nf-chip-row" data-el="skin-tones"></div>
      </div>

      <div>
        <div class="nf-section-lbl" data-el="scale-lbl">รูปร่าง (ความสูง: ${Math.round(p.appearance.bodyScale * 100)}%)</div>
        <input type="range" min="94" max="108" value="${Math.round(p.appearance.bodyScale * 100)}" data-el="scale-slider" style="width:100%;" />
      </div>

      <button class="nf-primary-btn" data-act="start-new">⚡ เข้าสู่ลานวิทยุวิทยาลัย (เล่นทันที)</button>
    `;

    this.root.appendChild(panel);

    const nameInput = panel.querySelector<HTMLInputElement>('[data-el="name-input"]')!;
    nameInput.value = p.name;
    nameInput.addEventListener('input', () => this.cb.onUpdateAppearance(nameInput.value, {}));

    panel.querySelector('[data-act="rotate"]')?.addEventListener('click', () => this.cb.onRotateHero());
    panel.querySelector('[data-act="load-save"]')?.addEventListener('click', () => this.cb.onLoadSavedGame());
    panel.querySelector('[data-act="start-new"]')?.addEventListener('click', () => {
      this.cb.onUpdateAppearance(nameInput.value || 'กานต์', {});
      this.cb.onStartNewGame();
    });

    const fRow = panel.querySelector('[data-el="faction-row"]')!;
    for (const f of FACTIONS) {
      const btn = document.createElement('button');
      btn.className = `nf-chip ${p.appearance.faction === f.id ? 'selected' : ''}`;
      btn.textContent = `${f.nameTh} (${f.emblemTh.split(' ')[0]})`;
      btn.addEventListener('click', () => {
        this.cb.onUpdateAppearance(undefined, { faction: f.id });
        this.cb.onEquipItem(f.starterTopId);
        this.render(state, hasSave);
      });
      fRow.appendChild(btn);
    }

    const wRow = panel.querySelector('[data-el="weapon-row"]')!;
    for (const wid of ['weapon_baton_base', 'weapon_rail_spike', 'weapon_wheel_shield', 'weapon_tuning_fork']) {
      const def = getItemDef(wid)!;
      const btn = document.createElement('button');
      btn.className = `nf-chip ${p.equipment.weapon === wid ? 'selected' : ''}`;
      btn.textContent = def.nameTh;
      btn.addEventListener('click', () => {
        this.cb.onEquipItem(wid);
        this.render(state, hasSave);
      });
      wRow.appendChild(btn);
    }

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

    const slider = panel.querySelector<HTMLInputElement>('[data-el="scale-slider"]')!;
    const scaleLbl = panel.querySelector<HTMLElement>('[data-el="scale-lbl"]')!;
    slider.addEventListener('input', () => {
      scaleLbl.textContent = `รูปร่าง (ความสูง: ${slider.value}%)`;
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
        <h2 class="nf-panel-title">🎒 กระเป๋า · อาวุธ 4 สาย & ชุด 3D [I]</h2>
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
        <div class="nf-section-lbl">อุปกรณ์ที่สวมใส่อยู่ (เปลี่ยนแล้วรูปร่างและท่า 3D เปลี่ยนทันที)</div>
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
    const kit = getWeaponKit(p.weaponKind, p.sweepMod);

    const panel = document.createElement('div');
    panel.className = 'nf-side-panel';
    panel.innerHTML = `
      <div class="nf-panel-head">
        <h2 class="nf-panel-title">⚡ ทักษะ & ค่าสถานะ [K]</h2>
        <button class="nf-close-btn" data-act="close">ปิด [Esc]</button>
      </div>

      <div class="nf-section-lbl">แต้มสถานะคงเหลือ: <span style="color:#facc15;font-size:16px;">${p.statPoints}</span> (คืนแต้มฟรีที่หุ่นซ้อม)</div>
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
            <div class="nf-bag-desc">ความเร็ว: ${d.moveSpeed.toFixed(1)} → <b style="color:#4ade80">${(d.moveSpeed + 0.2).toFixed(1)} m/s</b> · ฟื้นกำลัง +0.8/วิ</div>
          </div>
          <button class="nf-mini-btn" data-stat="agility" ${p.statPoints <= 0 ? 'disabled' : ''}>+1 อัป</button>
        </div>
        <div class="nf-bag-row">
          <div>
            <div class="nf-bag-name">🛡️ ความทนทาน (${p.stats.endurance})</div>
            <div class="nf-bag-desc">HP สูงสุด: ${d.maxHp} → <b style="color:#4ade80">${d.maxHp + 14}</b></div>
          </div>
          <button class="nf-mini-btn" data-stat="endurance" ${p.statPoints <= 0 ? 'disabled' : ''}>+1 อัป</button>
        </div>
      </div>

      <div class="nf-section-lbl">ดัดแปลงท่า [2] กวาดปากซอย & รอยเสียง (LV 3+)</div>
      <div class="nf-bag-list">
        <div class="nf-bag-row ${p.sweepMod === 'wide_arc' ? 'equipped' : ''}">
          <div>
            <div class="nf-bag-name">🌀 มุมกวาดกว้างขึ้น +30° (180°)</div>
            <div class="nf-bag-desc">ขยายพัดกวาดปากซอยคลุมศัตรูโอบข้าง</div>
          </div>
          <button class="nf-mini-btn" data-mod="wide_arc" ${p.level < 3 || p.sweepMod === 'wide_arc' ? 'disabled' : ''}>
            ${p.sweepMod === 'wide_arc' ? 'เลือกอยู่ ✓' : p.level < 3 ? 'ต้อง LV 3' : 'เลือก'}
          </button>
        </div>
        <div class="nf-bag-row ${p.sweepMod === 'long_trace' ? 'equipped' : ''}">
          <div>
            <div class="nf-bag-name">📻 รอยเสียง [Q] อยู่นานขึ้น +1 วิ (4 วิ)</div>
            <div class="nf-bag-desc">มีผลกับรอยเสียงของทุกอาวุธและตอนแชร์ให้เพื่อนในปาร์ตี้!</div>
          </div>
          <button class="nf-mini-btn" data-mod="long_trace" ${p.level < 3 || p.sweepMod === 'long_trace' ? 'disabled' : ''}>
            ${p.sweepMod === 'long_trace' ? 'เลือกอยู่ ✓' : p.level < 3 ? 'ต้อง LV 3' : 'เลือก'}
          </button>
        </div>
      </div>

      <div class="nf-section-lbl">ชุดท่าของอาวุธปัจจุบัน: ${kit.nameTh} (${kit.roleTh})</div>
      <div class="nf-bag-list">
        ${kit.skills
          .map(
            (sp, i) => `
          <div class="nf-bag-row">
            <div>
              <div class="nf-bag-name">[${i + 1}] ${sp.nameTh} (${sp.staminaCost} กำลัง · CD ${sp.cooldown} วิ)</div>
              <div class="nf-bag-desc">${sp.descTh ?? ''}</div>
            </div>
          </div>`
          )
          .join('')}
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
    // แปลงพิกัดโลก X (-22..78 = 100m) -> 16..444, Z (-15..15) -> 20..220
    const mx = (x: number) => 16 + ((x + 22) / 100) * 428;
    const mz = (z: number) => 20 + ((z + 15) / 30) * 200;

    const panel = document.createElement('div');
    panel.className = 'nf-side-panel';
    panel.innerHTML = `
      <div class="nf-panel-head">
        <h2 class="nf-panel-title">🗺️ แผนที่ 4 โซน เมืองท่าศิลาเวหา [M]</h2>
        <button class="nf-close-btn" data-act="close">ปิด [Esc]</button>
      </div>

      <svg class="nf-map-svg" viewBox="0 0 460 240">
        <rect x="${mx(-22)}" y="20" width="${mx(4) - mx(-22)}" height="200" fill="#172336" stroke="#38bdf8" stroke-width="1.4" />
        <rect x="${mx(4)}" y="20" width="${mx(30) - mx(4)}" height="200" fill="#1e1b24" stroke="#f59e0b" stroke-width="1.4" />
        <rect x="${mx(30)}" y="20" width="${mx(52) - mx(30)}" height="200" fill="#123135" stroke="#4ade80" stroke-width="1.4" />
        <rect x="${mx(52)}" y="20" width="${mx(78) - mx(52)}" height="200" fill="#0d2638" stroke="#22d3ee" stroke-width="1.4" />

        <!-- ทางเดินน้ำขึ้น-ลง ท่าเรือ -->
        <rect x="${mx(62)}" y="${mz(-15)}" width="${mx(70.6) - mx(62)}" height="${mz(-6.4) - mz(-15)}" fill="${state.tideHigh ? '#0c4a6e' : '#78350f'}" opacity="0.85" />
        <rect x="${mx(62)}" y="${mz(6.4)}" width="${mx(70.6) - mx(62)}" height="${mz(15) - mz(6.4)}" fill="${state.tideHigh ? '#0c4a6e' : '#78350f'}" opacity="0.85" />
        <rect x="${mx(62)}" y="${mz(-2.6)}" width="${mx(70.6) - mx(62)}" height="${mz(2.6) - mz(-2.6)}" fill="#475569" />

        <text x="${mx(-9)}" y="36" fill="#7dd3fc" font-size="10" text-anchor="middle" font-weight="700">1. ลานวิทยุ</text>
        <text x="${mx(17)}" y="36" fill="#fcd34d" font-size="10" text-anchor="middle" font-weight="700">2. ตลาดใต้ราง</text>
        <text x="${mx(41)}" y="36" fill="#86efac" font-size="10" text-anchor="middle" font-weight="700">3. ฟุตซอล</text>
        <text x="${mx(65)}" y="36" fill="#67e8f9" font-size="10" text-anchor="middle" font-weight="700">4. ท่าเรือ</text>

        <circle cx="${mx(-14.4)}" cy="${mz(-9.9)}" r="4.5" fill="#ef4444" />
        <circle cx="${mx(-5.4)}" cy="${mz(2.2)}" r="4" fill="#38bdf8" />
        <circle cx="${mx(-14.2)}" cy="${mz(-1.0)}" r="4" fill="#f97316" />
        <circle cx="${mx(20.0)}" cy="${mz(-11.6)}" r="4" fill="${state.flags.breakerFlipped ? '#4ade80' : '#ef4444'}" />
        <circle cx="${mx(44.5)}" cy="${mz(0)}" r="5" fill="${state.flags.bossDefeated ? '#64748b' : '#f43f5e'}" />
        <circle cx="${mx(58.6)}" cy="${mz(-7.2)}" r="4" fill="#4ade80" />
        <text x="${mx(58.6)}" y="${mz(-7.2) + 12}" fill="#86efac" font-size="8" text-anchor="middle">ฝน</text>
        <circle cx="${mx(74.5)}" cy="${mz(0.5)}" r="5" fill="${state.flags.pierBossDefeated ? '#64748b' : '#f59e0b'}" />
        <text x="${mx(74.5)}" y="${mz(0.5) + 13}" fill="#fde68a" font-size="8" text-anchor="middle">คนคุมเครน</text>

        <!-- ตำแหน่งเพื่อนปาร์ตี้ + ตัวเรา -->
        ${state.players
          .map((pl) => {
            const isMe = pl.id === p.id;
            return `<circle cx="${mx(pl.x)}" cy="${mz(pl.z)}" r="${isMe ? 5.2 : 4.2}" fill="${isMe ? '#facc15' : '#38bdf8'}" stroke="#fff" stroke-width="1.8" />`;
          })
          .join('')}
      </svg>

      <div style="font-size:13px;color:#cbd5e1;line-height:1.6;">
        <div>🌊 <b>ระดับน้ำท่าเรือ:</b> ${state.tideHigh ? '<span style="color:#fb7185">น้ำขึ้น (ทางไม้ต่ำจมน้ำ — ใช้สะพานกลาง)</span>' : '<span style="color:#4ade80">น้ำลง (เดินอ้อมทางไม้ต่ำเหนือ–ใต้ได้)</span>'}</div>
        <div>🟡 <b>จุดสีเหลือง:</b> ตัวคุณ (${p.x.toFixed(1)}m, ${p.z.toFixed(1)}m) · 🔵 <b>จุดสีฟ้า:</b> เพื่อนในปาร์ตี้</div>
      </div>
    `;

    this.root.appendChild(panel);
    panel.querySelector('[data-act="close"]')?.addEventListener('click', () => this.cb.onClosePanel());
  }

  private renderCoop(state: WorldState): void {
    const p = state.player;
    const net = this.netStatus;

    const panel = document.createElement('div');
    panel.className = 'nf-side-panel';
    panel.innerHTML = `
      <div class="nf-panel-head">
        <h2 class="nf-panel-title">👥 ปาร์ตี้ออนไลน์ Co-op (2–4 คน) [P]</h2>
        <button class="nf-close-btn" data-act="close">ปิด [Esc]</button>
      </div>

      ${net.error ? `<div style="background:rgba(225,29,72,0.18);border:1px solid #f43f5e;border-radius:8px;padding:8px 10px;font-size:12px;color:#fecdd3;">⚠️ ${escapeHtml(net.error)}</div>` : ''}

      ${
        net.connected
          ? `
        <div class="nf-slot-card" style="border-color:#4ade80;">
          <div class="nf-slot-lbl">🟢 เชื่อมต่อ Authoritative Server แล้ว</div>
          <div class="nf-slot-val" style="font-size:18px;color:#facc15;">รหัสห้อง: ${escapeHtml(net.roomCode ?? '')} (${state.players.length}/4 คน)</div>
          <div style="font-size:12px;color:#94a3b8;margin-top:4px;">เปิดแท็บเบราว์เซอร์อีกหน้าแล้วกรอกรหัส <b>${escapeHtml(net.roomCode ?? '')}</b> เพื่อทดสอบเล่น Co-op ด้วยกันได้เลย!</div>
        </div>
        <button class="nf-secondary-btn" data-act="leave-room">ออกจากห้อง (กลับโหมดเล่นเดี่ยว)</button>
      `
          : `
        <div style="font-size:13px;color:#cbd5e1;line-height:1.5;">
          เซิร์ฟเวอร์ Authoritative ตรวจตำแหน่ง ระยะโจมตี คูลดาวน์ การใช้รอยเสียง [Q] ร่วมกัน และแบ่งรางวัลให้สายรักษา/ป้องกัน (รันที่ <code>ws://127.0.0.1:8787</code>)
        </div>
        <button class="nf-primary-btn" data-act="create-room">✨ สร้างห้อง Co-op ใหม่ (2–4 คน)</button>
        <div style="display:flex;gap:8px;">
          <input class="nf-input" data-el="room-code-input" maxlength="6" placeholder="กรอกรหัสห้อง 4 หลัก เช่น 4821" />
          <button class="nf-mini-btn" data-act="join-room" style="padding:0 16px;">เข้าร่วม</button>
        </div>
      `
      }

      <div>
        <div class="nf-section-lbl">การตั้งค่าการเล่นเป็นทีม</div>
        <div class="nf-bag-list">
          <div class="nf-bag-row">
            <div>
              <div class="nf-bag-name">📻 แชร์รอยเสียง [Q] ให้เพื่อนกดใช้ร่วมได้</div>
              <div class="nf-bag-desc">เพื่อนกด Q ระเบิดรอยเสียงของคุณได้ (เกิดผลครั้งเดียวเมื่อกดพร้อมกัน)</div>
            </div>
            <button class="nf-mini-btn" data-act="toggle-share">${p.shareTraceWithParty ? 'เปิดอยู่ ✓' : 'ปิด'}</button>
          </div>
          <div class="nf-bag-row">
            <div>
              <div class="nf-bag-name">✨ ลดเอฟเฟกต์ท่าโจมตีของเพื่อน</div>
              <div class="nf-bag-desc">ลดแสงสกิลเพื่อนลง 75% โดยยังคงคำเตือนอันตรายศัตรูชัด 100%</div>
            </div>
            <button class="nf-mini-btn" data-act="toggle-ally-vfx">${state.allyVfxReduced ? 'ลดอยู่ ✓' : 'ปกติ'}</button>
          </div>
        </div>
      </div>

      <div>
        <div class="nf-section-lbl">สมาชิกในห้องและส่วนร่วมทีม (แบ่งรางวัลให้สายฮีล/ป้องกัน!)</div>
        <div class="nf-bag-list">
          ${state.players
            .map((pl) => {
              const kit = getWeaponKit(pl.weaponKind, pl.sweepMod);
              return `
                <div class="nf-bag-row ${pl.id === p.id ? 'equipped' : ''}">
                  <div>
                    <div class="nf-bag-name">${escapeHtml(pl.name)} (LV ${pl.level}) · ${escapeHtml(kit.nameTh)}</div>
                    <div class="nf-bag-desc">⚔️ ดาเมจ ${pl.contribution.damage} · 💚 ฮีล/โล่ ${pl.contribution.healing} · 🛡️ ป้องกัน ${pl.contribution.blocked}</div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    `;

    this.root.appendChild(panel);
    panel.querySelector('[data-act="close"]')?.addEventListener('click', () => this.cb.onClosePanel());
    panel.querySelector('[data-act="create-room"]')?.addEventListener('click', () => this.cb.onCreateCoopRoom());
    panel.querySelector('[data-act="leave-room"]')?.addEventListener('click', () => this.cb.onLeaveCoopRoom());
    panel.querySelector('[data-act="join-room"]')?.addEventListener('click', () => {
      const code = panel.querySelector<HTMLInputElement>('[data-el="room-code-input"]')?.value.trim() || '';
      if (code) this.cb.onJoinCoopRoom(code);
    });
    panel.querySelector('[data-act="toggle-share"]')?.addEventListener('click', () => {
      this.cb.onToggleShareTrace();
      this.render(state, false);
    });
    panel.querySelector('[data-act="toggle-ally-vfx"]')?.addEventListener('click', () => {
      this.cb.onToggleAllyVfx();
      this.render(state, false);
    });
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
