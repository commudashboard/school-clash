// จุดเริ่มต้นหลักของ "คืนคลื่นซ้อน" (Night Frequency — Phase 1 + Phase 2 Co-op & 4 Weapons)
// เชื่อม Pure Simulation (src/nf) + Authoritative Co-op Client (netClient) + Three.js 3D World + Thai UI + WebAudio SFX

import './nf-ui/nf.css';
import { sfx, type BgmMode } from './audio/sfx';
import { getZoneAt, WORLD_NPCS } from './nf/data/mapData';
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
import { NfPanels, type ActivePanelKind } from './nf-ui/NfPanels';
import { loadControls, saveControls, type ControlsConfig } from './nf-ui/keybinds';
import { getItemQty } from './nf/progression';
import { renderRace } from './nf-ui/Plaza';

declare global {
  interface Window {
    __nfDebug?: {
      getState: () => WorldState;
      dispatch: (cmd: WorldCommand) => void;
      teleport: (x: number, z: number) => void;
      openPanel: (p: ActivePanelKind) => void;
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
        else if (ev.isCrit || ev.heavy) sfx.play('hitHeavy');
        else sfx.play('hitFlesh');
        if ((ev.isCrit || ev.heavy) && ev.actorId === state.player.id && state.screenShakeEnabled) {
          state.screenShake = Math.max(state.screenShake, 0.2);
        }
        break;
      case 'attackMiss':
        sfx.play('whiff');
        break;
      case 'playerDodge':
        sfx.play('dash');
        break;
      case 'gatherPull':
        sfx.play('breaker');
        break;
      case 'zoneWarp':
        sfx.play('radioChime');
        break;
      case 'platformVaultOpened':
        sfx.play('levelUp');
        shouldAutoSave = true;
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
      case 'relaySwitch':
        sfx.play('relaySwitch');
        break;
      case 'relayPulse':
        sfx.play('relayPulse');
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
      <div class="nf-dlg-speaker">📻 คืนคลื่นซ้อน · 22.17 น.</div>
      <div class="nf-dlg-role">กำลังโหลดโลก 3D 5 โซน อาวุธ 4 สาย และระบบเปลี่ยนชุดตัวละคร...</div>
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
  let controls: ControlsConfig = loadControls();
  const queuedCommands: WorldCommand[] = [];
  const pendingNetEvents: WorldEvent[] = [];
  const keys = new Set<string>();
  let cursorAimAngle = state.player.facingAngle;
  let middleDragging = false;
  let lastDragX = 0;

  let lastPanelSyncSig = '';
  const computePanelSig = (): string => {
    const p = state.player;
    if (panels.activePanel === 'inventory' || panels.activePanel === 'shop' || panels.activePanel === 'storage') {
      return JSON.stringify([p.equipment, p.inventory, p.storage, p.credits, p.learnedBooks, p.training, p.potionCd > 0]);
    }
    if (panels.activePanel === 'skills') {
      return JSON.stringify([p.weaponKind, p.level, p.statPoints, p.stats, p.sweepMod, p.training, p.learnedBooks]);
    }
    if (panels.activePanel === 'coop') {
      return JSON.stringify([p.shareTraceWithParty, state.allyVfxReduced, p.equipment, p.inventory,
        state.players.map(pl => [pl.id, pl.name, pl.level, pl.weaponKind, pl.contribution])]);
    }
    if (panels.activePanel === 'map') {
      return JSON.stringify([state.tideHigh, state.flags.breakerFlipped, state.flags.bossDefeated, state.flags.pierBossDefeated, state.flags.pierQuestStage, p.level,
        state.players.map(pl=>[Math.round(pl.x),Math.round(pl.z)]),
        state.enemies.filter(e=>e.zone==='platform' && e.aiPhase!=='dead').map(e=>[e.id,Math.round(e.x),Math.round(e.z)])]);
    }
    return '';
  };

  let solo: WorldState | undefined;
  let lastPlazaSig = '';
  let plazaDirty = false;
  const raceHud = document.createElement('div');
  raceHud.className = 'race-hud';
  raceHud.hidden = true;
  canvasRoot.after(raceHud);

  const rerenderPanelPreservingScroll = (): void => {
    const scrolls = Array.from(panelRoot.querySelectorAll<HTMLElement>('.pl-scroll')).map((el) => el.scrollTop);
    panels.render(state, false);
    if (scrolls.length > 0) {
      panelRoot.querySelectorAll<HTMLElement>('.pl-scroll').forEach((el, idx) => {
        if (scrolls[idx] !== undefined) el.scrollTop = scrolls[idx];
      });
    }
  };

  panelRoot.addEventListener('focusout', () => {
    if (!plazaDirty) return;
    queueMicrotask(() => {
      if (plazaDirty && panels.activePanel === 'coop' && !document.activeElement?.matches('input,textarea,select')) {
        plazaDirty = false;
        rerenderPanelPreservingScroll();
      }
    });
  });

  // เชื่อม Authoritative Co-op Client (ws://127.0.0.1:8787)
  const coopClient = new NfCoopClient(
    (snap, events, myPlayerId) => {
      const racing = !!state.relay;
      state.relay = snap.relay;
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

      if (racing !== !!state.relay) {
        pendingNetEvents.length = 0;
        keys.clear();
        renderer.cameraCtrl.inspectionMode = false;
        panels.activeDialogue = null;
        if (state.relay) {
          panels.openPanel(null, state, false);
        } else if (state.plaza?.result) {
          panels.plaza.tab = 4;
          panels.openPanel('coop', state, false);
          lastPanelSyncSig = computePanelSig();
        }
        hud.setVisible(!state.relay);
      }

      if (events.length > 0) pendingNetEvents.push(...events);

      // อัปเดตหน้าต่างที่เปิดอยู่ทันทีเมื่อ Snapshot จากเซิร์ฟเวอร์เปลี่ยนข้อมูล (โดยไม่รบกวนช่องพิมพ์ input!)
      if (panels.activePanel && panels.activePanel !== 'create') {
        const focusedInput = document.activeElement?.matches('input,textarea,select');
        if (!focusedInput) {
          const nextSig = computePanelSig();
          if (nextSig !== lastPanelSyncSig) {
            lastPanelSyncSig = nextSig;
            rerenderPanelPreservingScroll();
          }
        }
      }
    },
    (status) => {
      if (status.connected && !solo) {
        solo = structuredClone(state);
        queuedCommands.length = 0;
      } else if (solo && !status.connected) {
        Object.assign(state, {relay: null, plaza: undefined}, solo);
        solo = undefined;
        lastPlazaSig = '';
        plazaDirty = false;
        keys.clear();
        pendingNetEvents.length = 0;
        panels.activeDialogue = null;
        panels.openPanel(null, state, false);
        renderer.cameraCtrl.inspectionMode = false;
        hud.setVisible(true);
      }
      panels.setNetStatus(status, state);
      if (status.connected) {
        hud.pushToast(`🟢 เข้าห้อง Co-op ${status.roomCode} สำเร็จ!`);
      } else if (status.error) {
        hud.pushToast(`⚠️ ${status.error}`);
      }
    },
    board => {
      state.plaza = board;
      const sig = JSON.stringify(board);
      if (sig === lastPlazaSig) return;
      lastPlazaSig = sig;
      if (panels.activePanel === 'coop') {
        if (!document.activeElement?.matches('input,textarea,select')) {
          plazaDirty = false;
          rerenderPanelPreservingScroll();
        } else {
          plazaDirty = true;
        }
      }
    },
    message => hud.pushToast(message)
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
    onAuthenticate: (mode, username, password) => coopClient.authenticate(mode, username, password),
    onSignOut: () => coopClient.disconnect(),
    onCommunity: cmd => coopClient.community(cmd),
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
    onUseConsumable: (itemId) => {
      sfx.unlock();
      sfx.play('heal');
      dispatchAction({ type: 'useConsumable', itemId }, true);
      if (started && !coopClient.status.connected) saveWorldToLocalStorage(state);
    },
    onBuyItem: (itemId, qty) => {
      sfx.unlock();
      sfx.play('pickup');
      dispatchAction({ type: 'buyItem', itemId, qty }, true);
      if (started && !coopClient.status.connected) saveWorldToLocalStorage(state);
    },
    onSellItem: (itemId, qty) => {
      sfx.unlock();
      sfx.play('click');
      dispatchAction({ type: 'sellItem', itemId, qty }, true);
      if (started && !coopClient.status.connected) saveWorldToLocalStorage(state);
    },
    onStorageDeposit: (itemId, qty) => {
      sfx.unlock();
      sfx.play('click');
      dispatchAction({ type: 'storageDeposit', itemId, qty }, true);
      if (started && !coopClient.status.connected) saveWorldToLocalStorage(state);
    },
    onStorageWithdraw: (itemId, qty) => {
      sfx.unlock();
      sfx.play('pickup');
      dispatchAction({ type: 'storageWithdraw', itemId, qty }, true);
      if (started && !coopClient.status.connected) saveWorldToLocalStorage(state);
    },
    onPromoteJob: (branch) => {
      sfx.unlock();
      sfx.play('levelUp');
      dispatchAction({ type: 'promoteJob', branch }, true);
      if (started && !coopClient.status.connected) saveWorldToLocalStorage(state);
    },
    onWarpZone: (zone) => {
      sfx.unlock();
      dispatchAction({ type: 'warpZone', zone }, true);
    },
    onUpdateControls: (cfg) => {
      controls = cfg;
      saveControls(cfg);
      sfx.play('click');
    },
    getControls: () => controls,
    onRotateHero: () => {
      renderer.cameraCtrl.inspectionYawOffset += Math.PI * 0.25;
    },
    onDevelop: (choice) => {
      sfx.unlock();
      sfx.play('click');
      dispatchAction({type:'develop',choice}, true);
      if (!coopClient.status.connected) panels.render(state,false);
      if (!coopClient.status.connected) saveWorldToLocalStorage(state);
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
      hud.pushToast('กลับสู่โหมดเล่นเดี่ยวแล้ว');
    },
    onToggleShareTrace: () => {
      sfx.play('click');
      dispatchAction({ type: 'toggleShareTrace' }, true);
    },
    onToggleAllyVfx: () => {
      sfx.play('click');
      applyCommand(state, { type: 'toggleAllyVfx' });
      if (!solo) saveWorldToLocalStorage(state);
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
      } else if (kind === 'open_shop') {
        panels.closeDialogue(state);
        panels.openPanel('shop', state, false);
        renderer.cameraCtrl.inspectionMode = false;
        return;
      } else if (kind === 'open_storage') {
        panels.closeDialogue(state);
        panels.openPanel('storage', state, false);
        renderer.cameraCtrl.inspectionMode = false;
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

  const useQuickHpPotion = (): void => {
    sfx.unlock();
    const id =
      getItemQty(state, 'potion_hp_sm') > 0
        ? 'potion_hp_sm'
        : getItemQty(state, 'potion_hp_lg') > 0
          ? 'potion_hp_lg'
          : getItemQty(state, 'potion_elixir') > 0
            ? 'potion_elixir'
            : null;
    if (!id) {
      sfx.play('denied');
      hud.pushToast('ไม่มียาฟื้น HP ในกระเป๋า (แวะซื้อที่ร้านลุงเมฆหรือฝนได้!)');
      return;
    }
    sfx.play('heal');
    dispatchAction({ type: 'useConsumable', itemId: id }, true);
  };

  const useQuickStPotion = (): void => {
    sfx.unlock();
    const id =
      getItemQty(state, 'potion_stamina') > 0
        ? 'potion_stamina'
        : getItemQty(state, 'potion_elixir') > 0
          ? 'potion_elixir'
          : null;
    if (!id) {
      sfx.play('denied');
      hud.pushToast('ไม่มียาเติมกำลังในกระเป๋า');
      return;
    }
    sfx.play('heal');
    dispatchAction({ type: 'useConsumable', itemId: id }, true);
  };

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
      onUseQuickHpPotion: useQuickHpPotion,
      onUseQuickStPotion: useQuickStPotion,
      onGatherPull: () => {
        sfx.unlock();
        dispatchAction({ type: 'gatherPull' });
      },
      onReorderHotbar: (fromIdx, toIdx) => {
        const nextOrder = [...controls.hotbarOrder] as ControlsConfig['hotbarOrder'];
        const tmp = nextOrder[fromIdx];
        nextOrder[fromIdx] = nextOrder[toIdx];
        nextOrder[toIdx] = tmp;
        controls = { keys: { ...controls.keys }, hotbarOrder: nextOrder };
        saveControls(controls);
        sfx.play('click');
        hud.pushToast('สลับตำแหน่งช่องสกิลบน Hotbar แล้ว!');
      },
      getControls: () => controls,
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
        if (!solo) saveWorldToLocalStorage(state);
      },
      onToggleMute: () => {
        sfx.unlock();
        return sfx.toggleMute();
      },
      onManualSave: () => {
        if (solo) {
          hud.pushToast('ระบบบันทึกโปรไฟล์ออนไลน์อัตโนมัติ');
          return;
        }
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
    if (!started || e.target !== canvas) return;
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
    if (document.activeElement?.matches('input,textarea,select')) {
      return;
    }
    if (!started) return;
    sfx.unlock();

    if (panels.isCapturingKey()) {
      e.preventDefault();
      panels.consumeCapturedKey(e.code, state);
      return;
    }

    const code = e.code;
    if (state.relay && ['KeyI', 'KeyK', 'KeyP', 'KeyM', 'Tab', controls.keys.trace, controls.keys.potionHp, controls.keys.potionStamina, controls.keys.gatherPull].includes(code)) return;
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
    } else if (code === controls.keys.attack) {
      dispatchAction({ type: 'basicAttack', aimAngle: cursorAimAngle });
    } else if (code === controls.keys.skill1) {
      dispatchAction({ type: 'useSkill', slot: controls.hotbarOrder[0], aimAngle: cursorAimAngle });
    } else if (code === controls.keys.skill2) {
      dispatchAction({ type: 'useSkill', slot: controls.hotbarOrder[1], aimAngle: cursorAimAngle });
    } else if (code === controls.keys.skill3) {
      dispatchAction({ type: 'useSkill', slot: controls.hotbarOrder[2], aimAngle: cursorAimAngle });
    } else if (code === controls.keys.skill4) {
      dispatchAction({ type: 'useSkill', slot: controls.hotbarOrder[3], aimAngle: cursorAimAngle });
    } else if (code === controls.keys.dash) {
      e.preventDefault();
      const inputR = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
      const inputF = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
      const worldDir = renderer.cameraCtrl.screenAxisToWorld(inputR, inputF);
      dispatchAction({ type: 'dash', dirX: worldDir.x, dirZ: worldDir.z });
    } else if (code === controls.keys.trace) {
      dispatchAction({ type: 'triggerTrace' });
    } else if (code === controls.keys.interact) {
      dispatchAction({ type: 'interact' });
    } else if (code === controls.keys.potionHp) {
      useQuickHpPotion();
    } else if (code === controls.keys.potionStamina) {
      useQuickStPotion();
    } else if (code === controls.keys.gatherPull) {
      dispatchAction({ type: 'gatherPull' });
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

    // ปิดหน้าต่างร้านค้าหรือตู้ฝากของอัตโนมัติเมื่อผู้เล่นเดิน/วาร์ปห่างจากจุด NPC
    if (panels.activePanel === 'shop') {
      const nearShop = WORLD_NPCS.some(
        (n) => (n.id === 'npc_mek' || n.id === 'npc_fon') && Math.hypot(n.x - state.player.x, n.z - state.player.z) <= n.interactRadius + 1.4
      );
      if (!nearShop) panels.openPanel(null, state, false);
    } else if (panels.activePanel === 'storage') {
      const locker = WORLD_NPCS.find((n) => n.id === 'storage_locker');
      if (locker && Math.hypot(locker.x - state.player.x, locker.z - state.player.z) > locker.interactRadius + 1.4) {
        panels.openPanel(null, state, false);
      }
    }

    if (
      !coopClient.status.connected &&
      panels.activePanel &&
      panels.activePanel !== 'create' &&
      panels.activePanel !== 'controls' &&
      !document.activeElement?.matches('input,textarea,select')
    ) {
      const sig = computePanelSig();
      if (sig !== lastPanelSyncSig) {
        lastPanelSyncSig = sig;
        panels.render(state, false);
      }
    }
    renderer.sync(state, events, dt);
    renderRace(raceHud, state);

    // ปรับดนตรีพื้นหลัง + บรรยากาศหลังฝนตามโซนและสถานการณ์อัตโนมัติ (เคารพปุ่มปิดเสียง)
    let nextBgm: BgmMode = 'safe';
    if (state.relay) {
      nextBgm = 'relay';
    } else if (started) {
      const nearBoss = state.enemies.some(
        (e) =>
          e.aiPhase !== 'dead' &&
          (e.archetype === 'boss_stationmaster' || e.archetype === 'pier_crane_boss') &&
          Math.hypot(e.x - state.player.x, e.z - state.player.z) <= 22
      );
      if (nearBoss) nextBgm = 'boss';
      else if (getZoneAt(state.player.x) !== 'courtyard') nextBgm = 'combat';
    }
    sfx.setBgmMode(nextBgm);

    if (started && !state.relay) {
      hud.sync(state, panels.activePanel, coopClient.status, dt);
    }

    requestAnimationFrame(tick);
  };

  requestAnimationFrame(tick);
}

void bootstrap();
