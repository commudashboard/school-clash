// จุดเริ่มต้นหลักของ "คืนคลื่นซ้อน" (Night Frequency — 3D Action RPG Phase 1)
// เชื่อม Pure Fixed-Timestep Simulation (src/nf) + Three.js 3D World (src/nf-render) + Thai UI (src/nf-ui) + WebAudio SFX

import './nf-ui/nf.css';
import { sfx } from './audio/sfx';
import {
  hasLocalSave,
  loadWorldFromLocalStorage,
  saveWorldToLocalStorage
} from './nf/save';
import type { WorldCommand, WorldEvent, WorldState } from './nf/types';
import { applyCommand, createWorldState, stepWorldFrame } from './nf/world';
import { NfSceneRenderer } from './nf-render/NfScene';
import { NfHud } from './nf-ui/NfHud';
import { NfPanels } from './nf-ui/NfPanels';

declare global {
  interface Window {
    __nfDebug?: {
      getState: () => WorldState;
      dispatch: (cmd: WorldCommand) => void;
      teleport: (x: number, z: number) => void;
      openPanel: (p: 'create' | 'inventory' | 'skills' | 'map' | null) => void;
    };
  }
}

function playWorldEvents(events: readonly WorldEvent[], hud: NfHud, panels: NfPanels, state: WorldState): boolean {
  let shouldAutoSave = false;

  for (const ev of events) {
    switch (ev.type) {
      case 'attackStart':
        sfx.play(ev.heavy ? 'slash3' : ev.animKey === 'baton_r' ? 'slash2' : 'slash1');
        break;
      case 'attackWhiff':
        sfx.play('whiff');
        break;
      case 'hit':
        if (ev.blockedFront || ev.material === 'metal') sfx.play('hitMetal');
        else if (ev.heavy) sfx.play('hitHeavy');
        else sfx.play('hitFlesh');
        break;
      case 'interrupt':
        sfx.play('interrupt');
        break;
      case 'playerHurt':
        sfx.play('hurt');
        break;
      case 'dash':
        sfx.play('dash');
        break;
      case 'traceArmed':
        sfx.play('traceArm');
        break;
      case 'traceFired':
        sfx.play('traceFire');
        break;
      case 'enemyKo':
        sfx.play('ko');
        shouldAutoSave = true;
        break;
      case 'lootPickup':
        sfx.play('pickup');
        hud.pushToast(`เก็บ ${ev.nameTh}${ev.qty > 1 ? ` ×${ev.qty}` : ''}`);
        shouldAutoSave = true;
        break;
      case 'levelUp':
        sfx.play('levelUp');
        hud.pushToast(`🎉 เลเวลอัป LV ${ev.level}! กด [K] อัปแต้มสถานะ`);
        shouldAutoSave = true;
        break;
      case 'breakerFlipped':
        sfx.play('breaker');
        shouldAutoSave = true;
        break;
      case 'bossPhase2':
        sfx.play('radioChime');
        hud.showRadio('⚠️ นายสถานีเปิดลำโพงสองมุมสนาม! คลื่นโจมตีจะเล่นซ้ำหลัง 2 วิ — หลบสองรอบหรือทุบลำโพง!');
        break;
      case 'bossRailBlast':
        sfx.play('bossRail');
        break;
      case 'speakerBroken':
        sfx.play('speakerBreak');
        hud.pushToast('ทำลายลำโพงมุมสนามแล้ว!');
        break;
      case 'questAdvance':
        sfx.play('radioChime');
        hud.pushToast(ev.toastTh);
        shouldAutoSave = true;
        break;
      case 'playerRespawn':
        sfx.play('defeat');
        shouldAutoSave = true;
        break;
      case 'radioAnnouncement':
        sfx.play('radioChime');
        hud.showRadio(ev.textTh);
        break;
      case 'toast':
        hud.pushToast(ev.textTh);
        break;
      case 'dialogue':
        sfx.play('click');
        panels.showDialogue(ev.dialogue, state);
        break;
      default:
        break;
    }
  }
  return shouldAutoSave;
}

