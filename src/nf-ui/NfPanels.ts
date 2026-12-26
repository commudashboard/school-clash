// หน้าต่าง UI ภาษาไทย Phase 2:
// - สร้างตัวละคร, กระเป๋าเปลี่ยนอาวุธ 4 สาย & ชุด 3D [I], ทักษะ & สเตตัส [K], แผนที่ 5 โซน + น้ำขึ้นลง [M], และปาร์ตี้ Co-op 2–8 คน [P]!

import { getDerivedStats } from '../nf/combat';
import {
  canLearn,
  getClassTitle,
  forgeCost,
  FORGE_CAP,
  JOB_PROMOTIONS,
  JOB_TIER2_KILLS,
  JOB_TIER2_LEVEL,
  JOB_TIER3_KILLS,
  JOB_TIER3_LEVEL,
  NODES,
  skillCooldown,
  type Choice
} from '../nf/training';
import { FACTIONS, getItemBuyPrice, getItemDef, getItemSellPrice, SHOP_ITEM_IDS } from '../nf/data/items';
import { ZONE_WARP_POINTS } from '../nf/data/mapData';
import { getWeaponKit } from '../nf/data/weapons';
import type { NetStatus } from '../nf/netClient';
import { PlazaPanel, escapeHtml } from './Plaza';
import type { CommunityAction } from '../nf/community';
import { getItemQty, isSoulboundItem, isZoneWarpUnlocked } from '../nf/progression';
import {
  CONTROL_LABELS_TH,
  defaultControls,
  formatKeyCode,
  rebindControlKey,
  type ControlAction,
  type ControlsConfig
} from './keybinds';
import type {
  AppearanceConfig,
  DialoguePrompt,
  ModelPartSource,
  PlayerStats,
  SkillModId,
  WorldState,
  ZoneId
} from '../nf/types';

export type ActivePanelKind = 'create' | 'inventory' | 'skills' | 'map' | 'coop' | 'shop' | 'storage' | 'controls' | null;

export interface PanelCallbacks {
  onAuthenticate: (mode: 'register' | 'login', username: string, password: string) => void;
  onSignOut: () => void;
  onCommunity: (cmd: CommunityAction) => void;
  onStartNewGame: () => void;
  onLoadSavedGame: () => void;
  onUpdateAppearance: (name: string | undefined, appearance: Partial<AppearanceConfig>) => void;
  onEquipItem: (itemId: string) => void;
  onUnequipBack: () => void;
  onUseConsumable: (itemId: string) => void;
  onBuyItem: (itemId: string, qty: number) => void;
  onSellItem: (itemId: string, qty: number) => void;
  onStorageDeposit: (itemId: string, qty: number) => void;
  onStorageWithdraw: (itemId: string, qty: number) => void;
  onPromoteJob: (branch?: 'a' | 'b') => void;
  onWarpZone: (zone: ZoneId) => void;
  onUpdateControls: (cfg: ControlsConfig) => void;
  getControls: () => ControlsConfig;
  onRotateHero: () => void;
  onDevelop: (choice: Choice) => void;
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
  private accountTab: 'guest' | 'register' | 'login' = 'guest';
  private lastUsername = '';
  readonly plaza = new PlazaPanel();
  public activePanel: ActivePanelKind = 'create';
  public activeDialogue: DialoguePrompt | null = null;
  private netStatus: NetStatus = { connected: false, roomCode: null, playerId: null, error: null };
  private capturingAction: ControlAction | null = null;

  constructor(
    private readonly root: HTMLElement,
    private readonly cb: PanelCallbacks
  ) {}

  public isCapturingKey(): boolean {
    return this.capturingAction !== null;
  }

  public consumeCapturedKey(code: string, state: WorldState): boolean {
    if (!this.capturingAction) return false;
    const action = this.capturingAction;
    this.capturingAction = null;
    if (code !== 'Escape') {
      const next = rebindControlKey(this.cb.getControls(), action, code);
      if (next) this.cb.onUpdateControls(next);
    }
    this.render(state, false);
    return true;
  }

  public setNetStatus(status: NetStatus, state: WorldState): void {
    if (status.account) this.accountTab = 'login';
    this.plaza.tab = 0;
    this.netStatus = status;
    if (this.activePanel === 'coop') this.render(state, false);
  }

