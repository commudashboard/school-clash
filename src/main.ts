// จุดเริ่มต้นหลักของ RAN Academy: Overdrive
// เชื่อม ThreeArena (Three.js 3D RAN-Style) + Pure GameLogic + HudOverlay + CutInOverlay + WebAudio SFX

import './styles/main.css';
import { sfx } from './audio/sfx';
import {
  createEmptyInput,
  createInitialState,
  finishShop,
  pickDraftCard,
  selectNextNode,
  startRun,
  stepGame,
  upgradeDeckCard
} from './game/logic';
import type { GameEvent, GameState } from './game/types';
import { ThreeArena } from './render/ThreeArena';
import { CutInOverlay } from './ui/CutInOverlay';
import { HudOverlay } from './ui/HudOverlay';

declare global {
  interface Window {
    __overdriveDebug?: {
      getState: () => GameState;
      fillOverdrive: () => void;
      clearWave: () => void;
      jumpToBoss: () => void;
    };
  }
}

function playEventsSfx(events: readonly GameEvent[]): void {
  for (const ev of events) {
    switch (ev.type) {
      case 'slash':
        sfx.play(ev.step === 3 ? 'slash3' : ev.step === 2 ? 'slash2' : 'slash1');
        break;
      case 'dash':
        sfx.play('dash');
        break;
      case 'hit':
        sfx.play('punch');
        break;
      case 'enemyKo':
        sfx.play('ko');
        break;
      case 'playerHurt':
        sfx.play('hurt');
        break;
      case 'shieldBlock':
        sfx.play('shield');
        break;
      case 'cardPlayed':
        sfx.play('card');
        break;
      case 'cardDenied':
        sfx.play('denied');
        break;
      case 'chainLightning':
      case 'thunderStep':
        sfx.play('lightning');
        break;
      case 'cyclone':
        sfx.play('cyclone');
        break;
      case 'blazeArc':
        sfx.play('blaze');
        break;
      case 'cutInStart':
        sfx.play('cutin');
        break;
      case 'overdriveBlast':
        sfx.play('overdrive');
        break;
      case 'telegraphStart':
        sfx.play('telegraph');
        break;
      case 'heal':
        sfx.play('heal');
        break;
      case 'victory':
        sfx.play('victory');
        break;
      case 'defeat':
        sfx.play('defeat');
        break;
      default:
        break;
    }
  }
}