async function bootstrap(): Promise<void> {
  const canvasRoot = document.getElementById('canvas-root');
  const hudRoot = document.getElementById('hud-root');
  const panelRoot = document.getElementById('panel-root');

  if (!canvasRoot || !hudRoot || !panelRoot) {
    throw new Error('ไม่พบ mount element ใน index.html');
  }

  panelRoot.innerHTML = `
    <div class="nf-dialogue-box" style="bottom:auto;top:50%;transform:translate(-50%,-50%);text-align:center;">
      <div class="nf-dlg-speaker">📻 คืนคลื่นซ้อน · 22.17 น.</div>
      <div class="nf-dlg-role">กำลังโหลดโลก 3D เมืองท่าศิลาเวหา และชุดเปลี่ยนโมเดลตัวละคร...</div>
    </div>
  `;

  const state = createWorldState({ name: 'กานต์' });
  const renderer = new NfSceneRenderer(canvasRoot);
  try {
    await renderer.init(state);
  } catch (err) {
    panelRoot.innerHTML = `
      <div class="nf-dialogue-box" style="bottom:auto;top:50%;transform:translate(-50%,-50%);text-align:center;">
        <div class="nf-dlg-speaker">⚠️ ไม่สามารถโหลดฉาก 3D ได้</div>
        <p class="nf-dlg-line" id="nf-err-msg"></p>
      </div>
    `;
    const el = panelRoot.querySelector('#nf-err-msg');
    if (el) el.textContent = err instanceof Error ? err.message : String(err);
    throw err;
  }

  let started = false;
  const queuedCommands: WorldCommand[] = [];
  const keys = new Set<string>();
  let cursorAimAngle = state.player.facingAngle;
  let middleDragging = false;
  let lastDragX = 0;

  const panels = new NfPanels(panelRoot, {
    onStartNewGame: () => {
      sfx.unlock();
      sfx.play('radioChime');
      started = true;
      panels.openPanel(null, state, false);
      hud.setVisible(true);
      renderer.cameraCtrl.inspectionMode = false;
      saveWorldToLocalStorage(state);
    },
    onLoadSavedGame: () => {
      sfx.unlock();
      sfx.play('click');
      if (loadWorldFromLocalStorage(state)) {
        started = true;
        panels.openPanel(null, state, false);
        hud.setVisible(true);
        renderer.cameraCtrl.inspectionMode = false;
        hud.pushToast(`โหลดเซฟของ “${state.player.name}” (LV ${state.player.level}) เรียบร้อย!`);
      }
    },
    onUpdateAppearance: (name, appearance) => {
      applyCommand(state, { type: 'updateAppearance', name, appearance });
    },
    onEquipItem: (itemId) => {
      sfx.unlock();
      sfx.play('equip');
      applyCommand(state, { type: 'equipItem', itemId });
      if (started) saveWorldToLocalStorage(state);
    },
    onUnequipBack: () => {
      sfx.unlock();
      sfx.play('click');
      applyCommand(state, { type: 'unequipBack' });
      if (started) saveWorldToLocalStorage(state);
    },
    onRotateHero: () => {
      state.player.facingAngle += Math.PI * 0.25;
    },
    onAllocateStat: (stat) => {
      sfx.unlock();
      sfx.play('click');
      applyCommand(state, { type: 'allocateStat', stat });
      saveWorldToLocalStorage(state);
    },
    onChooseSweepMod: (mod) => {
      sfx.unlock();
      sfx.play('equip');
      applyCommand(state, { type: 'chooseSweepMod', mod });
      saveWorldToLocalStorage(state);
    },
    onDialogueAction: (kind) => {
      sfx.unlock();
      if (kind === 'upgrade_baton') {
        applyCommand(state, { type: 'upgradeBaton' });
        sfx.play('equip');
      } else if (kind === 'respec_stats') {
        applyCommand(state, { type: 'respecStats' });
        sfx.play('click');
      } else if (kind === 'deliver_tape') {
        applyCommand(state, { type: 'deliverTape' });
        sfx.play('radioChime');
      }
      panels.closeDialogue(state);
      saveWorldToLocalStorage(state);
    },
    onClosePanel: () => {
      if (!started) return;
      panels.openPanel(null, state, false);
      renderer.cameraCtrl.inspectionMode = false;
    },
    onCloseDialogue: () => {
      panels.closeDialogue(state);
    }
  });

  const hud = new NfHud(
    hudRoot,
    {
      onBasicAttack: () => {
        sfx.unlock();
        queuedCommands.push({ type: 'basicAttack', aimAngle: cursorAimAngle });
      },
      onUseSkill: (slot) => {
        sfx.unlock();
        queuedCommands.push({ type: 'useSkill', slot, aimAngle: cursorAimAngle });
      },
      onDash: () => {
        sfx.unlock();
        queuedCommands.push({ type: 'dash' });
      },
      onTriggerTrace: () => {
        sfx.unlock();
        queuedCommands.push({ type: 'triggerTrace' });
      },
      onInteract: () => {
        sfx.unlock();
        queuedCommands.push({ type: 'interact' });
      },
      onTogglePanel: (panel) => {
        if (!started) return;
        sfx.unlock();
        sfx.play('click');
        const next = panels.activePanel === panel ? null : panel;
        panels.openPanel(next, state, false);
        renderer.cameraCtrl.inspectionMode = next === 'inventory';
      },
      onToggleShake: () => {
        state.screenShakeEnabled = !state.screenShakeEnabled;
        saveWorldToLocalStorage(state);
      },
      onToggleMute: () => {
        sfx.unlock();
        return sfx.toggleMute();
      },
      onManualSave: () => {
        sfx.unlock();
        sfx.play('click');
        saveWorldToLocalStorage(state);
        hud.pushToast('💾 บันทึกความคืบหน้าลงเครื่องแล้ว');
      }
    },
    sfx.isMuted()
  );

  // เปิดมาในหน้าสร้างตัวละครพร้อมกล้องซูมโชว์โมเดล 3D ด้านซ้ายทันที!
  hud.setVisible(false);
  renderer.cameraCtrl.inspectionMode = true;
  panels.openPanel('create', state, hasLocalSave());

  // ===== ผูกเมาส์บนแคนวาส 3D เท่านั้น (ป้องกันคลิกทะลุ UI ไปสั่งเดิน 100%) =====
  const canvas = renderer.canvas;

  canvas.addEventListener('pointerdown', (e) => {
    if (!started) return;
    sfx.unlock();

    // กดล้อเมาส์ค้าง (หรือคลิกขวาค้าง) เพื่อหมุนกล้อง 360°
    if (e.button === 1 || e.button === 2) {
      e.preventDefault();
      middleDragging = true;
      lastDragX = e.clientX;
      return;
    }

    if (e.button === 0) {
      // ถ้าคลิกโดนศัตรู -> เลือกเป้าและวิ่งเข้าตีปกติซ้ำ
      const enemyId = renderer.pickEnemyAtClient(state, e.clientX, e.clientY);
      if (enemyId) {
        queuedCommands.push({ type: 'selectTarget', enemyId, autoAttack: true });
        return;
      }
      // คลิกซ้ายบนพื้น -> เดินอ้อมสิ่งกีดขวางด้วย A*
      const groundPt = renderer.cameraCtrl.clientToWorldPoint(canvas, e.clientX, e.clientY, false);
      if (groundPt) {
        renderer.vfx.showClickMarker(groundPt.x, groundPt.z);
        queuedCommands.push({ type: 'clickGround', x: groundPt.x, z: groundPt.z });
      }
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (middleDragging) {
      const dx = e.clientX - lastDragX;
      lastDragX = e.clientX;
      renderer.cameraCtrl.rotateBy(dx);
      return;
    }
    if (!started) return;
    const pt = renderer.cameraCtrl.clientToWorldPoint(canvas, e.clientX, e.clientY, true);
    if (pt) {
      cursorAimAngle = Math.atan2(pt.z - state.player.z, pt.x - state.player.x);
    }
  });

  window.addEventListener('pointerup', (e) => {
    if (e.button === 1 || e.button === 2) middleDragging = false;
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!started || panels.activePanel === 'inventory') return;
      e.preventDefault();
      renderer.cameraCtrl.zoomBy(e.deltaY);
    },
    { passive: false }
  );

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // ===== ผูกคีย์บอร์ดครบตามสเปกข้อ 4 =====
  window.addEventListener('keydown', (e) => {
    // ไม่ดักคีย์ขณะกำลังพิมพ์ชื่อใน input
    if (document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement) {
      return;
    }
    if (!started) return;
    sfx.unlock();

    const code = e.code;
    keys.add(code);

    if (code === 'Escape') {
      if (panels.activeDialogue) {
        panels.closeDialogue(state);
      } else if (panels.activePanel) {
        panels.openPanel(null, state, false);
        renderer.cameraCtrl.inspectionMode = false;
      } else {
        queuedCommands.push({ type: 'selectTarget', enemyId: null, autoAttack: false });
      }
      return;
    }

    if (code === 'KeyI') {
      const next = panels.activePanel === 'inventory' ? null : 'inventory';
      panels.openPanel(next, state, false);
      renderer.cameraCtrl.inspectionMode = next === 'inventory';
      sfx.play('click');
      return;
    }
    if (code === 'KeyK') {
      const next = panels.activePanel === 'skills' ? null : 'skills';
      panels.openPanel(next, state, false);
      renderer.cameraCtrl.inspectionMode = false;
      sfx.play('click');
      return;
    }
    if (code === 'KeyM') {
      const next = panels.activePanel === 'map' ? null : 'map';
      panels.openPanel(next, state, false);
      renderer.cameraCtrl.inspectionMode = false;
      sfx.play('click');
      return;
    }

    if (code === 'Tab') {
      e.preventDefault();
      queuedCommands.push({ type: 'cycleTarget' });
    } else if (code === 'KeyJ') {
      queuedCommands.push({ type: 'basicAttack', aimAngle: cursorAimAngle });
    } else if (code === 'Digit1') {
      queuedCommands.push({ type: 'useSkill', slot: 1, aimAngle: cursorAimAngle });
    } else if (code === 'Digit2') {
      queuedCommands.push({ type: 'useSkill', slot: 2, aimAngle: cursorAimAngle });
    } else if (code === 'Space') {
      e.preventDefault();
      const inputR = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      const inputF = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      const worldDir = renderer.cameraCtrl.screenAxisToWorld(inputR, inputF);
      queuedCommands.push({ type: 'dash', dirX: worldDir.x, dirZ: worldDir.z });
    } else if (code === 'KeyQ') {
      queuedCommands.push({ type: 'triggerTrace' });
    } else if (code === 'KeyF') {
      queuedCommands.push({ type: 'interact' });
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  window.addEventListener('blur', () => {
    keys.clear();
    middleDragging = false;
  });

  window.addEventListener('resize', () => {
    renderer.resize(canvasRoot.clientWidth, canvasRoot.clientHeight);
  });

  // เครื่องมือ QA อัตโนมัติสำหรับ Playwright
  window.__nfDebug = {
    getState: () => state,
    dispatch: (cmd) => {
      queuedCommands.push(cmd);
    },
    teleport: (x, z) => {
      state.player.x = x;
      state.player.z = z;
      state.player.path = [];
    },
    openPanel: (p) => {
      panels.openPanel(p, state, false);
      renderer.cameraCtrl.inspectionMode = p === 'inventory' || p === 'create';
    }
  };

  // ลูปหลัก 60fps
  let prevTime = performance.now();
  const tick = (now: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
    prevTime = now;

    if (started) {
      const inputR = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      const inputF = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      const worldAxis = renderer.cameraCtrl.screenAxisToWorld(inputR, inputF);
      queuedCommands.push({ type: 'moveAxis', x: worldAxis.x, z: worldAxis.z, aimAngle: cursorAimAngle });
    }

    const batch = queuedCommands.splice(0, queuedCommands.length);
    stepWorldFrame(state, batch, started ? dt : 0);

    const events = state.events.splice(0, state.events.length);
    if (events.length > 0) {
      const autoSave = playWorldEvents(events, hud, panels, state);
      if (autoSave && started) {
        saveWorldToLocalStorage(state);
        if (panels.activePanel) panels.render(state, false);
      }
    }

    renderer.sync(state, events, dt);
    if (started) {
      hud.sync(state, panels.activePanel, dt);
    }

    requestAnimationFrame(tick);
  };

  requestAnimationFrame(tick);
}

void bootstrap();
