// จุดเริ่มต้นหลักของ ศึกโรงเรียน 3D Online (RAN-Style Action RPG)
// อัปเกรดร่วมกับ Codex: Input Buffer 100ms ข้าม Hit-Stop, Screen Shake, ล้าง Pointer/Joystick สะอาดเมื่อ blur/modal
(function (root) {
  'use strict';

  const CONFIG = root.SchoolClashRpgConfig;
  const MAPS = root.SchoolClashRpgMaps;
  const LOGIC = root.SchoolClashRpgLogic;
  const SAVE = root.SchoolClashRpgSave;
  const RENDERER = root.SchoolClashRpgRenderer;
  const HUD = root.SchoolClashRpgHud;

  function playSfx(name) {
    if (root.SchoolClashSFX && typeof root.SchoolClashSFX.play === 'function') {
      root.SchoolClashSFX.play(name);
    }
  }

  function unlockSfx() {
    if (root.SchoolClashSFX && typeof root.SchoolClashSFX.unlock === 'function') {
      root.SchoolClashSFX.unlock();
    }
  }

  function bootstrap() {
    const canvasWrap = document.getElementById('rpg-canvas-wrap');
    const labelsEl = document.getElementById('rpg-world-labels');
    if (!canvasWrap || !labelsEl) return;

    const saved = SAVE.load();
    let defaultName = 'นักเรียนใหม่';
    try {
      const rtsName = root.localStorage && root.localStorage.getItem('sc_player_name');
      if (rtsName) defaultName = rtsName;
    } catch (_) {}

    const params = new URLSearchParams(window.location.search);
    const startZone = params.get('zone');

    const state = LOGIC.createInitialState({
      saved: saved,
      playerName: (saved && saved.name) || defaultName,
      zoneId: startZone || (saved && saved.zoneId) || 'training_yard',
      seed: 0x5c3d2026
    });

    const renderer = RENDERER.createRenderer(canvasWrap, labelsEl);
    renderer.preAimCamera(state.player.x, state.player.z, state.zoneId === 'training_yard' ? 0 : -0.16);

    let cloud;
    function saveNow() {
      const snapshot = LOGIC.extractSaveSnapshot(state);
      return cloud ? cloud.save(snapshot) : SAVE.save(snapshot);
    }

    const hud = HUD.createHud({
      onUpgrade: function (wId) {
        unlockSfx();
        LOGIC.attemptUpgrade(state, wId);
        saveNow();
      },
      onAllocateStat: function (key) {
        unlockSfx();
        LOGIC.allocateStat(state, key);
        saveNow();
      },
      onArmor: function (aId) {
        unlockSfx();
        LOGIC.equipOrBuyArmor(state, aId);
        saveNow();
      },
      onBuyPotion: function (pId) {
        unlockSfx();
        LOGIC.buyPotion(state, pId);
        saveNow();
      }
    });

    const syncButton = document.getElementById('cloud-sync');
    const options = document.getElementById('cloud-options');
    const statusText = document.getElementById('cloud-status');
    function showCloudStatus(code, remote) {
      const messages = {
        checking: 'กำลังซิงก์… เล่นต่อได้ระหว่างรอ',
        synced: 'สำรองล่าสุดแล้ว • บัญชีผู้เยี่ยมชมของเบราว์เซอร์นี้',
        pending: 'มีความคืบหน้าใหม่ รอซิงก์รอบถัดไป',
        offline: 'ซิงก์ไม่ได้ เซฟยังอยู่ในเครื่อง ลองอีกครั้งเมื่อออนไลน์',
        invalid: 'รูปแบบเซฟไม่รองรับ หยุดซิงก์เพื่อรักษาเซฟเดิม',
        storage: 'บันทึกในเครื่องไม่ได้ โปรดตรวจพื้นที่จัดเก็บ',
        stale: 'อีกแท็บเปลี่ยนเซฟแล้ว หยุดบันทึกในแท็บนี้ กรุณาโหลดหน้าใหม่',
        account: 'บัญชีเปลี่ยนแล้ว หยุดบันทึกเพื่อป้องกันการเขียนข้ามบัญชี'
      };
      if (code === 'restored') {
        root.location.reload();
        return;
      }
      const conflict = code === 'conflict';
      options.hidden = !conflict;
      syncButton.hidden = conflict || code === 'stale' || code === 'account';
      syncButton.disabled = code === 'checking';
      syncButton.textContent = code === 'checking' ? 'กำลังซิงก์…' : 'ซิงก์อีกครั้ง';
      statusText.textContent = conflict
        ? 'เซฟต่างกัน • เครื่องนี้ ' + state.player.name + ' Lv.' + state.player.level +
          ' • คลาวด์ ' + remote.name + ' Lv.' + remote.level + ' เลือกเซฟที่จะเก็บไว้'
        : messages[code];
      if (['conflict', 'account', 'stale', 'storage', 'invalid'].includes(code)) {
        hud.showToast(conflict ? 'เซฟต่างกัน เปิดวิธีเล่น / เซฟ เพื่อเลือก' : messages[code]);
      }
    }
    try {
      cloud = root.SchoolClashRpgCloud.createSync(root.localStorage,
        root.SchoolClashRpgCloud.connectFirebase, showCloudStatus);
    } catch (_) {
      showCloudStatus('storage');
      syncButton.disabled = true;
    }
    if (cloud) {
      syncButton.addEventListener('click', function () {
        if (saveNow()) cloud.sync();
      });
      document.getElementById('cloud-local').addEventListener('click', function () {
        if (root.confirm('เขียนเซฟจากเครื่องนี้ทับเซฟคลาวด์หรือไม่?') && saveNow()) cloud.sync('local');
      });
      document.getElementById('cloud-restore').addEventListener('click', function () {
        if (root.confirm('ใช้เซฟคลาวด์แทนข้อมูลในเครื่องแล้วโหลดเกมใหม่หรือไม่?')) cloud.sync('cloud');
      });
      if (cloud.enabled) cloud.sync();
      root.addEventListener('pagehide', saveNow);
    }

    let isTouchMode = ('ontouchstart' in window && navigator.maxTouchPoints > 0) || window.innerWidth <= 880;
    function applyTouchMode() {
      document.body.classList.toggle('touch-mode', isTouchMode);
    }
    applyTouchMode();

    // อินพุตคีย์บอร์ด + Input Buffer 100ms ข้ามช่วง Hit-Stop 40ms (สเปก Codex P1)
    const keys = Object.create(null);
    const joyVec = { x: 0, y: 0 };
    const potionPending = { hp: false, mp: false };
    let bufferedAction = null; // 'dodge' | 'skillQ' | 'skillW' | 'attack'
    let bufferTimer = 0;

    function queueAction(action) {
      bufferedAction = action;
      bufferTimer = 0.11; // 110ms buffer
    }

    // ตัวแปร Pointer Orbit & Joystick พร้อมฟังก์ชันล้างค้างสะอาดเมื่อ blur / modal / lostpointercapture
    let orbitDragging = false;
    let orbitPointerId = null;
    let lastPtrX = 0;
    let lastPtrY = 0;
    let joyPointerId = null;
    const joyKnob = document.getElementById('joystick-knob');

    function clearAllInputs() {
      for (const k in keys) keys[k] = false;
      joyVec.x = 0;
      joyVec.y = 0;
      joyPointerId = null;
      if (joyKnob) joyKnob.style.transform = 'translate(0px, 0px)';
      orbitDragging = false;
      orbitPointerId = null;
      bufferedAction = null;
      bufferTimer = 0;
      potionPending.hp = false;
      potionPending.mp = false;
    }

    function openModalSafe(fn) {
      clearAllInputs();
      fn();
    }

    window.addEventListener('keydown', function (ev) {
      if (ev.repeat) return;
      unlockSfx();
      const k = ev.key.toLowerCase();
      if (k === 'escape') {
        hud.closeAllModals();
        return;
      }
      if (hud.isAnyModalOpen()) {
        if (k === 'u' || k === 'c' || k === 'h') hud.closeAllModals();
        return;
      }

      keys[k] = true;
      if (k === 'j') queueAction('attack');
      else if (k === 'q') queueAction('skillQ');
      else if (k === 'e') queueAction('skillW');
      else if (k === ' ') {
        ev.preventDefault();
        queueAction('dodge');
      } else if (k === '1') potionPending.hp = true;
      else if (k === '2') potionPending.mp = true;
      else if (k === '3') { LOGIC.switchWeapon(state, 'fist'); saveNow(); }
      else if (k === '4') { LOGIC.switchWeapon(state, 'sword'); saveNow(); }
      else if (k === '5') { LOGIC.switchWeapon(state, 'spear'); saveNow(); }
      else if (k === 'u') openModalSafe(function () { hud.openUpgrade(state); });
      else if (k === 'c') openModalSafe(function () { hud.openStats(state); });
      else if (k === 'h') openModalSafe(function () { hud.openHelp(); });
      else if (k === 'r') renderer.resetCamera();
    });

    window.addEventListener('keyup', function (ev) {
      keys[ev.key.toLowerCase()] = false;
    });
    window.addEventListener('blur', clearAllInputs);

    const canvas = renderer.canvas;
    canvas.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });

    canvas.addEventListener('pointerdown', function (ev) {
      unlockSfx();
      if (hud.isAnyModalOpen()) return;
      if (ev.button === 2 || (ev.pointerType === 'touch' && ev.clientX > window.innerWidth * 0.38)) {
        orbitDragging = true;
        orbitPointerId = ev.pointerId;
        lastPtrX = ev.clientX;
        lastPtrY = ev.clientY;
        if (canvas.setPointerCapture) {
          try { canvas.setPointerCapture(ev.pointerId); } catch (_) {}
        }
      } else if (ev.button === 0 && ev.pointerType !== 'touch') {
        queueAction('attack');
      }
    });

    canvas.addEventListener('pointermove', function (ev) {
      if (!orbitDragging || ev.pointerId !== orbitPointerId) return;
      const dx = ev.clientX - lastPtrX;
      const dy = ev.clientY - lastPtrY;
      lastPtrX = ev.clientX;
      lastPtrY = ev.clientY;
      renderer.orbit(dx * 0.0075, dy * 0.0055);
    });

    function endOrbit(ev) {
      if (orbitDragging && (!ev || ev.pointerId === orbitPointerId)) {
        orbitDragging = false;
        orbitPointerId = null;
      }
    }
    canvas.addEventListener('pointerup', endOrbit);
    canvas.addEventListener('pointercancel', endOrbit);
    canvas.addEventListener('lostpointercapture', endOrbit);

    canvas.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      renderer.zoom(ev.deltaY * 0.008);
    }, { passive: false });

    // Virtual Joystick มือถือ (ฝั่งซ้ายล่าง พร้อมล้างค้างเมื่อ lostpointercapture)
    const joyZone = document.getElementById('joystick-zone');
    if (joyZone && joyKnob) {
      const maxR = 38;
      function updateJoy(clientX, clientY) {
        const rect = joyZone.getBoundingClientRect();
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        let dx = clientX - cx;
        let dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) {
          dx = (dx / dist) * maxR;
          dy = (dy / dist) * maxR;
        }
        joyKnob.style.transform = 'translate(' + dx + 'px, ' + dy + 'px)';
        joyVec.x = dx / maxR;
        joyVec.y = dy / maxR;
      }
      joyZone.addEventListener('pointerdown', function (ev) {
        unlockSfx();
        joyPointerId = ev.pointerId;
        if (joyZone.setPointerCapture) {
          try { joyZone.setPointerCapture(ev.pointerId); } catch (_) {}
        }
        updateJoy(ev.clientX, ev.clientY);
      });
      joyZone.addEventListener('pointermove', function (ev) {
        if (ev.pointerId !== joyPointerId) return;
        updateJoy(ev.clientX, ev.clientY);
      });
      function resetJoy(ev) {
        if (ev && ev.pointerId !== joyPointerId) return;
        joyPointerId = null;
        joyVec.x = 0;
        joyVec.y = 0;
        joyKnob.style.transform = 'translate(0px, 0px)';
      }
      joyZone.addEventListener('pointerup', resetJoy);
      joyZone.addEventListener('pointercancel', resetJoy);
      joyZone.addEventListener('lostpointercapture', resetJoy);
    }

    function bindTap(id, fn) {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('click', function () {
        unlockSfx();
        fn();
      });
    }

    bindTap('slot-hp', function () { potionPending.hp = true; });
    bindTap('slot-mp', function () { potionPending.mp = true; });
    bindTap('slot-q', function () { queueAction('skillQ'); });
    bindTap('slot-e', function () { queueAction('skillW'); });
    bindTap('slot-dodge', function () { queueAction('dodge'); });

    bindTap('mob-attack', function () { queueAction('attack'); });
    bindTap('mob-dodge', function () { queueAction('dodge'); });
    bindTap('mob-skill-q', function () { queueAction('skillQ'); });
    bindTap('mob-skill-w', function () { queueAction('skillW'); });

    bindTap('btn-open-stats', function () { openModalSafe(function () { hud.openStats(state); }); });
    bindTap('btn-open-upgrade', function () { openModalSafe(function () { hud.openUpgrade(state); }); });
    bindTap('btn-open-help', function () { openModalSafe(function () { hud.openHelp(); }); });
    bindTap('btn-reset-cam', function () { renderer.resetCamera(); });
    bindTap('btn-toggle-touch', function () {
      isTouchMode = !isTouchMode;
      applyTouchMode();
    });
    bindTap('btn-mute', function () {
      if (root.SchoolClashSFX) {
        root.SchoolClashSFX.toggleMute();
        const btn = document.getElementById('btn-mute');
        if (btn) btn.textContent = root.SchoolClashSFX.isMuted() ? 'ปิดเสียง' : 'เสียง';
      }
    });
    bindTap('btn-back-rts', function () {
      saveNow();
      window.location.href = './index.html';
    });

    const weaponBtns = document.querySelectorAll('[data-weapon]');
    for (let i = 0; i < weaponBtns.length; i++) {
      weaponBtns[i].addEventListener('click', function () {
        unlockSfx();
        LOGIC.switchWeapon(state, this.getAttribute('data-weapon'));
        saveNow();
      });
    }

    const zoneBtns = document.querySelectorAll('[data-zone]');
    for (let i = 0; i < zoneBtns.length; i++) {
      zoneBtns[i].addEventListener('click', function () {
        unlockSfx();
        const target = this.getAttribute('data-zone');
        if (target && target !== state.zoneId) {
          LOGIC.warpToZone(state, target);
        }
      });
    }

    const closeBtns = document.querySelectorAll('[data-close-modal]');
    for (let i = 0; i < closeBtns.length; i++) {
      closeBtns[i].addEventListener('click', function () { hud.closeAllModals(); });
    }
    const backdrops = document.querySelectorAll('.rpg-modal-backdrop');
    for (let i = 0; i < backdrops.length; i++) {
      backdrops[i].addEventListener('click', function (ev) {
        if (ev.target === this) hud.closeAllModals();
      });
    }

    window.addEventListener('resize', function () { renderer.resize(); });

    let lastTs = performance.now();
    let saveAccum = 0;

    function tick(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      let rawX = joyVec.x;
      let rawY = joyVec.y;
      if (!hud.isAnyModalOpen()) {
        if (keys['a'] || keys['arrowleft']) rawX -= 1;
        if (keys['d'] || keys['arrowright']) rawX += 1;
        if (keys['w'] || keys['arrowup']) rawY -= 1;
        if (keys['s'] || keys['arrowdown']) rawY += 1;
      }

      const yaw = renderer.getCameraYaw();
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const worldMoveX = rawX * cosY + rawY * sinY;
      const worldMoveZ = -rawX * sinY + rawY * cosY;

      // เก็บ Input Buffer ไว้จนกว่า Logic จะรับคำสั่งได้จริงหรือหมดอายุ 110ms (ไม่กลืนคำสั่งตอนติด cooldown สั้น — Codex P1)
      let stepAction = null;
      if (bufferedAction) {
        bufferTimer -= dt;
        if (bufferTimer <= 0) {
          bufferedAction = null;
        } else if (!state.transition && state.hitStopTimer <= 0 && state.player.alive) {
          const p = state.player;
          const canConsume =
            (bufferedAction === 'dodge' && p.dodgeCooldown <= 0 && p.dodgeTimer <= 0) ||
            (bufferedAction === 'attack' && p.attackCooldown <= 0 && p.dodgeTimer <= 0) ||
            (bufferedAction === 'skillQ' && p.attackCooldown <= 0 && p.skillQCooldown <= 0 && p.dodgeTimer <= 0) ||
            (bufferedAction === 'skillW' && p.attackCooldown <= 0 && p.skillWCooldown <= 0 && p.dodgeTimer <= 0);
          if (canConsume) {
            stepAction = bufferedAction;
            bufferedAction = null;
            bufferTimer = 0;
          }
        }
      }

      const canDrink = !state.transition && state.hitStopTimer <= 0;
      const useHp = canDrink && potionPending.hp;
      const useMp = canDrink && potionPending.mp;
      if (useHp) potionPending.hp = false;
      if (useMp) potionPending.mp = false;

      LOGIC.step(state, {
        moveX: worldMoveX,
        moveZ: worldMoveZ,
        attack: stepAction === 'attack',
        skillQ: stepAction === 'skillQ',
        skillW: stepAction === 'skillW',
        dodge: stepAction === 'dodge',
        useHpPot: useHp,
        useMpPot: useMp
      }, dt);

      const events = LOGIC.drainEvents(state);
      for (let i = 0; i < events.length; i++) {
        const evt = events[i];
        if (evt.type === 'sfx') {
          playSfx(evt.name);
        } else if (evt.type === 'vfx') {
          renderer.spawnVfx(evt);
        } else if (evt.type === 'damage_number') {
          renderer.spawnDamagePop(evt);
        } else if (evt.type === 'shake') {
          renderer.addScreenShake(evt.strength, evt.duration);
        } else if (evt.type === 'log') {
          hud.addLog(evt.text, evt.kind);
        } else if (evt.type === 'toast') {
          hud.showToast(evt.text, evt.color);
        } else if (evt.type === 'zone_changed') {
          renderer.preAimCamera(state.player.x, state.player.z, evt.cameraYaw);
          saveNow();
        }
      }

      saveAccum += dt;
      if (saveAccum >= 3.0) {
        saveAccum = 0;
        saveNow();
      }

      renderer.render(state, dt, isTouchMode);
      hud.update(state);

      requestAnimationFrame(tick);
    }

    renderer.render(state, 0.016, isTouchMode);
    hud.update(state);
    requestAnimationFrame(tick);

    root.__schoolClashRpg = {
      state: state,
      logic: LOGIC,
      maps: MAPS,
      config: CONFIG,
      renderer: renderer,
      hud: hud,
      saveNow: saveNow
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})(typeof window !== 'undefined' ? window : globalThis);