  public openPanel(kind: ActivePanelKind, state: WorldState, hasSave: boolean): void {
    const changed = this.activePanel !== kind;
    this.activePanel = kind;
    this.capturingAction = null;
    if (changed) this.root.querySelector('.nf-side-panel')?.scrollTo(0, 0);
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
    const scroll = this.root.querySelector('.nf-side-panel')?.scrollTop;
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
    } else if (this.activePanel === 'shop') {
      this.renderShop(state);
    } else if (this.activePanel === 'storage') {
      this.renderStorage(state);
    } else if (this.activePanel === 'controls') {
      this.renderControls(state);
    }
    const currentPanel = this.root.querySelector('.nf-side-panel');
    if (scroll && currentPanel) currentPanel.scrollTop = scroll;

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
          <div style="font-size:12px;color:#94a3b8;">4 สายอาวุธ · ผจญภัย Co-op · ศึกส่งสัญญาณกลับบ้าน</div>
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
        <h2 class="nf-panel-title">🎒 อุปกรณ์และตีบวก [I]</h2>
        <div style="display:flex;gap:6px;">
          <button class="nf-mini-btn" data-act="rotate">🔄 หมุนดูชุด 3D</button>
          <button class="nf-close-btn" data-act="close">ปิด [Esc]</button>
        </div>
      </div>

      <div class="nf-stat-summary">
        <div><div class="num">${d.maxHp}</div><div class="lbl">พลังชีวิต</div></div>
        <div><div class="num">+${d.atkBonus}</div><div class="lbl">โจมตี</div></div>
        <div><div class="num">${d.defense}</div><div class="lbl">ป้องกัน</div></div>
        <div><div class="num" style="color:#facc15">${p.credits} ₡</div><div class="lbl">เครดิตคลื่น</div></div>
      </div>
      <div class="nf-bag-desc" style="text-align:center;">
        คริ <b>${Math.round(d.critRate * 100)}%</b> (×${d.critMult.toFixed(2)}) · แม่นยำ <b>${d.accuracy}</b> · หลบหลีก <b>${d.evasion}</b> · พลังสกิล <b>+${d.skillPower}</b>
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
        <div class="nf-section-lbl">ตีบวกสำเร็จแน่นอน · เศษโลหะ ${scrap} · แกนสัญญาณ ${getItemQty(state,'signal_core')}</div>
        <div class="nf-bag-list">
          ${(['weapon','armor'] as const).map(slot=>{
            const weapon = slot==='weapon';
            const rank = weapon ? p.training.paths[p.weaponKind].forge : p.training.armor;
            const cost = forgeCost(rank);
            const ok = rank<FORGE_CAP && scrap>=cost.scrap && getItemQty(state,'signal_core')>=cost.cores;
            return `<div class="nf-bag-row"><div>
              <div class="nf-bag-name">${weapon ? getClassTitle(p) : 'เกราะทุกชุด'} +${rank} · ${weapon ? 'โจมตี' : 'ป้องกัน'} +${rank}</div>
              <div class="nf-bag-desc">${rank>=FORGE_CAP?'ระดับสูงสุด':'ใช้เศษโลหะ '+cost.scrap+' และแกนสัญญาณ '+cost.cores}</div>
              </div><button class="nf-mini-btn" data-forge="${slot}" ${ok?'':'disabled'}>ตีบวก</button></div>`;
          }).join('')}
        </div>
        <div class="nf-bag-desc">รับแกนจากช่างเชื่อม กะลาสี บอส และศัตรูชานชาลา ระดับอาวุธแยกตามสาย เกราะใช้ร่วมทุกชุด</div>
        ${p.weaponUpgradeLevel===0 && scrap>=2 ? '<div class="nf-bag-desc">ภารกิจลุงเมฆต้องใช้เศษโลหะ 5 ชิ้น ควรเก็บไว้ก่อนตีบวก</div>' : ''}
        <div class="nf-section-lbl">ของในกระเป๋า</div>
        <div class="nf-bag-list" data-el="bag-list"></div>
      </div>
    `;

    this.root.appendChild(panel);
    panel.querySelector('[data-act="close"]')?.addEventListener('click', () => this.cb.onClosePanel());
    panel.querySelector('[data-act="rotate"]')?.addEventListener('click', () => this.cb.onRotateHero());
    panel.querySelectorAll<HTMLButtonElement>('[data-forge]').forEach(btn=>{
      btn.onclick = () => this.cb.onDevelop(btn.dataset.forge as Choice);
    });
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
      } else if (def.category === 'consumable') {
        const btn = document.createElement('button');
        btn.className = 'nf-mini-btn';
        btn.disabled = p.potionCd > 0;
        btn.textContent = p.potionCd > 0 ? `${p.potionCd.toFixed(1)}s` : 'ใช้';
        btn.addEventListener('click', () => {
          this.cb.onUseConsumable(entry.itemId);
          this.render(state, false);
        });
        row.appendChild(btn);
      } else if (def.category === 'book') {
        const known = p.learnedBooks.includes(entry.itemId);
        const btn = document.createElement('button');
        btn.className = 'nf-mini-btn';
        btn.disabled = known;
        btn.textContent = known ? 'เรียนแล้ว ✓' : '📖 เรียน';
        btn.addEventListener('click', () => {
          this.cb.onUseConsumable(entry.itemId);
          this.render(state, false);
        });
        row.appendChild(btn);
      }
      bagList.appendChild(row);
    }
  }

  private renderSkills(state: WorldState): void {
    const p = state.player;
    const path = p.training.paths[p.weaponKind];
    const job = p.training.jobs[p.weaponKind];
    const jobSpec = JOB_PROMOTIONS[p.weaponKind];
    const d = getDerivedStats(p);
    const kit = getWeaponKit(p.weaponKind, p.sweepMod);

    const canTier2 = job.tier === 1 && p.level >= JOB_TIER2_LEVEL && path.kills >= JOB_TIER2_KILLS;
    const canTier3 = job.tier === 2 && p.level >= JOB_TIER3_LEVEL && path.kills >= JOB_TIER3_KILLS;

    const jobCardHtml =
      job.tier === 1
        ? `
        <div class="nf-bag-list">
          <div class="nf-bag-row">
            <div>
              <div class="nf-bag-name">🎖️ ขั้น 2 สาย A: ${jobSpec.tier2A.nameTh}</div>
              <div class="nf-bag-desc">${jobSpec.tier2A.descTh} (ต้องการ LV ${JOB_TIER2_LEVEL} · กำจัด ${JOB_TIER2_KILLS} ตัว)</div>
            </div>
            <button class="nf-mini-btn" data-promote="a" ${canTier2 ? '' : 'disabled'}>เลื่อนขั้น A</button>
          </div>
          <div class="nf-bag-row">
            <div>
              <div class="nf-bag-name">🎖️ ขั้น 2 สาย B: ${jobSpec.tier2B.nameTh}</div>
              <div class="nf-bag-desc">${jobSpec.tier2B.descTh} (ต้องการ LV ${JOB_TIER2_LEVEL} · กำจัด ${JOB_TIER2_KILLS} ตัว)</div>
            </div>
            <button class="nf-mini-btn" data-promote="b" ${canTier2 ? '' : 'disabled'}>เลื่อนขั้น B</button>
          </div>
        </div>`
        : job.tier === 2
          ? `
        <div class="nf-bag-list">
          <div class="nf-bag-row">
            <div>
              <div class="nf-bag-name">👑 ขั้น 3 ปรมาจารย์: ${jobSpec.tier3.nameTh}</div>
              <div class="nf-bag-desc">${jobSpec.tier3.descTh} (ต้องการ LV ${JOB_TIER3_LEVEL} · กำจัด ${JOB_TIER3_KILLS} ตัว)</div>
            </div>
            <button class="nf-mini-btn" data-promote="3" ${canTier3 ? '' : 'disabled'}>เลื่อนขั้น 3</button>
          </div>
        </div>`
          : `<div class="nf-bag-row equipped"><div><div class="nf-bag-name">👑 อาชีพขั้นสูงสุด: ${jobSpec.tier3.nameTh}</div><div class="nf-bag-desc">${jobSpec.tier3.descTh}</div></div></div>`;

    const panel = document.createElement('div');
    panel.className = 'nf-side-panel';
    panel.innerHTML = `
      <div class="nf-panel-head">
        <h2 class="nf-panel-title">⚡ อาชีพ, ทักษะ &amp; ค่าสถานะ [K]</h2>
        <button class="nf-close-btn" data-act="close">ปิด [Esc]</button>
      </div>

