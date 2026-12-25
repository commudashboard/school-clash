// ระบบ HUD สไตล์ Persona 5 + การ์ดสด 4 ใบในมือ + หน้าจอ Title / Draft / Shop / 5-Node Map / Victory-Defeat

import { CARD_CATALOG, formatCardDescription, getCardPower } from '../game/cards';
import { getReachableNodeIds } from '../game/logic';
import type { GameState, RunNode } from '../game/types';

export interface HudCallbacks {
  onStartRun: () => void;
  onPlayCard: (slot: number) => void;
  onTriggerOverdrive: () => void;
  onPickDraft: (optionIndex: number) => void;
  onUpgradeCard: (cardUid: string) => void;
  onFinishShop: () => void;
  onSelectNode: (nodeId: string) => void;
  onToggleMute: () => boolean;
}

function getNodeIcon(type: RunNode['type']): string {
  switch (type) {
    case 'combat': return '⚔️';
    case 'combat_rare': return '🔥';
    case 'infirmary': return '🩺';
    case 'shop': return '🏪';
    case 'elite': return '⚡';
    case 'boss': return '👑';
  }
}

export class HudOverlay {
  private lastModalKey = '';
  private lastHandKey = '';
  private lastComboCount = 0;

  // อ้างอิง DOM สำหรับอัปเดตตัวเลข 60fps โดยไม่สร้างโหนดซ้ำ
  private hpFillEl: HTMLElement | null = null;
  private shieldFillEl: HTMLElement | null = null;
  private hpTextEl: HTMLElement | null = null;
  private odFillEl: HTMLElement | null = null;
  private odTextEl: HTMLElement | null = null;
  private odBarRowEl: HTMLElement | null = null;
  private spGemsEl: HTMLElement | null = null;
  private spNumEl: HTMLElement | null = null;
  private stageNameEl: HTMLElement | null = null;
  private stageSubEl: HTMLElement | null = null;
  private comboWrapEl: HTMLElement | null = null;
  private bossWrapEl: HTMLElement | null = null;
  private drawCountEl: HTMLElement | null = null;
  private discardCountEl: HTMLElement | null = null;
  private handTrayEl: HTMLElement | null = null;
  private ultBtnEl: HTMLButtonElement | null = null;
  private muteBtnEl: HTMLButtonElement | null = null;

  constructor(
    private readonly hudRoot: HTMLElement,
    private readonly modalRoot: HTMLElement,
    private readonly cb: HudCallbacks,
    initialMuted: boolean
  ) {
    this.mountStaticHud(initialMuted);
    this.bindModalDelegation();
  }

