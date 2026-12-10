// ระบบเสียงเอฟเฟกต์ WebAudio สังเคราะห์ล้วน (js/sfx.js) — Phase 3
// ไม่มีไฟล์เสียงภายนอก แยกขาดจากเอนจินภาพ พร้อมระบบจำกัดเสียง (Throttle) กันเสียงแตกตอนตะลุมบอน
(function (root) {
  'use strict';

  const STORAGE_KEY = 'sc_sfx_muted';
  const MASTER_GAIN = 0.65;
  const MAX_VOICES = 8;
  const MAX_HIT_VOICES = 6;
  const HIT_WINDOW_MS = 100;
  const HIT_WINDOW_LIMIT = 4;

  const HIT_SOUNDS = {
    punch: true,
    wood: true,
    baton: true,
    broom: true,
    baseballBat: true
  };

  // ตารางสูตรเสียงสังเคราะห์ครบทั้ง 16 เสียง (ออกแบบร่วมกับ Codex)
  const RECIPES = Object.freeze({
    punch: Object.freeze({ kind: 'glide', wave: 'sine', startHz: 150, endHz: 52, ms: 75, gain: 0.18, group: 'hit', cooldownMs: 75 }),
    wood: Object.freeze({ kind: 'glide', wave: 'triangle', startHz: 430, endHz: 105, ms: 85, gain: 0.14, group: 'hit', cooldownMs: 75 }),
    baton: Object.freeze({ kind: 'glide', wave: 'square', startHz: 760, endHz: 185, ms: 72, gain: 0.065, group: 'hit', cooldownMs: 75 }),
    broom: Object.freeze({ kind: 'noise', filterType: 'bandpass', q: 0.8, startHz: 2400, endHz: 420, ms: 115, gain: 0.12, group: 'hit', cooldownMs: 75 }),
    baseballBat: Object.freeze({ kind: 'glide', wave: 'triangle', startHz: 240, endHz: 48, ms: 135, gain: 0.18, group: 'hit', cooldownMs: 75 }),
    stun: Object.freeze({ kind: 'notes', wave: 'square', notes: [920, 680, 920], ms: 120, gain: 0.055, group: 'fx', cooldownMs: 100 }),
    buy: Object.freeze({ kind: 'notes', wave: 'sine', notes: [660, 990], ms: 110, gain: 0.11, group: 'ui', cooldownMs: 100 }),
    denied: Object.freeze({ kind: 'notes', wave: 'triangle', notes: [220, 147], ms: 145, gain: 0.12, group: 'ui', cooldownMs: 100 }),
    heal: Object.freeze({ kind: 'notes', wave: 'sine', notes: [523, 659, 784], ms: 180, gain: 0.10, group: 'fx', cooldownMs: 100 }),
    skill: Object.freeze({ kind: 'glide', wave: 'sawtooth', filterType: 'lowpass', filterHz: 1600, startHz: 220, endHz: 880, ms: 195, gain: 0.075, group: 'fx', cooldownMs: 100 }),
    capture: Object.freeze({ kind: 'notes', wave: 'triangle', notes: [392, 523, 784], ms: 240, gain: 0.12, group: 'fx', cooldownMs: 100 }),
    baseHit: Object.freeze({ kind: 'glide', wave: 'sine', startHz: 110, endHz: 38, ms: 160, gain: 0.20, group: 'fx', cooldownMs: 120 }),
    ko: Object.freeze({ kind: 'glide', wave: 'triangle', startHz: 330, endHz: 70, ms: 230, gain: 0.14, group: 'fx', cooldownMs: 100 }),
    victory: Object.freeze({ kind: 'notes', wave: 'triangle', notes: [523, 659, 784, 1047], ms: 520, gain: 0.13, group: 'result', cooldownMs: 100 }),
    defeat: Object.freeze({ kind: 'notes', wave: 'triangle', notes: [392, 330, 262, 196], ms: 540, gain: 0.12, group: 'result', cooldownMs: 100 }),
    click: Object.freeze({ kind: 'glide', wave: 'sine', startHz: 1000, endHz: 640, ms: 28, gain: 0.07, group: 'ui', cooldownMs: 40 })
  });

  // สร้าง Noise Buffer ด้วยตัวสุ่ม Seeded แยกอิสระ (ไม่แตะ state.rngState ของตรรกะเกม)
  function createNoiseBuffer(ctx) {
    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.max(1, Math.floor(sampleRate * 0.25));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let s = 0x5f3759df;
    for (let i = 0; i < length; i++) {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      const u = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      data[i] = u * 2 - 1;
    }
    return buffer;
  }

  // โรงงานสร้างตัวเล่นเสียง (รองรับการฉีด createContext / clock / storage สำหรับ Node Unit Test)
  function createSFX(options) {
    const opts = options || {};
    const clock = opts.clock || { nowMs: function () { return Date.now(); } };
    const storage = opts.storage !== undefined ? opts.storage : (function () {
      try { return root.localStorage || null; } catch (_) { return null; }
    })();
    const createContext = opts.createContext || function () {
      const AudioCtx = root.AudioContext || root.webkitAudioContext;
      return AudioCtx ? new AudioCtx() : null;
    };

    let ctx = null;
    let masterGain = null;
    let noiseBuffer = null;
    let unlockPromise = null;
    let muted = false;

    // อ่านค่าปิดเสียงเดิมที่บันทึกไว้ (อ่านได้ทันทีแม้ยังไม่ unlock)
    try {
      if (storage && typeof storage.getItem === 'function') {
        muted = storage.getItem(STORAGE_KEY) === '1';
      }
    } catch (_) {
      muted = false;
    }

    const lastPlayedByName = Object.create(null);
    const recentHitTimes = [];
    const activeVoices = [];

    function pruneFinishedVoices(nowMs) {
      for (let i = activeVoices.length - 1; i >= 0; i--) {
        if (activeVoices[i].endMs <= nowMs) {
          activeVoices.splice(i, 1);
        }
      }
    }

    function stopVoice(voice, stopAtTime) {
      if (!voice) return;
      for (let i = 0; i < voice.nodes.length; i++) {
        const n = voice.nodes[i];
        try {
          if (typeof n.stop === 'function') {
            if (typeof stopAtTime === 'number') n.stop(stopAtTime);
            else n.stop();
          }
        } catch (_) {}
        if (typeof stopAtTime !== 'number') {
          try {
            if (typeof n.disconnect === 'function') n.disconnect();
          } catch (_) {}
        }
      }
      const idx = activeVoices.indexOf(voice);
      if (idx !== -1) activeVoices.splice(idx, 1);
    }

    function stopAllVoices(fadeDelaySec) {
      const copy = activeVoices.slice();
      const stopAt = (ctx && typeof fadeDelaySec === 'number' && fadeDelaySec > 0)
        ? ctx.currentTime + fadeDelaySec
        : undefined;
      for (let i = 0; i < copy.length; i++) {
        stopVoice(copy[i], stopAt);
      }
      activeVoices.length = 0;
    }

    function ensureContext() {
      if (!ctx) {
        ctx = createContext();
        if (!ctx) return null;
        masterGain = ctx.createGain();
        masterGain.gain.value = muted ? 0.0001 : MASTER_GAIN;
        masterGain.connect(ctx.destination);
        noiseBuffer = createNoiseBuffer(ctx);
      }
      return ctx;
    }

    function unlock() {
      if (ctx && ctx.state === 'running') {
        return Promise.resolve(true);
      }
      if (unlockPromise) {
        return unlockPromise;
      }
      unlockPromise = Promise.resolve().then(function () {
        const c = ensureContext();
        if (!c) return false;
        if (c.state === 'running') return true;
        if (typeof c.resume === 'function') {
          return Promise.resolve(c.resume()).then(function () {
            return c.state === 'running';
          });
        }
        return c.state === 'running';
      }).catch(function () {
        return false;
      }).then(function (ok) {
        unlockPromise = null;
        return ok;
      });
      return unlockPromise;
    }

    function isMuted() {
      return muted;
    }

    function setMuted(value) {
      muted = Boolean(value);
      try {
        if (storage && typeof storage.setItem === 'function') {
          storage.setItem(STORAGE_KEY, muted ? '1' : '0');
        }
      } catch (_) {}

      if (ctx && masterGain) {
        const t = ctx.currentTime;
        try {
          masterGain.gain.cancelScheduledValues(t);
          masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value || 0.0001), t);
          masterGain.gain.linearRampToValueAtTime(muted ? 0.0001 : MASTER_GAIN, t + 0.008);
        } catch (_) {
          masterGain.gain.value = muted ? 0.0001 : MASTER_GAIN;
        }
      }
      if (muted) {
        // หยุดเสียงเก่าหลังลาด master gain ลงครบ 8ms เพื่อไม่ให้เกิดเสียงคลิก
        stopAllVoices(0.008);
      }
      return muted;
    }

    function toggleMute() {
      return setMuted(!muted);
    }

    function scheduleGlide(recipe, t0, voiceNodes) {
      const dur = recipe.ms / 1000;
      const gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(0.0001, t0);
      gainNode.gain.exponentialRampToValueAtTime(recipe.gain, t0 + Math.min(0.003, dur * 0.4));
      gainNode.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      gainNode.connect(masterGain);

      let source;
      let filter = null;
      if (recipe.kind === 'noise') {
        source = ctx.createBufferSource();
        source.buffer = noiseBuffer;
        filter = ctx.createBiquadFilter();
        filter.type = recipe.filterType || 'bandpass';
        filter.Q.value = recipe.q || 0.8;
        filter.frequency.setValueAtTime(recipe.startHz, t0);
        filter.frequency.exponentialRampToValueAtTime(Math.max(20, recipe.endHz), t0 + dur);
        source.connect(filter);
        filter.connect(gainNode);
      } else {
        source = ctx.createOscillator();
        source.type = recipe.wave;
        source.frequency.setValueAtTime(recipe.startHz, t0);
        source.frequency.exponentialRampToValueAtTime(Math.max(20, recipe.endHz), t0 + dur);
        if (recipe.filterType) {
          filter = ctx.createBiquadFilter();
          filter.type = recipe.filterType;
          filter.frequency.setValueAtTime(recipe.filterHz || 1600, t0);
          source.connect(filter);
          filter.connect(gainNode);
        } else {
          source.connect(gainNode);
        }
      }

      source.start(t0);
      source.stop(t0 + dur + 0.005);
      voiceNodes.push(source, gainNode);
      if (filter) voiceNodes.push(filter);

      source.onended = function () {
        try { source.disconnect(); } catch (_) {}
        try { if (filter) filter.disconnect(); } catch (_) {}
        try { gainNode.disconnect(); } catch (_) {}
      };
    }

    function scheduleNotes(recipe, t0, voiceNodes) {
      const notes = recipe.notes;
      const stepDur = (recipe.ms / 1000) / notes.length;
      for (let i = 0; i < notes.length; i++) {
        const nt = t0 + i * stepDur;
        const osc = ctx.createOscillator();
        const gainNode = ctx.createGain();
        osc.type = recipe.wave;
        osc.frequency.setValueAtTime(notes[i], nt);
        gainNode.gain.setValueAtTime(0.0001, nt);
        gainNode.gain.exponentialRampToValueAtTime(recipe.gain, nt + Math.min(0.003, stepDur * 0.35));
        gainNode.gain.exponentialRampToValueAtTime(0.0001, nt + stepDur);
        osc.connect(gainNode);
        gainNode.connect(masterGain);
        osc.start(nt);
        osc.stop(nt + stepDur + 0.005);
        voiceNodes.push(osc, gainNode);
        osc.onended = function () {
          try { osc.disconnect(); } catch (_) {}
          try { gainNode.disconnect(); } catch (_) {}
        };
      }
    }

    function play(name) {
      const recipe = RECIPES[name];
      if (!recipe || muted || !ctx || ctx.state !== 'running') {
        return false;
      }

      const nowMs = clock.nowMs();
      pruneFinishedVoices(nowMs);

      // กฎ Throttle ต่อชื่อเสียง
      const last = lastPlayedByName[name];
      if (last !== undefined && nowMs - last < recipe.cooldownMs) {
        return false;
      }

      const isHit = Boolean(HIT_SOUNDS[name]);
      if (isHit) {
        // หน้าต่างเลื่อน 100ms สำหรับเสียงกระทบอาวุธทุกชนิดรวมกันไม่เกิน 4 ครั้ง
        while (recentHitTimes.length > 0 && nowMs - recentHitTimes[0] >= HIT_WINDOW_MS) {
          recentHitTimes.shift();
        }
        if (recentHitTimes.length >= HIT_WINDOW_LIMIT) {
          return false;
        }
        let hitCount = 0;
        for (let i = 0; i < activeVoices.length; i++) {
          if (activeVoices[i].isHit) hitCount++;
        }
        if (hitCount >= MAX_HIT_VOICES) {
          return false;
        }
      }

      // ตรวจเพดานจำนวนเสียงพร้อมกันสูงสุด (8 เสียง) — เสียงผลแพ้/ชนะตัดเสียงกระทบเก่าสุดได้
      if (activeVoices.length >= MAX_VOICES) {
        if (recipe.group === 'result') {
          let victim = null;
          for (let i = 0; i < activeVoices.length; i++) {
            if (activeVoices[i].isHit) {
              victim = activeVoices[i];
              break;
            }
          }
          if (!victim) victim = activeVoices[0];
          stopVoice(victim);
        } else {
          return false;
        }
      }

      const voiceNodes = [];
      const t0 = ctx.currentTime;
      if (recipe.kind === 'notes') {
        scheduleNotes(recipe, t0, voiceNodes);
      } else {
        scheduleGlide(recipe, t0, voiceNodes);
      }

      lastPlayedByName[name] = nowMs;
      if (isHit) {
        recentHitTimes.push(nowMs);
      }
      activeVoices.push({
        name: name,
        isHit: isHit,
        endMs: nowMs + recipe.ms + 5,
        nodes: voiceNodes
      });
      return true;
    }

    // ผูกกับเหตุการณ์ของ GameLogic โดยตรง (ใช้ตัวกรอง slot ของผู้เล่นสำหรับ buy/denied)
    function playForEvent(ev, humanSlot) {
      if (!ev || !ev.type) return false;
      if (ev.type === 'hit') return play(ev.weapon || 'punch');
      if (ev.type === 'baseHit') return play('baseHit');
      if (ev.type === 'kill') return play('ko');
      if (ev.type === 'stun') return play('stun');
      if (ev.type === 'heal') return play('heal');
      if (ev.type === 'skill') return play('skill');
      if (ev.type === 'capture') return play('capture');
      if (ev.type === 'buy') {
        return ev.slot === humanSlot ? play('buy') : false;
      }
      if (ev.type === 'shopDenied' || ev.type === 'skillDenied') {
        return ev.slot === humanSlot ? play('denied') : false;
      }
      return false;
    }

    function getActiveVoiceCount() {
      pruneFinishedVoices(clock.nowMs());
      return activeVoices.length;
    }

    return {
      RECIPES: RECIPES,
      unlock: unlock,
      isMuted: isMuted,
      setMuted: setMuted,
      toggleMute: toggleMute,
      play: play,
      playForEvent: playForEvent,
      getActiveVoiceCount: getActiveVoiceCount
    };
  }

  const defaultInstance = createSFX();
  defaultInstance.createSFX = createSFX;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = defaultInstance;
  }
  if (root) {
    root.SchoolClashSFX = defaultInstance;
  }
})(typeof window !== 'undefined' ? window : globalThis);
