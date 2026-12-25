// HUD ภาษาไทยสำหรับ "คืนคลื่นซ้อน"
// แสดง HP, กำลัง, EXP, เป้าหมาย+เลือดศัตรู, สกิล 1–2 (ซ่อน 3–4 ที่ยังไม่เปิด), รอยเสียง Q + ตัวนับเวลา, เป้าหมายภารกิจ

import { getZoneAt, getZoneNameTh, WORLD_NPCS } from '../nf/data/mapData';
import { getQuestObjective } from '../nf/data/quests';
import { getItemQty } from '../nf/progression';
import type { WorldState } from '../nf/types';

export interface HudActions {
  onBasicAttack: () => void;
  onUseSkill: (slot: 1 | 2) => void;
  onDash: () => void;
  onTriggerTrace: () => void;
  onInteract: () => void;
  onTogglePanel: (panel: 'inventory' | 'skills' | 'map') => void;
  onToggleShake: () => void;
  onToggleMute: () => boolean;
  onManualSave: () => void;
}

export class NfHud {
  private nameEl!: HTMLElement;
  private lvEl!: HTMLElement;
  private hpFillEl!: HTMLElement;
  private hpTxtEl!: HTMLElement;
  private stFillEl!: HTMLElement;
  private stTxtEl!: HTMLElement;
  private expFillEl!: HTMLElement;
  private expTxtEl!: HTMLElement;
  private zoneEl!: HTMLElement;
  private questEl!: HTMLElement;
  private targetBoxEl!: HTMLElement;
  private targetNameEl!: HTMLElement;
  private targetHpTxtEl!: HTMLElement;
  private targetHpFillEl!: HTMLElement;
  private radioEl!: HTMLElement;
  private interactEl!: HTMLElement;
  private s1Btn!: HTMLButtonElement;
  private s1CdEl!: HTMLElement;
  private s2Btn!: HTMLButtonElement;
  private s2CdEl!: HTMLElement;
  private qBtn!: HTMLButtonElement;
  private qStateEl!: HTMLElement;
  private spBadgeEl!: HTMLElement;
  private invBtn!: HTMLButtonElement;
  private skBtn!: HTMLButtonElement;
  private mapBtn!: HTMLButtonElement;
  private shakeBtn!: HTMLButtonElement;
  private muteBtn!: HTMLButtonElement;
  private toastWrapEl!: HTMLElement;

  private radioHideTimer = 0;
  private toasts: Array<{ el: HTMLElement; life: number }> = [];

  constructor(
    private readonly root: HTMLElement,
    private readonly actions: HudActions,
    initialMuted: boolean
  ) {
    this.mount(initialMuted);
  }

