// HUD ภาษาไทย Phase 2 ของ "คืนคลื่นซ้อน":
// - แสดงสกิล 1–4 แบบไดนามิกตามอาวุธทั้ง 4 สายที่สวมใส่
// - แสดงสถานะน้ำขึ้น–ลงที่ท่าเรือ, ปาร์ตี้ 2–8 คน, ช่องแชตปาร์ตี้, และรอยเสียง [Q] (ของตัวเองหรือที่เพื่อนแชร์)

import { getZoneAt, getZoneNameTh, WORLD_NPCS } from '../nf/data/mapData';
import { getQuestObjective } from '../nf/data/quests';
import { LEVEL_CAP, skillCooldown } from '../nf/training';
import { getWeaponKit } from '../nf/data/weapons';
import type { NetStatus } from '../nf/netClient';
import { getItemQty } from '../nf/progression';
import type { WorldState } from '../nf/types';

export interface HudActions {
  onBasicAttack: () => void;
  onUseSkill: (slot: 1 | 2 | 3 | 4) => void;
  onDash: () => void;
  onTriggerTrace: () => void;
  onInteract: () => void;
  onTogglePanel: (panel: 'inventory' | 'skills' | 'map' | 'coop') => void;
  onSendChat: (text: string) => void;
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
  private partyBoxEl!: HTMLElement;
  private chatBoxEl!: HTMLElement;
  private chatLogEl!: HTMLElement;
  private targetBoxEl!: HTMLElement;
  private targetNameEl!: HTMLElement;
  private targetHpTxtEl!: HTMLElement;
  private targetHpFillEl!: HTMLElement;
  private radioEl!: HTMLElement;
  private interactEl!: HTMLElement;
  private atkNameEl!: HTMLElement;
  private skillBtns: Array<{ btn: HTMLButtonElement; nameEl: HTMLElement; costEl: HTMLElement; cdEl: HTMLElement }> = [];
  private qBtn!: HTMLButtonElement;
  private qStateEl!: HTMLElement;
  private spBadgeEl!: HTMLElement;
  private invBtn!: HTMLButtonElement;
  private skBtn!: HTMLButtonElement;
  private mapBtn!: HTMLButtonElement;
  private coopBtn!: HTMLButtonElement;
  private shakeBtn!: HTMLButtonElement;
  private muteBtn!: HTMLButtonElement;
  private toastWrapEl!: HTMLElement;

  private radioHideTimer = 0;
  private lastWeaponSig = '';
  private lastPartySig = '__init__';
  private lastChatSig = '';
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
      <div class="nf-party-box hidden" data-el="party-box"></div>

      <div class="nf-chat-box hidden" data-el="chat-box">
        <div class="nf-chat-log" data-el="chat-log"></div>
        <form class="nf-chat-form" data-el="chat-form">
          <input class="nf-chat-input" data-el="chat-input" maxlength="100" placeholder="พิมพ์แชตปาร์ตี้..." />
          <button class="nf-mini-btn" type="submit">ส่ง</button>
        </form>
      </div>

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
        <button class="nf-tool-btn" data-el="btn-inv">🎒 ชุด/อาวุธ [I]</button>
        <button class="nf-tool-btn" data-el="btn-sk">⚡ ทักษะ [K]<span class="nf-badge-dot" data-el="sp-badge" style="display:none">0</span></button>
        <button class="nf-tool-btn" data-el="btn-map">🗺️ แผนที่ [M]</button>
        <button class="nf-tool-btn" data-el="btn-coop">👥 ปาร์ตี้ [P]</button>
        <button class="nf-tool-btn" data-el="btn-shake" title="เปิด/ปิดกล้องสั่น">📳</button>
        <button class="nf-tool-btn" data-el="btn-mute" title="เปิด/ปิดเสียง">${initialMuted ? '🔇' : '🔊'}</button>
        <button class="nf-tool-btn" data-el="btn-save" title="บันทึกเกมในเครื่อง">💾</button>
      </div>

      <div class="nf-toast-wrap" data-el="toasts"></div>

