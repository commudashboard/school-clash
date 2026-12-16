// สำรองตัวละคร v1 เมื่อผู้เล่นเปิดซิงก์ โดยให้เซฟในเครื่องทำงานได้แม้ขาดการเชื่อมต่อ
(function (root) {
  'use strict';

  const SAVE = root.SchoolClashRpgSave || require('./rpg-save.js');
  const META_KEY = SAVE.STORAGE_KEY + '_cloud';

  function validRecord(record) {
    if (!record || !Number.isSafeInteger(record.revision) || record.revision < 1) return false;
    const raw = record.character;
    if (!raw || raw.version !== 1 || !Array.isArray(raw.ownedArmors)) return false;
    if (!['training_yard', 'classroom_2_1', 'hallway_2f'].includes(raw.zoneId) ||
        !['sword', 'fist', 'spear'].includes(raw.weaponId) ||
        !raw.name || raw.ownedArmors[0] !== 'uniform_std' || !raw.ownedArmors.includes(raw.armorId) ||
        new Set(raw.ownedArmors).size !== raw.ownedArmors.length ||
        !raw.ownedArmors.every(id => ['uniform_std', 'jacket_shop', 'kendo_elite'].includes(id))) return false;

    // ปฏิเสธข้อมูลผิดรูปแบบหรือรุ่นใหม่กว่า เพื่อไม่ให้ฟิลด์ที่ยังไม่รู้จักหายตอนโหลด
    function matches(value, clean) {
      if (typeof clean === 'number') return Number.isSafeInteger(clean) && value === clean;
      if (!clean || typeof clean !== 'object') return value === clean;
      if (!value || typeof value !== 'object' || Array.isArray(value) !== Array.isArray(clean)) return false;
      return Object.keys(value).every(key => Object.hasOwn(clean, key)) &&
        Object.keys(clean).every(key => matches(value[key], clean[key]));
    }
    const clean = SAVE.sanitizeSave(raw);
    return !!clean && matches(raw, clean);
  }

  function createSync(storage, connect, report) {
    let lastLocal = storage.getItem(SAVE.STORAGE_KEY);
    let lastMeta = storage.getItem(META_KEY);
    let session;
    let hasLocalBase = !!SAVE.load(storage);
    let conflict;
    let busy = false;
    let stopped = false;
    let retryAfter = 0;
    let lastStatus;

    function status(code) {
      if (code !== lastStatus) report(code, conflict && conflict.character);
      lastStatus = code;
    }

    function current() {
      if (stopped) return false;
      if (storage.getItem(SAVE.STORAGE_KEY) !== lastLocal || storage.getItem(META_KEY) !== lastMeta) {
        stopped = true;
        status('stale');
        return false;
      }
      if (session && !session.active()) {
        stopped = true;
        status('account');
        return false;
      }
      return true;
    }

    function remember(uid, revision) {
      const metadata = JSON.stringify({ uid, revision });
      storage.setItem(META_KEY, metadata);
      lastMeta = metadata;
    }

    // ถ้าเซฟเครื่องหาย ตัวละครเริ่มต้นที่ระบบบันทึกอัตโนมัติจะยังไม่มีสิทธิ์ทับคลาวด์
    if (!hasLocalBase && lastMeta) remember(JSON.parse(lastMeta).uid, 0);

    async function sync(choice) {
      if (busy || stopped || (conflict && !choice && lastStatus === 'conflict')) return;
      busy = true;
      try {
        if (!current()) return;
        status('checking');
        const meta = lastMeta && JSON.parse(lastMeta);
        if (!session) session = await connect();
        if (!current()) return;
        if (meta && meta.uid !== session.uid) {
          stopped = true;
          status('account');
          return;
        }
        const remote = await session.read();
        if (!current()) return;
        if (remote !== null && !validRecord(remote)) {
          status('invalid');
          return;
        }
        const revision = remote ? remote.revision : 0;
        const local = SAVE.load(storage);
        const identical = remote && JSON.stringify(SAVE.sanitizeSave(remote.character)) === JSON.stringify(local);
        const confirmed = conflict && revision === conflict.revision;
        if (remote && !identical && (!hasLocalBase || !meta || meta.revision !== revision)) {
          if (!confirmed || !['local', 'cloud'].includes(choice)) {
            conflict = remote;
            status('conflict');
            return;
          }
          if (choice === 'cloud') {
            if (!SAVE.save(remote.character, storage)) {
              status('storage');
              return;
            }
            lastLocal = storage.getItem(SAVE.STORAGE_KEY);
            remember(session.uid, revision);
            stopped = true;
            status('restored');
            return;
          }
        }
        conflict = null;
        if (identical) {
          hasLocalBase = true;
          remember(session.uid, revision);
          status('synced');
          return;
        }
        if (!validRecord({ revision: 1, character: local })) {
          status('invalid');
          return;
        }
        // กฎฐานข้อมูลรับเฉพาะเลขรุ่นถัดไป เมื่อสองแท็บส่ง N+1 พร้อมกันจะสำเร็จแค่แท็บเดียว
        const sent = lastLocal;
        const record = { revision: revision + 1, character: local };
        await session.write(record);
        if (!current()) return;
        hasLocalBase = true;
        remember(session.uid, record.revision);
        status(sent === lastLocal ? 'synced' : 'pending');
      } catch (error) {
        retryAfter = Date.now() + 15000;
        status(error.name === 'QuotaExceededError' ? 'storage' : 'offline');
      } finally {
        busy = false;
      }
    }

    function save(snapshot) {
      try {
        if (!current()) return false;
        const before = lastLocal;
        if (!SAVE.save(snapshot, storage)) {
          status('storage');
          return false;
        }
        lastLocal = storage.getItem(SAVE.STORAGE_KEY);
        if (lastMeta && !conflict && Date.now() >= retryAfter &&
            (before !== lastLocal || lastStatus === 'pending' || lastStatus === 'offline')) sync();
        return true;
      } catch (_) {
        status('storage');
        return false;
      }
    }
    return { save, sync, enabled: !!lastMeta };
  }

  function loadSdk(name) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://www.gstatic.com/firebasejs/10.12.5/firebase-' + name + '-compat.js';
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  async function connectFirebase() {
    if (!root.firebase) await loadSdk('app');
    if (!root.firebase.auth) await loadSdk('auth');
    if (!root.firebase.database) await loadSdk('database');
    const firebase = root.firebase;
    const config = root.SchoolClashFirebaseConfig;
    if (!firebase || !config || !config.isConfigured()) throw new Error('offline');
    const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(config.FIREBASE_CONFIG);
    const auth = app.auth();
    await new Promise((resolve, reject) => {
      const unsubscribe = auth.onAuthStateChanged(() => {
        unsubscribe();
        resolve();
      }, reject);
    });
    const user = auth.currentUser || (await auth.signInAnonymously()).user;
    const ref = app.database().ref('rpgUsers/' + user.uid);
    return {
      uid: user.uid,
      active: () => auth.currentUser && auth.currentUser.uid === user.uid,
      read: async () => (await ref.get()).val(),
      write: record => ref.set(JSON.parse(JSON.stringify(record)))
    };
  }

  const api = { createSync, connectFirebase, validRecord };
  root.SchoolClashRpgCloud = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