      <div class="nf-section-lbl">${getClassTitle(p)} (ขั้น ${job.tier}) · Lv.${p.level} · ชำนาญ ${path.kills} ตัว</div>
      <div class="nf-bag-desc">คริ ${Math.round(d.critRate * 100)}% (×${d.critMult.toFixed(2)}) · แม่น ${d.accuracy} · หลบ ${d.evasion} · พลังสกิล +${d.skillPower}</div>
      ${jobCardHtml}

      <div class="nf-section-lbl">Skill Tree LV 1–100 (10 ขั้นประจำสายอาวุธ)</div>
      <div class="nf-bag-list">
        ${NODES.map((node, i) => {
          const known = !!(path.mask & (1 << i));
          const ready = canLearn(path.mask, i) && p.level >= node.level && path.kills >= node.kills;
          return `<div class="nf-bag-row ${known ? 'equipped' : ''}">
            <div><div class="nf-bag-name">${node.name} · ${node.text}</div>
            <div class="nf-bag-desc">Lv.${node.level} · กำจัดศัตรูใกล้ตัว ${node.kills} ตัว</div></div>
            <button class="nf-mini-btn" data-learn="${i}" ${ready ? '' : 'disabled'}>${known ? 'เรียนแล้ว' : ready ? 'เรียน' : 'ล็อก'}</button>
          </div>`;
        }).join('')}
      </div>
      <button class="nf-mini-btn" data-learn="reset" ${path.mask ? '' : 'disabled'}>เลือกสาย Skill Tree ใหม่ฟรี</button>