      <div class="nf-bottom-wrap">
        <button class="nf-interact-pill hidden" data-el="interact">[F] โต้ตอบ</button>
        <div class="nf-hotbar">
          <button class="nf-skill-btn" data-el="btn-atk">
            <span class="nf-key-tag">J / คลิก</span>
            <span class="nf-skill-name" data-el="atk-name">กระบอง 3 จังหวะ</span>
            <span class="nf-skill-cost">ยืนตี · แทรก 1–4</span>
          </button>
          ${[1, 2, 3, 4]
            .map(
              (n) => `
          <button class="nf-skill-btn" data-el="btn-s${n}">
            <span class="nf-key-tag">${n}</span>
            <span class="nf-skill-name" data-el="s${n}-name">สกิล ${n}</span>
            <span class="nf-skill-cost" data-el="s${n}-cost">15 กำลัง</span>
            <div class="nf-cd-mask hidden" data-el="s${n}-cd"></div>
          </button>`
            )
            .join('')}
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
        <div class="nf-controls-note">คลิกพื้น/WASD · ล้อเมาส์หมุน/ซูม · 1–4 สกิล · Q รอยเสียง · I เปลี่ยนอาวุธ 4 สาย/ชุด 3D · P ปาร์ตี้ Co-op</div>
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
    this.partyBoxEl = q('party-box');
    this.chatBoxEl = q('chat-box');
    this.chatLogEl = q('chat-log');
    this.targetBoxEl = q('target-box');
    this.targetNameEl = q('target-name');
    this.targetHpTxtEl = q('target-hp-txt');
    this.targetHpFillEl = q('target-hp-fill');
    this.radioEl = q('radio');
    this.interactEl = q('interact');
    this.atkNameEl = q('atk-name');
    this.qBtn = q('btn-q');
    this.qStateEl = q('q-state');
    this.spBadgeEl = q('sp-badge');
    this.invBtn = q('btn-inv');
    this.skBtn = q('btn-sk');
    this.mapBtn = q('btn-map');
    this.coopBtn = q('btn-coop');
    this.shakeBtn = q('btn-shake');
    this.muteBtn = q('btn-mute');
    this.toastWrapEl = q('toasts');

    for (const slot of [1, 2, 3, 4] as const) {
      const btn = q<HTMLButtonElement>(`btn-s${slot}`);
      btn.addEventListener('click', () => this.actions.onUseSkill(slot));
      this.skillBtns.push({
        btn,
        nameEl: q(`s${slot}-name`),
        costEl: q(`s${slot}-cost`),
        cdEl: q(`s${slot}-cd`)
      });
    }

    q('btn-atk').addEventListener('click', () => this.actions.onBasicAttack());
    q('btn-dash').addEventListener('click', () => this.actions.onDash());
    this.qBtn.addEventListener('click', () => this.actions.onTriggerTrace());
    this.interactEl.addEventListener('click', () => this.actions.onInteract());
    this.invBtn.addEventListener('click', () => this.actions.onTogglePanel('inventory'));
    this.skBtn.addEventListener('click', () => this.actions.onTogglePanel('skills'));
    this.mapBtn.addEventListener('click', () => this.actions.onTogglePanel('map'));
    this.coopBtn.addEventListener('click', () => this.actions.onTogglePanel('coop'));
    this.shakeBtn.addEventListener('click', () => this.actions.onToggleShake());
    this.muteBtn.addEventListener('click', () => {
      const muted = this.actions.onToggleMute();
      this.muteBtn.textContent = muted ? '🔇' : '🔊';
    });
    q('btn-save').addEventListener('click', () => this.actions.onManualSave());