async function bootstrap(): Promise<void> {
  const pixiRoot = document.getElementById('pixi-root');
  const hudRoot = document.getElementById('hud-root');
  const cutinRoot = document.getElementById('cutin-root');
  const modalRoot = document.getElementById('modal-root');

  if (!pixiRoot || !hudRoot || !cutinRoot || !modalRoot) {
    throw new Error('ไม่พบ mount element หลักของเกมใน index.html');
  }

  const state = createInitialState(20261225);

  // แสดงหน้าจอโหลดสั้นๆ ระหว่างโหลดโมเดลตัวละครและอาวุธ 3D (.glb)
  modalRoot.innerHTML = `
    <div class="modal-backdrop" style="pointer-events:auto;">
      <div class="title-card" style="max-width:460px;text-align:center;">
        <div class="title-badge">⚡ THREE.JS 3D ENGINE</div>
        <h2 style="margin:12px 0 6px;font-size:24px;color:#f8fafc;">กำลังโหลดโมเดล 3D สถาบัน RAN...</h2>
        <p style="margin:0;color:#94a3b8;font-size:14px;">เตรียมตัวละคร 3D, แอนิเมชันต่อสู้ 22 ท่า และอาวุธ +9</p>
      </div>
    </div>
  `;

  const arena = new ThreeArena();
  try {
    await arena.init(pixiRoot);
  } catch (err) {
    modalRoot.innerHTML = `
      <div class="modal-backdrop" style="pointer-events:auto;">
        <div class="title-card" style="max-width:520px;text-align:center;">
          <div class="title-badge">⚠️ LOAD ERROR</div>
          <h2 style="margin:12px 0 8px;font-size:22px;color:#fb7185;">ไม่สามารถโหลดโมเดล 3D ได้</h2>
          <p id="load-error-msg" style="margin:0;color:#cbd5e1;font-size:14px;"></p>
        </div>
      </div>
    `;
    const msgEl = modalRoot.querySelector('#load-error-msg');
    if (msgEl) msgEl.textContent = err instanceof Error ? err.message : String(err);
    throw err;
  }
  modalRoot.innerHTML = '';

  const cutIn = new CutInOverlay(cutinRoot);

  // สถานะอินพุตคีย์บอร์ดและเมาส์
  const keys = new Set<string>();
  const input = createEmptyInput();
  let queuedCardSlot: number | null = null;
  let queuedOverdrive = false;
  let queuedDash = false;
  let queuedAttack = false;
  let mouseHeld = false;

  const hud = new HudOverlay(
    hudRoot,
    modalRoot,
    {
      onStartRun: () => {
        sfx.unlock();
        sfx.play('click');
        cutIn.clear();
        startRun(state);
      },
      onPlayCard: (slot) => {
        sfx.unlock();
        queuedCardSlot = slot;
      },
      onTriggerOverdrive: () => {
        sfx.unlock();
        queuedOverdrive = true;
      },
      onPickDraft: (idx) => {
        sfx.unlock();
        sfx.play('card');
        pickDraftCard(state, idx);
      },
      onUpgradeCard: (uid) => {
        sfx.unlock();
        if (upgradeDeckCard(state, uid)) sfx.play('heal');
      },
      onFinishShop: () => {
        sfx.unlock();
        sfx.play('click');
        finishShop(state);
      },
      onSelectNode: (nodeId) => {
        sfx.unlock();
        sfx.play('click');
        selectNextNode(state, nodeId);
      },
      onToggleMute: () => {
        sfx.unlock();
        return sfx.toggleMute();
      }
    },
    sfx.isMuted()
  );

  // ผูกคีย์บอร์ด (WASD / Arrow, Space / Shift Dash, 1-4 การ์ด, Q Overdrive, J ฟัน)
  window.addEventListener('keydown', (e) => {
    sfx.unlock();
    const code = e.code;
    keys.add(code);

    if (state.phase !== 'combat') return;

    if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
      e.preventDefault();
      queuedDash = true;
    } else if (code === 'Digit1') {
      queuedCardSlot = 0;
    } else if (code === 'Digit2') {
      queuedCardSlot = 1;
    } else if (code === 'Digit3') {
      queuedCardSlot = 2;
    } else if (code === 'Digit4') {
      queuedCardSlot = 3;
    } else if (code === 'KeyQ' || code === 'KeyE') {
      queuedOverdrive = true;
    } else if (code === 'KeyJ') {
      queuedAttack = true;
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  window.addEventListener('blur', () => {
    keys.clear();
    mouseHeld = false;
  });

  // ผูกเมาส์บนแคนวาส 3D (Raycasting พื้น + คลิกซ้ายฟัน + คลิกขวา Dash)
  const canvas = arena.canvas;
  canvas.addEventListener('pointermove', (e) => {
    const pt = arena.clientToWorld(e.clientX, e.clientY);
    input.aimX = pt.x;
    input.aimY = pt.y;
  });

  canvas.addEventListener('pointerdown', (e) => {
    sfx.unlock();
    const pt = arena.clientToWorld(e.clientX, e.clientY);
    input.aimX = pt.x;
    input.aimY = pt.y;
    if (e.button === 2) {
      queuedDash = true;
    } else if (e.button === 0) {
      mouseHeld = true;
      queuedAttack = true;
    }
  });

  window.addEventListener('pointerup', (e) => {
    if (e.button === 0) mouseHeld = false;
  });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // เครื่องมือช่วย QA อัตโนมัติใน Playwright
  window.__overdriveDebug = {
    getState: () => state,
    fillOverdrive: () => {
      state.player.overdrive = state.player.maxOverdrive;
    },
    clearWave: () => {
      state.currentWave = state.totalWaves;
      state.enemies = [];
    },
    jumpToBoss: () => {
      state.nodes.forEach((n) => {
        if (n.tier < 5) n.cleared = true;
      });
      state.currentNodeId = 'coop_shop';
      state.phase = 'map';
      selectNextNode(state, 'rooftop_boss');
    }
  };

  // ลูปหลัก 60fps
  let prevTime = performance.now();
  const tick = (now: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
    prevTime = now;

    input.moveX = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    input.moveY = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
    input.attackHeld = mouseHeld || keys.has('KeyJ');
    input.attackJustPressed = queuedAttack;
    input.dashJustPressed = queuedDash;
    input.cardSlotJustPressed = queuedCardSlot;
    input.overdriveJustPressed = queuedOverdrive;

    queuedAttack = false;
    queuedDash = false;
    queuedCardSlot = null;
    queuedOverdrive = false;

    stepGame(state, input, dt);

    // ปลุก Cut-in เต็มจอและเล่นเสียงเอฟเฟกต์จากอีเวนต์ในเฟรมนี้ (รวมอีเวนต์จาก HUD เช่น ฮีลห้องพยาบาล)
    for (const ev of state.events) {
      if (ev.type === 'cutInStart') {
        cutIn.show(ev.titleTh);
      }
    }
    playEventsSfx(state.events);

    arena.sync(state, state.events, dt);
    state.events = [];
    hud.sync(state);

    requestAnimationFrame(tick);
  };

  hud.sync(state);
  arena.sync(state, [], 0.016);
  requestAnimationFrame(tick);
}

void bootstrap();