      ${
        p.learnedBooks.length > 0
          ? `<div class="nf-section-lbl">📖 ตำราสกิลถาวรที่เรียนแล้ว (${p.learnedBooks.length}/4)</div>
             <div class="nf-bag-desc">${p.learnedBooks.map((id) => escapeHtml(getItemDef(id)?.nameTh ?? id)).join(' · ')}</div>`
          : ''
      }

      <div class="nf-section-lbl">ค่าสถานะ 4 สาย · แต้มคงเหลือ ${p.statPoints} (คืนฟรีที่หุ่นซ้อม)</div>
      <div class="nf-bag-list">
        <div class="nf-bag-row">
          <div>
            <div class="nf-bag-name">💪 STR แรงโจมตี (${p.stats.power})</div>
            <div class="nf-bag-desc">ATK +${d.atkBonus} → <b style="color:#4ade80">+${d.atkBonus + 2}</b> · แรงคริ +0.5%</div>
          </div>
          <button class="nf-mini-btn" data-stat="power" ${p.statPoints <= 0 ? 'disabled' : ''}>+1 STR</button>
        </div>
        <div class="nf-bag-row">
          <div>
            <div class="nf-bag-name">🏃 DEX คล่องตัว/แม่น/คริ (${p.stats.agility})</div>
            <div class="nf-bag-desc">แม่น ${d.accuracy} · หลบ ${d.evasion} · คริ +0.6% · เร็ว ${d.moveSpeed.toFixed(1)}m/s</div>
          </div>
          <button class="nf-mini-btn" data-stat="agility" ${p.statPoints <= 0 ? 'disabled' : ''}>+1 DEX</button>
        </div>
        <div class="nf-bag-row">
          <div>
            <div class="nf-bag-name">🔮 INT คลื่นสัญญาณ (${p.stats.intellect ?? 0})</div>
            <div class="nf-bag-desc">พลังสกิล +${d.skillPower} → <b style="color:#4ade80">+${d.skillPower + 3}</b> · กำลัง +3 · ฮีล/โล่ +2 · คริ +0.4%</div>
          </div>
          <button class="nf-mini-btn" data-stat="intellect" ${p.statPoints <= 0 ? 'disabled' : ''}>+1 INT</button>
        </div>
        <div class="nf-bag-row">
          <div>
            <div class="nf-bag-name">🛡️ VIT ความทนทาน (${p.stats.endurance})</div>
            <div class="nf-bag-desc">HP ${d.maxHp} → <b style="color:#4ade80">${d.maxHp + 14}</b> · DEF +0.7 · หลบ +0.3</div>
          </div>
          <button class="nf-mini-btn" data-stat="endurance" ${p.statPoints <= 0 ? 'disabled' : ''}>+1 VIT</button>
        </div>
      </div>

      <div class="nf-section-lbl">ดัดแปลงท่า [2] กวาดปากซอย &amp; รอยเสียง (LV 3+)</div>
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
              <div class="nf-bag-name">[${i + 1}] ${sp.nameTh} (${sp.staminaCost} กำลัง · CD ${skillCooldown(p, sp.cooldown)} วิ)</div>
              <div class="nf-bag-desc">${sp.descTh ?? ''}</div>
            </div>
          </div>`
          )
          .join('')}
      </div>
    `;

    this.root.appendChild(panel);
    panel.querySelector('[data-act="close"]')?.addEventListener('click', () => this.cb.onClosePanel());
    panel.querySelectorAll<HTMLButtonElement>('[data-promote]').forEach((btn) => {
      btn.onclick = () => {
        const b = btn.dataset.promote;
        this.cb.onPromoteJob(b === 'a' || b === 'b' ? b : undefined);
        this.render(state, false);
      };
    });
    panel.querySelectorAll<HTMLButtonElement>('[data-learn]').forEach((btn) => {
      btn.onclick = () => this.cb.onDevelop(btn.dataset.learn === 'reset' ? 'reset' : (Number(btn.dataset.learn) as Choice));
    });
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
    const mx = (x: number) => 16 + ((x + 22) / 124) * 428;
    const mz = (z: number) => 20 + ((z + 15) / 30) * 200;