  private mountStaticHud(initialMuted: boolean): void {
    this.hudRoot.innerHTML = `
      <div class="hud-top-left">
        <div class="hero-badge">
          <img src="./assets/sprites/leader_red.png" alt="เสือ" />
          <div class="hero-tag">เสือ · TIGER</div>
        </div>
        <div class="hero-bars">
          <div class="bar-row">
            <div class="bar-fill hp" data-el="hp-fill" style="width:100%"></div>
            <div class="bar-fill shield" data-el="shield-fill" style="width:0%"></div>
            <div class="bar-label">
              <span>HP</span>
              <span class="val" data-el="hp-text">120 / 120</span>
            </div>
          </div>
          <div class="sp-row">
            <span class="sp-title">SP</span>
            <div data-el="sp-gems" style="display:flex;gap:4px;"></div>
            <span class="sp-num" data-el="sp-num">3.0/6</span>
          </div>
          <div class="bar-row overdrive-bar" data-el="od-row">
            <div class="bar-fill od" data-el="od-fill" style="width:0%"></div>
            <div class="bar-label">
              <span>⚡ OVERDRIVE</span>
              <span class="val" data-el="od-text">0%</span>
            </div>
          </div>
        </div>
      </div>

      <div data-el="boss-wrap"></div>

      <div class="hud-top-right">
        <div class="stage-pill-row">
          <div class="stage-pill">
            <div>
              <div class="stage-name" data-el="stage-name">ลานหน้าประตูโรงเรียน</div>
              <div class="stage-sub" data-el="stage-sub">WAVE 1 / 2 · ศัตรู 3</div>
            </div>
          </div>
          <button class="icon-btn" data-el="mute-btn" title="เปิด/ปิดเสียงเอฟเฟกต์">${initialMuted ? '🔇' : '🔊'}</button>
        </div>
        <div data-el="combo-wrap"></div>
      </div>

      <div class="controls-hint">WASD เดิน · คลิกซ้าย ฟัน 3 จังหวะ · Space Dash อมตะ · 1-4 การ์ดสกิล · Q Overdrive</div>

      <div class="hud-bottom">
        <div class="deck-pile-chip">
          <div>
            <div class="pile-count" data-el="draw-count">6</div>
            <div class="pile-lbl">กองจั่ว</div>
          </div>
        </div>
        <div class="hand-tray" data-el="hand-tray"></div>
        <button class="overdrive-btn" data-el="ult-btn" data-testid="overdrive-btn">
          <div class="card-top">
            <span class="card-hotkey">Q</span>
            <span class="ult-pct" data-el="ult-pct">0%</span>
          </div>
          <div class="card-title-row">
            <span class="card-icon">⚡</span>
            <span class="card-name">OVERDRIVE</span>
          </div>
          <div class="card-desc">คัตอินหยุดเวลา → ระเบิดทั้งลาน 110 + สตัน!</div>
        </button>
        <div class="deck-pile-chip">
          <div>
            <div class="pile-count" data-el="discard-count">0</div>
            <div class="pile-lbl">กองทิ้ง</div>
          </div>
        </div>
      </div>
    `;

    const q = <T extends HTMLElement>(sel: string) => this.hudRoot.querySelector<T>(`[data-el="${sel}"]`);
    this.hpFillEl = q('hp-fill');
    this.shieldFillEl = q('shield-fill');
    this.hpTextEl = q('hp-text');
    this.odFillEl = q('od-fill');
    this.odTextEl = q('od-text');
    this.odBarRowEl = q('od-row');
    this.spGemsEl = q('sp-gems');
    this.spNumEl = q('sp-num');
    this.stageNameEl = q('stage-name');
    this.stageSubEl = q('stage-sub');
    this.comboWrapEl = q('combo-wrap');
    this.bossWrapEl = q('boss-wrap');
    this.drawCountEl = q('draw-count');
    this.discardCountEl = q('discard-count');
    this.handTrayEl = q('hand-tray');
    this.ultBtnEl = q<HTMLButtonElement>('ult-btn');
    this.muteBtnEl = q<HTMLButtonElement>('mute-btn');

    // ผูกคลิกการ์ดในมือและปุ่ม Overdrive
    this.handTrayEl?.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-slot]');
      if (!btn) return;
      const slot = Number(btn.dataset.slot);
      if (!Number.isNaN(slot)) this.cb.onPlayCard(slot);
    });

    this.ultBtnEl?.addEventListener('click', () => {
      this.cb.onTriggerOverdrive();
    });

    this.muteBtnEl?.addEventListener('click', () => {
      const muted = this.cb.onToggleMute();
      if (this.muteBtnEl) this.muteBtnEl.textContent = muted ? '🔇' : '🔊';
    });
  }

  private bindModalDelegation(): void {
    this.modalRoot.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const startBtn = target.closest('[data-action="start-run"]');
      if (startBtn) {
        this.cb.onStartRun();
        return;
      }

      const draftBtn = target.closest<HTMLElement>('[data-draft-idx]');
      if (draftBtn) {
        this.cb.onPickDraft(Number(draftBtn.dataset.draftIdx));
        return;
      }

      const upgBtn = target.closest<HTMLElement>('[data-upgrade-uid]');
      if (upgBtn) {
        this.cb.onUpgradeCard(upgBtn.dataset.upgradeUid ?? '');
        return;
      }

      const finishShopBtn = target.closest('[data-action="finish-shop"]');
      if (finishShopBtn) {
        this.cb.onFinishShop();
        return;
      }

      const nodeBtn = target.closest<HTMLElement>('[data-node-id]');
      if (nodeBtn) {
        this.cb.onSelectNode(nodeBtn.dataset.nodeId ?? '');
      }
    });
  }

  public sync(state: GameState): void {
    const showHud = state.phase === 'combat';
    this.hudRoot.style.visibility = showHud ? 'visible' : 'hidden';

    if (showHud) {
      this.syncCombatHud(state);
    }

    this.syncModal(state);
  }

  private syncCombatHud(state: GameState): void {
    const p = state.player;
    const hpPct = Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100));
    const shPct = Math.max(0, Math.min(100, (p.shield / p.maxHp) * 100));
    if (this.hpFillEl) this.hpFillEl.style.width = `${hpPct}%`;
    if (this.shieldFillEl) this.shieldFillEl.style.width = `${shPct}%`;
    if (this.hpTextEl) {
      this.hpTextEl.textContent = p.shield > 0 ? `${p.hp}/${p.maxHp} (+${Math.round(p.shield)})` : `${p.hp} / ${p.maxHp}`;
    }

    // คริสตัล SP 6 เม็ด
    if (this.spGemsEl) {
      let html = '';
      for (let i = 0; i < p.maxSp; i++) {
        const fill = Math.max(0, Math.min(1, p.sp - i)) * 100;
        html += `<div class="sp-gem"><div class="sp-gem-fill" style="width:${fill.toFixed(0)}%"></div></div>`;
      }
      this.spGemsEl.innerHTML = html;
    }
    if (this.spNumEl) this.spNumEl.textContent = `${p.sp.toFixed(1)}/${p.maxSp}`;

    // Overdrive Gauge
    const odPct = Math.min(100, Math.floor(p.overdrive));
    const odReady = p.overdrive >= p.maxOverdrive;
    if (this.odFillEl) this.odFillEl.style.width = `${odPct}%`;
    if (this.odTextEl) this.odTextEl.textContent = odReady ? 'READY! [Q]' : `${odPct}%`;
    this.odBarRowEl?.classList.toggle('ready', odReady);

    if (this.ultBtnEl) {
      this.ultBtnEl.classList.toggle('ready', odReady);
      const pctSpan = this.ultBtnEl.querySelector('[data-el="ult-pct"]');
      if (pctSpan) pctSpan.textContent = odReady ? 'MAX!' : `${odPct}%`;
    }

    // ข้อมูลโหนดและเวฟ
    const node = state.nodes.find((n) => n.id === state.currentNodeId);
    if (this.stageNameEl && node) {
      this.stageNameEl.textContent = `โหนด ${node.tier}/5 · ${node.nameTh}`;
    }
    if (this.stageSubEl) {
      this.stageSubEl.textContent = `WAVE ${state.currentWave}/${state.totalWaves} · ศัตรูเหลือ ${state.enemies.length}`;
    }

    // หลอดเลือดบอสกลางจอบน
    const boss = state.enemies.find((e) => e.kind === 'boss');
    if (this.bossWrapEl) {
      if (boss) {
        const bpct = Math.max(0, (boss.hp / boss.maxHp) * 100);
        this.bossWrapEl.innerHTML = `
          <div class="boss-banner ${boss.bossPhase === 2 ? 'phase2' : ''}">
            <div class="boss-head">
              <span>👑 ${boss.nameTh}</span>
              <span>${boss.bossPhase === 2 ? '⚡ PHASE 2 คลั่ง!' : 'PHASE 1'} · ${boss.hp}/${boss.maxHp}</span>
            </div>
            <div class="boss-hp-track">
              <div class="boss-hp-fill" style="width:${bpct.toFixed(1)}%"></div>
            </div>
          </div>
        `;
      } else if (this.bossWrapEl.innerHTML !== '') {
        this.bossWrapEl.innerHTML = '';
      }
    }

    // ตัวนับคอมโบสไตล์ Persona
    if (this.comboWrapEl && p.comboCount !== this.lastComboCount) {
      this.lastComboCount = p.comboCount;
      if (p.comboCount >= 2) {
        this.comboWrapEl.innerHTML = `
          <div class="combo-box">
            <div class="combo-num">${p.comboCount}</div>
            <div class="combo-label">HIT COMBO!</div>
          </div>
        `;
      } else {
        this.comboWrapEl.innerHTML = '';
      }
    }

    // ตัวเลขกองจั่ว / กองทิ้ง
    if (this.drawCountEl) this.drawCountEl.textContent = String(state.deck.drawPile.length);
    if (this.discardCountEl) this.discardCountEl.textContent = String(state.deck.discardPile.length);

    // การ์ดสด 4 ใบในมือ (เรนเดอร์ใหม่เฉพาะเมื่อการ์ดหรือสถานะ playable เปลี่ยน)
    const spFloor = Math.floor(p.sp);
    const handKey = state.deck.hand
      .map((c, idx) =>
        c
          ? `${c.uid}:${c.upgraded ? 1 : 0}:${spFloor >= CARD_CATALOG[c.defId].cost ? 1 : 0}`
          : `empty:${Math.round(state.deck.slotRefillTimers[idx] * 20)}`
      )
      .join('|');

    if (handKey !== this.lastHandKey && this.handTrayEl) {
      this.lastHandKey = handKey;
      this.handTrayEl.innerHTML = state.deck.hand
        .map((card, idx) => {
          if (!card) {
            const pct = Math.max(0, Math.min(100, (1 - state.deck.slotRefillTimers[idx] / 0.35) * 100));
            return `
              <div class="skill-card empty-slot" data-slot="${idx}">
                <div style="font-size:11px;color:#94a3b8;">กำลังจั่วการ์ด...</div>
                <div class="refill-bar"><div style="width:${pct.toFixed(0)}%"></div></div>
              </div>
            `;
          }
          const def = CARD_CATALOG[card.defId];
          const playable = p.sp >= def.cost;
          return `
            <button
              class="skill-card ${playable ? 'playable' : 'unplayable'} ${card.upgraded ? 'upgraded' : ''}"
              style="--card-accent:${def.accentHex}"
              data-slot="${idx}"
              data-testid="hand-card-${idx}"
            >
              <div class="card-top">
                <span class="card-hotkey">${idx + 1}</span>
                <span class="card-cost">${def.cost} SP</span>
              </div>
              <div class="card-title-row">
                <span class="card-icon">${def.icon}</span>
                <span class="card-name">${def.nameTh}${card.upgraded ? '<span class="plus">+</span>' : ''}</span>
              </div>
              <div class="card-desc">${formatCardDescription(card)}</div>
            </button>
          `;
        })
        .join('');
    }
  }

  private syncModal(state: GameState): void {
    const key =
      state.phase === 'combat'
        ? 'combat'
        : `${state.phase}:${state.currentNodeId}:${state.draftOptions.map((c) => c.uid).join(',')}:${state.shopUpgradesRemaining}:${state.deck.masterDeck.filter((c) => c.upgraded).length}`;

    if (key === this.lastModalKey) return;
    this.lastModalKey = key;

    if (state.phase === 'combat') {
      this.modalRoot.innerHTML = '';
      return;
    }

    if (state.phase === 'title') {
      this.modalRoot.innerHTML = `
        <div class="modal-backdrop" data-testid="title-modal">
          <div class="title-card">
            <div class="title-hero-showcase">
              <img src="./assets/sprites/leader_red.png" alt="เสือ นักเรียนสายบู๊" />
            </div>
            <div>
              <div class="game-logo-kicker">NIGHT-CAMPUS ACTION DECKBUILDER</div>
              <h1 class="game-logo">RAN ACADEMY:<br/>OVERDRIVE</h1>
              <p class="game-subtitle">ฟันคอมโบดุเดือดสไตล์ Hades · กดการ์ดสกิลสดในมือ · ปิดฉากด้วยคัตอินท่าไม้ตายสไตล์ Persona 5</p>
              <div class="controls-grid">
                <div class="control-chip"><kbd>WASD</kbd> เดิน 8 ทิศในลานโรงเรียน</div>
                <div class="control-chip"><kbd>คลิกซ้าย</kbd> คอมโบฟัน 3 จังหวะ + Hitstop</div>
                <div class="control-chip"><kbd>SPACE</kbd> Dash ภาพติดตา + อมตะ i-frame</div>
                <div class="control-chip"><kbd>1-4</kbd> ร่ายการ์ดสกิลสดในมือ</div>
                <div class="control-chip"><kbd>Q</kbd> คัตอิน Overdrive (เมื่อเกจ 100%)</div>
                <div class="control-chip"><kbd>5 โหนด</kbd> เลือกเส้นทาง & ปราบบอสดาดฟ้า</div>
              </div>
              <button class="cta-btn" data-action="start-run" data-testid="start-run-btn">
                <span>⚡ เข้าสู่ลานประลอง</span>
              </button>
            </div>
          </div>
        </div>
      `;
      return;
    }

    if (state.phase === 'draft') {
      const title =
        state.draftSource === 'infirmary'
          ? '🩺 ฟื้นพลังห้องพยาบาล + เลือกการ์ดใหม่ 1 ใบ'
          : '⚡ ชนะศึก! เลือกการ์ดสกิลเข้าเด็ค 1 ใน 3 ใบ';
      const cardsHtml = state.draftOptions
        .map((card, idx) => {
          const def = CARD_CATALOG[card.defId];
          return `
            <button
              class="draft-card"
              style="--card-accent:${def.accentHex}"
              data-draft-idx="${idx}"
              data-testid="draft-option-${idx}"
            >
              <div>
                <div class="draft-badge-row">
                  <span class="rarity-pill ${def.rarity === 'rare' ? 'rare' : ''}">
                    ${def.rarity === 'rare' ? '★ RARE' : 'SKILL'}${card.upgraded ? ' · UPGRADED+' : ''}
                  </span>
                  <span class="card-cost">${def.cost} SP</span>
                </div>
                <div class="draft-icon-big">${def.icon}</div>
                <div class="draft-name">${def.nameTh}${card.upgraded ? '<span class="plus">+</span>' : ''}</div>
                <div class="draft-en">${def.nameEn}</div>
                <div class="draft-desc">${formatCardDescription(card)}</div>
              </div>
              <div class="draft-pick-bar">เลือกการ์ดใบนี้เข้าเด็ค</div>
            </button>
          `;
        })
        .join('');

      this.modalRoot.innerHTML = `
        <div class="modal-backdrop" data-testid="draft-modal">
          <h2 class="modal-heading">${title}</h2>
          <p class="modal-sub">เด็คปัจจุบันมี ${state.deck.masterDeck.length} ใบ · HP ${state.player.hp}/${state.player.maxHp}</p>
          <div class="draft-grid">${cardsHtml}</div>
        </div>
      `;
      return;
    }

    if (state.phase === 'shop') {
      const canUpgrade = state.shopUpgradesRemaining > 0;
      const deckHtml = state.deck.masterDeck
        .map((card) => {
          const def = CARD_CATALOG[card.defId];
          const curP = getCardPower(card);
          const nextP = Math.round(def.basePower * 1.4);
          return `
            <button
              class="shop-card"
              style="--card-accent:${def.accentHex}"
              data-upgrade-uid="${card.uid}"
              ${card.upgraded || !canUpgrade ? 'disabled' : ''}
            >
              <div class="card-top">
                <span class="card-name">${def.icon} ${def.nameTh}${card.upgraded ? '<span class="plus">+</span>' : ''}</span>
                <span class="card-cost">${def.cost} SP</span>
              </div>
              <div class="card-desc" style="margin-top:6px;">
                ${card.upgraded ? '✅ อัปเกรดแล้ว (+40%)' : `พลัง ${curP} → <strong style="color:#facc15">${nextP} (+40%)</strong>`}
              </div>
            </button>
          `;
        })
        .join('');

      this.modalRoot.innerHTML = `
        <div class="modal-backdrop" data-testid="shop-modal">
          <h2 class="modal-heading">🏪 ร้านสหกรณ์ลับ — อัปเกรดการ์ด (+40%)</h2>
          <p class="modal-sub">${canUpgrade ? 'เลือกการ์ดในเด็ค 1 ใบเพื่ออัปเกรดพลังโจมตี/เกราะทันที' : 'อัปเกรดเรียบร้อยแล้ว! พร้อมลุยดาดฟ้าบอสหัวโจก'}</p>
          <div class="shop-grid">${deckHtml}</div>
          <button class="cta-btn" data-action="finish-shop" data-testid="finish-shop-btn">
            <span>ไปแผนที่โรงเรียน →</span>
          </button>
        </div>
      `;
      return;
    }

    if (state.phase === 'map') {
      const reachable = new Set(getReachableNodeIds(state));
      const tiers = [1, 2, 3, 4, 5];
      const colsHtml = tiers
        .map((tier) => {
          const tierNodes = state.nodes.filter((n) => n.tier === tier);
          const nodesHtml = tierNodes
            .map((node) => {
              const isReach = reachable.has(node.id);
              const cls = [
                'map-node',
                node.cleared ? 'cleared' : '',
                isReach ? 'reachable' : '',
                node.type === 'boss' ? 'boss-node' : ''
              ]
                .filter(Boolean)
                .join(' ');
              return `
                <button
                  class="${cls}"
                  data-node-id="${node.id}"
                  data-testid="map-node-${node.id}"
                  ${isReach ? '' : 'disabled'}
                >
                  <div class="node-icon">${node.cleared ? '✅' : getNodeIcon(node.type)}</div>
                  <div class="node-name">${node.nameTh}</div>
                  <div class="node-sub">${node.subtitleTh}</div>
                </button>
              `;
            })
            .join('');
          return `
            <div class="map-tier">
              <div class="map-tier-label">STAGE ${tier}</div>
              ${nodesHtml}
            </div>
          `;
        })
        .join('');

      this.modalRoot.innerHTML = `
        <div class="modal-backdrop" data-testid="map-modal">
          <h2 class="modal-heading">🗺️ แผนที่ศึกสถาบัน RAN (5 โหนด)</h2>
          <p class="modal-sub">เลือกเส้นทางต่อไปที่เรืองแสงสีทอง · HP ${state.player.hp}/${state.player.maxHp} · เด็ค ${state.deck.masterDeck.length} ใบ</p>
          <div class="map-board">
            <div class="map-columns">${colsHtml}</div>
          </div>
        </div>
      `;
      return;
    }

    if (state.phase === 'victory' || state.phase === 'defeat') {
      const isWin = state.phase === 'victory';
      const s = state.stats;
      const mins = Math.floor(s.elapsedTime / 60);
      const secs = Math.floor(s.elapsedTime % 60)
        .toString()
        .padStart(2, '0');

      this.modalRoot.innerHTML = `
        <div class="modal-backdrop" data-testid="${state.phase}-modal">
          <h2 class="modal-heading" style="font-size:40px;color:${isWin ? '#facc15' : '#fb7185'}">
            ${isWin ? '🏆 ครองดาดฟ้าสถาบัน RAN สำเร็จ!' : '💥 พ่ายแพ้ในลานประลองยามค่ำ'}
          </h2>
          <p class="modal-sub">
            ${isWin ? 'พี่สิงห์เหล็กยอมศิโรราบต่อสายฟ้าของเสือแล้ว!' : 'ลุกขึ้นมาจัดคอมโบการ์ดใหม่ แล้วกลับไปทวงคืนดาดฟ้า!'}
          </p>
          <div class="stats-grid">
            <div class="stat-box"><div class="stat-val">${s.enemiesDefeated}</div><div class="stat-lbl">ศัตรูที่โค่น</div></div>
            <div class="stat-box"><div class="stat-val">${s.maxCombo} HIT</div><div class="stat-lbl">คอมโบสูงสุด</div></div>
            <div class="stat-box"><div class="stat-val">${s.cardsPlayed}</div><div class="stat-lbl">การ์ดสกิลที่ใช้</div></div>
            <div class="stat-box"><div class="stat-val">${s.overdrivesUsed}</div><div class="stat-lbl">Overdrive Cut-in</div></div>
            <div class="stat-box"><div class="stat-val">${s.damageDealt}</div><div class="stat-lbl">ดาเมจรวมทั้งหมด</div></div>
            <div class="stat-box"><div class="stat-val">${mins}:${secs}</div><div class="stat-lbl">เวลาที่ใช้</div></div>
          </div>
          <button class="cta-btn" data-action="start-run" data-testid="restart-run-btn">
            <span>⚡ เล่นรอบใหม่</span>
          </button>
        </div>
      `;
    }
  }
}