  private mount(initialMuted: boolean): void {
    this.root.innerHTML = `
      <div class="nf-top-left">
        <div class="nf-hero-head">
          <span class="nf-hero-name" data-el="name">กานต์</span>
          <span class="nf-lv-pill" data-el="lv">LV 1</span>
        </div>
        <div class="nf-bar">
          <div class="nf-bar-fill hp" data-el="hp-fill" style="width:100%"></div>
          <div class="nf-bar-txt"><span>HP</span><span data-el="hp-txt">120 / 120</span></div>
        </div>
        <div class="nf-bar">
          <div class="nf-bar-fill st" data-el="st-fill" style="width:100%"></div>
          <div class="nf-bar-txt"><span>กำลัง</span><span data-el="st-txt">100 / 100</span></div>
        </div>
        <div class="nf-bar sm">
          <div class="nf-bar-fill exp" data-el="exp-fill" style="width:0%"></div>
          <div class="nf-bar-txt"><span>EXP</span><span data-el="exp-txt">0 / 110</span></div>
        </div>
        <div class="nf-zone-tag">
          <span data-el="zone">ลานวิทยุของวิทยาลัย</span>
        </div>
      </div>

      <div class="nf-quest-strip" data-el="quest">ภารกิจ...</div>

      <div class="nf-top-center">
        <div class="nf-target-box hidden" data-el="target-box">
          <div class="nf-target-head">
            <span data-el="target-name">เป้าหมาย</span>
            <span data-el="target-hp-txt">60 / 60</span>
          </div>
          <div class="nf-bar sm" style="margin:0;">
            <div class="nf-bar-fill hp" data-el="target-hp-fill" style="width:100%"></div>
          </div>
        </div>
        <div class="nf-radio-banner hidden" data-el="radio"></div>
      </div>

      <div class="nf-top-right">
        <button class="nf-tool-btn" data-el="btn-inv">🎒 กระเป๋า/ชุด [I]</button>
        <button class="nf-tool-btn" data-el="btn-sk">⚡ ทักษะ [K]<span class="nf-badge-dot" data-el="sp-badge" style="display:none">0</span></button>
        <button class="nf-tool-btn" data-el="btn-map">🗺️ แผนที่ [M]</button>
        <button class="nf-tool-btn" data-el="btn-shake" title="เปิด/ปิดกล้องสั่น">📳 สั่น: เปิด</button>
        <button class="nf-tool-btn" data-el="btn-mute" title="เปิด/ปิดเสียง">${initialMuted ? '🔇' : '🔊'}</button>
        <button class="nf-tool-btn" data-el="btn-save" title="บันทึกเกมในเครื่อง">💾</button>
      </div>

      <div class="nf-toast-wrap" data-el="toasts"></div>

      <div class="nf-bottom-wrap">
        <button class="nf-interact-pill hidden" data-el="interact">[F] โต้ตอบ</button>
        <div class="nf-hotbar">
          <button class="nf-skill-btn" data-el="btn-atk">
            <span class="nf-key-tag">J / คลิก</span>
            <span class="nf-skill-name">กระบอง 3 จังหวะ</span>
            <span class="nf-skill-cost">ฟรี · คอมโบ</span>
          </button>
          <button class="nf-skill-btn" data-el="btn-s1">
            <span class="nf-key-tag">1</span>
            <span class="nf-skill-name">ตัดจังหวะ</span>
            <span class="nf-skill-cost">15 กำลัง · ขัดท่า</span>
            <div class="nf-cd-mask hidden" data-el="s1-cd"></div>
          </button>
          <button class="nf-skill-btn" data-el="btn-s2">
            <span class="nf-key-tag">2</span>
            <span class="nf-skill-name">กวาดปากซอย</span>
            <span class="nf-skill-cost">25 กำลัง · รอยเสียง</span>
            <div class="nf-cd-mask hidden" data-el="s2-cd"></div>
          </button>
          <button class="nf-skill-btn" data-el="btn-dash">
            <span class="nf-key-tag">SPACE</span>
            <span class="nf-skill-name">พุ่งหลบ</span>
            <span class="nf-skill-cost">20 กำลัง · อมตะ</span>
          </button>
          <button class="nf-skill-btn" data-el="btn-q">
            <span class="nf-key-tag">Q</span>
            <span class="nf-skill-name">รอยเสียง</span>
            <span class="nf-skill-cost" data-el="q-state">ไม่มีรอย</span>
          </button>
        </div>
        <div class="nf-controls-note">คลิกพื้นเดิน / WASD · ล้อเมาส์ค้างหมุนกล้อง · เลื่อนล้อซูม · Tab สลับเป้า · F เก็บของ/คุย · I เปลี่ยนชุด 3D</div>
      </div>
    `;

    const q = <T extends HTMLElement>(sel: string) => this.root.querySelector<T>(`[data-el="${sel}"]`)!;
    this.nameEl = q('name');
    this.lvEl = q('lv');
    this.hpFillEl = q('hp-fill');
    this.hpTxtEl = q('hp-txt');
    this.stFillEl = q('st-fill');
    this.stTxtEl = q('st-txt');
    this.expFillEl = q('exp-fill');
    this.expTxtEl = q('exp-txt');
    this.zoneEl = q('zone');
    this.questEl = q('quest');
    this.targetBoxEl = q('target-box');
    this.targetNameEl = q('target-name');
    this.targetHpTxtEl = q('target-hp-txt');
    this.targetHpFillEl = q('target-hp-fill');
    this.radioEl = q('radio');
    this.interactEl = q('interact');
    this.s1Btn = q('btn-s1');
    this.s1CdEl = q('s1-cd');
    this.s2Btn = q('btn-s2');
    this.s2CdEl = q('s2-cd');
    this.qBtn = q('btn-q');
    this.qStateEl = q('q-state');
    this.spBadgeEl = q('sp-badge');
    this.invBtn = q('btn-inv');
    this.skBtn = q('btn-sk');
    this.mapBtn = q('btn-map');
    this.shakeBtn = q('btn-shake');
    this.muteBtn = q('btn-mute');
    this.toastWrapEl = q('toasts');

    q('btn-atk').addEventListener('click', () => this.actions.onBasicAttack());
    this.s1Btn.addEventListener('click', () => this.actions.onUseSkill(1));
    this.s2Btn.addEventListener('click', () => this.actions.onUseSkill(2));
    q('btn-dash').addEventListener('click', () => this.actions.onDash());
    this.qBtn.addEventListener('click', () => this.actions.onTriggerTrace());
    this.interactEl.addEventListener('click', () => this.actions.onInteract());
    this.invBtn.addEventListener('click', () => this.actions.onTogglePanel('inventory'));
    this.skBtn.addEventListener('click', () => this.actions.onTogglePanel('skills'));
    this.mapBtn.addEventListener('click', () => this.actions.onTogglePanel('map'));
    this.shakeBtn.addEventListener('click', () => this.actions.onToggleShake());
    this.muteBtn.addEventListener('click', () => {
      const muted = this.actions.onToggleMute();
      this.muteBtn.textContent = muted ? '🔇' : '🔊';
    });
    q('btn-save').addEventListener('click', () => this.actions.onManualSave());
  }