    const panel = document.createElement('div');
    panel.className = 'nf-side-panel';
    panel.innerHTML = `
      <div class="nf-panel-head">
        <h2 class="nf-panel-title">🗺️ แผนที่ 5 โซน เมืองท่าศิลาเวหา [M]</h2>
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
        <rect x="${mx(78)}" y="20" width="${mx(102)-mx(78)}" height="200" fill="#271934" stroke="#d8b4fe" />
        <text x="${mx(90)}" y="36" fill="#e9d5ff" font-size="10" text-anchor="middle" font-weight="700">5. ชานชาลาร้าง</text>
        <path d="M${mx(81)} 45H${mx(101)} M${mx(81)} 49H${mx(101)}" stroke="#d8b4fe" />
        ${state.enemies
          .filter((e) => e.aiPhase !== 'dead' && (e.zone === 'platform' || e.tier === 'elite' || e.tier === 'rare'))
          .map((e) => {
            const fill = e.tier === 'rare' ? '#e879f9' : e.tier === 'elite' ? '#facc15' : '#fb7185';
            const r = e.tier === 'rare' ? 4.4 : e.tier === 'elite' ? 3.8 : 2.8;
            return `<circle cx="${mx(e.x)}" cy="${mz(e.z)}" r="${r}" fill="${fill}"/>`;
          })
          .join('')}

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
        <div>🟡 ตัวคุณ (${p.x.toFixed(1)}m, ${p.z.toFixed(1)}m) · ⭐ จุดสีเหลือง = Elite · 💎 สีม่วง = Rare (LV 95)</div>
      </div>

      <div>
        <div class="nf-section-lbl">⚡ วาร์ปด่วนข้ามโซน (ช่วงเลเวล LV 1–100)</div>
        <div class="nf-bag-list">
          {WARP_ROWS}
        </div>
      </div>
    `;

    const warpHtml = (['courtyard', 'market', 'futsal', 'pier', 'platform'] as const)
      .map((z) => {
        const info = ZONE_WARP_POINTS[z];
        const unlocked = isZoneWarpUnlocked(state, z, p);
        return `<div class="nf-bag-row ${unlocked ? '' : ''}">
          <div>
            <div class="nf-bag-name">${info.labelTh}</div>
            <div class="nf-bag-desc">${unlocked ? 'ปลดล็อกแล้ว · วาร์ปทันที' : `ปลดล็อกที่ LV ${info.minLevel} หรือผ่านโซนก่อนหน้า`}</div>
          </div>
          <button class="nf-mini-btn" data-warp="${z}" ${unlocked ? '' : 'disabled'}>⚡ วาร์ป</button>
        </div>`;
      })
      .join('');
    panel.innerHTML = panel.innerHTML.replace('{WARP_ROWS}', warpHtml);

