// ระบบเครือข่ายออนไลน์แบบ Host-Authoritative สำหรับเกม ศึกโรงเรียน (School Clash) — Phase 4–5
// ใช้ Firebase Spark ฟรี (Anonymous Auth + Realtime Database) พร้อม Codec บีบอัดเฟรม 6 Hz และ Event Journal กันตกหล่น
// แยก Adapter ออกจากตัวจัดการเครือข่ายเพื่อให้ทดสอบใน Node.js ด้วย Mock RTDB ได้ 100% (แยกขาดจากชั้นเรนเดอร์)
(function (root) {
  'use strict';

  const FRAME_VERSION = 1;
  const STALE_ROOM_MS = 7200000; // 2 ชั่วโมงตามกฎ Firebase Security Rules
  const MAX_INLINE_EVENTS = 16;
  const WEAPON_TABLE = [null, 'wood', 'baton', 'broom', 'baseballBat'];
  const ARMOR_TABLE = [null, 'jacket', 'workCoat', 'kendoVest'];
  const ORDER_TABLE = ['idle', 'move', 'attackMove', 'attackUnit', 'attackZone'];
  const BOT_LEVELS = ['easy', 'normal', 'hard'];
  const ALLOWED_CMD_TYPES = {
    move: true,
    attackMove: true,
    attackUnit: true,
    attackZone: true,
    buyItem: true,
    useSkill: true
  };

  function padSeq(seq) {
    return 'e' + String(Math.max(0, Math.floor(seq))).padStart(12, '0');
  }

  function sanitizeRoomCode(raw) {
    const clean = String(raw || '').trim().replace(/[^0-9]/g, '');
    return clean.length === 4 ? clean : '';
  }

  // สร้างรหัสห้อง 4 หลักแบบใช้ตัวสุ่มปลอดภัยของเบราว์เซอร์หรือแฮช deterministic (รักษาเลข 0 นำหน้า)
  function generateRoomCode(seedValue) {
    let n;
    if (root && root.crypto && typeof root.crypto.getRandomValues === 'function') {
      const arr = new Uint32Array(1);
      root.crypto.getRandomValues(arr);
      n = arr[0] % 10000;
    } else {
      let s = (Number(seedValue) || 20261210) >>> 0;
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      n = ((t ^ (t >>> 14)) >>> 0) % 10000;
    }
    return String(n).padStart(4, '0');
  }

  // ================= 1. Codec บีบอัดและถอดรหัส State (Pure Functions) =================
  function createCodec(mapsApi, config) {
    const schoolOrder = config.SCHOOL_ORDER || ['lightning', 'iron', 'flower', 'wisdom'];

    function packState(state, opts) {
      const o = opts || {};
      const mapId = o.mapId || state.mapId || 'map01';
      if (!mapsApi.MAPS[mapId]) {
        throw new Error('Unknown mapId: ' + mapId);
      }
      const born = typeof o.born === 'number' ? o.born : (state.born || 0);
      const winnerSlot = typeof o.winnerSlot === 'number'
        ? o.winnerSlot
        : (typeof state.winnerSlot === 'number' ? state.winnerSlot : -1);
      const eventSeq = typeof o.eventSeq === 'number' ? o.eventSeq : (state.eventSeq || 0);
      const rawEvents = Array.isArray(o.events) ? o.events : (Array.isArray(state.events) ? state.events : []);
      const inlineEvents = rawEvents.slice(-MAX_INLINE_EVENTS).map(function (entry) {
        if (Array.isArray(entry) && entry.length === 2) {
          return [entry[0], entry[1]];
        }
        return [entry.seq || 0, entry.ev || entry];
      });

      const botTimers = [];
      for (let slot = 0; slot < 4; slot++) {
        const bt = state.botTimers && typeof state.botTimers[slot] === 'number'
          ? Math.round(state.botTimers[slot] * 1000)
          : -1;
        botTimers.push(bt);
      }

      const players = [];
      for (let i = 0; i < 4; i++) {
        const p = state.players[i];
        const sIdx = schoolOrder.indexOf(p.school);
        if (sIdx === -1) throw new Error('Unknown school: ' + p.school);
        const flags = (p.isBot ? 1 : 0) | (p.alive ? 2 : 0);
        const lvl = Math.max(0, BOT_LEVELS.indexOf(p.botLevel || 'normal'));
        players.push([
          sIdx,
          String(p.name || ''),
          flags,
          lvl,
          Math.round((p.cash || 0) * 100) / 100,
          Math.round((p.leaderRespawnTimer || 0) * 1000),
          Math.round((p.skillCooldown || 0) * 1000),
          Math.round((p.spawnTimer || 0) * 1000),
          p.kills || 0,
          p.totalRecruited || 0
        ]);
      }

      const zones = [];
      for (let i = 0; i < state.zones.length; i++) {
        const z = state.zones[i];
        zones.push([
          z.owner === null || z.owner === undefined ? -1 : z.owner,
          Math.round((z.hp || 0) * 100) / 100,
          z.maxHp || 0,
          Math.round((typeof z.lastDamagedAt === 'number' ? z.lastDamagedAt : -999) * 1000),
          z.captureOwner === null || z.captureOwner === undefined ? -1 : z.captureOwner,
          Math.round((z.captureProgress || 0) * 10000) / 10000
        ]);
      }

      const units = [];
      for (let i = 0; i < state.units.length; i++) {
        const u = state.units[i];
        const wIdx = WEAPON_TABLE.indexOf(u.weapon || null);
        if (wIdx === -1) throw new Error('Unknown weapon: ' + u.weapon);
        const resolvedArmor = u.armor || (u.hasJacket ? 'jacket' : null);
        const aIdx = ARMOR_TABLE.indexOf(resolvedArmor);
        if (aIdx === -1) throw new Error('Unknown armor: ' + resolvedArmor);

        const ord = u.order || { type: 'idle', tx: null, ty: null, targetId: null };
        const oIdx = ORDER_TABLE.indexOf(ord.type || 'idle');
        if (oIdx === -1) throw new Error('Unknown order: ' + ord.type);

        const flags =
          (u.role === 'leader' ? 1 : 0) |
          (u.hasShoes ? 2 : 0) |
          (u.facing === -1 ? 4 : 0) |
          (resolvedArmor !== null ? 8 : 0);

        const row = [
          u.id,
          u.owner,
          flags,
          Math.round(u.x),
          Math.round(u.y),
          Math.round(u.hp * 100) / 100,
          u.maxHp,
          wIdx,
          aIdx,
          oIdx,
          typeof ord.tx === 'number' ? Math.round(ord.tx) : -1,
          typeof ord.ty === 'number' ? Math.round(ord.ty) : -1,
          typeof ord.targetId === 'number' ? ord.targetId : -1,
          Math.round((u.attackCooldown || 0) * 1000),
          Math.round((u.stunTimer || 0) * 1000),
          Math.round((u.buffAtkTimer || 0) * 1000),
          Math.round((u.buffDefTimer || 0) * 1000),
          Math.round((u.buffSpdTimer || 0) * 1000)
        ];

        // ตัดเฉพาะเลขศูนย์ท้ายแถวยูนิตหลัง targetId (index 12) เพื่อประหยัดขนาด JSON
        while (row.length > 13 && row[row.length - 1] === 0) {
          row.pop();
        }
        units.push(row);
      }

      const frame = [
        FRAME_VERSION,
        born,
        mapId,
        state.tick || 0,
        Math.round((state.timeLeft || 0) * 1000),
        Math.round((state.elapsed || 0) * 1000),
        winnerSlot,
        state.rngState >>> 0,
        state.nextUnitId || 1,
        botTimers,
        players,
        zones,
        units,
        eventSeq,
        inlineEvents
      ];

      return JSON.stringify(frame);
    }

    function unpackState(packed) {
      let frame;
      try {
        frame = typeof packed === 'string' ? JSON.parse(packed) : packed;
      } catch (_) {
        return null;
      }
      if (!Array.isArray(frame) || frame.length < 15) return null;
      if (frame[0] !== FRAME_VERSION) return null;

      const born = frame[1];
      const mapId = frame[2];
      const mapData = mapsApi.MAPS[mapId];
      if (!mapData) return null;

      const tick = frame[3];
      const timeLeft = frame[4] / 1000;
      const elapsed = frame[5] / 1000;
      const winnerSlot = frame[6] === -1 ? null : frame[6];
      const rngState = frame[7] >>> 0;
      const nextUnitId = frame[8];
      const rawTimers = frame[9];
      const rawPlayers = frame[10];
      const rawZones = frame[11];
      const rawUnits = frame[12];
      const eventSeq = frame[13] || 0;
      const rawEvents = Array.isArray(frame[14]) ? frame[14] : [];

      if (!Array.isArray(rawPlayers) || rawPlayers.length !== 4) return null;
      if (!Array.isArray(rawZones) || rawZones.length !== mapData.zones.length) return null;
      if (!Array.isArray(rawUnits)) return null;

      const botTimers = {};
      if (Array.isArray(rawTimers)) {
        for (let slot = 0; slot < 4; slot++) {
          if (typeof rawTimers[slot] === 'number' && rawTimers[slot] >= 0) {
            botTimers[slot] = rawTimers[slot] / 1000;
          }
        }
      }

      const players = [];
      for (let i = 0; i < 4; i++) {
        const rp = rawPlayers[i];
        const school = schoolOrder[rp[0]];
        if (!school) return null;
        const level = BOT_LEVELS[rp[3]];
        if (!level) return null;
        players.push({
          slot: i,
          name: rp[1],
          school: school,
          isBot: Boolean(rp[2] & 1),
          botLevel: level,
          alive: Boolean(rp[2] & 2),
          cash: rp[4],
          leaderRespawnTimer: rp[5] / 1000,
          skillCooldown: rp[6] / 1000,
          spawnTimer: rp[7] / 1000,
          kills: rp[8],
          totalRecruited: rp[9]
        });
      }

      const zones = [];
      for (let i = 0; i < rawZones.length; i++) {
        const rz = rawZones[i];
        const mz = mapData.zones[i];
        zones.push({
          id: mz.id,
          name: mz.name,
          type: mz.type,
          x: mz.x,
          y: mz.y,
          owner: rz[0] === -1 ? null : rz[0],
          hp: rz[1],
          maxHp: rz[2],
          lastDamagedAt: rz[3] / 1000,
          captureOwner: rz[4] === -1 ? null : rz[4],
          captureProgress: rz[5]
        });
      }

      const units = [];
      for (let i = 0; i < rawUnits.length; i++) {
        const ru = rawUnits[i];
        if (!Array.isArray(ru) || ru.length < 13) return null;
        const wIdx = ru[7];
        const aIdx = ru[8];
        const oIdx = ru[9];
        if (wIdx < 0 || wIdx >= WEAPON_TABLE.length) return null;
        if (aIdx < 0 || aIdx >= ARMOR_TABLE.length) return null;
        if (oIdx < 0 || oIdx >= ORDER_TABLE.length) return null;

        const flags = ru[2];
        const armor = ARMOR_TABLE[aIdx] || ((flags & 8) ? 'jacket' : null);
        const orderType = ORDER_TABLE[oIdx];

        units.push({
          id: ru[0],
          owner: ru[1],
          role: (flags & 1) ? 'leader' : 'student',
          x: ru[3],
          y: ru[4],
          hp: ru[5],
          maxHp: ru[6],
          weapon: WEAPON_TABLE[wIdx],
          armor: armor,
          hasJacket: armor !== null,
          hasShoes: Boolean(flags & 2),
          order: {
            type: orderType,
            tx: ru[10] === -1 ? null : ru[10],
            ty: ru[11] === -1 ? null : ru[11],
            targetId: ru[12] === -1 ? null : ru[12]
          },
          attackCooldown: (ru[13] || 0) / 1000,
          stunTimer: (ru[14] || 0) / 1000,
          buffAtkTimer: (ru[15] || 0) / 1000,
          buffDefTimer: (ru[16] || 0) / 1000,
          buffSpdTimer: (ru[17] || 0) / 1000,
          facing: (flags & 4) ? -1 : 1
        });
      }

      const sequencedEvents = [];
      for (let i = 0; i < rawEvents.length; i++) {
        const entry = rawEvents[i];
        if (Array.isArray(entry) && entry.length === 2 && typeof entry[0] === 'number') {
          sequencedEvents.push({ seq: entry[0], ev: entry[1] });
        }
      }

      return {
        born: born,
        mapId: mapId,
        tick: tick,
        timeLeft: timeLeft,
        elapsed: elapsed,
        winnerSlot: winnerSlot,
        rngState: rngState,
        nextUnitId: nextUnitId,
        botTimers: botTimers,
        players: players,
        zones: zones,
        units: units,
        eventSeq: eventSeq,
        sequencedEvents: sequencedEvents,
        events: []
      };
    }

    return {
      packState: packState,
      unpackState: unpackState
    };
  }

  // ================= 2. ตรวจความถูกต้องของคำสั่งจาก Client =================
  function sanitizeCommand(rawType, rawBody, state, slot, config) {
    if (!ALLOWED_CMD_TYPES[rawType]) return null;
    if (!state || !state.players || !state.players[slot] || !state.players[slot].alive) {
      return null;
    }

    let body = rawBody;
    if (typeof rawBody === 'string') {
      if (rawBody.length > 1024) return null;
      try { body = JSON.parse(rawBody); } catch (_) { return null; }
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      body = {};
    }

    const ownedSet = new Set();
    for (let i = 0; i < state.units.length; i++) {
      if (state.units[i].owner === slot) ownedSet.add(state.units[i].id);
    }

    function cleanUnitIds(arr, allowEmpty) {
      if (!Array.isArray(arr)) return allowEmpty ? [] : null;
      const out = [];
      const seen = new Set();
      for (let i = 0; i < arr.length && out.length < 32; i++) {
        const id = arr[i];
        if (typeof id === 'number' && Number.isInteger(id) && ownedSet.has(id) && !seen.has(id)) {
          seen.add(id);
          out.push(id);
        }
      }
      if (!allowEmpty && out.length === 0) return null;
      return out;
    }

    const minC = config.WORLD_MARGIN || 60;
    const maxC = (config.WORLD_SIZE || 1600) - minC;

    if (rawType === 'move' || rawType === 'attackMove') {
      const unitIds = cleanUnitIds(body.unitIds, false);
      if (!unitIds) return null;
      const tx = Number(body.tx);
      const ty = Number(body.ty);
      if (!Number.isFinite(tx) || !Number.isFinite(ty)) return null;
      if (tx < minC || tx > maxC || ty < minC || ty > maxC) return null;
      return { type: rawType, slot: slot, unitIds: unitIds, tx: tx, ty: ty };
    }

    if (rawType === 'attackUnit') {
      const unitIds = cleanUnitIds(body.unitIds, false);
      if (!unitIds) return null;
      const targetId = body.targetId;
      if (typeof targetId !== 'number' || !Number.isInteger(targetId) || targetId < 0) return null;
      return { type: 'attackUnit', slot: slot, unitIds: unitIds, targetId: targetId };
    }

    if (rawType === 'attackZone') {
      const unitIds = cleanUnitIds(body.unitIds, false);
      if (!unitIds) return null;
      const targetId = body.targetId;
      if (typeof targetId !== 'number' || !Number.isInteger(targetId) || targetId < 0 || targetId >= state.zones.length) return null;
      return { type: 'attackZone', slot: slot, unitIds: unitIds, targetId: targetId };
    }

    if (rawType === 'buyItem') {
      const itemId = body.itemId;
      if (typeof itemId !== 'string' || !config.SHOP_ITEMS[itemId]) return null;
      const unitIds = cleanUnitIds(body.unitIds, true);
      return { type: 'buyItem', slot: slot, itemId: itemId, unitIds: unitIds };
    }

    if (rawType === 'useSkill') {
      return { type: 'useSkill', slot: slot };
    }

    return null;
  }

  // ================= 3. ตัวสร้าง Service ออนไลน์ (รองรับ Mock Adapter สำหรับ TDD) =================
  function createNet(deps) {
    const db = deps.db;
    const auth = deps.auth;
    const clock = deps.clock || { nowMs: function () { return Date.now(); } };
    const cursorStore = deps.cursorStore || {
      _map: Object.create(null),
      get: function (k) { return this._map[k] || 0; },
      set: function (k, v) { this._map[k] = v; }
    };
    const logic = deps.logic || root.SchoolClashLogic;
    const bot = deps.bot || root.SchoolClashBot;
    const mapsApi = deps.maps || root.SchoolClashMaps;
    const config = deps.config || root.SchoolClashConfig;
    const codec = createCodec(mapsApi, config);

    let uid = null;
    let roomCode = null;
    let isHost = false;
    let mySlot = 0;
    let myGen = 1;
    let myBorn = 0;
    let myName = 'หัวโจกหน้าใหม่';

    let roomMeta = null;
    let roomPlayers = {};
    let unsubs = [];

    // สถานะฝั่ง Host
    let hostState = null;
    let hostMapData = null;
    let hostEventSeq = 0;
    let hostJournalTail = []; // [{ seq, ev }]
    let pendingJournalWrites = []; // [{ seq, ev }]
    let pendingProcessedCmds = [];
    let pendingHostDispatch = []; // [{ seq, ev }] พักไว้จนกว่าฉากจะผูก onEvents
    let seenCmdIds = new Set();
    let queuedCmds = [];
    let uidCmdTimes = Object.create(null);
    let clientSendTimes = [];
    let hostAccumSec = 0;
    let publishCredit = 0;
    let writeInFlight = false;
    let dirtyPublish = false;
    let pendingFinishFlush = false;
    let hostMatchFinished = false;
    let resultEventRecorded = false;
    let hostFinalAcked = false;
    let hostLostAuthority = false;

    // สถานะฝั่ง Client / Interpolation / Serialized Event Consumer
    let frameBuffer = []; // [{ tickMs, recvMs, state }]
    let lastAcceptedTick = -1;
    let inlineEventCache = Object.create(null);
    let targetEventSeq = 0;
    let eventPumpRunning = false;
    let eventPumpDirty = false;
    let pendingClientFinishState = null;
    let clientFinishNotified = false;
    let hostOfflineNotified = false;
    let localConnected = true;
    let wasDisconnectedInSession = false;
    let reconnectingInTab = false;
    let sessionToken = 0;
    let callbacks = {};
    const memCursors = Object.create(null);

    const MAX_CMDS_PER_TICK = 12;
    const MAX_CMDS_PER_SEC_PER_UID = 6;

    function getCursorKey() {
      return 'sc_evt_' + roomCode + '_' + myBorn + '_' + uid;
    }

    function readCursor() {
      if (!roomCode || !myBorn || !uid) return 0;
      const k = getCursorKey();
      let stored = 0;
      try { stored = Number(cursorStore.get(k) || 0); } catch (_) { stored = 0; }
      const mem = Number(memCursors[k] || 0);
      return Math.max(stored, mem);
    }

    function writeCursor(seq) {
      if (!roomCode || !myBorn || !uid) return;
      const k = getCursorKey();
      const next = Math.max(readCursor(), Number(seq || 0));
      memCursors[k] = next;
      try { cursorStore.set(k, next); } catch (_) {}
    }

    function clearListeners() {
      for (let i = 0; i < unsubs.length; i++) {
        try { unsubs[i](); } catch (_) {}
      }
      unsubs = [];
    }

    async function ensureAuth() {
      if (uid) return uid;
      const user = await auth.signInAnonymous();
      uid = user.uid;
      return uid;
    }

    // ติดตั้ง onDisconnect ก่อนตั้ง online: true ตามสัญญากัน presence ค้าง
    async function bindPresence(code, slot, gen, born, name) {
      const pPath = 'rooms/' + code + '/players/' + uid;
      await db.onDisconnect(pPath).set({
        slot: slot,
        g: gen,
        born: born,
        online: false,
        name: name
      });
      await db.set(pPath, {
        slot: slot,
        g: gen,
        born: born,
        online: true,
        name: name
      });
    }

    async function createRoom(opts) {
      const o = opts || {};
      await ensureAuth();
      await leaveRoom();

      myName = String(o.playerName || 'หัวโจกหน้าใหม่').trim().slice(0, 24) || 'หัวโจกหน้าใหม่';
      const preferredSlot = typeof o.slot === 'number' && o.slot >= 0 && o.slot <= 3 ? o.slot : 0;
      const mapId = o.mapId && mapsApi.MAPS[o.mapId] ? o.mapId : 'map01';
      const botLevel = BOT_LEVELS.indexOf(o.botLevel) !== -1 ? o.botLevel : 'normal';

      let chosenCode = null;
      let createdMeta = null;

      for (let attempt = 0; attempt < 12; attempt++) {
        const candidate = o.forcedCode && attempt === 0
          ? sanitizeRoomCode(o.forcedCode)
          : generateRoomCode(clock.nowMs() + attempt * 997);
        if (!candidate) continue;

        const existingMeta = await db.get('rooms/' + candidate + '/meta');
        if (existingMeta) {
          const age = clock.nowMs() - Number(existingMeta.createdAt || 0);
          if (age > STALE_ROOM_MS) {
            try {
              await db.set('rooms/' + candidate, null);
            } catch (_) {
              continue;
            }
          } else {
            continue;
          }
        }

        try {
          await db.set('rooms/' + candidate + '/meta', {
            hostUid: uid,
            createdAt: db.serverTimestamp(),
            mapId: mapId,
            botLevel: botLevel,
            phase: 'setup'
          });
          createdMeta = await db.get('rooms/' + candidate + '/meta');
          if (createdMeta && createdMeta.hostUid === uid) {
            chosenCode = candidate;
            break;
          }
        } catch (_) {
          continue;
        }
      }

      if (!chosenCode || !createdMeta) {
        throw new Error('ไม่สามารถสร้างห้องได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง');
      }

      sessionToken += 1;
      roomCode = chosenCode;
      isHost = true;
      mySlot = preferredSlot;
      myGen = 1;
      myBorn = Number(createdMeta.createdAt || clock.nowMs());
      roomMeta = createdMeta;
      hostLostAuthority = false;
      wasDisconnectedInSession = false;

      // จองที่นั่งแบบ atomic update 2 path พร้อมกัน
      const reservePatch = {};
      reservePatch['meta/seats/' + mySlot] = uid;
      reservePatch['players/' + uid] = {
        slot: mySlot,
        g: 1,
        online: false,
        born: myBorn,
        name: myName
      };
      await db.update('rooms/' + roomCode, reservePatch);

      // ติดตั้ง onDisconnect แล้วจึงเปลี่ยนเป็น online: true และเปิด phase = 'lobby'
      await bindPresence(roomCode, mySlot, myGen, myBorn, myName);
      await db.set('rooms/' + roomCode + '/meta/phase', 'lobby');
      roomMeta.phase = 'lobby';
      roomMeta.seats = roomMeta.seats || {};
      roomMeta.seats[mySlot] = uid;

      attachRoomListeners();
      return {
        code: roomCode,
        uid: uid,
        slot: mySlot,
        isHost: true,
        born: myBorn,
        meta: roomMeta
      };
    }

    async function joinRoom(opts) {
      const o = opts || {};
      await ensureAuth();
      await leaveRoom();

      const code = sanitizeRoomCode(o.code);
      if (!code) {
        throw new Error('รหัสห้องต้องเป็นตัวเลข 4 หลัก (เช่น 0429)');
      }

      myName = String(o.playerName || 'หัวโจกหน้าใหม่').trim().slice(0, 24) || 'หัวโจกหน้าใหม่';
      const meta = await db.get('rooms/' + code + '/meta');
      if (!meta) {
        throw new Error('ไม่พบห้องหมายเลข ' + code);
      }

      const existingSelf = await db.get('rooms/' + code + '/players/' + uid);
      const bornVal = Number(meta.createdAt || 0);

      // หากห้องจบแมตช์แล้ว ให้อ่านเฟรมสุดท้ายเพื่อเปิดหน้าสรุปผลทันทีโดยไม่ rebind presence
      if (meta.phase === 'finished') {
        if (existingSelf && Number(existingSelf.born) === bornVal) {
          const finalPacked = await db.get('rooms/' + code + '/state/f');
          const finalState = finalPacked ? codec.unpackState(finalPacked) : null;
          return {
            code: code,
            uid: uid,
            slot: existingSelf.slot,
            isHost: meta.hostUid === uid,
            finished: true,
            finalState: finalState,
            born: bornVal,
            meta: meta
          };
        }
        throw new Error('การแข่งขันในห้องนี้จบลงแล้ว');
      }

      sessionToken += 1;
      roomCode = code;
      isHost = meta.hostUid === uid;
      myBorn = bornVal;
      roomMeta = meta;
      wasDisconnectedInSession = false;

      if (existingSelf && Number(existingSelf.born) === myBorn) {
        // กรณีผู้เล่นเดิมหลุดแล้วกลับเข้าผ่านลิงก์ ?room= ด้วย UID เดิม
        if (isHost && meta.phase !== 'setup') {
          roomCode = null;
          throw new Error('เจ้าของห้องไม่สามารถกลับเข้าห้องเดิมหลังหลุดได้');
        }
        mySlot = existingSelf.slot;
        const pPath = 'rooms/' + code + '/players/' + uid;
        const tx = await db.transaction(pPath, function (cur) {
          if (!cur) return cur;
          return {
            slot: cur.slot,
            g: (cur.g || 1) + 1,
            born: cur.born,
            online: false,
            name: myName
          };
        });
        if (!tx || !tx.committed || !tx.value) {
          roomCode = null;
          throw new Error('ไม่สามารถเชื่อมต่อกลับเข้าห้องได้');
        }
        myGen = tx.value.g;
        await bindPresence(code, mySlot, myGen, myBorn, myName);
        attachRoomListeners();
        return {
          code: roomCode,
          uid: uid,
          slot: mySlot,
          isHost: isHost,
          reconnected: true,
          born: myBorn,
          meta: roomMeta
        };
      }

      if (meta.phase !== 'lobby') {
        roomCode = null;
        throw new Error('ห้องนี้เริ่มเกมไปแล้วหรือปิดห้องแล้ว');
      }

      const seats = meta.seats || {};
      const preferred = typeof o.slot === 'number' && o.slot >= 0 && o.slot <= 3 ? o.slot : -1;
      const candidates = [];
      if (preferred !== -1 && !seats[preferred]) candidates.push(preferred);
      for (let s = 0; s < 4; s++) {
        if (!seats[s] && candidates.indexOf(s) === -1) candidates.push(s);
      }
      if (candidates.length === 0) {
        roomCode = null;
        throw new Error('ห้องเต็มครบ 4 โรงเรียนแล้ว');
      }

      let reservedSlot = -1;
      for (let i = 0; i < candidates.length; i++) {
        const s = candidates[i];
        const patch = {};
        patch['meta/seats/' + s] = uid;
        patch['players/' + uid] = {
          slot: s,
          g: 1,
          online: false,
          born: myBorn,
          name: myName
        };
        try {
          await db.update('rooms/' + code, patch);
          reservedSlot = s;
          break;
        } catch (_) {
          continue;
        }
      }

      if (reservedSlot === -1) {
        roomCode = null;
        throw new Error('ที่นั่งถูกผู้เล่นอื่นจองไปก่อนแล้ว กรุณาลองใหม่');
      }

      mySlot = reservedSlot;
      myGen = 1;
      await bindPresence(code, mySlot, myGen, myBorn, myName);
      attachRoomListeners();

      return {
        code: roomCode,
        uid: uid,
        slot: mySlot,
        isHost: false,
        reconnected: false,
        born: myBorn,
        meta: roomMeta
      };
    }

    async function setLobbyConfig(patch) {
      if (!isHost || !roomCode || !roomMeta || roomMeta.phase !== 'lobby') return;
      if (patch.mapId && mapsApi.MAPS[patch.mapId]) {
        await db.set('rooms/' + roomCode + '/meta/mapId', patch.mapId);
      }
      if (patch.botLevel && BOT_LEVELS.indexOf(patch.botLevel) !== -1) {
        await db.set('rooms/' + roomCode + '/meta/botLevel', patch.botLevel);
      }
    }

    // จ่ายอีเวนต์ที่พักไว้ฝั่ง Host เมื่อฉากพร้อมรับ (ไม่เลื่อน cursor ก่อน dispatch สำเร็จ)
    function flushPendingHostDispatch() {
      if (!callbacks.onEvents || pendingHostDispatch.length === 0) return;
      const cursor = readCursor();
      const batch = [];
      let maxSeq = cursor;
      for (let i = 0; i < pendingHostDispatch.length; i++) {
        const item = pendingHostDispatch[i];
        if (item.seq > cursor) {
          batch.push(item.ev);
          maxSeq = item.seq;
        }
      }
      pendingHostDispatch = [];
      if (batch.length > 0) {
        callbacks.onEvents(batch);
        writeCursor(maxSeq);
      }
    }

    // บันทึกอีเวนต์และจ่ายต่อให้ consumer เดียวทั้งภาพและเสียง (ฝั่ง Host)
    function recordHostEvents(evList) {
      if (!Array.isArray(evList) || evList.length === 0) return;
      for (let i = 0; i < evList.length; i++) {
        hostEventSeq += 1;
        const item = { seq: hostEventSeq, ev: evList[i] };
        hostJournalTail.push(item);
        if (hostJournalTail.length > MAX_INLINE_EVENTS) {
          hostJournalTail.shift();
        }
        pendingJournalWrites.push(item);
        pendingHostDispatch.push(item);
      }
      flushPendingHostDispatch();
    }

    // อัปเดตสิทธิ์การควบคุมของแต่ละ slot ตามสถานะ online/offline จากเซิร์ฟเวอร์ (Host)
    function syncBotControlFromPlayers() {
      if (!hostState || !roomPlayers) return;
      const onlineBySlot = [false, false, false, false];
      const namesBySlot = [null, null, null, null];
      const uids = Object.keys(roomPlayers);
      for (let i = 0; i < uids.length; i++) {
        const rec = roomPlayers[uids[i]];
        if (!rec || Number(rec.born) !== myBorn) continue;
        if (typeof rec.slot === 'number' && rec.slot >= 0 && rec.slot <= 3) {
          namesBySlot[rec.slot] = rec.name || null;
          if (rec.online === true) {
            onlineBySlot[rec.slot] = true;
          }
        }
      }

      for (let slot = 0; slot < 4; slot++) {
        const p = hostState.players[slot];
        if (!p) continue;
        const shouldBeBot = !onlineBySlot[slot];
        if (shouldBeBot && !p.isBot) {
          p.isBot = true;
          hostState.botTimers[slot] = 0; // บอทตัดสินใจทันทีใน tick ถัดไป
        } else if (!shouldBeBot && p.isBot) {
          p.isBot = false;
        }
        if (namesBySlot[slot]) {
          p.name = namesBySlot[slot];
        }
      }
    }

    async function flushHostCommit(forceFinish) {
      if (!isHost || !roomCode || !hostState || hostLostAuthority) return;
      if (writeInFlight) {
        dirtyPublish = true;
        if (forceFinish) pendingFinishFlush = true;
        return;
      }

      const myToken = sessionToken;
      writeInFlight = true;
      dirtyPublish = false;

      const winner = logic.checkWinner(hostState, hostMapData);
      const isFinishing = Boolean(forceFinish || pendingFinishFlush || hostMatchFinished || winner !== null);
      if (isFinishing) {
        hostMatchFinished = true;
        pendingFinishFlush = false;
      }
      if (isFinishing && !resultEventRecorded) {
        resultEventRecorded = true;
        recordHostEvents([{
          type: 'result',
          winnerSlot: winner,
          rankings: logic.getRankings(hostState, hostMapData)
        }]);
      }

      const eventsToWrite = pendingJournalWrites.splice(0, pendingJournalWrites.length);
      const cmdsToDelete = pendingProcessedCmds.splice(0, pendingProcessedCmds.length);
      const packed = codec.packState(hostState, {
        mapId: hostMapData.id,
        born: myBorn,
        winnerSlot: winner,
        eventSeq: hostEventSeq,
        events: hostJournalTail
      });

      const patch = {};
      patch['state/f'] = packed;
      for (let i = 0; i < eventsToWrite.length; i++) {
        const item = eventsToWrite[i];
        patch['state/e/' + padSeq(item.seq)] = JSON.stringify(item.ev);
      }
      for (let i = 0; i < cmdsToDelete.length; i++) {
        patch['commands/' + cmdsToDelete[i]] = null;
      }
      if (isFinishing && roomMeta && roomMeta.phase === 'playing') {
        patch['meta/phase'] = 'finished';
      }

      let acked = false;
      try {
        await db.update('rooms/' + roomCode, patch);
        acked = true;
        if (myToken !== sessionToken) return;
        if (isFinishing) {
          if (roomMeta) roomMeta.phase = 'finished';
          if (!hostFinalAcked) {
            hostFinalAcked = true;
            if (callbacks.onMatchFinished) {
              callbacks.onMatchFinished(winner, hostState);
            }
          }
        }
      } catch (err) {
        if (myToken !== sessionToken) return;
        // คืน journal ที่ยังไม่ถูกเขียนเพื่อส่งในรอบถัดไป
        pendingJournalWrites = eventsToWrite.concat(pendingJournalWrites);
        pendingProcessedCmds = cmdsToDelete.concat(pendingProcessedCmds);
        if (isFinishing) {
          pendingFinishFlush = true;
          dirtyPublish = true;
        }
        // ตรวจว่าเสียสิทธิ์ Host บนเซิร์ฟเวอร์ไปแล้วหรือไม่
        const hostRec = roomPlayers && roomPlayers[uid];
        if (hostRec && hostRec.online === false) {
          hostLostAuthority = true;
          dirtyPublish = false;
          if (!hostOfflineNotified) {
            hostOfflineNotified = true;
            if (callbacks.onHostDisconnected) {
              callbacks.onHostDisconnected('การเชื่อมต่อเจ้าของห้องหลุด — สิ้นสุดแมตช์');
            }
          }
        }
        if (callbacks.onError) callbacks.onError(err);
      } finally {
        writeInFlight = false;
        if (myToken === sessionToken && !hostLostAuthority && dirtyPublish && acked) {
          flushHostCommit(pendingFinishFlush);
        }
      }
    }

    async function startMatch(opts) {
      if (!isHost || !roomCode || !roomMeta) {
        throw new Error('เฉพาะเจ้าของห้องเท่านั้นที่เริ่มเกมได้');
      }
      const o = opts || {};
      const mapId = (roomMeta.mapId && mapsApi.MAPS[roomMeta.mapId]) ? roomMeta.mapId : 'map01';
      const botLevel = BOT_LEVELS.indexOf(roomMeta.botLevel) !== -1 ? roomMeta.botLevel : 'normal';
      hostMapData = mapsApi.MAPS[mapId];

      const latestPlayers = (await db.get('rooms/' + roomCode + '/players')) || roomPlayers || {};
      roomPlayers = latestPlayers;

      const playerConfigs = [];
      for (let slot = 0; slot < 4; slot++) {
        const schoolId = config.SCHOOL_ORDER[slot];
        const schoolCfg = config.SCHOOLS[schoolId];
        let humanRec = null;
        const uids = Object.keys(latestPlayers);
        for (let i = 0; i < uids.length; i++) {
          const rec = latestPlayers[uids[i]];
          if (rec && rec.slot === slot && Number(rec.born) === myBorn) {
            humanRec = rec;
            break;
          }
        }
        playerConfigs.push({
          slot: slot,
          school: schoolId,
          name: humanRec ? (humanRec.name || schoolCfg.leaderName) : ('บอท ' + schoolCfg.shortName),
          isBot: !(humanRec && humanRec.online === true),
          botLevel: botLevel
        });
      }

      hostState = logic.createInitialState({
        mapData: hostMapData,
        config: config,
        seed: typeof o.seed === 'number' ? o.seed : ((clock.nowMs() ^ 0x51a3c7) >>> 0),
        players: playerConfigs
      });
      hostEventSeq = 0;
      hostJournalTail = [];
      pendingJournalWrites = [];
      pendingProcessedCmds = [];
      pendingHostDispatch = [];
      seenCmdIds = new Set();
      queuedCmds = [];
      uidCmdTimes = Object.create(null);
      hostAccumSec = 0;
      publishCredit = 0;
      dirtyPublish = false;
      pendingFinishFlush = false;
      hostMatchFinished = false;
      resultEventRecorded = false;
      hostFinalAcked = false;
      hostLostAuthority = false;

      const initialPacked = codec.packState(hostState, {
        mapId: hostMapData.id,
        born: myBorn,
        winnerSlot: null,
        eventSeq: 0,
        events: []
      });

      const patch = {};
      patch['state/f'] = initialPacked;
      patch['meta/phase'] = 'playing';
      await db.update('rooms/' + roomCode, patch);
      roomMeta.phase = 'playing';

      subscribeHostCommands();
      return hostState;
    }

    function subscribeHostCommands() {
      const unsubCmd = db.on('rooms/' + roomCode + '/commands', 'child_added', function (val, key) {
        if (!key || seenCmdIds.has(key)) return;
        seenCmdIds.add(key);
        queuedCmds.push({ key: key, raw: val });
      });
      unsubs.push(unsubCmd);
    }

    function allowUidRate(senderUid) {
      const now = clock.nowMs();
      let list = uidCmdTimes[senderUid];
      if (!list) {
        list = [];
        uidCmdTimes[senderUid] = list;
      }
      while (list.length > 0 && now - list[0] >= 1000) {
        list.shift();
      }
      if (list.length >= MAX_CMDS_PER_SEC_PER_UID) {
        return false;
      }
      list.push(now);
      return true;
    }

    function applyHostCommandRecord(entry) {
      const raw = entry.raw;
      const key = entry.key;
      if (key) pendingProcessedCmds.push(key);

      if (!raw || typeof raw !== 'object') return;
      if (Number(raw.born) !== myBorn) return;
      if (!allowUidRate(raw.uid)) return;

      const senderRec = roomPlayers[raw.uid];
      if (!senderRec || Number(senderRec.born) !== myBorn) return;
      if (senderRec.online !== true || senderRec.slot !== raw.slot || senderRec.g !== raw.g) return;

      const cleanCmd = sanitizeCommand(raw.type, raw.body, hostState, raw.slot, config);
      if (!cleanCmd) return;

      hostState = logic.applyCommand(hostState, cleanCmd, hostMapData, config);
      recordHostEvents(hostState.events);
    }

    // รันหนึ่งจังหวะของฝั่ง Host (20 Hz logic, 6 Hz snapshot commit ด้วยตัวสะสม 6/20)
    // รองรับ maxSteps สูงสุด 10 เพื่อให้ตามทันเวลาจริงแม้แท็บเบราว์เซอร์เฟรมเรตตก
    function hostTick(dtSec) {
      if (!isHost || !hostState || hostLostAuthority) return hostState;
      // หากเกมจบแล้วแต่เฟรมสุดท้ายยังไม่ได้ ACK ให้ลอง flush ซ้ำโดยไม่เดิน simulation ต่อ
      if (hostMatchFinished) {
        if (!hostFinalAcked && !writeInFlight) {
          flushHostCommit(true);
        }
        return hostState;
      }

      hostAccumSec += dtSec;
      const maxSteps = 10;
      let steps = 0;
      let shouldFlush = false;
      let hitWinner = false;

      while (hostAccumSec >= config.FIXED_DT - 1e-9 && steps < maxSteps) {
        hostAccumSec -= config.FIXED_DT;
        steps++;

        syncBotControlFromPlayers();

        let processedInTick = 0;
        while (queuedCmds.length > 0 && processedInTick < MAX_CMDS_PER_TICK) {
          applyHostCommandRecord(queuedCmds.shift());
          processedInTick++;
        }

        hostState = bot.tickBots(hostState, config.FIXED_DT, hostMapData, config);
        recordHostEvents(hostState.events);

        hostState = logic.step(hostState, config.FIXED_DT, hostMapData, config);
        recordHostEvents(hostState.events);

        publishCredit += 6;
        if (publishCredit >= 20) {
          publishCredit -= 20;
          shouldFlush = true;
        }

        const winner = logic.checkWinner(hostState, hostMapData);
        if (winner !== null) {
          hostMatchFinished = true;
          hitWinner = true;
          shouldFlush = true;
          break;
        }
      }

      if (shouldFlush || dirtyPublish) {
        flushHostCommit(hitWinner);
      }
      return hostState;
    }

    // ส่งคำสั่งจากผู้เล่นท้องถิ่น (Host เข้าคิวตรง, Client เขียนลง commands/{pushKey} พร้อมจำกัดอัตรา)
    async function sendCommand(cmd) {
      if (!roomCode || !uid || !cmd || !ALLOWED_CMD_TYPES[cmd.type]) return false;
      const payload = {};
      if (cmd.unitIds) payload.unitIds = cmd.unitIds;
      if (typeof cmd.tx === 'number') payload.tx = Math.round(cmd.tx);
      if (typeof cmd.ty === 'number') payload.ty = Math.round(cmd.ty);
      if (typeof cmd.targetId === 'number') payload.targetId = cmd.targetId;
      if (typeof cmd.itemId === 'string') payload.itemId = cmd.itemId;

      if (isHost) {
        if (!hostState || hostMatchFinished || hostLostAuthority || !hostState.players[mySlot] || !hostState.players[mySlot].alive) {
          return false;
        }
        const clean = sanitizeCommand(cmd.type, payload, hostState, mySlot, config);
        if (!clean) return false;
        hostState = logic.applyCommand(hostState, clean, hostMapData, config);
        recordHostEvents(hostState.events);
        dirtyPublish = true;
        return true;
      }

      // จำกัดอัตราการส่งคำสั่งฝั่ง Client ไม่เกิน 6 ครั้งต่อวินาที
      const now = clock.nowMs();
      while (clientSendTimes.length > 0 && now - clientSendTimes[0] >= 1000) {
        clientSendTimes.shift();
      }
      if (clientSendTimes.length >= MAX_CMDS_PER_SEC_PER_UID) {
        return false;
      }
      clientSendTimes.push(now);

      const pushId = db.pushKey('rooms/' + roomCode + '/commands');
      await db.set('rooms/' + roomCode + '/commands/' + pushId, {
        uid: uid,
        slot: mySlot,
        g: myGen,
        born: myBorn,
        type: cmd.type,
        body: JSON.stringify(payload)
      });
      return true;
    }

    // ฝั่ง Client: รับเฟรม 6 Hz แบบเรียงลำดับ tick (ปฏิเสธเฟรมซ้ำ/ย้อนหลัง) และส่งต่อเข้าคิว event เดียว
    function handleClientFrame(packed) {
      const unpacked = codec.unpackState(packed);
      if (!unpacked || Number(unpacked.born) !== myBorn) return;

      // เก็บอีเวนต์แนบท้ายลงแคชและขยาย targetEventSeq เสมอ
      for (let i = 0; i < unpacked.sequencedEvents.length; i++) {
        const item = unpacked.sequencedEvents[i];
        inlineEventCache[item.seq] = item.ev;
      }
      if (unpacked.eventSeq > targetEventSeq) {
        targetEventSeq = unpacked.eventSeq;
      }

      // ปฏิเสธเฟรม tick ซ้ำหรือย้อนหลังเพื่อไม่ให้ interpolation กระตุกหรือรีเซ็ต recvMs
      if (unpacked.tick > lastAcceptedTick) {
        lastAcceptedTick = unpacked.tick;
        const tickMs = unpacked.tick * (config.FIXED_DT * 1000);
        frameBuffer.push({
          tickMs: tickMs,
          recvMs: clock.nowMs(),
          state: unpacked
        });
        if (frameBuffer.length > 6) {
          frameBuffer.shift();
        }
        if (unpacked.winnerSlot !== null && unpacked.winnerSlot !== undefined) {
          pendingClientFinishState = unpacked;
        }
        if (callbacks.onState) {
          callbacks.onState(unpacked);
        }
      }

      pumpClientEvents();
    }

    // คิวประมวลผลอีเวนต์แบบลำดับเดียวต่อ session (กัน backfill แข่งกันและไม่เลื่อน cursor ก่อนมี consumer)
    async function pumpClientEvents() {
      if (!roomCode || isHost) return;
      if (eventPumpRunning) {
        eventPumpDirty = true;
        return;
      }
      if (!callbacks.onEvents) return;

      const myToken = sessionToken;
      eventPumpRunning = true;
      try {
        do {
          eventPumpDirty = false;
          const cursor = readCursor();
          if (targetEventSeq > cursor) {
            // หาช่องว่างที่ยังไม่มีใน inlineEventCache
            let firstMissing = -1;
            let lastMissing = -1;
            for (let seq = cursor + 1; seq <= targetEventSeq; seq++) {
              if (inlineEventCache[seq] === undefined) {
                if (firstMissing === -1) firstMissing = seq;
                lastMissing = seq;
              }
            }
            if (firstMissing !== -1) {
              const rangeObj = await db.get('rooms/' + roomCode + '/state/e', {
                orderByKey: true,
                startAt: padSeq(firstMissing),
                endAt: padSeq(lastMissing)
              });
              if (myToken !== sessionToken) return;
              if (rangeObj && typeof rangeObj === 'object') {
                const keys = Object.keys(rangeObj).sort();
                for (let i = 0; i < keys.length; i++) {
                  const k = keys[i];
                  const seqNum = parseInt(k.slice(1), 10);
                  if (!Number.isNaN(seqNum) && seqNum > cursor) {
                    try {
                      inlineEventCache[seqNum] = typeof rangeObj[k] === 'string' ? JSON.parse(rangeObj[k]) : rangeObj[k];
                    } catch (_) {}
                  }
                }
              }
            }

            if (!callbacks.onEvents) return;
            const batch = [];
            let nextCursor = cursor;
            for (let seq = cursor + 1; seq <= targetEventSeq; seq++) {
              if (inlineEventCache[seq] !== undefined) {
                batch.push(inlineEventCache[seq]);
                nextCursor = seq;
              } else {
                break;
              }
            }
            if (batch.length > 0) {
              callbacks.onEvents(batch);
              writeCursor(nextCursor);
              for (let seq = cursor + 1; seq <= nextCursor; seq++) {
                delete inlineEventCache[seq];
              }
            }
          }

          // เมื่อเก็บอีเวนต์ครบถึงเฟรมสุดท้ายแล้ว จึงค่อยเปิดหน้าสรุปผลฝั่ง Client
          if (
            pendingClientFinishState &&
            !clientFinishNotified &&
            readCursor() >= (pendingClientFinishState.eventSeq || 0)
          ) {
            clientFinishNotified = true;
            if (callbacks.onMatchFinished) {
              callbacks.onMatchFinished(pendingClientFinishState.winnerSlot, pendingClientFinishState);
            }
          }
        } while (eventPumpDirty && myToken === sessionToken);
      } finally {
        eventPumpRunning = false;
      }
    }

    // คืน State ที่เกลี่ยตำแหน่งยูนิตระหว่างสองเฟรมย้อนหลัง 200ms เพื่อเดินลื่น 60fps ฝั่ง Client
    function getInterpolatedState(delayMs) {
      if (frameBuffer.length === 0) return null;
      const latest = frameBuffer[frameBuffer.length - 1];
      if (frameBuffer.length === 1) return latest.state;

      const d = typeof delayMs === 'number' ? delayMs : 200;
      const elapsedSinceLatest = Math.max(0, clock.nowMs() - latest.recvMs);
      const renderTickMs = latest.tickMs + Math.min(elapsedSinceLatest, 250) - d;

      let prev = frameBuffer[0];
      let next = latest;
      for (let i = 0; i < frameBuffer.length - 1; i++) {
        if (frameBuffer[i].tickMs <= renderTickMs && frameBuffer[i + 1].tickMs >= renderTickMs) {
          prev = frameBuffer[i];
          next = frameBuffer[i + 1];
          break;
        }
      }

      if (renderTickMs >= latest.tickMs) return latest.state;
      const span = Math.max(1, next.tickMs - prev.tickMs);
      const t = Math.max(0, Math.min(1, (renderTickMs - prev.tickMs) / span));

      const prevById = Object.create(null);
      for (let i = 0; i < prev.state.units.length; i++) {
        prevById[prev.state.units[i].id] = prev.state.units[i];
      }

      const blendedUnits = next.state.units.map(function (u) {
        const pu = prevById[u.id];
        if (!pu) return u;
        return Object.assign({}, u, {
          x: pu.x + (u.x - pu.x) * t,
          y: pu.y + (u.y - pu.y) * t
        });
      });

      return Object.assign({}, next.state, { units: blendedUnits });
    }

    // เชื่อมต่อกลับในแท็บเดิมเมื่ออินเทอร์เน็ตฟื้น (Client เพิ่ม g + rebind presence, Host ตรวจสิทธิ์)
    async function handleSameTabReconnect() {
      if (!roomCode || !uid || reconnectingInTab) return;
      const myToken = sessionToken;
      reconnectingInTab = true;
      try {
        const pPath = 'rooms/' + roomCode + '/players/' + uid;
        if (isHost) {
          const cur = await db.get(pPath);
          if (myToken !== sessionToken) return;
          if (!cur || cur.online === false) {
            hostLostAuthority = true;
            if (!hostOfflineNotified) {
              hostOfflineNotified = true;
              if (callbacks.onHostDisconnected) {
                callbacks.onHostDisconnected('การเชื่อมต่อเจ้าของห้องหลุด — สิ้นสุดแมตช์');
              }
            }
          }
          return;
        }

        const tx = await db.transaction(pPath, function (cur) {
          if (!cur || Number(cur.born) !== myBorn) return cur;
          return {
            slot: cur.slot,
            g: (cur.g || 1) + 1,
            born: cur.born,
            online: false,
            name: myName
          };
        });
        if (myToken !== sessionToken) return;
        if (tx && tx.committed && tx.value) {
          myGen = tx.value.g;
          await bindPresence(roomCode, mySlot, myGen, myBorn, myName);
        }
      } catch (_) {
        // คงสถานะให้ผู้ใช้ลองใหม่หรือกลับเมนูได้
      } finally {
        reconnectingInTab = false;
      }
    }

    function attachRoomListeners() {
      clearListeners();
      hostOfflineNotified = false;

      unsubs.push(db.on('.info/connected', 'value', function (val) {
        const nowConn = Boolean(val);
        const prevConn = localConnected;
        localConnected = nowConn;
        if (!nowConn) {
          wasDisconnectedInSession = true;
        } else if (wasDisconnectedInSession && !prevConn) {
          wasDisconnectedInSession = false;
          handleSameTabReconnect();
        }
        if (callbacks.onConnectionChanged) callbacks.onConnectionChanged(localConnected);
      }));

      unsubs.push(db.on('rooms/' + roomCode + '/meta', 'value', function (val) {
        if (!val) return;
        const prevPhase = roomMeta ? roomMeta.phase : null;
        roomMeta = val;
        if (callbacks.onLobbyUpdate) callbacks.onLobbyUpdate(roomMeta, roomPlayers);
        if (prevPhase !== 'playing' && val.phase === 'playing' && callbacks.onMatchStart) {
          callbacks.onMatchStart(roomMeta, roomPlayers);
        }
      }));

      unsubs.push(db.on('rooms/' + roomCode + '/players', 'value', function (val) {
        roomPlayers = val || {};
        if (isHost) {
          const selfRec = roomPlayers[uid];
          if (selfRec && selfRec.online === false && roomMeta && roomMeta.phase !== 'setup') {
            hostLostAuthority = true;
            if (!hostOfflineNotified) {
              hostOfflineNotified = true;
              if (callbacks.onHostDisconnected) {
                callbacks.onHostDisconnected('การเชื่อมต่อเจ้าของห้องหลุด — สิ้นสุดแมตช์');
              }
            }
          } else if (hostState) {
            syncBotControlFromPlayers();
          }
        }
        if (callbacks.onLobbyUpdate) callbacks.onLobbyUpdate(roomMeta, roomPlayers);

        // ตรวจการหลุดของ Host ขณะกำลังอยู่ใน lobby หรือ playing (ฝั่ง Client)
        if (!isHost && roomMeta && (roomMeta.phase === 'lobby' || roomMeta.phase === 'playing')) {
          const hostRec = roomPlayers[roomMeta.hostUid];
          if (hostRec && hostRec.online === false && !hostOfflineNotified) {
            hostOfflineNotified = true;
            if (callbacks.onHostDisconnected) {
              callbacks.onHostDisconnected('เจ้าของห้องออกจากเกม');
            }
          }
        }
      }));

      if (!isHost) {
        unsubs.push(db.on('rooms/' + roomCode + '/state/f', 'value', function (val) {
          if (typeof val === 'string' && val.length > 0) {
            handleClientFrame(val);
          }
        }));
      }
    }

    function setCallbacks(cbs) {
      callbacks = cbs || {};
      if (callbacks.onEvents) {
        if (isHost) flushPendingHostDispatch();
        else pumpClientEvents();
      }
    }

    // ออกจากห้องอย่างสุภาพ: เขียน online: false ให้เซิร์ฟเวอร์ทราบทันที (บอทรับช่วงหรือแจ้งเพื่อน) แล้วจึงล้างสถานะ
    async function leaveRoom() {
      const prevCode = roomCode;
      const prevUid = uid;
      const prevSlot = mySlot;
      const prevGen = myGen;
      const prevBorn = myBorn;
      const prevName = myName;
      const shouldNotifyOffline = Boolean(prevCode && prevUid && prevBorn && (!roomMeta || roomMeta.phase !== 'finished'));

      sessionToken += 1;
      clearListeners();
      roomCode = null;
      isHost = false;
      roomMeta = null;
      roomPlayers = {};
      hostState = null;
      hostMapData = null;
      frameBuffer = [];
      lastAcceptedTick = -1;
      inlineEventCache = Object.create(null);
      targetEventSeq = 0;
      pendingClientFinishState = null;
      clientFinishNotified = false;
      pendingHostDispatch = [];
      queuedCmds = [];
      seenCmdIds = new Set();
      uidCmdTimes = Object.create(null);
      clientSendTimes = [];
      pendingJournalWrites = [];
      pendingProcessedCmds = [];
      hostOfflineNotified = false;
      hostMatchFinished = false;
      resultEventRecorded = false;
      hostFinalAcked = false;
      pendingFinishFlush = false;
      dirtyPublish = false;
      hostLostAuthority = false;
      wasDisconnectedInSession = false;

      if (shouldNotifyOffline) {
        const pPath = 'rooms/' + prevCode + '/players/' + prevUid;
        try {
          await db.set(pPath, {
            slot: prevSlot,
            g: prevGen,
            born: prevBorn,
            online: false,
            name: prevName
          });
          await db.onDisconnect(pPath).cancel();
        } catch (_) {
          // เก็บ onDisconnect ไว้เป็นทางสำรองหากเขียนไม่สำเร็จ
        }
      }
    }

    function getSessionInfo() {
      return {
        uid: uid,
        code: roomCode,
        isHost: isHost,
        slot: mySlot,
        g: myGen,
        born: myBorn,
        name: myName,
        meta: roomMeta,
        players: roomPlayers,
        connected: localConnected,
        hostState: hostState,
        hostMatchFinished: hostMatchFinished,
        hostFinalAcked: hostFinalAcked,
        hostLostAuthority: hostLostAuthority
      };
    }

    return {
      codec: codec,
      ensureAuth: ensureAuth,
      createRoom: createRoom,
      joinRoom: joinRoom,
      setLobbyConfig: setLobbyConfig,
      startMatch: startMatch,
      hostTick: hostTick,
      sendCommand: sendCommand,
      getInterpolatedState: getInterpolatedState,
      setCallbacks: setCallbacks,
      leaveRoom: leaveRoom,
      getSessionInfo: getSessionInfo
    };
  }

  // ================= 4. Browser Firebase v10 Compat Adapter =================
  function createBrowserAdapter(firebaseGlobal, firebaseConfig) {
    const fb = firebaseGlobal || root.firebase;
    if (!fb || typeof fb.initializeApp !== 'function') {
      throw new Error('ยังไม่ได้โหลด Firebase SDK (ตรวจสอบการเชื่อมต่ออินเทอร์เน็ต)');
    }
    if (!fb.apps || fb.apps.length === 0) {
      fb.initializeApp(firebaseConfig);
    }
    const authInst = fb.auth();
    const dbInst = fb.database();

    const auth = {
      signInAnonymous: function () {
        if (authInst.currentUser) {
          return Promise.resolve({ uid: authInst.currentUser.uid });
        }
        return authInst.signInAnonymously().then(function (cred) {
          return { uid: cred.user.uid };
        });
      }
    };

    const db = {
      get: function (path, query) {
        let ref = dbInst.ref(path);
        if (query && query.orderByKey) ref = ref.orderByKey();
        if (query && query.startAt !== undefined) ref = ref.startAt(query.startAt);
        if (query && query.endAt !== undefined) ref = ref.endAt(query.endAt);
        return ref.once('value').then(function (snap) { return snap.val(); });
      },
      set: function (path, value) {
        return dbInst.ref(path).set(value);
      },
      update: function (basePath, map) {
        return dbInst.ref(basePath).update(map);
      },
      transaction: function (path, fn) {
        return dbInst.ref(path).transaction(fn).then(function (res) {
          return { committed: res.committed, value: res.snapshot ? res.snapshot.val() : null };
        });
      },
      pushKey: function (path) {
        return dbInst.ref(path).push().key;
      },
      on: function (path, eventType, cb, query) {
        let ref = dbInst.ref(path);
        if (query && query.orderByKey) ref = ref.orderByKey();
        if (query && query.startAt !== undefined) ref = ref.startAt(query.startAt);
        if (query && query.endAt !== undefined) ref = ref.endAt(query.endAt);
        const handler = function (snap) {
          cb(snap.val(), snap.key);
        };
        ref.on(eventType, handler);
        return function () {
          ref.off(eventType, handler);
        };
      },
      onDisconnect: function (path) {
        const od = dbInst.ref(path).onDisconnect();
        return {
          set: function (val) { return od.set(val); },
          cancel: function () { return od.cancel(); }
        };
      },
      serverTimestamp: function () {
        return fb.database.ServerValue.TIMESTAMP;
      }
    };

    const cursorStore = {
      get: function (key) {
        try { return Number((root.localStorage && root.localStorage.getItem(key)) || 0); } catch (_) { return 0; }
      },
      set: function (key, val) {
        try { if (root.localStorage) root.localStorage.setItem(key, String(val)); } catch (_) {}
      }
    };

    return { auth: auth, db: db, cursorStore: cursorStore };
  }

  // สร้างและแคช Net singleton บนเบราว์เซอร์เมื่อมี Firebase config
  let browserNetSingleton = null;
  function getBrowserNet() {
    if (browserNetSingleton) return browserNetSingleton;
    const fbCfgApi = root.SchoolClashFirebaseConfig;
    if (!fbCfgApi || !fbCfgApi.isConfigured()) {
      return null;
    }
    const adapter = createBrowserAdapter(root.firebase, fbCfgApi.FIREBASE_CONFIG);
    browserNetSingleton = createNet({
      db: adapter.db,
      auth: adapter.auth,
      cursorStore: adapter.cursorStore,
      logic: root.SchoolClashLogic,
      bot: root.SchoolClashBot,
      maps: root.SchoolClashMaps,
      config: root.SchoolClashConfig
    });
    return browserNetSingleton;
  }

  const api = {
    FRAME_VERSION: FRAME_VERSION,
    STALE_ROOM_MS: STALE_ROOM_MS,
    padSeq: padSeq,
    sanitizeRoomCode: sanitizeRoomCode,
    createCodec: createCodec,
    sanitizeCommand: sanitizeCommand,
    createNet: createNet,
    createBrowserAdapter: createBrowserAdapter,
    getBrowserNet: getBrowserNet
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.SchoolClashNet = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