    const chatForm = q<HTMLFormElement>('chat-form');
    const chatInput = q<HTMLInputElement>('chat-input');
    chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const txt = chatInput.value.trim();
      if (txt) this.actions.onSendChat(txt);
      chatInput.value = '';
      chatInput.blur();
    });
    chatInput.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') chatInput.blur();
    });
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

  public sync(state: WorldState, activePanel: string | null, net: NetStatus, dt: number): void {
    const p = state.player;
    this.nameEl.textContent = p.name;
    this.lvEl.textContent = `LV ${p.level}`;

    this.hpFillEl.style.width = `${Math.max(0, Math.min(100, (p.hp / Math.max(1, p.maxHp)) * 100))}%`;
    this.hpTxtEl.textContent = p.shieldHp > 0
      ? `${Math.ceil(p.hp)} (+${Math.ceil(p.shieldHp)}) / ${p.maxHp}`
      : `${Math.ceil(p.hp)} / ${p.maxHp}`;

    this.stFillEl.style.width = `${Math.max(0, Math.min(100, (p.stamina / Math.max(1, p.maxStamina)) * 100))}%`;
    this.stTxtEl.textContent = `${Math.floor(p.stamina)} / ${p.maxStamina}`;

    const expPct = p.level >= LEVEL_CAP ? 100 : Math.min(100, (p.exp / Math.max(1, p.expToNext)) * 100);
    this.expFillEl.style.width = `${expPct}%`;
    this.expTxtEl.textContent = p.level >= LEVEL_CAP ? 'MAX' : `${p.exp} / ${p.expToNext}`;

    const zone = getZoneAt(p.x);
    if (zone === 'pier') {
      this.zoneEl.textContent = state.tideHigh
        ? '⚓ ท่าเรือศิลาเวหา · 🌊 น้ำขึ้น (ข้ามสะพานกลาง)'
        : '⚓ ท่าเรือศิลาเวหา · 🌊 น้ำลง (ทางต่ำเปิด)';
    } else {
      this.zoneEl.textContent = `📍 ${getZoneNameTh(zone)}`;
    }

    this.questEl.textContent = `🎯 ${getQuestObjective(state.questStage, getItemQty(state, 'scrap_metal'), state.flags.breakerFlipped)}`;

    // อัปเดตชื่อสกิล 1–4 บน Hotbar อัตโนมัติเมื่อสลับอาวุธทั้ง 4 สาย!
    const wSig = `${p.weaponKind}:${p.sweepMod}:${p.training.paths[p.weaponKind].mask}`;
    if (wSig !== this.lastWeaponSig) {
      this.lastWeaponSig = wSig;
      const kit = getWeaponKit(p.weaponKind, p.sweepMod);
      this.atkNameEl.textContent = kit.nameTh;
      kit.skills.forEach((sp, i) => {
        this.skillBtns[i].nameEl.textContent = sp.nameTh;
        this.skillBtns[i].costEl.textContent = `${sp.staminaCost} ST · ${skillCooldown(p,sp.cooldown)}s`;
      });
    }

    // คูลดาวน์สกิล 1–4
    const cds = [p.skill1Cd, p.skill2Cd, p.skill3Cd, p.skill4Cd];
    cds.forEach((cd, i) => {
      const slotUi = this.skillBtns[i];
      if (cd > 0.05) {
        slotUi.btn.classList.add('on-cd');
        slotUi.cdEl.classList.remove('hidden');
        slotUi.cdEl.textContent = cd.toFixed(1);
      } else {
        slotUi.btn.classList.remove('on-cd');
        slotUi.cdEl.classList.add('hidden');
      }
    });

    // ปุ่ม Toolbar
    this.invBtn.classList.toggle('active', activePanel === 'inventory');
    this.skBtn.classList.toggle('active', activePanel === 'skills');
    this.mapBtn.classList.toggle('active', activePanel === 'map');
    this.coopBtn.classList.toggle('active', activePanel === 'coop');
    this.coopBtn.textContent = net.connected ? `🟢 ห้อง ${net.roomCode} (${state.players.length}/8)` : 'ลานวิทยุ [P]';
    this.shakeBtn.textContent = state.screenShakeEnabled ? '📳' : '📴';

    const needsLv3Mod = p.level >= 3 && p.sweepMod === 'none' ? 1 : 0;
    const badgeCount = p.statPoints + needsLv3Mod;
    this.spBadgeEl.style.display = badgeCount > 0 ? 'inline-block' : 'none';
    this.spBadgeEl.textContent = `+${badgeCount}`;

    // Party HUD & Chat (แสดงเมื่อมีเพื่อนร่วมห้อง Co-op — สร้าง DOM ด้วย textContent ป้องกัน XSS 100%)
    const teammates = state.players.filter((pl) => pl.id !== p.id);
    if (teammates.length > 0 || net.connected) {
      this.partyBoxEl.classList.remove('hidden');
      this.chatBoxEl.classList.remove('hidden');
      const partySig = `${net.roomCode ?? ''}|${teammates
        .map((t) => `${t.id}:${t.name}:${t.level}:${Math.ceil(t.hp)}/${t.maxHp}:${Math.ceil(t.shieldHp)}:${t.weaponKind}`)
        .join('|')}`;
      if (partySig !== this.lastPartySig) {
        this.lastPartySig = partySig;
        this.partyBoxEl.innerHTML = '';
        if (teammates.length === 0) {
          const wait = document.createElement('div');
          wait.style.fontSize = '12px';
          wait.style.color = '#93c5fd';
          wait.textContent = `ห้อง ${net.roomCode ?? '-'} · รอเพื่อนเข้าร่วม (สูงสุด 8 คน)`;
          this.partyBoxEl.appendChild(wait);
        } else {
          for (const t of teammates) {
            const icon = t.weaponKind === 'railgun' ? '⚡' : t.weaponKind === 'shield' ? '🛡️' : t.weaponKind === 'tuning_fork' ? '🎵' : '⚔️';
            const pct = Math.max(0, Math.min(100, (t.hp / Math.max(1, t.maxHp)) * 100));

            const row = document.createElement('div');
            row.className = 'nf-party-row';
            const meta = document.createElement('div');
            meta.className = 'nf-party-meta';
            const left = document.createElement('span');
            left.textContent = `${icon} ${t.name} (LV ${t.level})`;
            const right = document.createElement('span');
            right.textContent = t.shieldHp > 0
              ? `${Math.ceil(t.hp)} (+${Math.ceil(t.shieldHp)})/${t.maxHp}`
              : `${Math.ceil(t.hp)}/${t.maxHp}`;
            meta.appendChild(left);
            meta.appendChild(right);

            const bar = document.createElement('div');
            bar.className = 'nf-bar sm';
            bar.style.margin = '0';
            const fill = document.createElement('div');
            fill.className = 'nf-bar-fill hp';
            fill.style.width = `${pct}%`;
            bar.appendChild(fill);

            row.appendChild(meta);
            row.appendChild(bar);
            this.partyBoxEl.appendChild(row);
          }
        }
      }
      const lastMsg = state.chatLog[state.chatLog.length - 1];
      const chatSig = `${net.roomCode ?? ''}:${state.chatLog.length}:${lastMsg?.id ?? ''}:${lastMsg?.text ?? ''}`;
      if (chatSig !== this.lastChatSig) {
        this.lastChatSig = chatSig;
        this.chatLogEl.innerHTML = '';
        for (const msg of state.chatLog.slice(-8)) {
          const line = document.createElement('div');
          const b = document.createElement('b');
          b.style.color = '#7dd3fc';
          b.textContent = `${msg.sender}: `;
          line.appendChild(b);
          line.appendChild(document.createTextNode(msg.text));
          this.chatLogEl.appendChild(line);
        }
        this.chatLogEl.scrollTop = this.chatLogEl.scrollHeight;
      }
    } else {
      this.partyBoxEl.classList.add('hidden');
      this.chatBoxEl.classList.add('hidden');
      this.lastChatSig = '';
      this.lastPartySig = '__init__';
    }

    // เป้าหมายปัจจุบัน
    let shownEnemy = p.targetEnemyId
      ? state.enemies.find((e) => e.id === p.targetEnemyId && e.aiPhase !== 'dead') ?? null
      : null;
    if (!shownEnemy && zone === 'futsal') {
      shownEnemy = state.enemies.find((e) => e.archetype === 'boss_stationmaster' && e.aiPhase !== 'dead') ?? null;
    }
    if (!shownEnemy && zone === 'pier') {
      shownEnemy = state.enemies.find((e) => e.archetype === 'pier_crane_boss' && e.aiPhase !== 'dead') ?? null;
    }

    if (shownEnemy) {
      this.targetBoxEl.classList.remove('hidden');
      const phaseTag = shownEnemy.archetype === 'boss_stationmaster' ? ` (เฟส ${shownEnemy.bossPhase})` : '';
      const approaching = p.autoAttackTarget && p.targetEnemyId === shownEnemy.id && p.path.length > 0;
      this.targetNameEl.textContent = `${shownEnemy.nameTh}${phaseTag}${approaching ? ' · กำลังเข้าระยะ' : ''}`;
      this.targetHpTxtEl.textContent = shownEnemy.archetype === 'dummy'
        ? 'หุ่นฝึกซ้อม'
        : `${Math.ceil(shownEnemy.hp)} / ${shownEnemy.maxHp}`;
      this.targetHpFillEl.style.width = `${Math.max(0, Math.min(100, (shownEnemy.hp / Math.max(1, shownEnemy.maxHp)) * 100))}%`;
    } else {
      this.targetBoxEl.classList.add('hidden');
    }

    // ปุ่มรอยเสียง [Q] (เช็กทั้งของตัวเองและรอยของเพื่อนที่เปิดอนุญาตในระยะ <= 22m!)
    const ownTrace = state.soundTraces.find((t) => t.ownerId === p.id && !t.consumed);
    const sharedTrace = !ownTrace
      ? state.soundTraces.find((t) => t.sharedWithParty && !t.consumed && Math.hypot(t.x - p.x, t.z - p.z) <= 22.0)
      : null;
    const activeTrace = ownTrace ?? sharedTrace;
    if (activeTrace) {
      this.qBtn.classList.toggle('trace-ready', !activeTrace.armed);
      this.qBtn.classList.toggle('trace-armed', activeTrace.armed);
      this.qStateEl.textContent = activeTrace.armed
        ? `ซ้อนคลื่น ${activeTrace.armTimer.toFixed(1)}s`
        : sharedTrace
          ? `เพื่อนแชร์! ${activeTrace.remaining.toFixed(1)}s`
          : `พร้อม! ${activeTrace.remaining.toFixed(1)}s`;
    } else {
      this.qBtn.classList.remove('trace-ready', 'trace-armed');
      this.qStateEl.textContent = 'ไม่มีรอย';
    }

    // ปุ่ม [F] โต้ตอบ/เก็บของ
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
