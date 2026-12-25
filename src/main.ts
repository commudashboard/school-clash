// จุดเริ่มต้นหลักของ "คืนคลื่นซ้อน" (Night Frequency — Phase 1 + Phase 2 Co-op & 4 Weapons)
// เชื่อม Pure Simulation (src/nf) + Authoritative Co-op Client (netClient) + Three.js 3D World + Thai UI + WebAudio SFX

import './nf-ui/nf.css';
import { sfx } from './audio/sfx';
import { NfCoopClient, type NetStatus } from './nf/netClient';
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
      openPanel: (p: 'create' | 'inventory' | 'skills' | 'map' | 'coop' | null) => void;
      createRoom: () => void;
      joinRoom: (code: string) => void;
      getNetStatus: () => NetStatus;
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
        if (ev.heavy && ev.actorId === state.player.id && state.screenShakeEnabled) {
          state.screenShake = Math.max(state.screenShake, 0.2);
        }
        break;
      case 'parryCounter':
        sfx.play('shield');
        break;
      case 'partyHeal':
        sfx.play('heal');
        break;
      case 'partyShield':
        sfx.play('shield');
        break;
      case 'tauntPulse':
        sfx.play('breaker');
        break;
      case 'tripwirePlaced':
      case 'spikesRecalled':
        sfx.play('lightning');
        break;
      case 'interrupt':
        sfx.play('interrupt');
        break;
      case 'playerHurt':
        if (ev.playerId === state.player.id) {
          sfx.play(ev.blocked ? 'shield' : 'hurt');
          if (state.screenShakeEnabled) state.screenShake = Math.max(state.screenShake, 0.25);
        }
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
        if (ev.playerId === state.player.id) {
          sfx.play('pickup');
          hud.pushToast(`เก็บ ${ev.nameTh}${ev.qty > 1 ? ` ×${ev.qty}` : ''}`);
          shouldAutoSave = true;
        }
        break;
      case 'levelUp':
        if (ev.playerId === state.player.id) {
          sfx.play('levelUp');
          hud.pushToast(`🎉 เลเวลอัป LV ${ev.level}! กด [K] อัปแต้มสถานะ`);
          shouldAutoSave = true;
        }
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
        if (ev.playerId === state.player.id) {
          sfx.play('defeat');
          shouldAutoSave = true;
        }
        break;
      case 'radioAnnouncement':
        sfx.play('radioChime');
        hud.showRadio(ev.textTh);
        break;
      case 'toast':
        if (!ev.playerId || ev.playerId === state.player.id) {
          hud.pushToast(ev.textTh);
        }
        break;
      case 'dialogue':
        if (!ev.playerId || ev.playerId === state.player.id) {
          sfx.play('click');
          panels.showDialogue(ev.dialogue, state);
        }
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
      <div class="nf-dlg-speaker">📻 คืนคลื่นซ้อน · 22.17 น. (Phase 2)</div>
      <div class="nf-dlg-role">กำลังโหลดโลก 3D 4 โซน อาวุธ 4 สาย และระบบเปลี่ยนชุดตัวละคร...</div>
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
  const pendingNetEvents: WorldEvent[] = [];
  const keys = new Set<string>();
  let cursorAimAngle = state.player.facingAngle;
  let middleDragging = false;
  let lastDragX = 0;

  let lastPanelSyncSig = '';
  const computePanelSig = (): string => {
    const p = state.player;
    if (panels.activePanel === 'inventory') {
      return `inv:${p.equipment.weapon}:${p.equipment.top}:${p.equipment.bottom}:${p.equipment.shoes}:${p.equipment.back ?? ''}:${p.inventory.map((i) => `${i.itemId}=${i.qty}`).join(',')}`;
    }
    if (panels.activePanel === 'skills') {
      return `sk:${p.weaponKind}:${p.level}:${p.statPoints}:${p.stats.power}:${p.stats.agility}:${p.stats.endurance}:${p.sweepMod}`;
    }
    if (panels.activePanel === 'coop') {
      return `coop:${p.shareTraceWithParty}:${state.allyVfxReduced}:${state.players.map((pl) => `${pl.id}:${pl.name}:${pl.level}:${pl.weaponKind}:${pl.contribution.damage}:${pl.contribution.healing}:${pl.contribution.blocked}`).join('|')}`;
    }
    if (panels.activePanel === 'map') {
      return `map:${state.tideHigh}:${state.flags.breakerFlipped}:${state.players.map((pl) => `${Math.round(pl.x)},${Math.round(pl.z)}`).join('|')}`;
    }
    return '';
  };

  let wasConnected = false;

  // เชื่อม Authoritative Co-op Client (ws://127.0.0.1:8787)
  const coopClient = new NfCoopClient(
    (snap, events, myPlayerId) => {
      if (typeof snap.time === 'number') state.time = snap.time;
      if (Array.isArray(snap.players) && snap.players.length > 0) {
        state.players = snap.players;
        const me = snap.players.find((pl) => pl.id === myPlayerId);
        if (me) state.player = me;
      }
      if (Array.isArray(snap.enemies)) state.enemies = snap.enemies;
      if (Array.isArray(snap.loot)) state.loot = snap.loot;
      if (Array.isArray(snap.soundTraces)) {
        state.soundTraces = snap.soundTraces;
        state.soundTrace = snap.soundTraces.find((t) => t.ownerId === state.player.id && !t.consumed) ?? null;
      }
      if (Array.isArray(snap.tripwires)) state.tripwires = snap.tripwires;
      if (Array.isArray(snap.telegraphs)) state.telegraphs = snap.telegraphs;
      if (typeof snap.tideTime === 'number') state.tideTime = snap.tideTime;
      if (typeof snap.tideLevel === 'number') state.tideLevel = snap.tideLevel;
      if (typeof snap.tideHigh === 'boolean') state.tideHigh = snap.tideHigh;
      if (Array.isArray(snap.chatLog)) state.chatLog = snap.chatLog;
      if (snap.questStage) state.questStage = snap.questStage;
      if (snap.flags) state.flags = snap.flags;

      if (events.length > 0) pendingNetEvents.push(...events);

      // อัปเดตหน้าต่างที่เปิดอยู่ทันทีเมื่อ Snapshot จากเซิร์ฟเวอร์เปลี่ยนข้อมูล (โดยไม่รบกวนช่องพิมพ์ input!)
      if (panels.activePanel && panels.activePanel !== 'create') {
        const focusedInput = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;
        if (!focusedInput) {
          const nextSig = computePanelSig();
          if (nextSig !== lastPanelSyncSig) {
            lastPanelSyncSig = nextSig;
            panels.render(state, false);
          }
        }
      }
    },
    (status) => {
      if (wasConnected && !status.connected) {
        // คืนสถานะเล่นเดี่ยวสะอาดหากหลุดจากห้องโดยไม่ตั้งใจ (ไม่ทิ้งเงาเพื่อนค้าง)
        state.players = [state.player];
        state.soundTraces = state.soundTraces.filter((t) => t.ownerId === state.player.id);
        state.soundTrace = state.soundTraces[0] ?? null;
        state.tripwires = state.tripwires.filter((w) => w.ownerId === state.player.id);
        state.telegraphs = [];
      }
      wasConnected = status.connected;
      panels.setNetStatus(status, state);
      if (status.connected) {
        hud.pushToast(`🟢 เข้าห้อง Co-op ${status.roomCode} สำเร็จ!`);
      }
    }
  );

  // ส่งคำสั่งไปยัง Server เมื่อต่อ Co-op หรือรันในเครื่องเมื่อเล่นเดี่ยว
  const dispatchAction = (cmd: WorldCommand, immediateLocal = false): void => {
    if (coopClient.status.connected) {
      coopClient.sendCommand(cmd);
    } else if (immediateLocal) {
      applyCommand(state, cmd);
    } else {
      queuedCommands.push(cmd);
    }
  };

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
      dispatchAction({ type: 'updateAppearance', name, appearance }, true);
    },
    onEquipItem: (itemId) => {
      sfx.unlock();
      sfx.play('equip');
      dispatchAction({ type: 'equipItem', itemId }, true);
      if (started && !coopClient.status.connected) saveWorldToLocalStorage(state);
    },
    onUnequipBack: () => {
      sfx.unlock();
      sfx.play('click');
      dispatchAction({ type: 'unequipBack' }, true);
      if (started && !coopClient.status.connected) saveWorldToLocalStorage(state);
    },
    onRotateHero: () => {
      state.player.facingAngle += Math.PI * 0.25;
    },
    onAllocateStat: (stat) => {
      sfx.unlock();
      sfx.play('click');
      dispatchAction({ type: 'allocateStat', stat }, true);
      if (!coopClient.status.connected) saveWorldToLocalStorage(state);
    },
    onChooseSweepMod: (mod) => {
      sfx.unlock();
      sfx.play('equip');
      dispatchAction({ type: 'chooseSweepMod', mod }, true);
      if (!coopClient.status.connected) saveWorldToLocalStorage(state);
    },
    onCreateCoopRoom: () => {
      sfx.unlock();
      coopClient.connect('createRoom', {
        name: state.player.name,
        appearance: state.player.appearance,
        weaponId: state.player.equipment.weapon
      });
    },
    onJoinCoopRoom: (roomCode) => {
      sfx.unlock();
      coopClient.connect('joinRoom', {
        roomCode,
        name: state.player.name,
        appearance: state.player.appearance,
        weaponId: state.player.equipment.weapon
      });
    },
    onLeaveCoopRoom: () => {
      coopClient.disconnect();
      state.players = [state.player];
      panels.setNetStatus(coopClient.status, state);
      hud.pushToast('กลับสู่โหมดเล่นเดี่ยวแล้ว');
    },
    onToggleShareTrace: () => {
      sfx.play('click');
      dispatchAction({ type: 'toggleShareTrace' }, true);
    },
    onToggleAllyVfx: () => {
      sfx.play('click');
      applyCommand(state, { type: 'toggleAllyVfx' });
      saveWorldToLocalStorage(state);
    },
    onDialogueAction: (kind) => {
      sfx.unlock();
      if (kind === 'upgrade_baton') {
        dispatchAction({ type: 'upgradeBaton' }, true);
        sfx.play('equip');
      } else if (kind === 'respec_stats') {
        dispatchAction({ type: 'respecStats' }, true);
        sfx.play('click');
      } else if (kind === 'deliver_tape') {
        dispatchAction({ type: 'deliverTape' }, true);
        sfx.play('radioChime');
      } else if (kind === 'open_coop') {
        panels.closeDialogue(state);
        panels.openPanel('coop', state, false);
        return;
      }
      panels.closeDialogue(state);
      if (!coopClient.status.connected) saveWorldToLocalStorage(state);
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
        dispatchAction({ type: 'basicAttack', aimAngle: cursorAimAngle });
      },
      onUseSkill: (slot) => {
        sfx.unlock();
        dispatchAction({ type: 'useSkill', slot, aimAngle: cursorAimAngle });
      },
      onDash: () => {
        sfx.unlock();
        dispatchAction({ type: 'dash' });
      },
      onTriggerTrace: () => {
        sfx.unlock();
        dispatchAction({ type: 'triggerTrace' });
      },
      onInteract: () => {
        sfx.unlock();
        dispatchAction({ type: 'interact' });
      },
      onTogglePanel: (panel) => {
        if (!started) return;
        sfx.unlock();
        sfx.play('click');
        const next = panels.activePanel === panel ? null : panel;
        panels.openPanel(next, state, false);
        renderer.cameraCtrl.inspectionMode = next === 'inventory';
      },
      onSendChat: (text) => {
        dispatchAction({ type: 'sendChat', text }, true);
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

  hud.setVisible(false);
  renderer.cameraCtrl.inspectionMode = true;
  panels.openPanel('create', state, hasLocalSave());

  const canvas = renderer.canvas;

  canvas.addEventListener('pointerdown', (e) => {
    if (!started) return;
    sfx.unlock();

    if (e.button === 1 || e.button === 2) {
      e.preventDefault();
      middleDragging = true;
      lastDragX = e.clientX;
      return;
    }

    if (e.button === 0) {
      const enemyId = renderer.pickEnemyAtClient(state, e.clientX, e.clientY);
      if (enemyId) {
        dispatchAction({ type: 'selectTarget', enemyId, autoAttack: true });
        return;
      }
      const groundPt = renderer.cameraCtrl.clientToWorldPoint(canvas, e.clientX, e.clientY, false);
      if (groundPt) {
        renderer.vfx.showClickMarker(groundPt.x, groundPt.z);
        dispatchAction({ type: 'clickGround', x: groundPt.x, z: groundPt.z });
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

  window.addEventListener('keydown', (e) => {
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
        dispatchAction({ type: 'selectTarget', enemyId: null, autoAttack: false });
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
    if (code === 'KeyP') {
      const next = panels.activePanel === 'coop' ? null : 'coop';
      panels.openPanel(next, state, false);
      renderer.cameraCtrl.inspectionMode = false;
      sfx.play('click');
      return;
    }

    if (code === 'Tab') {
      e.preventDefault();
      dispatchAction({ type: 'cycleTarget' });
    } else if (code === 'KeyJ') {
      dispatchAction({ type: 'basicAttack', aimAngle: cursorAimAngle });
    } else if (code === 'Digit1') {
      dispatchAction({ type: 'useSkill', slot: 1, aimAngle: cursorAimAngle });
    } else if (code === 'Digit2') {
      dispatchAction({ type: 'useSkill', slot: 2, aimAngle: cursorAimAngle });
    } else if (code === 'Digit3') {
      dispatchAction({ type: 'useSkill', slot: 3, aimAngle: cursorAimAngle });
    } else if (code === 'Digit4') {
      dispatchAction({ type: 'useSkill', slot: 4, aimAngle: cursorAimAngle });
    } else if (code === 'Space') {
      e.preventDefault();
      const inputR = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      const inputF = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      const worldDir = renderer.cameraCtrl.screenAxisToWorld(inputR, inputF);
      dispatchAction({ type: 'dash', dirX: worldDir.x, dirZ: worldDir.z });
    } else if (code === 'KeyQ') {
      dispatchAction({ type: 'triggerTrace' });
    } else if (code === 'KeyF') {
      dispatchAction({ type: 'interact' });
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  window.addEventListener('blur', () => {
    keys.clear();
    middleDragging = false;
    coopClient.sendStop();
  });

  window.addEventListener('resize', () => {
    renderer.resize(canvasRoot.clientWidth, canvasRoot.clientHeight);
  });

  window.__nfDebug = {
    getState: () => state,
    dispatch: (cmd) => dispatchAction(cmd, false),
    teleport: (x, z) => {
      state.player.x = x;
      state.player.z = z;
      state.player.path = [];
    },
    openPanel: (p) => {
      panels.openPanel(p, state, false);
      renderer.cameraCtrl.inspectionMode = p === 'inventory' || p === 'create';
    },
    createRoom: () => {
      coopClient.connect('createRoom', {
        name: state.player.name,
        appearance: state.player.appearance,
        weaponId: state.player.equipment.weapon
      });
    },
    joinRoom: (code) => {
      coopClient.connect('joinRoom', {
        roomCode: code,
        name: state.player.name,
        appearance: state.player.appearance,
        weaponId: state.player.equipment.weapon
      });
    },
    getNetStatus: () => ({ ...coopClient.status })
  };

  let prevTime = performance.now();
  const tick = (now: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
    prevTime = now;

    if (started) {
      const inputR = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      const inputF = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      const worldAxis = renderer.cameraCtrl.screenAxisToWorld(inputR, inputF);
      const aimForMove = panels.activePanel === 'inventory' ? undefined : cursorAimAngle;

      if (coopClient.status.connected) {
        coopClient.sendMove(worldAxis.x, worldAxis.z, aimForMove, now);
      } else {
        queuedCommands.push({ type: 'moveAxis', x: worldAxis.x, z: worldAxis.z, aimAngle: aimForMove });
      }
    }

    if (coopClient.status.connected && state.screenShake > 0) {
      state.screenShake = Math.max(0, state.screenShake - dt * 1.4);
    }

    let events: WorldEvent[];
    if (coopClient.status.connected) {
      events = pendingNetEvents.splice(0, pendingNetEvents.length);
    } else {
      const batch = queuedCommands.splice(0, queuedCommands.length);
      stepWorldFrame(state, batch, started ? dt : 0);
      events = state.events.splice(0, state.events.length);
    }

    if (events.length > 0) {
      const autoSave = playWorldEvents(events, hud, panels, state);
      if (autoSave && started && !coopClient.status.connected) {
        saveWorldToLocalStorage(state);
        if (panels.activePanel) panels.render(state, false);
      }
    }

    renderer.sync(state, events, dt);
    if (started) {
      hud.sync(state, panels.activePanel, coopClient.status, dt);
    }

    requestAnimationFrame(tick);
  };

  requestAnimationFrame(tick);
}

void bootstrap();
