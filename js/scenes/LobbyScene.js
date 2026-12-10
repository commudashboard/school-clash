// ฉากห้องรอออนไลน์ (LobbyScene) — สร้างห้องรหัส 4 หลัก, เข้าห้องผ่านรหัสหรือลิงก์ ?room=, เลือกโรงเรียนไม่ซ้ำ และเริ่มศึก (Phase 4)
(function (root) {
  'use strict';

  const CONFIG = root.SchoolClashConfig;
  const MAPS_API = root.SchoolClashMaps;
  const NET_API = root.SchoolClashNet;
  const FB_CFG = root.SchoolClashFirebaseConfig;
  const FONT_FAMILY = 'Kanit, sans-serif';

  function playSfx(name) {
    if (root.SchoolClashSFX && typeof root.SchoolClashSFX.play === 'function') {
      root.SchoolClashSFX.play(name);
    }
  }

  class LobbyScene extends Phaser.Scene {
    constructor() {
      super({ key: 'LobbyScene' });
    }

    init(data) {
      this.playerName = (data && data.playerName) || 'หัวโจกหน้าใหม่';
      this.botLevel = (data && data.botLevel) || 'normal';
      this.autoJoinCode = (data && data.autoJoinCode) || '';
      this.selectedSlot = 0;
      this.selectedMapId = 'map01';
      this.net = null;
      this.inRoom = false;
      this.busy = false;
    }

    create() {
      const W = CONFIG.GAME_WIDTH;
      const H = CONFIG.GAME_HEIGHT;
      const cx = W / 2;

      this.add.rectangle(cx, H / 2, W, H, 0x0b1220);

      // แถบหัวด้านบน
      this.add.rectangle(cx, 38, W, 76, 0x0f172a, 0.96).setStrokeStyle(1.5, 0x334155);
      this.makeButton(90, 38, 136, 40, '← เมนูหลัก', 0x334155, function () {
        playSfx('click');
        this.cleanupLobby(true);
        this.scene.start('MenuScene', { playerName: this.playerName, botLevel: this.botLevel });
      }.bind(this));

      this.add.text(cx, 28, '🌐 ห้องเล่นออนไลน์ — ศึกโรงเรียน (Firebase Spark ฟรี)', {
        fontFamily: FONT_FAMILY, fontSize: '25px', fontStyle: '800', color: '#38bdf8'
      }).setOrigin(0.5);

      this.statusBanner = this.add.text(cx, 56, 'ผู้เล่น: ' + this.playerName, {
        fontFamily: FONT_FAMILY, fontSize: '13px', color: '#94a3b8'
      }).setOrigin(0.5);

      const configured = Boolean(FB_CFG && FB_CFG.isConfigured());
      if (!configured) {
        this.renderSetupGuide();
        return;
      }

      // เตรียมตัวจัดการเครือข่าย Firebase
      try {
        this.net = NET_API.getBrowserNet();
      } catch (err) {
        this.renderErrorPanel(err && err.message ? err.message : 'ไม่สามารถเชื่อมต่อ Firebase ได้');
        return;
      }

      this.entryGroup = this.add.container(0, 0);
      this.roomGroup = this.add.container(0, 0).setVisible(false);

      this.buildEntryUI();
      this.buildRoomUI();

      // หากเปิดผ่านลิงก์ ?room=XXXX ให้พยายามเข้าห้องอัตโนมัติ
      if (this.autoJoinCode && NET_API.sanitizeRoomCode(this.autoJoinCode)) {
        this.joinByCode(this.autoJoinCode);
      }

      this.events.once('shutdown', function () {
        this.hideCodeDock();
      }.bind(this));
      this.events.once('destroy', function () {
        this.hideCodeDock();
      }.bind(this));
    }

    // แสดงคู่มือตั้งค่า Firebase Spark ฟรี 3 นาที เมื่อยังไม่ได้กรอก js/firebase-config.js
    renderSetupGuide() {
      const cx = CONFIG.GAME_WIDTH / 2;
      this.add.rectangle(cx, 390, 920, 520, 0x0f172a, 0.98)
        .setStrokeStyle(2.5, 0xf59e0b, 1);

      this.add.text(cx, 174, '🔧 พร้อมเปิดระบบออนไลน์ฟรีใน 3 นาที (ยังไม่ได้ใส่ค่า Firebase Config)', {
        fontFamily: FONT_FAMILY, fontSize: '23px', fontStyle: '800', color: '#facc15'
      }).setOrigin(0.5);

      const steps = [
        'โค้ดระบบออนไลน์ (net.js + Lobby + Host-Authoritative 6Hz + Security Rules) พร้อมใช้งานแล้ว 100%!',
        'เหลือเพียงเชื่อมโปรเจกต์ Firebase Spark ฟรี (ไม่ต้องผูกบัตรเครดิต) ตาม 3 ขั้นตอน:',
        '',
        '1. เข้า https://console.firebase.google.com/ แล้วสร้างโปรเจกต์ใหม่ (แผน Spark ฟรี)',
        '2. เปิดเมนู Authentication → Sign-in method → เปิดใช้งาน Anonymous',
        '3. เปิดเมนู Realtime Database → Create Database → แท็บ Rules แล้วคัดลอกเนื้อหาจากไฟล์ database.rules.json ไปวาง',
        '4. ไปที่ Project Settings → Your apps → Web (</>) แล้วนำค่า config มาใส่ในไฟล์ js/firebase-config.js',
        '',
        '💡 เมื่อบันทึกไฟล์และรีเฟรชหน้าเว็บ ปุ่มสร้างห้องรหัส 4 หลักและแชร์ลิงก์ ?room= จะเปิดใช้งานทันที!'
      ].join('\n');

      this.add.text(cx - 415, 224, steps, {
        fontFamily: FONT_FAMILY,
        fontSize: '15px',
        color: '#e2e8f0',
        lineSpacing: 8,
        wordWrap: { width: 830 }
      });

      if (this.autoJoinCode) {
        this.add.text(cx, 534, 'ตรวจพบรหัสห้องจากลิงก์: ?room=' + this.autoJoinCode + ' (จะเข้าห้องอัตโนมัติเมื่อใส่ Firebase Config แล้ว)', {
          fontFamily: FONT_FAMILY, fontSize: '14px', fontStyle: '700', color: '#38bdf8'
        }).setOrigin(0.5);
      }

      this.makeButton(cx - 145, 594, 250, 52, '⚔️ เล่นออฟไลน์ก่อนเลย', 0x16a34a, function () {
        playSfx('click');
        this.scene.start('SelectScene', { playerName: this.playerName, botLevel: this.botLevel });
      }.bind(this));

      this.makeButton(cx + 145, 594, 250, 52, '🏠 กลับเมนูหลัก', 0x475569, function () {
        playSfx('click');
        this.scene.start('MenuScene', { playerName: this.playerName, botLevel: this.botLevel });
      }.bind(this));
    }

    renderErrorPanel(msg) {
      const cx = CONFIG.GAME_WIDTH / 2;
      this.add.rectangle(cx, 380, 720, 260, 0x0f172a, 0.98).setStrokeStyle(2.5, 0xef4444);
      this.add.text(cx, 332, '⚠️ ' + msg, {
        fontFamily: FONT_FAMILY, fontSize: '20px', fontStyle: '700', color: '#fca5a5',
        align: 'center', wordWrap: { width: 650 }
      }).setOrigin(0.5);
      this.makeButton(cx, 434, 220, 48, '🏠 กลับเมนูหลัก', 0x475569, function () {
        playSfx('click');
        this.scene.start('MenuScene', { playerName: this.playerName, botLevel: this.botLevel });
      }.bind(this));
    }

    buildEntryUI() {
      const cx = CONFIG.GAME_WIDTH / 2;

      const panel = this.add.rectangle(cx, 396, 1080, 540, 0x0f172a, 0.96)
        .setStrokeStyle(2, 0x334155);
      const title = this.add.text(cx, 162, 'เลือกโรงเรียนที่ต้องการจอง แล้วสร้างห้องใหม่หรือใส่รหัส 4 หลักเพื่อเข้าห้องเพื่อน', {
        fontFamily: FONT_FAMILY, fontSize: '18px', fontStyle: '700', color: '#fef08a'
      }).setOrigin(0.5);
      this.entryGroup.add([panel, title]);

      // เลือกโรงเรียนเริ่มต้น 4 การ์ด
      this.entrySchoolBtns = [];
      for (let slot = 0; slot < 4; slot++) {
        const sid = CONFIG.SCHOOL_ORDER[slot];
        const cfg = CONFIG.SCHOOLS[sid];
        const bx = cx - 375 + slot * 250;
        const by = 286;
        const card = this.add.container(bx, by);
        const bg = this.add.rectangle(0, 0, 226, 176, 0x1e293b, 0.96)
          .setStrokeStyle(2.5, cfg.colorHex, 0.8)
          .setInteractive({ useHandCursor: true });
        const port = this.add.image(0, -32, 'portrait_' + sid);
        port.setDisplaySize(86, 86);
        const nameT = this.add.text(0, 30, cfg.emoji + ' ' + cfg.name, {
          fontFamily: FONT_FAMILY, fontSize: '16px', fontStyle: '800', color: '#f8fafc'
        }).setOrigin(0.5);
        const leadT = this.add.text(0, 54, cfg.leaderName + ' · ' + cfg.skill.name, {
          fontFamily: FONT_FAMILY, fontSize: '12px', color: '#94a3b8'
        }).setOrigin(0.5);

        bg.on('pointerdown', function (pointer) {
          if (pointer.rightButtonDown()) return;
          playSfx('click');
          this.selectedSlot = slot;
          this.refreshEntrySelectors();
        }.bind(this));

        card.add([bg, port, nameT, leadT]);
        this.entryGroup.add(card);
        this.entrySchoolBtns.push({ slot: slot, bg: bg, colorHex: cfg.colorHex });
      }

      // เลือกแผนที่ (สำหรับสร้างห้อง)
      const mapLabel = this.add.text(cx - 460, 412, '🗺️ แผนที่สำหรับห้องใหม่:', {
        fontFamily: FONT_FAMILY, fontSize: '15px', fontStyle: '700', color: '#cbd5e1'
      }).setOrigin(0, 0.5);
      this.entryGroup.add(mapLabel);

      this.entryMapBtns = [];
      const mapIds = Object.keys(MAPS_API.MAPS);
      for (let i = 0; i < mapIds.length; i++) {
        const mid = mapIds[i];
        const m = MAPS_API.MAPS[mid];
        const btn = this.makeButton(cx - 110 + i * 280, 412, 260, 42, (i + 1) + '. ' + m.name, 0x1e293b, function () {
          playSfx('click');
          this.selectedMapId = mid;
          this.refreshEntrySelectors();
        }.bind(this));
        this.entryGroup.add(btn.container);
        this.entryMapBtns.push({ id: mid, bg: btn.bg });
      }
      this.refreshEntrySelectors();

      // ปุ่มสร้างห้อง & เข้าห้อง
      const createBtn = this.makeButton(cx - 210, 524, 360, 68, '🏠 สร้างห้องใหม่ (รับรหัส 4 หลัก)', 0x16a34a, function () {
        playSfx('click');
        this.createNewRoom();
      }.bind(this), '19px');

      const joinBtn = this.makeButton(cx + 210, 524, 360, 68, '🔑 เข้าห้องด้วยรหัส 4 หลัก', 0x2563eb, function () {
        playSfx('click');
        this.openCodeDock();
      }.bind(this), '19px');

      this.entryFeedback = this.add.text(cx, 608, '', {
        fontFamily: FONT_FAMILY, fontSize: '15px', fontStyle: '600', color: '#fca5a5'
      }).setOrigin(0.5);

      this.entryGroup.add([createBtn.container, joinBtn.container, this.entryFeedback]);
    }

    refreshEntrySelectors() {
      for (let i = 0; i < this.entrySchoolBtns.length; i++) {
        const b = this.entrySchoolBtns[i];
        const active = b.slot === this.selectedSlot;
        b.bg.setFillStyle(active ? 0x26354d : 0x1e293b, 0.98);
        b.bg.setStrokeStyle(active ? 4 : 2, active ? 0xfacc15 : b.colorHex, 1);
      }
      for (let i = 0; i < this.entryMapBtns.length; i++) {
        const b = this.entryMapBtns[i];
        const active = b.id === this.selectedMapId;
        b.bg.setFillStyle(active ? 0x0f766e : 0x1e293b, 1);
        b.bg.setStrokeStyle(2, active ? 0xfacc15 : 0x475569, 1);
      }
    }

    buildRoomUI() {
      const cx = CONFIG.GAME_WIDTH / 2;

      const panel = this.add.rectangle(cx, 396, 1080, 540, 0x0f172a, 0.96)
        .setStrokeStyle(2.5, 0x38bdf8);

      this.roomCodeTxt = this.add.text(cx - 480, 162, 'รหัสห้อง: ----', {
        fontFamily: FONT_FAMILY, fontSize: '32px', fontStyle: '800', color: '#facc15'
      }).setOrigin(0, 0.5);

      const copyBtn = this.makeButton(cx + 120, 162, 240, 44, '📋 คัดลอกลิงก์ชวนเพื่อน', 0x0284c7, function () {
        playSfx('click');
        this.copyInviteLink();
      }.bind(this));

      const leaveBtn = this.makeButton(cx + 390, 162, 180, 44, '🚪 ออกจากห้อง', 0x991b1b, function () {
        playSfx('click');
        this.cleanupLobby(true);
        this.roomGroup.setVisible(false);
        this.entryGroup.setVisible(true);
      }.bind(this));

      this.roomGroup.add([panel, this.roomCodeTxt, copyBtn.container, leaveBtn.container]);

      // แสดงที่นั่ง 4 โรงเรียน
      this.seatViews = [];
      for (let slot = 0; slot < 4; slot++) {
        const sid = CONFIG.SCHOOL_ORDER[slot];
        const cfg = CONFIG.SCHOOLS[sid];
        const sx = cx - 375 + slot * 250;
        const sy = 330;

        const card = this.add.container(sx, sy);
        const bg = this.add.rectangle(0, 0, 226, 224, 0x1e293b, 0.96)
          .setStrokeStyle(2.5, cfg.colorHex);
        const port = this.add.image(0, -52, 'portrait_' + sid);
        port.setDisplaySize(90, 90);
        const schoolT = this.add.text(0, 12, cfg.emoji + ' ' + cfg.name, {
          fontFamily: FONT_FAMILY, fontSize: '16px', fontStyle: '800', color: '#f8fafc'
        }).setOrigin(0.5);
        const occupantT = this.add.text(0, 44, '🤖 บอท (เติมอัตโนมัติ)', {
          fontFamily: FONT_FAMILY, fontSize: '14px', fontStyle: '700', color: '#94a3b8'
        }).setOrigin(0.5);
        const badgeT = this.add.text(0, 74, 'ว่าง — บอทคุมแทน', {
          fontFamily: FONT_FAMILY, fontSize: '12px', color: '#64748b'
        }).setOrigin(0.5);

        card.add([bg, port, schoolT, occupantT, badgeT]);
        this.roomGroup.add(card);
        this.seatViews.push({ slot: slot, bg: bg, occupantT: occupantT, badgeT: badgeT });
      }

      // แถบข้อมูลสนาม & ปุ่มเริ่มเกม (Host เท่านั้น)
      this.roomMetaTxt = this.add.text(cx - 480, 496, '🗺️ แผนที่: ย่านวิทยาเขตกลาง · บอท: ปกติ', {
        fontFamily: FONT_FAMILY, fontSize: '16px', fontStyle: '600', color: '#e2e8f0'
      }).setOrigin(0, 0.5);

      this.switchMapBtn = this.makeButton(cx - 320, 560, 240, 46, '🔄 สลับแผนที่ (Map 1/2)', 0x0f766e, function () {
        playSfx('click');
        const nextMap = this.selectedMapId === 'map01' ? 'map02' : 'map01';
        this.selectedMapId = nextMap;
        if (this.net) this.net.setLobbyConfig({ mapId: nextMap });
      }.bind(this));

      this.startMatchBtn = this.makeButton(cx + 280, 554, 340, 66, '▶ เริ่มศึกออนไลน์!', 0x16a34a, function () {
        playSfx('skill');
        this.hostStartMatch();
      }.bind(this), '22px');

      this.roomFeedback = this.add.text(cx, 622, '', {
        fontFamily: FONT_FAMILY, fontSize: '14px', fontStyle: '700', color: '#fef08a'
      }).setOrigin(0.5);

      this.roomGroup.add([this.roomMetaTxt, this.switchMapBtn.container, this.startMatchBtn.container, this.roomFeedback]);
    }

    bindNetCallbacks() {
      this.net.setCallbacks({
        onLobbyUpdate: function (meta, players) {
          this.refreshRoomView(meta, players);
        }.bind(this),
        onMatchStart: function (meta) {
          const info = this.net.getSessionInfo();
          this.hideCodeDock();
          this.scene.start('GameScene', {
            mode: 'online',
            net: this.net,
            isHost: info.isHost,
            humanSlot: info.slot,
            playerName: this.playerName,
            schoolId: CONFIG.SCHOOL_ORDER[info.slot],
            mapId: (meta && meta.mapId) || 'map01',
            botLevel: (meta && meta.botLevel) || this.botLevel,
            initialState: info.hostState || null
          });
        }.bind(this),
        onHostDisconnected: function (msg) {
          this.roomFeedback.setText('⚠️ ' + msg).setColor('#fca5a5');
        }.bind(this)
      });
    }

    async createNewRoom() {
      if (this.busy) return;
      this.busy = true;
      this.entryFeedback.setText('กำลังสร้างห้องและเชื่อมต่อ Firebase...').setColor('#38bdf8');
      try {
        this.bindNetCallbacks();
        const res = await this.net.createRoom({
          playerName: this.playerName,
          slot: this.selectedSlot,
          mapId: this.selectedMapId,
          botLevel: this.botLevel
        });
        this.inRoom = true;
        this.entryGroup.setVisible(false);
        this.roomGroup.setVisible(true);
        this.roomCodeTxt.setText('รหัสห้อง: ' + res.code);
        this.refreshRoomView(res.meta, this.net.getSessionInfo().players);
        this.roomFeedback.setText('ส่งรหัส ' + res.code + ' หรือลิงก์ให้เพื่อนเข้าห้องได้เลย!').setColor('#4ade80');
      } catch (err) {
        this.entryFeedback.setText('⚠️ ' + (err && err.message ? err.message : 'สร้างห้องไม่สำเร็จ')).setColor('#fca5a5');
      } finally {
        this.busy = false;
      }
    }

    async joinByCode(code) {
      if (this.busy) return;
      const clean = NET_API.sanitizeRoomCode(code);
      if (!clean) {
        this.entryFeedback.setText('⚠️ กรุณากรอกรหัสห้องเป็นตัวเลข 4 หลัก (เช่น 0429)').setColor('#fca5a5');
        return;
      }
      this.busy = true;
      this.hideCodeDock();
      this.entryFeedback.setText('กำลังเข้าห้อง ' + clean + '...').setColor('#38bdf8');
      try {
        this.bindNetCallbacks();
        const res = await this.net.joinRoom({
          code: clean,
          playerName: this.playerName,
          slot: this.selectedSlot
        });
        if (res.finished && res.finalState) {
          const mapObj = MAPS_API.MAPS[(res.meta && res.meta.mapId) || res.finalState.mapId] || MAPS_API.MAPS.map01;
          const rankings = root.SchoolClashLogic.getRankings(res.finalState, mapObj);
          this.scene.start('ResultScene', {
            mode: 'online',
            rankings: rankings,
            winnerSlot: res.finalState.winnerSlot,
            humanSlot: res.slot,
            playerName: this.playerName,
            schoolId: CONFIG.SCHOOL_ORDER[res.slot],
            botLevel: (res.meta && res.meta.botLevel) || 'normal',
            mapId: mapObj.id,
            mapName: mapObj.name,
            elapsedSec: res.finalState.elapsed || 0
          });
          return;
        }
        this.inRoom = true;
        this.entryGroup.setVisible(false);
        this.roomGroup.setVisible(true);
        this.roomCodeTxt.setText('รหัสห้อง: ' + res.code);
        this.refreshRoomView(res.meta, this.net.getSessionInfo().players);
        if (res.meta && res.meta.phase === 'playing') {
          this.scene.start('GameScene', {
            mode: 'online',
            net: this.net,
            isHost: res.isHost,
            humanSlot: res.slot,
            playerName: this.playerName,
            schoolId: CONFIG.SCHOOL_ORDER[res.slot],
            mapId: res.meta.mapId || 'map01',
            botLevel: res.meta.botLevel || 'normal'
          });
        } else {
          this.roomFeedback.setText(res.reconnected ? 'กลับเข้าห้องเดิมสำเร็จ! รอเจ้าของห้องเริ่มเกม' : 'เข้าห้องสำเร็จ! รอเจ้าของห้องกดเริ่มศึก').setColor('#4ade80');
        }
      } catch (err) {
        this.entryFeedback.setText('⚠️ ' + (err && err.message ? err.message : 'เข้าห้องไม่สำเร็จ')).setColor('#fca5a5');
      } finally {
        this.busy = false;
      }
    }

    async hostStartMatch() {
      if (!this.net || this.busy) return;
      this.busy = true;
      try {
        await this.net.startMatch();
      } catch (err) {
        this.roomFeedback.setText('⚠️ ' + (err && err.message ? err.message : 'เริ่มเกมไม่สำเร็จ')).setColor('#fca5a5');
      } finally {
        this.busy = false;
      }
    }

    refreshRoomView(meta, players) {
      if (!this.net || !meta) return;
      const info = this.net.getSessionInfo();
      const mapObj = MAPS_API.MAPS[meta.mapId] || MAPS_API.MAPS.map01;
      this.selectedMapId = mapObj.id;
      const diffName = meta.botLevel === 'easy' ? 'ง่าย' : meta.botLevel === 'hard' ? 'โหด' : 'ปกติ';
      this.roomMetaTxt.setText('🗺️ แผนที่: ' + mapObj.name + '  ·  🤖 บอทเติมช่องว่าง: ' + diffName);

      this.switchMapBtn.container.setVisible(info.isHost);
      this.startMatchBtn.container.setVisible(info.isHost);
      if (!info.isHost) {
        this.roomFeedback.setText('⏳ รอเจ้าของห้องกดเริ่มศึก...').setColor('#38bdf8');
      }

      const bySlot = [null, null, null, null];
      const pMap = players || {};
      const uids = Object.keys(pMap);
      for (let i = 0; i < uids.length; i++) {
        const u = uids[i];
        const rec = pMap[u];
        if (rec && typeof rec.slot === 'number' && rec.slot >= 0 && rec.slot <= 3) {
          bySlot[rec.slot] = Object.assign({ uid: u }, rec);
        }
      }

      for (let slot = 0; slot < 4; slot++) {
        const sv = this.seatViews[slot];
        const rec = bySlot[slot];
        if (rec) {
          const isMe = rec.uid === info.uid;
          const isRoomHost = rec.uid === meta.hostUid;
          sv.occupantT.setText((isRoomHost ? '👑 ' : '👤 ') + (rec.name || 'ผู้เล่น') + (isMe ? ' (คุณ)' : ''))
            .setColor('#f8fafc');
          sv.badgeT.setText(rec.online ? '🟢 ออนไลน์พร้อมลุย' : '🔴 หลุดการเชื่อมต่อ (บอทคุมแทน)')
            .setColor(rec.online ? '#4ade80' : '#fca5a5');
          sv.bg.setStrokeStyle(isMe ? 4 : 2.5, isMe ? 0xfacc15 : CONFIG.SCHOOLS[CONFIG.SCHOOL_ORDER[slot]].colorHex);
        } else {
          sv.occupantT.setText('🤖 บอท (เติมอัตโนมัติ)').setColor('#94a3b8');
          sv.badgeT.setText('ช่องว่าง — รอเพื่อนเข้าห้อง').setColor('#64748b');
        }
      }
    }

    copyInviteLink() {
      if (!this.net) return;
      const code = this.net.getSessionInfo().code;
      if (!code) return;
      const base = root.location ? (root.location.origin + root.location.pathname) : '';
      const link = base + '?room=' + code;
      if (root.navigator && root.navigator.clipboard && root.navigator.clipboard.writeText) {
        root.navigator.clipboard.writeText(link).then(function () {
          this.roomFeedback.setText('✅ คัดลอกลิงก์แล้ว: ' + link).setColor('#4ade80');
        }.bind(this)).catch(function () {
          this.roomFeedback.setText('ลิงก์ห้อง: ' + link).setColor('#fef08a');
        }.bind(this));
      } else {
        this.roomFeedback.setText('ลิงก์ห้อง: ' + link).setColor('#fef08a');
      }
    }

    openCodeDock() {
      const dock = root.document && root.document.getElementById('sc-code-dock');
      const input = root.document && root.document.getElementById('sc-code-input');
      const okBtn = root.document && root.document.getElementById('sc-code-ok');
      if (!dock || !input) return;

      input.value = '';
      dock.classList.add('visible');
      input.focus();

      const submit = function () {
        this.joinByCode(input.value);
      }.bind(this);

      input.onkeydown = function (ev) {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          submit();
        } else if (ev.key === 'Escape') {
          dock.classList.remove('visible');
        }
      };
      if (okBtn) okBtn.onclick = submit;
    }

    hideCodeDock() {
      const dock = root.document && root.document.getElementById('sc-code-dock');
      if (dock) dock.classList.remove('visible');
    }

    cleanupLobby(leaveNet) {
      this.hideCodeDock();
      if (leaveNet && this.net) {
        this.net.leaveRoom();
      }
    }

    makeButton(x, y, w, h, text, fillColor, onClick, fontSize) {
      const container = this.add.container(x, y);
      const bg = this.add.rectangle(0, 0, w, h, fillColor, 0.96)
        .setStrokeStyle(2, 0x94a3b8, 0.8)
        .setInteractive({ useHandCursor: true });
      const label = this.add.text(0, 0, text, {
        fontFamily: FONT_FAMILY,
        fontSize: fontSize || '14px',
        fontStyle: '700',
        color: '#f8fafc',
        align: 'center'
      }).setOrigin(0.5);

      bg.on('pointerover', function () { bg.setStrokeStyle(2, 0xfacc15, 1); });
      bg.on('pointerout', function () { bg.setStrokeStyle(2, 0x94a3b8, 0.8); });
      bg.on('pointerdown', function (pointer) {
        if (pointer.rightButtonDown()) return;
        onClick();
      });

      container.add([bg, label]);
      return { container: container, bg: bg, label: label };
    }
  }

  root.SchoolClashLobbyScene = LobbyScene;
})(typeof window !== 'undefined' ? window : globalThis);