  public showRadio(textTh: string): void {
    this.radioEl.textContent = textTh;
    this.radioEl.classList.remove('hidden');
    this.radioHideTimer = 5.5;
  }

  public pushToast(textTh: string): void {
    const el = document.createElement('div');
    el.className = 'nf-toast';
    el.textContent = textTh;
    this.toastWrapEl.appendChild(el);
    this.toasts.push({ el, life: 3.6 });
    while (this.toasts.length > 4) {
      const old = this.toasts.shift()!;
      old.el.remove();
    }
  }

  public setVisible(visible: boolean): void {
    this.root.style.display = visible ? 'block' : 'none';
  }

  public sync(state: WorldState, activePanel: string | null, dt: number): void {
    const p = state.player;
    this.nameEl.textContent = p.name;
    this.lvEl.textContent = `LV ${p.level}`;

    this.hpFillEl.style.width = `${Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100))}%`;
    this.hpTxtEl.textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;

    this.stFillEl.style.width = `${Math.max(0, Math.min(100, (p.stamina / Math.max(1, p.maxStamina)) * 100))}%`;
    this.stTxtEl.textContent = `${Math.floor(p.stamina)} / ${p.maxStamina}`;

    const expPct = p.level >= 5 ? 100 : Math.min(100, (p.exp / Math.max(1, p.expToNext)) * 100);
    this.expFillEl.style.width = `${expPct}%`;
    this.expTxtEl.textContent = p.level >= 5 ? 'MAX' : `${p.exp} / ${p.expToNext}`;

    this.zoneEl.textContent = `📍 ${getZoneNameTh(getZoneAt(p.x))}`;
    this.questEl.textContent = `🎯 ${getQuestObjective(state.questStage, getItemQty(state, 'scrap_metal'), state.flags.breakerFlipped)}`;

    // ปุ่ม Toolbar Active & แจ้งแต้มสเตตัสที่ยังไม่อัป
    this.invBtn.classList.toggle('active', activePanel === 'inventory');
    this.skBtn.classList.toggle('active', activePanel === 'skills');
    this.mapBtn.classList.toggle('active', activePanel === 'map');
    this.shakeBtn.textContent = state.screenShakeEnabled ? '📳 สั่น: เปิด' : '📳 สั่น: ปิด';

    const needsLv3Mod = p.level >= 3 && p.sweepMod === 'none' ? 1 : 0;
    const badgeCount = p.statPoints + needsLv3Mod;
    this.spBadgeEl.style.display = badgeCount > 0 ? 'inline-block' : 'none';
    this.spBadgeEl.textContent = `+${badgeCount}`;

    // เป้าหมายปัจจุบัน (หรือบอสอัตโนมัติเมื่ออยู่ในสนามฟุตซอล)
    let shownEnemy = p.targetEnemyId
      ? state.enemies.find((e) => e.id === p.targetEnemyId && e.aiPhase !== 'dead') ?? null
      : null;
    if (!shownEnemy && getZoneAt(p.x) === 'futsal') {
      shownEnemy = state.enemies.find((e) => e.archetype === 'boss_stationmaster' && e.aiPhase !== 'dead') ?? null;
    }

    if (shownEnemy) {
      this.targetBoxEl.classList.remove('hidden');
      const phaseTag = shownEnemy.archetype === 'boss_stationmaster' ? ` (เฟส ${shownEnemy.bossPhase})` : '';
      this.targetNameEl.textContent = `${shownEnemy.nameTh}${phaseTag}`;
      this.targetHpTxtEl.textContent = shownEnemy.archetype === 'dummy'
        ? 'หุ่นฝึกซ้อม'
        : `${Math.ceil(shownEnemy.hp)} / ${shownEnemy.maxHp}`;
      this.targetHpFillEl.style.width = `${Math.max(0, Math.min(100, (shownEnemy.hp / Math.max(1, shownEnemy.maxHp)) * 100))}%`;
    } else {
      this.targetBoxEl.classList.add('hidden');
    }

    // คูลดาวน์สกิล 1–2
    const updateCd = (btn: HTMLButtonElement, mask: HTMLElement, cd: number) => {
      if (cd > 0.05) {
        btn.classList.add('on-cd');
        mask.classList.remove('hidden');
        mask.textContent = cd.toFixed(1);
      } else {
        btn.classList.remove('on-cd');
        mask.classList.add('hidden');
      }
    };
    updateCd(this.s1Btn, this.s1CdEl, p.skill1Cd);
    updateCd(this.s2Btn, this.s2CdEl, p.skill2Cd);

    // ปุ่มรอยเสียง [Q]
    const trace = state.soundTrace;
    if (trace && !trace.consumed) {
      this.qBtn.classList.toggle('trace-ready', !trace.armed);
      this.qBtn.classList.toggle('trace-armed', trace.armed);
      this.qStateEl.textContent = trace.armed
        ? `กำลังเล่นซ้ำ ${trace.armTimer.toFixed(1)}s`
        : `พร้อม! ${trace.remaining.toFixed(1)}s`;
    } else {
      this.qBtn.classList.remove('trace-ready', 'trace-armed');
      this.qStateEl.textContent = 'ไม่มีรอย';
    }

    // แจ้งปุ่ม [F] โต้ตอบ/เก็บของเมื่ออยู่ใกล้
    const nearLoot = state.loot.find((l) => Math.hypot(l.x - p.x, l.z - p.z) <= 2.5);
    const nearNpc = WORLD_NPCS.find((n) => Math.hypot(n.x - p.x, n.z - p.z) <= n.interactRadius);
    if (nearLoot) {
      this.interactEl.classList.remove('hidden');
      this.interactEl.textContent = `[F] เก็บไอเทมบนพื้น`;
    } else if (nearNpc) {
      this.interactEl.classList.remove('hidden');
      this.interactEl.textContent = `[F] ${nearNpc.nameTh}`;
    } else {
      this.interactEl.classList.add('hidden');
    }

    // นับถอยหลัง Radio banner & Toast
    if (this.radioHideTimer > 0) {
      this.radioHideTimer -= dt;
      if (this.radioHideTimer <= 0) this.radioEl.classList.add('hidden');
    }
    this.toasts = this.toasts.filter((t) => {
      t.life -= dt;
      if (t.life <= 0) {
        t.el.remove();
        return false;
      }
      return true;
    });
  }
}