    this.root.appendChild(panel);
    panel.querySelector('[data-act="close"]')?.addEventListener('click', () => this.cb.onClosePanel());
    panel.querySelectorAll<HTMLButtonElement>('[data-warp]').forEach((btn) => {
      btn.onclick = () => {
        this.cb.onWarpZone(btn.dataset.warp as ZoneId);
        this.cb.onClosePanel();
      };
    });
  }

  private renderShop(state: WorldState): void {
    const p = state.player;
    const eq = p.equipment;
    const panel = document.createElement('div');
    panel.className = 'nf-side-panel';
    panel.innerHTML = `
      <div class="nf-panel-head">
        <h2 class="nf-panel-title">🛒 ร้านเสบียง &amp; ตำราสกิล</h2>
        <button class="nf-close-btn" data-act="close">ปิด [Esc]</button>
      </div>
      <div class="nf-slot-card" style="border-color:#facc15;display:flex;justify-content:space-between;align-items:center;">
        <span class="nf-slot-lbl">💰 เครดิตคลื่นในตัว</span>
        <strong style="font-size:18px;color:#facc15;">${p.credits} ₡</strong>
      </div>
      <div>
        <div class="nf-section-lbl">ซื้อไอเทม (ยา HP/กำลัง · แกนสัญญาณ · ตำราสกิล · ชุด)</div>
        <div class="nf-bag-list" data-el="shop-buy"></div>
      </div>
      <div>
        <div class="nf-section-lbl">ขายของในกระเป๋า (คืนเครดิตคลื่น · ขายได้เฉพาะของที่ไม่ได้สวมใส่)</div>
        <div class="nf-bag-list" data-el="shop-sell"></div>
      </div>
    `;
    this.root.appendChild(panel);
    panel.querySelector('[data-act="close"]')?.addEventListener('click', () => this.cb.onClosePanel());

    const buyBox = panel.querySelector('[data-el="shop-buy"]')!;
    for (const id of SHOP_ITEM_IDS) {
      const def = getItemDef(id);
      if (!def) continue;
      const price = getItemBuyPrice(id);
      const ownedEq = def.category === 'equipment' && getItemQty(state, id, p) > 0;
      const row = document.createElement('div');
      row.className = `nf-bag-row ${def.rarity}`;
      row.innerHTML = `<div><div class="nf-bag-name">${escapeHtml(def.nameTh)} · <span style="color:#facc15">${price} ₡</span></div><div class="nf-bag-desc">${escapeHtml(def.descTh)}</div></div>`;
      const btn = document.createElement('button');
      btn.className = 'nf-mini-btn';
      btn.disabled = ownedEq || p.credits < price;
      btn.textContent = ownedEq ? 'มีแล้ว' : 'ซื้อ ×1';
      btn.onclick = () => {
        this.cb.onBuyItem(id, 1);
        this.render(state, false);
      };
      row.appendChild(btn);
      buyBox.appendChild(row);
    }

    const sellBox = panel.querySelector('[data-el="shop-sell"]')!;
    let anySellable = false;
    for (const entry of p.inventory) {
      const def = getItemDef(entry.itemId);
      if (!def || def.category === 'quest') continue;
      const isEq =
        eq.weapon === entry.itemId ||
        eq.top === entry.itemId ||
        eq.bottom === entry.itemId ||
        eq.shoes === entry.itemId ||
        eq.back === entry.itemId;
      if (isEq || isSoulboundItem(entry.itemId)) continue;
      const sellVal = getItemSellPrice(entry.itemId);
      if (sellVal <= 0) continue;
      anySellable = true;
      const row = document.createElement('div');
      row.className = 'nf-bag-row';
      row.innerHTML = `<div><div class="nf-bag-name">${escapeHtml(def.nameTh)} ×${entry.qty}</div><div class="nf-bag-desc">ขายได้ชิ้นละ +${sellVal} ₡</div></div>`;
      const btn = document.createElement('button');
      btn.className = 'nf-mini-btn';
      btn.textContent = `ขาย +${sellVal} ₡`;
      btn.onclick = () => {
        this.cb.onSellItem(entry.itemId, 1);
        this.render(state, false);
      };
      row.appendChild(btn);
      sellBox.appendChild(row);
    }
    if (!anySellable) {
      sellBox.innerHTML = `<div class="nf-bag-desc">ยังไม่มีไอเทมที่ถอดไว้สำหรับขาย</div>`;
    }
  }

  private renderStorage(state: WorldState): void {
    const p = state.player;
    const eq = p.equipment;
    const panel = document.createElement('div');
    panel.className = 'nf-side-panel';
    panel.innerHTML = `
      <div class="nf-panel-head">
        <h2 class="nf-panel-title">🗄️ ตู้ฝากของวิทยาลัย (${p.storage.length}/30)</h2>
        <button class="nf-close-btn" data-act="close">ปิด [Esc]</button>
      </div>
      <div>
        <div class="nf-section-lbl">ของในตู้ฝากของ (ถอนกลับเข้ากระเป๋า)</div>
        <div class="nf-bag-list" data-el="st-items"></div>
      </div>
      <div>
        <div class="nf-section-lbl">ของในกระเป๋า (ฝากเข้าตู้ · เฉพาะของที่ไม่ได้สวมใส่)</div>
        <div class="nf-bag-list" data-el="st-bag"></div>
      </div>
    `;
    this.root.appendChild(panel);
    panel.querySelector('[data-act="close"]')?.addEventListener('click', () => this.cb.onClosePanel());

    const stBox = panel.querySelector('[data-el="st-items"]')!;
    if (p.storage.length === 0) {
      stBox.innerHTML = `<div class="nf-bag-desc">ยังไม่มีของฝากไว้ในตู้</div>`;
    } else {
      for (const entry of p.storage) {
        const def = getItemDef(entry.itemId);
        if (!def) continue;
        const row = document.createElement('div');
        row.className = `nf-bag-row ${def.rarity}`;
        row.innerHTML = `<div><div class="nf-bag-name">${escapeHtml(def.nameTh)} ×${entry.qty}</div><div class="nf-bag-desc">${escapeHtml(def.descTh)}</div></div>`;
        const btn = document.createElement('button');
        btn.className = 'nf-mini-btn';
        btn.textContent = entry.qty > 1 ? `ถอนทั้งหมด (${entry.qty})` : 'ถอน';
        btn.onclick = () => {
          this.cb.onStorageWithdraw(entry.itemId, entry.qty);
          this.render(state, false);
        };
        row.appendChild(btn);
        stBox.appendChild(row);
      }
    }

    const bagBox = panel.querySelector('[data-el="st-bag"]')!;
    let anyDep = false;
    for (const entry of p.inventory) {
      const def = getItemDef(entry.itemId);
      if (!def || def.category === 'quest') continue;
      const isEq =
        eq.weapon === entry.itemId ||
        eq.top === entry.itemId ||
        eq.bottom === entry.itemId ||
        eq.shoes === entry.itemId ||
        eq.back === entry.itemId;
      if (isEq || isSoulboundItem(entry.itemId)) continue;
      anyDep = true;
      const row = document.createElement('div');
      row.className = 'nf-bag-row';
      row.innerHTML = `<div><div class="nf-bag-name">${escapeHtml(def.nameTh)} ×${entry.qty}</div><div class="nf-bag-desc">${escapeHtml(def.descTh)}</div></div>`;
      const btn = document.createElement('button');
      btn.className = 'nf-mini-btn';
      btn.textContent = entry.qty > 1 ? `ฝาก ×1` : 'ฝากเข้าตู้';
      btn.onclick = () => {
        this.cb.onStorageDeposit(entry.itemId, 1);
        this.render(state, false);
      };
      row.appendChild(btn);
      bagBox.appendChild(row);
    }
    if (!anyDep) {
      bagBox.innerHTML = `<div class="nf-bag-desc">ไม่มีไอเทมที่ฝากได้</div>`;
    }
  }

  private renderControls(state: WorldState): void {
    const cfg = this.cb.getControls();
    const panel = document.createElement('div');
    panel.className = 'nf-side-panel';
    panel.innerHTML = `
      <div class="nf-panel-head">
        <h2 class="nf-panel-title">⚙️ ตั้งค่าปุ่มควบคุม &amp; ช่องคีย์ลัด</h2>
        <button class="nf-close-btn" data-act="close">ปิด [Esc]</button>
      </div>
      <div class="nf-bag-desc">คลิกปุ่มด้านขวาแล้วกดคีย์บอร์ดที่ต้องการเพื่อตั้งค่าใหม่ · และสามารถ <b>ลากสกิลสลับช่อง 1–4</b> บนแถบ Hotbar ด้านล่างได้โดยตรง!</div>
      <div class="nf-bag-list" data-el="bind-list"></div>
      <button class="nf-secondary-btn" data-act="reset-keys">🔄 คืนค่าปุ่มควบคุมและลำดับ Hotbar เริ่มต้น</button>
    `;
    this.root.appendChild(panel);
    panel.querySelector('[data-act="close"]')?.addEventListener('click', () => this.cb.onClosePanel());
    panel.querySelector('[data-act="reset-keys"]')?.addEventListener('click', () => {
      this.capturingAction = null;
      this.cb.onUpdateControls(defaultControls());
      this.render(state, false);
    });

    const list = panel.querySelector('[data-el="bind-list"]')!;
    for (const action of Object.keys(CONTROL_LABELS_TH) as ControlAction[]) {
      const row = document.createElement('div');
      row.className = `nf-bag-row ${this.capturingAction === action ? 'equipped' : ''}`;
      row.innerHTML = `<div><div class="nf-bag-name">${CONTROL_LABELS_TH[action]}</div></div>`;
      const btn = document.createElement('button');
      btn.className = 'nf-mini-btn';
      btn.textContent = this.capturingAction === action ? 'กดปุ่มใหม่...' : `[${formatKeyCode(cfg.keys[action])}]`;
      btn.onclick = () => {
        this.capturingAction = action;
        this.render(state, false);
      };
      row.appendChild(btn);
      list.appendChild(row);
    }
  }

  private renderCoop(state: WorldState): void {
    const p = state.player;
    const net = this.netStatus;
    const account = net.account;
    const character = account?.character;
    const registering = this.accountTab === 'register';
    const accountBox = account ? `
      <div class="nf-profile">
        <div><small>บัญชี · ${escapeHtml(account.username)}</small>
          <strong>${character ? escapeHtml(character.name) + ' · LV ' + character.level + ' · ชนะ ' + character.wins + ' ครั้ง'
            : 'สร้างตัวละคร ' + escapeHtml(p.name) + ' เมื่อเข้าห้องครั้งแรก'}</strong>
        </div>
        <button class="nf-mini-btn" data-act="logout">ออกจากระบบ</button>
      </div>` : `
      <nav class="pl-nav" aria-label="เลือกวิธีเข้าห้อง">
        <button data-mode="guest" class="${this.accountTab === 'guest' ? 'active' : ''}">ผู้เยี่ยมชม</button>
        <button data-mode="login" class="${this.accountTab === 'login' ? 'active' : ''}">เข้าสู่ระบบ</button>
        <button data-mode="register" class="${registering ? 'active' : ''}">สมัครบัญชี</button>
      </nav>`;
    const credentials = `
      <form class="nf-account-form" data-el="account-form">
        <p>${registering ? 'บัญชีใหม่เริ่มที่เลเวล 1 แยกจากตัวละครผู้เยี่ยมชมและเซฟเล่นเดี่ยว ใช้รหัสผ่านเฉพาะเกมนี้' :
          'กลับมาใช้ตัวละครและอุปกรณ์เดิมบนเซิร์ฟเวอร์นี้ได้ แม้เปลี่ยนเบราว์เซอร์'}</p>
        <label>ชื่อบัญชี<input class="nf-input" name="username" autocomplete="username" required pattern="[A-Za-z0-9_]{3,24}" maxlength="24" placeholder="ภาษาอังกฤษ ตัวเลข หรือ _ จำนวน 3–24 ตัว" value="${escapeHtml(this.lastUsername)}"></label>
        <label>รหัสผ่าน<input class="nf-input" type="password" name="password" autocomplete="${registering ? 'new-password' : 'current-password'}" required minlength="12" maxlength="128" placeholder="12–128 ตัวอักษร"></label>
        ${registering ? '<label>ยืนยันรหัสผ่าน<input class="nf-input" type="password" name="confirm" autocomplete="new-password" required maxlength="128"></label>' : ''}
        <button class="nf-primary-btn" type="submit">${registering ? 'สมัครบัญชีใหม่' : 'เข้าสู่ระบบเพื่อเลือกห้อง'}</button>
      </form>`;

    const panel = document.createElement('div');
    panel.className = 'nf-side-panel';
    panel.innerHTML = `
      <div class="nf-panel-head">
        <h2 class="nf-panel-title">ลานวิทยุ · ออนไลน์ [P]</h2>
        <button class="nf-close-btn" data-act="close">ปิด [Esc]</button>
      </div>

      ${net.error ? `<div style="background:rgba(225,29,72,0.18);border:1px solid #f43f5e;border-radius:8px;padding:8px 10px;font-size:12px;color:#fecdd3;">⚠️ ${escapeHtml(net.error)}</div>` : ''}

      ${
        net.connected
          ? `
        <div class="nf-slot-card" style="border-color:#4ade80;">
          <div class="nf-slot-lbl">เชื่อมต่อแล้ว · ${account ? 'บัญชี ' + escapeHtml(account.username) : 'ผู้เยี่ยมชม'}</div>
          <div class="nf-slot-val" style="font-size:18px;color:#facc15;">รหัสห้อง: ${escapeHtml(net.roomCode ?? '')} (${state.players.length}/8 คน)</div>
          <div style="font-size:12px;color:#94a3b8;margin-top:4px;">เปิดแท็บเบราว์เซอร์อีกหน้าแล้วกรอกรหัส <b>${escapeHtml(net.roomCode ?? '')}</b> เพื่อทดสอบเล่น Co-op ด้วยกันได้เลย!</div>
        </div>
        <button class="nf-secondary-btn" data-act="leave-room">${account ? 'ออกจากห้องและออกจากระบบ' : 'ออกจากห้อง'} · กลับโหมดเล่นเดี่ยว</button>
      `
          : net.busy ? '<div class="nf-profile" role="status">กำลังติดต่อเซิร์ฟเวอร์… <button class="nf-mini-btn" data-act="logout">ยกเลิก</button></div>'
          : !account && this.accountTab !== 'guest' ? accountBox + credentials : accountBox + `
        <div style="font-size:13px;color:#cbd5e1;line-height:1.5;">
          สร้างหรือเข้าห้องเพื่อพบเพื่อนจากทุกห้อง เข้าชมรม แลกของ หรือแข่งคุ้มกันรถวิทยุ เซฟออนไลน์แยกจากเกมเล่นเดี่ยว
        </div>
        <button class="nf-primary-btn" data-act="create-room">✨ สร้างห้อง Co-op ใหม่ (2–8 คน)</button>
        <div style="display:flex;gap:8px;">
          <input class="nf-input" data-el="room-code-input" maxlength="4" inputmode="numeric" placeholder="กรอกรหัสห้อง 4 หลัก เช่น 4821" />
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
    panel.querySelector('[data-act="logout"]')?.addEventListener('click', () => this.cb.onSignOut());
    panel.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(btn => {
      btn.onclick = () => {
        this.accountTab = btn.dataset.mode as typeof this.accountTab;
        this.netStatus = {...this.netStatus, error: null};
        panel.scrollTop = 0;
        this.render(state, false);
      };
    });
    const form = panel.querySelector<HTMLFormElement>('[data-el="account-form"]');
    if (form) {
      const repeat = form.querySelector<HTMLInputElement>('[name="confirm"]');
      form.oninput = () => repeat?.setCustomValidity('');
      form.onsubmit = ev => {
        ev.preventDefault();
        const password = form.querySelector<HTMLInputElement>('[name="password"]')!;
        if (repeat && password.value !== repeat.value) {
          repeat.setCustomValidity('รหัสผ่านไม่ตรงกัน');
          repeat.reportValidity();
          return;
        }
        this.lastUsername = form.querySelector<HTMLInputElement>('[name="username"]')!.value;
        this.cb.onAuthenticate(registering ? 'register' : 'login', this.lastUsername, password.value);
        form.reset();
      };
    }
    if (net.connected) this.plaza.mount(panel, state, this.cb.onCommunity, () => {
      panel.scrollTop = 0;
      this.render(state, false);
    });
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
