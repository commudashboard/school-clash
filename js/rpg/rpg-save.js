// ระบบบันทึกและโหลดตัวละคร RPG (localStorage พร้อมโครงสร้างเตรียมซิงก์ Firebase)
// ชั้นตรรกะล้วน: รองรับทั้งเบราว์เซอร์และ Node.js Test ผ่านการฉีด storage
(function (root) {
  'use strict';

  const STORAGE_KEY = 'school_clash_rpg_save_v1';
  const SAVE_VERSION = 1;

  function resolveStorage(customStorage) {
    if (customStorage) return customStorage;
    try {
      return root.localStorage || null;
    } catch (_) {
      return null;
    }
  }

  function sanitizeSave(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (typeof raw.level !== 'number' || raw.level < 1) return null;
    return {
      version: SAVE_VERSION,
      zoneId: typeof raw.zoneId === 'string' ? raw.zoneId : 'training_yard',
      name: typeof raw.name === 'string' ? raw.name.slice(0, 16) : 'นักเรียนใหม่',
      level: Math.max(1, Math.min(30, Math.floor(raw.level))),
      xp: Math.max(0, Math.floor(raw.xp || 0)),
      statPoints: Math.max(0, Math.floor(raw.statPoints || 0)),
      stats: {
        str: Math.max(1, Math.floor((raw.stats && raw.stats.str) || 10)),
        dex: Math.max(1, Math.floor((raw.stats && raw.stats.dex) || 10)),
        vit: Math.max(1, Math.floor((raw.stats && raw.stats.vit) || 10)),
        int: Math.max(1, Math.floor((raw.stats && raw.stats.int) || 8))
      },
      weaponId: typeof raw.weaponId === 'string' ? raw.weaponId : 'sword',
      armorId: typeof raw.armorId === 'string' ? raw.armorId : 'uniform_std',
      ownedArmors: Array.isArray(raw.ownedArmors) ? raw.ownedArmors.slice(0, 10) : ['uniform_std'],
      upgrades: {
        fist: Math.max(0, Math.min(9, Math.floor((raw.upgrades && raw.upgrades.fist) || 0))),
        sword: Math.max(0, Math.min(9, Math.floor((raw.upgrades && raw.upgrades.sword) || 0))),
        spear: Math.max(0, Math.min(9, Math.floor((raw.upgrades && raw.upgrades.spear) || 0)))
      },
      pity: {
        fist: Math.max(0, Math.floor((raw.pity && raw.pity.fist) || 0)),
        sword: Math.max(0, Math.floor((raw.pity && raw.pity.sword) || 0)),
        spear: Math.max(0, Math.floor((raw.pity && raw.pity.spear) || 0))
      },
      gold: Math.max(0, Math.floor(raw.gold || 0)),
      upgradeStones: Math.max(0, Math.floor(raw.upgradeStones || 0)),
      hpPotions: Math.max(0, Math.floor(raw.hpPotions || 0)),
      mpPotions: Math.max(0, Math.floor(raw.mpPotions || 0)),
      kills: Math.max(0, Math.floor(raw.kills || 0)),
      hp: typeof raw.hp === 'number' ? Math.max(1, Math.round(raw.hp)) : undefined,
      mp: typeof raw.mp === 'number' ? Math.max(0, Math.round(raw.mp)) : undefined
    };
  }

  function save(snapshot, customStorage) {
    const store = resolveStorage(customStorage);
    if (!store || typeof store.setItem !== 'function') return false;
    try {
      const clean = sanitizeSave(snapshot);
      if (!clean) return false;
      store.setItem(STORAGE_KEY, JSON.stringify(clean));
      return true;
    } catch (_) {
      return false;
    }
  }

  function load(customStorage) {
    const store = resolveStorage(customStorage);
    if (!store || typeof store.getItem !== 'function') return null;
    try {
      const txt = store.getItem(STORAGE_KEY);
      if (!txt) return null;
      return sanitizeSave(JSON.parse(txt));
    } catch (_) {
      return null;
    }
  }

  function clear(customStorage) {
    const store = resolveStorage(customStorage);
    if (!store || typeof store.removeItem !== 'function') return false;
    try {
      store.removeItem(STORAGE_KEY);
      return true;
    } catch (_) {
      return false;
    }
  }

  const api = Object.freeze({
    STORAGE_KEY: STORAGE_KEY,
    save: save,
    load: load,
    clear: clear,
    sanitizeSave: sanitizeSave
  });

  root.SchoolClashRpgSave = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
