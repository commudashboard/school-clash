// ฉากเล่นเกมหลักแนว Isometric RTS ของ ศึกโรงเรียน (School Clash) — Phase 1
// แยกชั้นเรนเดอร์ Phaser 3 ออกจากชั้นตรรกะล้วน (GameLogic + BotAI) อย่างเด็ดขาด
(function (root) {
  'use strict';

  const CONFIG = root.SchoolClashConfig;
  const MAPS_API = root.SchoolClashMaps;
  const LOGIC = root.SchoolClashLogic;
  const BOT = root.SchoolClashBot;

  const FONT_FAMILY = 'Kanit, sans-serif';
  const TOP_HUD_H = 48;
  const BOTTOM_HUD_Y = 576;

  // แปลงรหัสสี Hex string (#E74C3C) เป็นตัวเลข 0xE74C3C
  function parseColorHex(hexStr, fallback) {
    if (typeof hexStr === 'string' && hexStr.startsWith('#')) {
      return parseInt(hexStr.slice(1), 16);
    }
    return fallback || 0xffffff;
  }

  // ข้อความแจ้งเตือนภาษาไทยเมื่อซื้อไอเทมไม่สำเร็จ (Review Focus 1 & 4)
  function getShopDeniedMessage(reason, itemId) {
    const item = CONFIG.SHOP_ITEMS[itemId];
    const itemName = item ? item.name : 'ไอเทม';
    if (reason === 'insufficientCash') return 'เงินไม่พอซื้อ ' + itemName + '!';
    if (reason === 'popCapFull') return 'จำนวนคนเต็ม Pop Cap แล้ว! ยึดโซนเพิ่มเพื่อขยายโควตา';
    if (reason === 'fullHp') return 'ตัวละครที่เลือกเลือดเต็มอยู่แล้ว ไม่หักเงิน';
    if (reason === 'alreadyEquipped') return 'ตัวละครมี ' + itemName + ' หรือของดีกว่าอยู่แล้ว';
    if (reason === 'noSelection') return 'กรุณาเลือกตัวละครก่อนซื้อ ' + itemName;
    return 'ไม่สามารถซื้อ ' + itemName + ' ได้';
  }

  class GameScene extends Phaser.Scene {
    constructor() {
      super({ key: 'GameScene' });
      this.mode = 'offline';
      this.isOnline = false;
      this.isHost = true;
      this.net = null;
      this.humanSlot = 0;
      this.selectedSchool = 'lightning';
      this.playerName = 'หัวโจกหน้าใหม่';
      this.botLevel = 'normal';
      this.mapId = 'map01';
      this.mapData = MAPS_API.MAPS.map01;
      this.matchSeed = 20261210;
      this.initialOnlineState = null;
    }

    init(data) {
      const d = data || {};
      this.mode = d.mode === 'online' ? 'online' : 'offline';
      this.isOnline = this.mode === 'online' && Boolean(d.net);
      this.net = this.isOnline ? d.net : null;
      this.isHost = this.isOnline ? Boolean(d.isHost) : true;
      this.playerName = d.playerName || 'หัวโจกหน้าใหม่';
      this.botLevel = d.botLevel || 'normal';
      const chosenSchool = d.schoolId || 'lightning';
      const idx = CONFIG.SCHOOL_ORDER.indexOf(chosenSchool);
      this.humanSlot = typeof d.humanSlot === 'number' ? d.humanSlot : (idx !== -1 ? idx : 0);
      this.selectedSchool = CONFIG.SCHOOL_ORDER[this.humanSlot] || 'lightning';
      this.mapId = (d.mapId && MAPS_API.MAPS[d.mapId]) ? d.mapId : 'map01';
      this.mapData = MAPS_API.MAPS[this.mapId];
      this.initialOnlineState = d.initialState || null;
      if (typeof d.seed === 'number') {
        this.matchSeed = d.seed;
      }
    }

    // โหลดภาพ PNG ทั้งหมดจาก assets/ (ข้ามไฟล์ที่ BootScene โหลดไว้แล้วเพื่อไม่ให้ซ้ำซ้อน)
    preload() {
      // อาคารและโซน 9 ไฟล์
      const buildings = [
        'school_red', 'school_blue', 'school_green', 'school_yellow',
        'infirmary', 'cafeteria', 'shop_zone', 'football_field', 'tree'
      ];
      for (let i = 0; i < buildings.length; i++) {
        if (!this.textures.exists(buildings[i])) {
          this.load.image(buildings[i], './assets/buildings/' + buildings[i] + '.png');
        }
      }

      // ตัวละครนักเรียน 4 สี + หัวโจก 4 ตัว + อาวุธ 4 ชิ้น (12 ไฟล์ภาพเดี่ยวสำหรับไอคอน/อาวุธ)
      const sprites = [
        'student_red', 'student_blue', 'student_green', 'student_yellow',
        'leader_red', 'leader_blue', 'leader_green', 'leader_yellow',
        'weapon_wood', 'weapon_baton', 'weapon_broom', 'weapon_baseballBat'
      ];
      for (let i = 0; i < sprites.length; i++) {
        if (!this.textures.exists(sprites[i])) {
          this.load.image(sprites[i], './assets/sprites/' + sprites[i] + '.png');
        }
      }

      // โหลด Sprite Sheet 8 เฟรม (Idle 2 + Walk 4 + Attack 2) ของตัวละครทั้ง 8 ตัว
      const studentSheets = ['student_red', 'student_blue', 'student_green', 'student_yellow'];
      for (let i = 0; i < studentSheets.length; i++) {
        const key = studentSheets[i] + '_sheet';
        if (!this.textures.exists(key)) {
          this.load.spritesheet(
            key,
            './assets/sprites/' + key + '.png',
            { frameWidth: 96, frameHeight: 116 }
          );
        }
      }
      const leaderSheets = ['leader_red', 'leader_blue', 'leader_green', 'leader_yellow'];
      for (let i = 0; i < leaderSheets.length; i++) {
        const key = leaderSheets[i] + '_sheet';
        if (!this.textures.exists(key)) {
          this.load.spritesheet(
            key,
            './assets/sprites/' + key + '.png',
            { frameWidth: 120, frameHeight: 144 }
          );
        }
      }

      // ไอคอนร้านค้า 5 ไฟล์ (รวมเสื้อช็อปบุซับและเกราะอกเคนโด้ตามดีไซน์ Codex)
      const icons = ['icon_jacket', 'icon_workCoat', 'icon_kendoVest', 'icon_shoes', 'icon_drink'];
      for (let i = 0; i < icons.length; i++) {
        if (!this.textures.exists(icons[i])) {
          this.load.image(icons[i], './assets/icons/' + icons[i] + '.png');
        }
      }
    }

    // หาจุดศูนย์กลางกล้องเริ่มต้นหน้าประตูโรงเรียนของผู้เล่น (รองรับทั้ง 4 โรงเรียนและทั้ง map01/map02)
    getHumanBaseCameraTarget() {
      const z = this.mapData.zones.find(function (zone) {
        return zone.type === 'school' && zone.initialOwner === this.humanSlot;
      }.bind(this)) || this.mapData.zones[this.humanSlot] || this.mapData.zones[0];
      return {
        x: z.x + (typeof z.spawnOffsetX === 'number' ? z.spawnOffsetX : 0),
        y: z.y + (typeof z.spawnOffsetY === 'number' ? z.spawnOffsetY : 0)
      };
    }

    create() {
      this.input.mouse.disableContextMenu();
      const totalPtrs = (this.input.manager && this.input.manager.pointersTotal) || 0;
      if (totalPtrs < 3) {
        this.input.addPointer(3 - totalPtrs);
      }

      // สถานะฝั่งหน้าจอ (แยกจาก state ตรรกะเกมล้วน)
      this.selectedUnitIds = new Set();
      this.commandMode = 'select'; // 'select' | 'move' | 'attackMove' | 'pan'
      this.armedAttackMove = false;
      this.pendingTapOrder = null;
      this.isPaused = false;
      this.spectatorMode = false;
      this.matchEnded = false;
      this.accumulator = 0;
      this.simTime = 0;
      this.hostLastClockMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      this.hostBgTimer = null;
      this.lastLeftClickTime = 0;
      this.lastLeftClickUnitId = null;

      // สถานะการลากกรอบเลือก / ลากกล้อง / 2 นิ้วแพน-ซูมมือถือ (Phase 2) / ลาก Minimap
      this.isDraggingBox = false;
      this.dragStartScreen = { x: 0, y: 0 };
      this.dragCurScreen = { x: 0, y: 0 };
      this.isPanningCamera = false;
      this.panLastScreen = { x: 0, y: 0 };
      this.isPinching = false;
      this.pinchLastDist = 0;
      this.pinchLastMid = { x: 0, y: 0 };
      this.isRightMouseDown = false;
      this.rightDownScreen = { x: 0, y: 0 };
      this.rightDidPan = false;
      this.isDraggingMinimap = false;
      this.activeShopTab = 'weapons';

      // สร้างกลุ่มชั้นวัตถุโลกและชั้น UI แยกกล้องกันเด็ดขาด
      this.worldLayer = this.add.layer();
      this.uiLayer = this.add.layer();

      // ตั้งค่ากล้องโลก (Main Camera) และกล้อง UI อิสระ (uiCamera) ที่ไม่ซูมตามแผนที่
      this.mainCam = this.cameras.main;
      this.mainCam.setBackgroundColor('#162332');
      this.mainCam.setZoom(CONFIG.CAMERA.defaultZoom);
      this.mainCam.ignore(this.uiLayer);

      this.uiCam = this.cameras.add(0, 0, CONFIG.GAME_WIDTH, CONFIG.GAME_HEIGHT, false, 'uiCamera');
      this.uiCam.ignore(this.worldLayer);

      // ลงทะเบียนแอนิเมชันยืนหายใจ เดินก้าวขา และง้าง-พุ่งตี สำหรับตัวละครทั้ง 8 ตัว
      this.registerUnitAnimations();

      // สร้างสถานะเกมเริ่มต้น (รองรับออฟไลน์และออนไลน์)
      this.resetMatchState(this.matchSeed);

      // วาดพื้นสนาม Isometric ถนน ทางม้าลาย และลานคอนกรีต
      this.drawCampusGround();

      // สร้างวัตถุโซน อาคาร และต้นไม้ประดับ (Depth-Sorted ตาม wx + wy)
      this.zoneVisuals = new Map();
      this.unitVisuals = new Map();
      this.treeSprites = [];
      this.createZonesAndTrees();

      // สร้างชั้นเอฟเฟกต์โลก (วงยึดโซน, เครื่องหมายคลิกพื้น, คลื่นสกิล)
      this.zoneOverlayGfx = this.add.graphics();
      this.zoneOverlayGfx.setDepth(-450);
      this.worldLayer.add(this.zoneOverlayGfx);

      // สร้าง HUD แนวนอนบน uiCamera (แถบบน, แผงควบคุม, ปุ่ม/หน้าต่างร้านค้าอาวุธ-เกราะ, Minimap, หน้าสรุปผล)
      this.createHUD();
      this.createShopModal();
      this.createResultOverlay();

      // ติดตั้งคีย์บอร์ด เมาส์ และ 2 นิ้วสัมผัสสำหรับมือถือ
      this.setupInputs();

      // เชื่อมเหตุการณ์ออนไลน์เมื่อเล่นโหมดออนไลน์ (Phase 5)
      if (this.isOnline && this.net) {
        this.bindOnlineCallbacks();
        if (this.isHost) {
          // นาฬิกาเบื้องหลัง 250ms สำหรับ Host เพื่อไม่ให้เกมค้างเมื่อแท็บถูกพักหรือเฟรมเรตตก
          this.hostBgTimer = root.setInterval(function () {
            if (!this.isOnline || !this.isHost || !this.net || this.matchEnded) return;
            this.stepHostFromMonotonicClock();
          }.bind(this), 250);
        }
      }

      this.events.once('shutdown', function () {
        if (this.hostBgTimer) {
          root.clearInterval(this.hostBgTimer);
          this.hostBgTimer = null;
        }
      }.bind(this));
      this.events.once('destroy', function () {
        if (this.hostBgTimer) {
          root.clearInterval(this.hostBgTimer);
          this.hostBgTimer = null;
        }
      }.bind(this));

      // ซิงก์ตัวละครเริ่มต้นและโฟกัสกล้องไปที่โรงเรียนผู้เล่น
      this.syncVisuals(0);
      const baseCam = this.getHumanBaseCameraTarget();
      this.centerCameraOnWorld(baseCam.x, baseCam.y);
      this.selectLeader(false);

      // เปิดตัวช่วยตรวจสอบให้เบราว์เซอร์และสคริปต์ QA เข้าถึงได้สะดวก
      root.__schoolClashScene = this;
    }

    // เดินตรรกะฝั่ง Host ด้วยนาฬิกา monotonic แยกจาก deltaMs ของการวาดเฟรม
    stepHostFromMonotonicClock() {
      const nowMs = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
      const elapsedSec = Math.min(0.5, Math.max(0, (nowMs - this.hostLastClockMs) / 1000));
      if (elapsedSec <= 0) return;
      this.hostLastClockMs = nowMs;
      const nextSt = this.net.hostTick(elapsedSec);
      if (nextSt) this.state = nextSt;
      if (!this.state.players[this.humanSlot].alive && !this.spectatorMode) {
        this.spectatorMode = true;
        this.showToast('💥 ฐานของคุณแตกแล้ว — เข้าสู่โหมดผู้ชม (ระบบยังซิงก์ให้เพื่อนต่อจนจบ)');
      }
    }

    // ผูก Callback เครือข่ายออนไลน์ (รอ ACK เฟรมจบและ event ครบก่อนเปลี่ยนฉาก ResultScene)
    bindOnlineCallbacks() {
      this.net.setCallbacks({
        onEvents: function (evs) {
          this.handleLogicEvents(evs);
        }.bind(this),
        onState: function (latestState) {
          if (!this.isHost && latestState) {
            this.state = latestState;
          }
        }.bind(this),
        onMatchFinished: function (winnerSlot, finalState) {
          if (finalState) this.state = finalState;
          if (!this.matchEnded) {
            this.matchEnded = true;
            this.openResultScene(winnerSlot);
          }
        }.bind(this),
        onHostDisconnected: function (msg) {
          if (this.matchEnded) return;
          this.matchEnded = true;
          this.showToast('⚠️ ' + (msg || 'เจ้าของห้องออกจากเกม'));
          this.time.delayedCall(1800, function () {
            if (this.net) this.net.leaveRoom();
            this.scene.start('MenuScene', { playerName: this.playerName, botLevel: this.botLevel });
          }.bind(this));
        }.bind(this),
        onConnectionChanged: function (connected) {
          if (!connected && !this.matchEnded) {
            this.showToast('⚠️ การเชื่อมต่อขัดข้อง — กำลังเชื่อมต่อใหม่...');
          }
        }.bind(this)
      });
    }

    // รีเซ็ตสถานะเกมเริ่มต้นใหม่ (ใช้ทั้งตอนเริ่มเกมและปุ่มเล่นอีกครั้ง)
    resetMatchState(seed) {
      this.matchSeed = typeof seed === 'number' ? seed : ((this.matchSeed + 137) >>> 0);
      if (this.isOnline && this.net) {
        const info = this.net.getSessionInfo();
        this.state = this.initialOnlineState || info.hostState || LOGIC.createInitialState({
          mapData: this.mapData,
          config: CONFIG,
          seed: this.matchSeed
        });
      } else {
        const players = CONFIG.SCHOOL_ORDER.map(function (schoolId, slot) {
          const schoolCfg = CONFIG.SCHOOLS[schoolId];
          const isHuman = slot === this.humanSlot;
          return {
            slot: slot,
            name: isHuman ? this.playerName : ('บอท ' + schoolCfg.shortName),
            school: schoolId,
            isBot: !isHuman,
            botLevel: this.botLevel
          };
        }.bind(this));
        this.state = LOGIC.createInitialState({
          mapData: this.mapData,
          config: CONFIG,
          seed: this.matchSeed,
          players: players
        });
      }
      this.selectedUnitIds.clear();
      this.commandMode = 'select';
      this.armedAttackMove = false;
      this.isPaused = false;
      this.spectatorMode = false;
      this.matchEnded = false;
      this.accumulator = 0;

      // ลบ visual ยูนิตเก่าหากเป็นการกดเล่นอีกครั้ง
      if (this.unitVisuals) {
        this.unitVisuals.forEach(function (vis) {
          vis.container.destroy();
        });
        this.unitVisuals.clear();
      }
      if (this.resultContainer) {
        this.resultContainer.setVisible(false);
      }
      if (this.shopModalContainer) {
        this.shopModalContainer.setVisible(false);
      }
    }

    // แปลงพิกัดหน้าจอ (0..1280, 0..720) -> พิกัดโลก 2D (0..1600, 0..1600) ชดเชย scroll และ zoom แม่นยำ (Review Focus 5)
    screenToWorld(sx, sy) {
      const isoPt = this.mainCam.getWorldPoint(sx, sy);
      return MAPS_API.isoToWorld(isoPt.x, isoPt.y, CONFIG);
    }

    // แปลงพิกัดโลก 2D -> พิกัด Isometric ของกล้องหลัก
    worldToIso(wx, wy) {
      return MAPS_API.worldToIso(wx, wy, CONFIG);
    }

    // ย้ายกล้องหลักไปกึ่งกลางพิกัดโลก (wx, wy) พร้อมจำกัดขอบไม่ให้หลุดนอกแผนที่
    centerCameraOnWorld(wx, wy) {
      const clampedX = Phaser.Math.Clamp(wx, 120, CONFIG.WORLD_SIZE - 120);
      const clampedY = Phaser.Math.Clamp(wy, 120, CONFIG.WORLD_SIZE - 120);
      const iso = this.worldToIso(clampedX, clampedY);
      this.mainCam.centerOn(iso.x, iso.y);
      this.clampCameraScroll();
    }

    // จำกัดตำแหน่งกล้องไม่ให้เลื่อนเลยขอบแผนที่ Isometric (คำนวณจาก scrollX/scrollY จริง ไม่ใช้ midPoint ที่ค้างจากเฟรมก่อน)
    clampCameraScroll() {
      const pad = 260;
      const minX = -CONFIG.WORLD_SIZE * CONFIG.ISO_SCALE_X - pad;
      const maxX = CONFIG.WORLD_SIZE * CONFIG.ISO_SCALE_X + pad;
      const minY = -pad;
      const maxY = CONFIG.WORLD_SIZE * 2 * CONFIG.ISO_SCALE_Y + pad;
      const halfW = this.mainCam.width * 0.5;
      const halfH = this.mainCam.height * 0.5;
      const curCenterX = this.mainCam.scrollX + halfW;
      const curCenterY = this.mainCam.scrollY + halfH;
      const clampedX = Phaser.Math.Clamp(curCenterX, minX, maxX);
      const clampedY = Phaser.Math.Clamp(curCenterY, minY, maxY);
      this.mainCam.scrollX = clampedX - halfW;
      this.mainCam.scrollY = clampedY - halfH;
    }

    // ปรับซูมกล้องในช่วง 0.65x - 1.4x (Review Focus 5)
    setCameraZoom(targetZoom) {
      const z = Phaser.Math.Clamp(targetZoom, CONFIG.CAMERA.minZoom, CONFIG.CAMERA.maxZoom);
      this.mainCam.setZoom(Number(z.toFixed(3)));
      this.clampCameraScroll();
      if (this.zoomText) {
        this.zoomText.setText(Math.round(this.mainCam.zoom * 100) + '%');
      }
    }

    // วาดพื้นสนามหญ้าวิทยาเขต ถนนลาดยาง ทางม้าลาย และลานคอนกรีตแบบ Isometric Vector
    drawCampusGround() {
      const gfx = this.add.graphics();
      gfx.setDepth(-1000);
      this.worldLayer.add(gfx);

      const S = CONFIG.WORLD_SIZE;
      const top = this.worldToIso(0, 0);
      const right = this.worldToIso(S, 0);
      const bottom = this.worldToIso(S, S);
      const left = this.worldToIso(0, S);

      // ขอบฐานดิน 3 มิติใต้แผนที่เพื่อให้ดูเป็นเกาะวิทยาเขตลอยคมชัด
      gfx.fillStyle(0x1e293b, 1);
      gfx.beginPath();
      gfx.moveTo(left.x, left.y);
      gfx.lineTo(bottom.x, bottom.y);
      gfx.lineTo(bottom.x, bottom.y + 38);
      gfx.lineTo(left.x, left.y + 38);
      gfx.closePath();
      gfx.fillPath();

      gfx.fillStyle(0x0f172a, 1);
      gfx.beginPath();
      gfx.moveTo(bottom.x, bottom.y);
      gfx.lineTo(right.x, right.y);
      gfx.lineTo(right.x, right.y + 38);
      gfx.lineTo(bottom.x, bottom.y + 38);
      gfx.closePath();
      gfx.fillPath();

      // พื้นหญ้าหลัก
      gfx.fillStyle(0x4b8f4c, 1);
      gfx.beginPath();
      gfx.moveTo(top.x, top.y);
      gfx.lineTo(right.x, right.y);
      gfx.lineTo(bottom.x, bottom.y);
      gfx.lineTo(left.x, left.y);
      gfx.closePath();
      gfx.fillPath();

      // แถบลายหญ้าตัดสลับอ่อน-เข้มแบบ Isometric
      for (let strip = 0; strip < 16; strip += 2) {
        const x0 = strip * 100;
        const x1 = x0 + 100;
        const p1 = this.worldToIso(x0, 0);
        const p2 = this.worldToIso(x1, 0);
        const p3 = this.worldToIso(x1, S);
        const p4 = this.worldToIso(x0, S);
        gfx.fillStyle(0x569c56, 0.5);
        gfx.beginPath();
        gfx.moveTo(p1.x, p1.y);
        gfx.lineTo(p2.x, p2.y);
        gfx.lineTo(p3.x, p3.y);
        gfx.lineTo(p4.x, p4.y);
        gfx.closePath();
        gfx.fillPath();
      }

      // ขอบรั้ววิทยาเขต
      gfx.lineStyle(5, 0x2c5e34, 0.9);
      gfx.beginPath();
      gfx.moveTo(top.x, top.y);
      gfx.lineTo(right.x, right.y);
      gfx.lineTo(bottom.x, bottom.y);
      gfx.lineTo(left.x, left.y);
      gfx.closePath();
      gfx.strokePath();

      // วาดถนนลาดยางเชื่อมทั้ง 9 โซนพร้อมขอบฟุตบาทและเส้นประกลางถนน
      const roads = this.mapData.roads;
      for (let i = 0; i < roads.length; i++) {
        const r = roads[i];
        const dx = r.to.x - r.from.x;
        const dy = r.to.y - r.from.y;
        const len = Math.hypot(dx, dy);
        if (len < 1) continue;
        const nx = -dy / len;
        const ny = dx / len;
        const halfW = (r.width || 54) * 0.5;
        const swW = halfW + 9;

        // ขอบฟุตบาทคอนกรีต
        this.fillWorldQuad(
          gfx,
          r.from.x + nx * swW, r.from.y + ny * swW,
          r.to.x + nx * swW, r.to.y + ny * swW,
          r.to.x - nx * swW, r.to.y - ny * swW,
          r.from.x - nx * swW, r.from.y - ny * swW,
          0xcbd5e1, 0.92
        );
        // ผิวถนนลาดยาง
        this.fillWorldQuad(
          gfx,
          r.from.x + nx * halfW, r.from.y + ny * halfW,
          r.to.x + nx * halfW, r.to.y + ny * halfW,
          r.to.x - nx * halfW, r.to.y - ny * halfW,
          r.from.x - nx * halfW, r.from.y - ny * halfW,
          0x475569, 1
        );

        // เส้นประสีเหลืองอ่อนกลางถนน
        const dashCount = Math.floor(len / 55);
        for (let d = 1; d < dashCount; d++) {
          const t0 = (d - 0.25) / dashCount;
          const t1 = (d + 0.25) / dashCount;
          const a = this.worldToIso(r.from.x + dx * t0, r.from.y + dy * t0);
          const b = this.worldToIso(r.from.x + dx * t1, r.from.y + dy * t1);
          gfx.lineStyle(2.5, 0xfef08a, 0.72);
          gfx.beginPath();
          gfx.moveTo(a.x, a.y);
          gfx.lineTo(b.x, b.y);
          gfx.strokePath();
        }

        // ทางม้าลายใกล้ปลายถนนแต่ละฝั่ง
        for (const endT of [0.22, 0.78]) {
          const cx = r.from.x + dx * endT;
          const cy = r.from.y + dy * endT;
          for (let s = -2; s <= 2; s++) {
            const off = s * 8;
            const pA = this.worldToIso(cx + nx * off - (dx / len) * 11, cy + ny * off - (dy / len) * 11);
            const pB = this.worldToIso(cx + nx * off + (dx / len) * 11, cy + ny * off + (dy / len) * 11);
            gfx.lineStyle(3, 0xf8fafc, 0.65);
            gfx.beginPath();
            gfx.moveTo(pA.x, pA.y);
            gfx.lineTo(pB.x, pB.y);
            gfx.strokePath();
          }
        }
      }

      // วาดลานคอนกรีตรอบอาคารทั้ง 8 แห่ง (ยกเว้นสนามฟุตบอลกลางที่เป็นหญ้าจริง)
      for (let i = 0; i < this.mapData.zones.length; i++) {
        const z = this.mapData.zones[i];
        if (z.type === 'center') continue;
        const plazaR = z.type === 'school' ? 116 : 96;
        const iso = this.worldToIso(z.x, z.y);
        gfx.fillStyle(0xdbe4ee, 0.92);
        gfx.fillEllipse(iso.x, iso.y, plazaR * 2 * CONFIG.ISO_SCALE_X, plazaR * 2 * CONFIG.ISO_SCALE_Y);
        gfx.lineStyle(2.5, 0x94a3b8, 0.9);
        gfx.strokeEllipse(iso.x, iso.y, plazaR * 2 * CONFIG.ISO_SCALE_X, plazaR * 2 * CONFIG.ISO_SCALE_Y);
      }
    }

    fillWorldQuad(gfx, x1, y1, x2, y2, x3, y3, x4, y4, color, alpha) {
      const p1 = this.worldToIso(x1, y1);
      const p2 = this.worldToIso(x2, y2);
      const p3 = this.worldToIso(x3, y3);
      const p4 = this.worldToIso(x4, y4);
      gfx.fillStyle(color, alpha);
      gfx.beginPath();
      gfx.moveTo(p1.x, p1.y);
      gfx.lineTo(p2.x, p2.y);
      gfx.lineTo(p3.x, p3.y);
      gfx.lineTo(p4.x, p4.y);
      gfx.closePath();
      gfx.fillPath();
    }

    // สร้างอาคารทั้ง 9 แห่ง ป้ายชื่อ หลอดเลือด/หลอดยึด และต้นไม้ประดับ
    createZonesAndTrees() {
      for (let i = 0; i < this.mapData.zones.length; i++) {
        const z = this.mapData.zones[i];
        const iso = this.worldToIso(z.x, z.y);

        const isCenter = z.type === 'center';
        const sprite = this.add.image(iso.x, iso.y, z.assetKey);
        if (isCenter) {
          sprite.setOrigin(0.5, 0.5);
          sprite.setScale(0.76);
          sprite.setDepth(-500);
        } else {
          sprite.setOrigin(0.5, 0.78);
          sprite.setScale(z.type === 'school' ? 0.72 : 0.62);
          sprite.setDepth(z.x + z.y);
        }
        this.worldLayer.add(sprite);

        // ป้ายชื่อโซนและหลอดเลือด/หลอดยึดด้านบน (ยกป้ายสนามบอลสูงขึ้นเพื่อไม่บังตัวละครตอนตะลุมบอนกลางสนาม)
        const labelY = isCenter ? iso.y - 112 : iso.y - (z.type === 'school' ? 148 : 122);
        const labelContainer = this.add.container(iso.x, labelY);
        labelContainer.setDepth(z.x + z.y + 2000);

        const plate = this.add.graphics();
        plate.fillStyle(0x0f172a, 0.82);
        plate.fillRoundedRect(-66, -15, 132, 30, 8);
        plate.lineStyle(1.5, 0x475569, 0.9);
        plate.strokeRoundedRect(-66, -15, 132, 30, 8);

        const ownerDot = this.add.circle(-52, -3, 5, 0x94a3b8);
        const titleTxt = this.add.text(-42, -13, z.name, {
          fontFamily: FONT_FAMILY,
          fontSize: '12px',
          fontStyle: '600',
          color: '#f8fafc'
        });

        const barBg = this.add.rectangle(0, 8, 114, 6, 0x1e293b);
        const barFill = this.add.rectangle(-57, 8, 114, 6, 0x22c55e).setOrigin(0, 0.5);

        labelContainer.add([plate, ownerDot, titleTxt, barBg, barFill]);
        this.worldLayer.add(labelContainer);

        this.zoneVisuals.set(z.id, {
          sprite: sprite,
          labelContainer: labelContainer,
          ownerDot: ownerDot,
          titleTxt: titleTxt,
          barBg: barBg,
          barFill: barFill,
          baseName: z.name
        });
      }

      // วางต้นไม้ประดับพร้อมเงาและ Depth-Sorting ตาม wx + wy
      for (let i = 0; i < this.mapData.trees.length; i++) {
        const t = this.mapData.trees[i];
        const iso = this.worldToIso(t.x, t.y);
        const shadow = this.add.ellipse(iso.x, iso.y + 2, 46 * t.scale, 22 * t.scale, 0x0f172a, 0.25);
        shadow.setDepth(-460);
        this.worldLayer.add(shadow);

        const treeImg = this.add.image(iso.x, iso.y, 'tree');
        treeImg.setOrigin(0.5, 0.88);
        treeImg.setScale(0.58 * t.scale);
        treeImg.setDepth(t.x + t.y);
        this.worldLayer.add(treeImg);
        this.treeSprites.push(treeImg);
      }
    }

    // ลงทะเบียนชุดแอนิเมชัน Phaser 3 (idle / walk / attack) ให้ครบทั้ง 8 ตัวละคร
    registerUnitAnimations() {
      const charKeys = [
        'student_red', 'student_blue', 'student_green', 'student_yellow',
        'leader_red', 'leader_blue', 'leader_green', 'leader_yellow'
      ];
      for (let i = 0; i < charKeys.length; i++) {
        const key = charKeys[i];
        const sheetKey = key + '_sheet';

        if (!this.anims.exists('idle_' + key)) {
          this.anims.create({
            key: 'idle_' + key,
            frames: this.anims.generateFrameNumbers(sheetKey, { frames: [0, 1] }),
            frameRate: 3,
            repeat: -1
          });
        }
        if (!this.anims.exists('walk_' + key)) {
          this.anims.create({
            key: 'walk_' + key,
            frames: this.anims.generateFrameNumbers(sheetKey, { frames: [2, 3, 4, 5] }),
            frameRate: 9,
            repeat: -1
          });
        }
        if (!this.anims.exists('attack_' + key)) {
          this.anims.create({
            key: 'attack_' + key,
            frames: this.anims.generateFrameNumbers(sheetKey, { frames: [6, 7, 7, 0] }),
            frameRate: 14,
            repeat: 0
          });
        }
      }
    }

    // สร้างชุดกราฟิกยูนิต 1 ตัว (เงา, วงแหวนเลือก, Sprite แอนิเมชัน 8 เฟรม, อาวุธซ้อนมือ, หลอดเลือด, เกราะ, ดาวสตัน)
    createUnitVisual(unit) {
      const player = this.state.players[unit.owner];
      const schoolCfg = CONFIG.SCHOOLS[player.school];
      const isLeader = unit.role === 'leader';
      const assetKey = isLeader ? schoolCfg.leaderAsset : schoolCfg.studentAsset;
      const sheetKey = assetKey + '_sheet';
      const iso = this.worldToIso(unit.x, unit.y);

      const container = this.add.container(iso.x, iso.y);
      container.setDepth(unit.x + unit.y + 10);

      // เงาใต้เท้า
      const shadow = this.add.ellipse(0, 2, isLeader ? 42 : 30, isLeader ? 18 : 13, 0x020617, 0.38);

      // ออร่าสกิล/หัวโจก
      const auraRing = this.add.ellipse(0, 2, isLeader ? 54 : 40, isLeader ? 24 : 18, schoolCfg.colorHex, 0.18);
      auraRing.setStrokeStyle(2, schoolCfg.colorHex, 0.75);
      auraRing.setVisible(isLeader);

      // วงแหวนเลือกยูนิต (เขียวสำหรับลูกน้อง, ทองสำหรับหัวโจก)
      const selectRing = this.add.ellipse(0, 2, isLeader ? 48 : 36, isLeader ? 22 : 16, 0x22c55e, 0.14);
      selectRing.setStrokeStyle(2.5, isLeader ? 0xfacc15 : 0x22c55e, 1);
      selectRing.setVisible(false);

      // ตัวละครแบบ Animated Sprite (8 เฟรม: Idle + Walk Stride + Attack Punch)
      const body = this.add.sprite(0, 0, sheetKey, 0);
      body.setOrigin(0.5, 0.94);
      const baseScale = isLeader ? 0.56 : 0.50;
      body.setScale(baseScale);
      body.play('idle_' + assetKey);

      // Sprite อาวุธ PNG ซ้อนที่มือ (ไม้หน้าสาม / กระบองเหล็ก) พร้อมหมุนง้างและฟาดตอนตี
      const weaponSprite = this.add.image(isLeader ? 16 : 12, isLeader ? -34 : -26, 'weapon_wood');
      weaponSprite.setOrigin(0.18, 0.82);
      weaponSprite.setScale(isLeader ? 0.56 : 0.48);
      weaponSprite.setVisible(false);

      // หลอดเลือดบนหัว + ไอคอนเกราะ/มงกุฎ
      const hpY = isLeader ? -88 : -64;
      const hpW = isLeader ? 46 : 32;
      const hpBg = this.add.rectangle(0, hpY, hpW + 2, 7, 0x0f172a, 0.9);
      const hpFill = this.add.rectangle(-hpW / 2, hpY, hpW, 5, schoolCfg.colorHex).setOrigin(0, 0.5);

      const crownText = this.add.text(0, hpY - 17, isLeader ? '👑' : '', {
        fontFamily: FONT_FAMILY,
        fontSize: '13px'
      }).setOrigin(0.5);

      const jacketBadge = this.add.text(hpW / 2 + 8, hpY, '🛡', {
        fontFamily: FONT_FAMILY,
        fontSize: '11px'
      }).setOrigin(0.5).setVisible(false);

      const stunText = this.add.text(0, hpY - 16, '★ ★', {
        fontFamily: FONT_FAMILY,
        fontSize: '12px',
        fontStyle: '700',
        color: '#facc15',
        stroke: '#0f172a',
        strokeThickness: 3
      }).setOrigin(0.5).setVisible(false);

      container.add([shadow, auraRing, selectRing, body, weaponSprite, hpBg, hpFill, crownText, jacketBadge, stunText]);
      this.worldLayer.add(container);

      const vis = {
        container: container,
        shadow: shadow,
        auraRing: auraRing,
        selectRing: selectRing,
        body: body,
        weaponSprite: weaponSprite,
        hpBg: hpBg,
        hpFill: hpFill,
        hpW: hpW,
        jacketBadge: jacketBadge,
        stunText: stunText,
        assetKey: assetKey,
        sheetKey: sheetKey,
        baseScale: baseScale,
        isLeader: isLeader,
        animState: 'idle',
        attackAnimTimer: 0,
        swingTimer: 0,
        swingDuration: 0.30,
        lungeX: 0,
        lungeY: 0,
        recoilTimer: 0,
        recoilX: 0,
        recoilY: 0,
        hitFlashTimer: 0,
        dustTimer: 0.1,
        moveGraceTimer: 0,
        renderX: unit.x,
        renderY: unit.y,
        prevLogicX: unit.x,
        prevLogicY: unit.y,
        walkPhase: unit.id * 1.7
      };
      this.unitVisuals.set(unit.id, vis);
      return vis;
    }

    // สร้าง HUD แนวนอนครบทุกส่วนบน uiCamera (แถบบน, แผงซ้ายล่าง, ร้านค้า 6 ช่อง, Minimap ขวาล่าง)
    createHUD() {
      const ui = this.uiLayer;

      // ================= แถบบน (Top Bar 1280x48) =================
      const topBg = this.add.graphics();
      topBg.fillStyle(0x0f172a, 0.9);
      topBg.fillRect(0, 0, CONFIG.GAME_WIDTH, TOP_HUD_H);
      topBg.lineStyle(2, 0x334155, 0.95);
      topBg.lineBetween(0, TOP_HUD_H, CONFIG.GAME_WIDTH, TOP_HUD_H);
      ui.add(topBg);

      this.timerText = this.add.text(18, 12, '⏱ 10:00', {
        fontFamily: FONT_FAMILY, fontSize: '18px', fontStyle: '700', color: '#f8fafc'
      });
      this.cashText = this.add.text(132, 12, '💰 120฿', {
        fontFamily: FONT_FAMILY, fontSize: '18px', fontStyle: '700', color: '#facc15'
      });
      this.popText = this.add.text(252, 12, '👥 4/8', {
        fontFamily: FONT_FAMILY, fontSize: '18px', fontStyle: '700', color: '#38bdf8'
      });
      ui.add([this.timerText, this.cashText, this.popText]);

      // ป้ายสถานะ 4 โรงเรียนบนแถบบน (จัดระยะให้พอดีกับปุ่มเสียง พักเกม และกลับเมนู)
      this.schoolPills = [];
      for (let slot = 0; slot < 4; slot++) {
        const px = 324 + slot * 180;
        const schoolCfg = CONFIG.SCHOOLS[CONFIG.SCHOOL_ORDER[slot]];
        const pillBg = this.add.rectangle(px + 86, 24, 172, 32, 0x1e293b, 0.95)
          .setStrokeStyle(2, slot === this.humanSlot ? 0xfacc15 : schoolCfg.colorHex, 0.95);
        const pillTxt = this.add.text(px + 86, 24, schoolCfg.emoji + ' โซน 1 · HP 500', {
          fontFamily: FONT_FAMILY, fontSize: '12px', fontStyle: '600', color: '#f8fafc'
        }).setOrigin(0.5);
        ui.add([pillBg, pillTxt]);
        this.schoolPills.push({ bg: pillBg, txt: pillTxt, schoolCfg: schoolCfg });
      }

      // ป้ายซูม + ปุ่มเสียง (WebAudio SFX) + ปุ่มพักเกม + ปุ่มกลับเมนูหลัก
      this.zoomText = this.add.text(1054, 14, '100%', {
        fontFamily: FONT_FAMILY, fontSize: '13px', fontStyle: '600', color: '#94a3b8'
      });
      const soundBtn = this.makeHudButton(1122, 24, 40, 32, (root.SchoolClashSFX && root.SchoolClashSFX.isMuted()) ? '🔇' : '🔊', 0x334155, function () {
        if (root.SchoolClashSFX) {
          root.SchoolClashSFX.unlock();
          root.SchoolClashSFX.toggleMute();
          this.soundBtnLabel.setText(root.SchoolClashSFX.isMuted() ? '🔇' : '🔊');
        }
      }.bind(this));
      this.soundBtnLabel = soundBtn.label;

      const pauseBtn = this.makeHudButton(1180, 24, 64, 32, this.isOnline ? '🌐 สด' : '⏸ พัก', 0x334155, function () {
        this.togglePause();
      }.bind(this));
      this.pauseBtnLabel = pauseBtn.label;

      const menuBtn = this.makeHudButton(1244, 24, 52, 32, '🏠', 0x475569, function () {
        if (this.isOnline && this.net) {
          this.net.leaveRoom();
        }
        this.scene.start('MenuScene', { playerName: this.playerName, botLevel: this.botLevel });
      }.bind(this));
      ui.add([this.zoomText, soundBtn.container, pauseBtn.container, menuBtn.container]);

      // ข้อความ Toast แจ้งเตือนตรงกลางด้านบน
      this.toastContainer = this.add.container(CONFIG.GAME_WIDTH / 2, 72);
      const toastBg = this.add.graphics();
      toastBg.fillStyle(0x0f172a, 0.9);
      toastBg.fillRoundedRect(-230, -17, 460, 34, 10);
      toastBg.lineStyle(1.5, 0xfacc15, 0.85);
      toastBg.strokeRoundedRect(-230, -17, 460, 34, 10);
      this.toastText = this.add.text(0, 0, '', {
        fontFamily: FONT_FAMILY, fontSize: '14px', fontStyle: '600', color: '#fef08a'
      }).setOrigin(0.5);
      this.toastContainer.add([toastBg, this.toastText]);
      this.toastContainer.setVisible(false);
      ui.add(this.toastContainer);

      // ================= แถบล่าง (Bottom HUD Bar) =================
      const botBg = this.add.graphics();
      botBg.fillStyle(0x0f172a, 0.93);
      botBg.fillRect(0, BOTTOM_HUD_Y, CONFIG.GAME_WIDTH, CONFIG.GAME_HEIGHT - BOTTOM_HUD_Y);
      botBg.lineStyle(2, 0x334155, 0.95);
      botBg.lineBetween(0, BOTTOM_HUD_Y, CONFIG.GAME_WIDTH, BOTTOM_HUD_Y);
      ui.add(botBg);

      // --- แผงซ้ายล่าง: ปุ่มเลือกทัพ + สวิตช์โหมดมือถือ/ลากจอ + สกิลหัวโจก ---
      const btnAll = this.makeHudButton(62, 604, 100, 32, 'ทั้งหมด (E)', 0x1e3a8a, function () {
        this.selectAllUnits();
      }.bind(this));
      const btnLeader = this.makeHudButton(170, 604, 100, 32, 'หัวโจก (H)', 0x991b1b, function () {
        this.selectLeader(true);
      }.bind(this));
      const btnMode = this.makeHudButton(306, 604, 156, 32, 'โหมด: เลือกตัว', 0x334155, function () {
        this.cycleCommandMode();
      }.bind(this));
      this.modeBtnLabel = btnMode.label;
      this.modeBtnBg = btnMode.bg;

      this.selectionInfoText = this.add.text(14, 628, '👑 เลือก: พี่เสือ (HP 100/100)', {
        fontFamily: FONT_FAMILY, fontSize: '13px', fontStyle: '500', color: '#e2e8f0'
      });

      const skillBtn = this.makeHudButton(196, 682, 368, 42, '⚡ สกิลหัวโจก: พุ่งชนสายฟ้า (Q) — พร้อมใช้!', 0xb91c1c, function () {
        this.issueCommand({ type: 'useSkill', slot: this.humanSlot });
      }.bind(this));
      this.skillBtnBg = skillBtn.bg;
      this.skillBtnLabel = skillBtn.label;

      ui.add([btnAll.container, btnLeader.container, btnMode.container, this.selectionInfoText, skillBtn.container]);

      // --- แผงกลางล่าง: ปุ่มเปิดร้านอาวุธ / ร้านเสื้อเกราะ + แถบซื้อด่วน 6 ช่อง ---
      const weaponShopBtn = this.makeHudButton(486, 598, 168, 30, '⚔️ ร้านอาวุธ (B)', 0xb45309, function () {
        this.openShopModal('weapons');
      }.bind(this));
      const armorShopBtn = this.makeHudButton(662, 598, 168, 30, '🛡 ร้านเสื้อเกราะ (G)', 0x1d4ed8, function () {
        this.openShopModal('armors');
      }.bind(this));
      const panHint = this.add.text(756, 590, 'เลื่อนจอ: WASD/ลูกศร/ลากคลิกขวา', {
        fontFamily: FONT_FAMILY, fontSize: '11px', fontStyle: '500', color: '#94a3b8'
      });
      ui.add([weaponShopBtn.container, armorShopBtn.container, panHint]);

      this.shopButtons = [];
      const shopHints = {
        wood: 'ATK+6',
        baton: 'ATK+13 สตัน',
        jacket: 'HP+45 เกราะ',
        shoes: 'เร็ว+25%',
        drink: 'ฮีล+60',
        recruit: '+1 คน'
      };
      for (let i = 0; i < CONFIG.SHOP_ORDER.length; i++) {
        const itemId = CONFIG.SHOP_ORDER[i];
        const item = CONFIG.SHOP_ITEMS[itemId];
        const cardX = 450 + i * 101;
        const cardY = 665;

        const cardContainer = this.add.container(cardX, cardY);
        const cardBg = this.add.rectangle(0, 0, 94, 88, 0x1e293b, 0.98)
          .setStrokeStyle(2, 0x475569, 1)
          .setInteractive({ useHandCursor: true });

        const keyBadge = this.add.text(-38, -38, item.hotkey, {
          fontFamily: FONT_FAMILY, fontSize: '11px', fontStyle: '700', color: '#94a3b8'
        });

        const resolvedIconKey = itemId === 'recruit'
          ? CONFIG.SCHOOLS[this.selectedSchool].studentAsset
          : item.iconKey;
        const iconImg = this.add.image(0, -15, resolvedIconKey);
        const maxIcon = 36;
        const iconScale = Math.min(maxIcon / Math.max(1, iconImg.width), maxIcon / Math.max(1, iconImg.height));
        iconImg.setScale(iconScale);

        const nameTxt = this.add.text(0, 9, item.shortName, {
          fontFamily: FONT_FAMILY, fontSize: '12px', fontStyle: '700', color: '#f8fafc'
        }).setOrigin(0.5);

        const hintTxt = this.add.text(0, 22, shopHints[itemId], {
          fontFamily: FONT_FAMILY, fontSize: '10px', color: '#94a3b8'
        }).setOrigin(0.5);

        const priceTxt = this.add.text(0, 35, item.price + '฿', {
          fontFamily: FONT_FAMILY, fontSize: '12px', fontStyle: '700', color: '#facc15'
        }).setOrigin(0.5);

        cardBg.on('pointerover', function () {
          cardBg.setFillStyle(0x334155, 1);
        });
        cardBg.on('pointerout', function () {
          cardBg.setFillStyle(0x1e293b, 0.98);
        });
        cardBg.on('pointerdown', function (pointer) {
          if (pointer.rightButtonDown()) return;
          this.buyShopItem(itemId);
        }.bind(this));

        cardContainer.add([cardBg, keyBadge, iconImg, nameTxt, hintTxt, priceTxt]);
        ui.add(cardContainer);
        this.shopButtons.push({ itemId: itemId, price: item.price, container: cardContainer, bg: cardBg, priceTxt: priceTxt });
      }

      // --- แผงขวาล่าง: Minimap ทรงข้าวหลามตัด Isometric (คลิก/ลากย้ายกล้องได้) ---
      this.minimapRect = { x: 1030, y: 584, w: 238, h: 128 };
      this.minimapCenter = { x: 1149, y: 648 };
      this.minimapHalfW = 104;
      this.minimapHalfH = 52;

      const mmFrame = this.add.graphics();
      mmFrame.fillStyle(0x0b1220, 0.96);
      mmFrame.fillRoundedRect(this.minimapRect.x, this.minimapRect.y, this.minimapRect.w, this.minimapRect.h, 10);
      mmFrame.lineStyle(2, 0x475569, 1);
      mmFrame.strokeRoundedRect(this.minimapRect.x, this.minimapRect.y, this.minimapRect.w, this.minimapRect.h, 10);
      ui.add(mmFrame);

      this.minimapGfx = this.add.graphics();
      ui.add(this.minimapGfx);

      const mmLabel = this.add.text(this.minimapRect.x + 8, this.minimapRect.y + 4, 'แผนที่ย่อ', {
        fontFamily: FONT_FAMILY, fontSize: '11px', fontStyle: '600', color: '#94a3b8'
      });
      ui.add(mmLabel);

      // กรอบสี่เหลี่ยมลากเลือกยูนิตบน uiCamera (คมชัด 2px ทุกค่าซูม)
      this.dragBoxGfx = this.add.graphics();
      ui.add(this.dragBoxGfx);
    }

    makeHudButton(x, y, w, h, text, fillColor, onClick) {
      const container = this.add.container(x, y);
      const bg = this.add.rectangle(0, 0, w, h, fillColor, 0.95)
        .setStrokeStyle(1.5, 0x94a3b8, 0.7)
        .setInteractive({ useHandCursor: true });
      const label = this.add.text(0, 0, text, {
        fontFamily: FONT_FAMILY, fontSize: '13px', fontStyle: '700', color: '#f8fafc'
      }).setOrigin(0.5);

      bg.on('pointerover', function () { bg.setAlpha(1); });
      bg.on('pointerout', function () { bg.setAlpha(0.92); });
      bg.on('pointerdown', function (pointer) {
        if (pointer.rightButtonDown()) return;
        if (root.SchoolClashSFX) {
          root.SchoolClashSFX.unlock();
          root.SchoolClashSFX.play('click');
        }
        onClick();
      });

      container.add([bg, label]);
      return { container: container, bg: bg, label: label };
    }

    // สร้างหน้าต่างร้านค้า 3 แท็บ (ร้านอาวุธ / ร้านเสื้อเกราะ / ของเสริม) ตามดีไซน์ Codex
    createShopModal() {
      this.shopModalContainer = this.add.container(CONFIG.GAME_WIDTH / 2, CONFIG.GAME_HEIGHT / 2 - 22);
      this.shopModalContainer.setVisible(false);
      this.shopModalContainer.setDepth(9500);

      // ฉากหลังมืดกดด้านนอกเพื่อปิดหน้าต่างร้านค้าได้ทันที (และกันคลิกทะลุลงแผนที่)
      const backdrop = this.add.rectangle(0, 22, CONFIG.GAME_WIDTH, CONFIG.GAME_HEIGHT, 0x020617, 0.68)
        .setInteractive();
      backdrop.on('pointerdown', function (pointer) {
        if (pointer.rightButtonDown()) return;
        this.closeShopModal();
      }.bind(this));

      // กล่องหน้าต่างหลัก (รับคลิกไว้ไม่ให้ปิดเวลาคลิกภายในกล่อง)
      const panelHit = this.add.rectangle(0, 0, 780, 444, 0x0f172a, 0.98)
        .setStrokeStyle(2.5, 0xf59e0b, 0.95)
        .setInteractive();

      const headerTitle = this.add.text(-364, -196, '🛒 ร้านค้าโรงเรียน — อาวุธ & เสื้อเกราะ (ออกแบบโดย Codex)', {
        fontFamily: FONT_FAMILY, fontSize: '20px', fontStyle: '800', color: '#fef08a'
      });

      this.shopModalCashText = this.add.text(-364, -162, '💰 เงินคงเหลือ: 120฿ · เลือก: หัวโจก', {
        fontFamily: FONT_FAMILY, fontSize: '13px', fontStyle: '600', color: '#cbd5e1'
      });

      const closeBtn = this.makeHudButton(330, -184, 92, 34, '✕ ปิด (Esc)', 0x475569, function () {
        this.closeShopModal();
      }.bind(this));

      // แท็บ 3 หมวดตาม CONFIG.SHOP_TABS
      this.shopTabButtons = [];
      for (let i = 0; i < CONFIG.SHOP_TABS.length; i++) {
        const tab = CONFIG.SHOP_TABS[i];
        const tx = -246 + i * 246;
        const tBtn = this.makeHudButton(tx, -118, 228, 38, tab.label, 0x1e293b, function () {
          this.selectShopTab(tab.id);
        }.bind(this));
        this.shopTabButtons.push({ id: tab.id, bg: tBtn.bg, label: tBtn.label, container: tBtn.container });
      }

      // พื้นที่วางการ์ดไอเทมของแท็บปัจจุบัน
      this.shopCardsLayer = this.add.container(0, 32);
      this.shopModalCards = [];

      const tipText = this.add.text(0, 198, 'กฎอัปเกรด: ซื้อของเทียร์สูงทับเทียร์ต่ำได้ (ห้ามลดขั้น) · ซื้อให้หัวโจกก่อนเมื่อเลือกหลายคน · คลิกการ์ดเพื่อซื้อทันที', {
        fontFamily: FONT_FAMILY, fontSize: '12px', color: '#94a3b8'
      }).setOrigin(0.5);

      const children = [backdrop, panelHit, headerTitle, this.shopModalCashText, closeBtn.container];
      this.shopTabButtons.forEach(function (tb) { children.push(tb.container); });
      children.push(this.shopCardsLayer, tipText);
      this.shopModalContainer.add(children);
      this.uiLayer.add(this.shopModalContainer);

      this.renderShopTabCards();
    }

    openShopModal(tabId) {
      if (this.resultContainer && this.resultContainer.visible) return;
      if (tabId) {
        this.activeShopTab = tabId;
      }
      this.renderShopTabCards();
      this.refreshShopModalState();
      this.shopModalContainer.setVisible(true);
    }

    closeShopModal() {
      if (this.shopModalContainer) {
        this.shopModalContainer.setVisible(false);
      }
    }

    toggleShopModal(tabId) {
      if (this.shopModalContainer.visible && (!tabId || this.activeShopTab === tabId)) {
        this.closeShopModal();
      } else {
        this.openShopModal(tabId || this.activeShopTab);
      }
    }

    selectShopTab(tabId) {
      this.activeShopTab = tabId;
      this.renderShopTabCards();
      this.refreshShopModalState();
    }

    // สร้างการ์ดสินค้าในหน้าต่างร้านค้าตามแท็บที่เลือก
    renderShopTabCards() {
      this.shopCardsLayer.removeAll(true);
      this.shopModalCards = [];

      const tab = CONFIG.SHOP_TABS.find(function (t) { return t.id === this.activeShopTab; }.bind(this)) || CONFIG.SHOP_TABS[0];

      // ไฮไลต์ปุ่มแท็บที่กำลังเปิด
      for (let i = 0; i < this.shopTabButtons.length; i++) {
        const tb = this.shopTabButtons[i];
        const active = tb.id === tab.id;
        tb.bg.setFillStyle(active ? 0xd97706 : 0x1e293b, 1);
        tb.bg.setStrokeStyle(2, active ? 0xfef08a : 0x475569, 1);
      }

      const items = tab.items;
      const count = items.length;
      const cardW = count === 4 ? 174 : 226;
      const gap = 14;
      const totalW = count * cardW + (count - 1) * gap;
      const startX = -totalW / 2 + cardW / 2;

      const tierColors = { 1: 0x16a34a, 2: 0x2563eb, 3: 0xd97706 };

      for (let i = 0; i < count; i++) {
        const itemId = items[i];
        const item = CONFIG.SHOP_ITEMS[itemId];
        const cx = startX + i * (cardW + gap);
        const card = this.add.container(cx, 0);

        const bg = this.add.rectangle(0, 0, cardW, 250, 0x1e293b, 0.98)
          .setStrokeStyle(2, 0x475569, 1)
          .setInteractive({ useHandCursor: true });

        // ป้ายเทียร์ T1 / T2 / T3
        const tierLabel = item.tier ? 'TIER ' + item.tier : 'เสริม';
        const tierBg = this.add.rectangle(-cardW / 2 + 34, -106, 56, 20, tierColors[item.tier] || 0x475569, 1);
        const tierTxt = this.add.text(-cardW / 2 + 34, -106, tierLabel, {
          fontFamily: FONT_FAMILY, fontSize: '11px', fontStyle: '800', color: '#ffffff'
        }).setOrigin(0.5);

        // ไอคอน PNG ของอาวุธหรือเกราะ
        const iconBg = this.add.circle(0, -52, 38, 0x0f172a, 0.9).setStrokeStyle(1.5, 0x334155);
        const iconKey = itemId === 'recruit'
          ? CONFIG.SCHOOLS[this.selectedSchool].studentAsset
          : item.iconKey;
        const icon = this.add.image(0, -52, iconKey);
        const sc = Math.min(58 / Math.max(1, icon.width), 58 / Math.max(1, icon.height));
        icon.setScale(sc);

        const nameTxt = this.add.text(0, 8, item.name, {
          fontFamily: FONT_FAMILY, fontSize: '15px', fontStyle: '800', color: '#f8fafc',
          align: 'center', wordWrap: { width: cardW - 16 }
        }).setOrigin(0.5);

        const descTxt = this.add.text(0, 48, item.desc || '', {
          fontFamily: FONT_FAMILY, fontSize: '12px', color: '#cbd5e1',
          align: 'center', wordWrap: { width: cardW - 18 }
        }).setOrigin(0.5);

        const buyBtnBg = this.add.rectangle(0, 96, cardW - 26, 36, 0x15803d, 1)
          .setStrokeStyle(1.5, 0x4ade80, 0.9);
        const buyBtnTxt = this.add.text(0, 96, 'ซื้อ ' + item.price + '฿', {
          fontFamily: FONT_FAMILY, fontSize: '15px', fontStyle: '800', color: '#fef08a'
        }).setOrigin(0.5);

        bg.on('pointerover', function () {
          bg.setFillStyle(0x2b3b52, 1);
          bg.setStrokeStyle(2, 0xfacc15, 1);
        });
        bg.on('pointerout', function () {
          bg.setFillStyle(0x1e293b, 0.98);
          bg.setStrokeStyle(2, 0x475569, 1);
        });
        bg.on('pointerdown', function (pointer) {
          if (pointer.rightButtonDown()) return;
          this.buyShopItem(itemId);
          this.refreshShopModalState();
        }.bind(this));

        card.add([bg, tierBg, tierTxt, iconBg, icon, nameTxt, descTxt, buyBtnBg, buyBtnTxt]);
        this.shopCardsLayer.add(card);
        this.shopModalCards.push({ itemId: itemId, price: item.price, card: card, buyBtnBg: buyBtnBg, buyBtnTxt: buyBtnTxt });
      }
    }

    refreshShopModalState() {
      if (!this.shopModalContainer) return;
      const p = this.state.players[this.humanSlot];
      const unitCount = LOGIC.getUnitCount(this.state, this.humanSlot);
      const popCap = LOGIC.getPopCap(this.state, this.humanSlot, this.mapData, CONFIG);
      this.shopModalCashText.setText(
        '💰 เงินคงเหลือ: ' + Math.floor(p.cash) + '฿   ·   👥 ' + unitCount + '/' + popCap + '   ·   ' + this.selectionInfoText.text
      );

      for (let i = 0; i < this.shopModalCards.length; i++) {
        const c = this.shopModalCards[i];
        const ok = p.alive && p.cash >= c.price && (c.itemId !== 'recruit' || unitCount < popCap);
        c.card.setAlpha(ok ? 1 : 0.56);
        c.buyBtnBg.setFillStyle(ok ? 0x15803d : 0x475569, 1);
        c.buyBtnTxt.setColor(ok ? '#fef08a' : '#fca5a5');
      }
    }

    // สร้างหน้าสรุปผลชนะ/แพ้ (ตาราง 4 โรงเรียน + ปุ่มดูบอทแข่งต่อ + ปุ่มเล่นอีกครั้ง)
    createResultOverlay() {
      this.resultContainer = this.add.container(CONFIG.GAME_WIDTH / 2, CONFIG.GAME_HEIGHT / 2);
      this.resultContainer.setVisible(false);
      this.resultContainer.setDepth(9999);

      const dimmer = this.add.rectangle(0, 0, CONFIG.GAME_WIDTH, CONFIG.GAME_HEIGHT, 0x020617, 0.78).setInteractive();
      const panel = this.add.graphics();
      panel.fillStyle(0x0f172a, 0.98);
      panel.fillRoundedRect(-330, -220, 660, 440, 18);
      panel.lineStyle(3, 0xfacc15, 0.95);
      panel.strokeRoundedRect(-330, -220, 660, 440, 18);

      this.resultTitleText = this.add.text(0, -172, '🏆 ชัยชนะ!', {
        fontFamily: FONT_FAMILY, fontSize: '34px', fontStyle: '800', color: '#facc15'
      }).setOrigin(0.5);

      this.resultSubText = this.add.text(0, -130, '', {
        fontFamily: FONT_FAMILY, fontSize: '16px', color: '#cbd5e1'
      }).setOrigin(0.5);

      // หัวตารางอันดับ 4 โรงเรียน (แยกคอลัมน์ตรงแนวชัดเจน)
      const colX = { rank: -260, school: -205, zones: 20, kills: 92, units: 162, status: 235 };
      const headerStyle = { fontFamily: FONT_FAMILY, fontSize: '13px', fontStyle: '700', color: '#94a3b8' };
      const headers = [
        this.add.text(colX.rank, -88, 'อันดับ', headerStyle).setOrigin(0.5),
        this.add.text(colX.school, -88, 'โรงเรียน', headerStyle).setOrigin(0, 0.5),
        this.add.text(colX.zones, -88, 'โซน', headerStyle).setOrigin(0.5),
        this.add.text(colX.kills, -88, 'คิล', headerStyle).setOrigin(0.5),
        this.add.text(colX.units, -88, 'คน', headerStyle).setOrigin(0.5),
        this.add.text(colX.status, -88, 'สถานะ', headerStyle).setOrigin(0.5)
      ];

      this.resultRows = [];
      const rowStyle = { fontFamily: FONT_FAMILY, fontSize: '15px', fontStyle: '600', color: '#f8fafc' };
      for (let i = 0; i < 4; i++) {
        const ry = -46 + i * 44;
        const rowBg = this.add.rectangle(0, ry, 588, 36, 0x1e293b, 0.95).setStrokeStyle(1.5, 0x334155);
        const cRank = this.add.text(colX.rank, ry, '', rowStyle).setOrigin(0.5);
        const cSchool = this.add.text(colX.school, ry, '', rowStyle).setOrigin(0, 0.5);
        const cZones = this.add.text(colX.zones, ry, '', rowStyle).setOrigin(0.5);
        const cKills = this.add.text(colX.kills, ry, '', rowStyle).setOrigin(0.5);
        const cUnits = this.add.text(colX.units, ry, '', rowStyle).setOrigin(0.5);
        const cStatus = this.add.text(colX.status, ry, '', rowStyle).setOrigin(0.5);
        this.resultRows.push({ bg: rowBg, cRank: cRank, cSchool: cSchool, cZones: cZones, cKills: cKills, cUnits: cUnits, cStatus: cStatus });
      }

      const replayBtn = this.makeHudButton(110, 162, 200, 46, '🔄 เล่นอีกครั้ง', 0x16a34a, function () {
        this.restartGame();
      }.bind(this));

      const spectateBtn = this.makeHudButton(-110, 162, 200, 46, '👁 ดูบอทแข่งต่อ', 0x2563eb, function () {
        this.spectatorMode = true;
        this.resultContainer.setVisible(false);
        this.showToast('เข้าสู่โหมดผู้ชม — กำลังดูบอทแข่งต่อ');
      }.bind(this));
      this.spectateBtnContainer = spectateBtn.container;
      this.replayBtnContainer = replayBtn.container;

      const items = [dimmer, panel, this.resultTitleText, this.resultSubText].concat(headers);
      this.resultRows.forEach(function (r) {
        items.push(r.bg, r.cRank, r.cSchool, r.cZones, r.cKills, r.cUnits, r.cStatus);
      });
      items.push(spectateBtn.container, replayBtn.container);
      this.resultContainer.add(items);
      this.uiLayer.add(this.resultContainer);
    }

    // ไปหน้าสรุปผลการแข่งขันเต็มรูปแบบ (ResultScene)
    openResultScene(winnerSlot) {
      const rankings = LOGIC.getRankings(this.state, this.mapData);
      const resolvedWinner = typeof winnerSlot === 'number' ? winnerSlot : LOGIC.checkWinner(this.state, this.mapData);
      if (this.scene.get('ResultScene')) {
        if (this.isOnline && this.net) {
          this.net.leaveRoom();
        }
        this.scene.start('ResultScene', {
          mode: this.mode,
          rankings: rankings,
          winnerSlot: resolvedWinner,
          humanSlot: this.humanSlot,
          playerName: this.playerName,
          schoolId: this.selectedSchool,
          botLevel: this.botLevel,
          mapId: this.mapId,
          mapName: this.mapData.name,
          elapsedSec: this.state.elapsed || (CONFIG.MATCH_DURATION - this.state.timeLeft)
        });
        return;
      }
      this.showResultScreen('matchEnd');
    }

    // แสดงหน้าสรุปผลชนะหรือแพ้ (หรือโหมดผู้ชมเมื่อฐานผู้เล่นแตกกลางเกม)
    showResultScreen(reason) {
      const rankings = LOGIC.getRankings(this.state, this.mapData);
      const winnerSlot = LOGIC.checkWinner(this.state, this.mapData);
      const humanAlive = this.state.players[this.humanSlot].alive;
      const mySchoolCfg = CONFIG.SCHOOLS[this.selectedSchool];

      if (reason === 'eliminated' && winnerSlot === null) {
        this.resultTitleText.setText('💥 ฐานโรงเรียนแตก!').setColor('#f87171');
        this.resultSubText.setText(
          this.isOnline
            ? mySchoolCfg.name + ' ถูกกำจัด — สามารถดูเพื่อนแข่งต่อจนจบเกม (ระบบยังซิงก์ต่อเนื่อง)'
            : mySchoolCfg.name + ' ถูกกำจัด — สามารถดูบอทแข่งต่อหรือเริ่มเกมใหม่ได้'
        );
        this.spectateBtnContainer.setVisible(true);
        this.replayBtnContainer.setVisible(!this.isOnline);
        this.replayBtnContainer.setX(110);
        this.spectateBtnContainer.setX(this.isOnline ? 0 : -110);
      } else {
        this.openResultScene(winnerSlot);
        return;
      }

      for (let i = 0; i < 4; i++) {
        const r = rankings[i];
        const sCfg = CONFIG.SCHOOLS[r.school];
        const row = this.resultRows[i];
        row.cRank.setText('#' + (i + 1));
        row.cSchool.setText(sCfg.emoji + ' ' + sCfg.name);
        row.cZones.setText(String(r.zonesOwned));
        row.cKills.setText(String(r.kills));
        row.cUnits.setText(String(r.unitCount));
        row.cStatus.setText(r.alive ? 'รอด (' + r.baseHp + ')' : 'แตกแล้ว')
          .setColor(r.alive ? '#4ade80' : '#f87171');
        row.bg.setStrokeStyle(2, r.slot === this.humanSlot ? 0xfacc15 : sCfg.colorHex, 0.9);
      }

      this.resultContainer.setVisible(true);
    }

    restartGame() {
      this.resetMatchState(this.matchSeed + 1);
      this.syncVisuals(0);
      const baseCam = this.getHumanBaseCameraTarget();
      this.centerCameraOnWorld(baseCam.x, baseCam.y);
      this.selectLeader(false);
      this.showToast('เริ่มแมตช์ใหม่แล้ว! ลุยเลย!');
    }

    // ติดตั้งระบบรับคำสั่งเมาส์และคีย์บอร์ดทั้งหมด
    setupInputs() {
      this.keys = this.input.keyboard.addKeys({
        W: Phaser.Input.Keyboard.KeyCodes.W,
        A: Phaser.Input.Keyboard.KeyCodes.A,
        S: Phaser.Input.Keyboard.KeyCodes.S,
        D: Phaser.Input.Keyboard.KeyCodes.D,
        E: Phaser.Input.Keyboard.KeyCodes.E,
        B: Phaser.Input.Keyboard.KeyCodes.B,
        G: Phaser.Input.Keyboard.KeyCodes.G,
        ESC: Phaser.Input.Keyboard.KeyCodes.ESC,
        UP: Phaser.Input.Keyboard.KeyCodes.UP,
        DOWN: Phaser.Input.Keyboard.KeyCodes.DOWN,
        LEFT: Phaser.Input.Keyboard.KeyCodes.LEFT,
        RIGHT: Phaser.Input.Keyboard.KeyCodes.RIGHT,
        H: Phaser.Input.Keyboard.KeyCodes.H,
        Q: Phaser.Input.Keyboard.KeyCodes.Q,
        F: Phaser.Input.Keyboard.KeyCodes.F,
        P: Phaser.Input.Keyboard.KeyCodes.P,
        SPACE: Phaser.Input.Keyboard.KeyCodes.SPACE,
        SHIFT: Phaser.Input.Keyboard.KeyCodes.SHIFT,
        ONE: Phaser.Input.Keyboard.KeyCodes.ONE,
        TWO: Phaser.Input.Keyboard.KeyCodes.TWO,
        THREE: Phaser.Input.Keyboard.KeyCodes.THREE,
        FOUR: Phaser.Input.Keyboard.KeyCodes.FOUR,
        FIVE: Phaser.Input.Keyboard.KeyCodes.FIVE,
        SIX: Phaser.Input.Keyboard.KeyCodes.SIX
      });

      // คีย์ลัดคำสั่งเกม (WASD/ลูกศร เลื่อนจอ, E/Ctrl+A เลือกทั้งหมด, B ร้านอาวุธ, G ร้านเกราะ, Esc ปิดร้าน, H, Q, F, 1-6, P)
      this.input.keyboard.on('keydown', function (ev) {
        if (root.SchoolClashSFX) root.SchoolClashSFX.unlock();
        if (this.resultContainer.visible) return;
        const code = ev.code;
        if (code === 'Escape') {
          if (this.shopModalContainer.visible) {
            this.closeShopModal();
          }
          return;
        }
        if (code === 'KeyB') {
          this.toggleShopModal('weapons');
          return;
        }
        if (code === 'KeyG') {
          this.toggleShopModal('armors');
          return;
        }
        if (this.shopModalContainer.visible) return;

        if (code === 'KeyE' || (code === 'KeyA' && ev.ctrlKey)) {
          if (ev.ctrlKey) ev.preventDefault();
          this.selectAllUnits();
        } else if (code === 'KeyH') {
          this.selectLeader(true);
        } else if (code === 'KeyQ') {
          this.issueCommand({ type: 'useSkill', slot: this.humanSlot });
        } else if (code === 'KeyF') {
          this.armedAttackMove = true;
          this.showToast('โหมดเดินบุก (Attack-Move): คลิกซ้ายบนพื้นเพื่อสั่งบุก');
        } else if (code === 'KeyP') {
          this.togglePause();
        } else if (code === 'Digit1') {
          this.buyShopItem('wood');
        } else if (code === 'Digit2') {
          this.buyShopItem('baton');
        } else if (code === 'Digit3') {
          this.buyShopItem('jacket');
        } else if (code === 'Digit4') {
          this.buyShopItem('shoes');
        } else if (code === 'Digit5') {
          this.buyShopItem('drink');
        } else if (code === 'Digit6') {
          this.buyShopItem('recruit');
        }
      }.bind(this));

      // ซูมด้วยลูกกลิ้งเมาส์ (0.65x - 1.4x)
      this.input.on('wheel', function (pointer, gameObjects, deltaX, deltaY) {
        if (this.resultContainer.visible || this.shopModalContainer.visible) return;
        const step = deltaY > 0 ? -0.1 : 0.1;
        this.setCameraZoom(this.mainCam.zoom + step);
      }.bind(this));

      // กดเมาส์หรือแตะหน้าจอ (รองรับ 2 นิ้วแพน/ซูมบนมือถือ Phase 2)
      this.input.on('pointerdown', function (pointer) {
        if (root.SchoolClashSFX) root.SchoolClashSFX.unlock();
        if (this.resultContainer.visible || this.shopModalContainer.visible) return;

        // ตรวจ 2 นิ้วสัมผัสพร้อมกัน -> เข้าโหมด Pinch-to-Zoom + 2-Finger Pan และยกเลิกคำสั่งแตะค้างทันที
        const p1 = this.input.pointer1;
        const p2 = this.input.pointer2;
        if (p1 && p2 && p1.isDown && p2.isDown) {
          this.isDraggingBox = false;
          this.dragBoxGfx.clear();
          this.isPanningCamera = false;
          this.isRightMouseDown = false;
          this.pendingTapOrder = null;
          this.isPinching = true;
          this.pinchLastDist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
          this.pinchLastMid = { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 };
          return;
        }

        const sx = pointer.x;
        const sy = pointer.y;

        // 1. ตรวจคลิกบน Minimap ขวาล่างก่อน
        if (this.isPointInMinimap(sx, sy)) {
          this.isDraggingMinimap = true;
          this.moveCameraFromMinimap(sx, sy);
          return;
        }

        // 2. กั้นคลิกบนแถบ HUD บน/ล่าง ไม่ให้ทะลุลงสนาม
        if (sy <= TOP_HUD_H || sy >= BOTTOM_HUD_Y) {
          return;
        }

        // 3. ปุ่มกลาง หรือ Space+คลิกซ้าย หรือโหมดลากจอ = ลากเลื่อนกล้องทันที
        if (pointer.middleButtonDown() || this.keys.SPACE.isDown || (!pointer.rightButtonDown() && this.commandMode === 'pan')) {
          this.isPanningCamera = true;
          this.panLastScreen = { x: sx, y: sy };
          return;
        }

        // 4. คลิกขวา: ถ้าคลิกสั้น = สั่งเดิน/โจมตี, ถ้ากดค้างแล้วลาก (>12px) = เลื่อนกล้องดูโซนอื่นได้สะดวก!
        if (pointer.rightButtonDown()) {
          this.armedAttackMove = false;
          this.isRightMouseDown = true;
          this.rightDidPan = false;
          this.rightDownScreen = { x: sx, y: sy };
          this.panLastScreen = { x: sx, y: sy };
          return;
        }

        // 5. คลิกซ้ายหรือแตะนิ้วเดียวในสนาม (ถ้าเป็นการแตะนิ้วในโหมดเดิน/บุก ให้รอ pointerup เผื่อมีนิ้วที่สองเข้ามา pinch)
        if (this.armedAttackMove) {
          this.armedAttackMove = false;
          if (pointer.wasTouch) {
            this.pendingTapOrder = { mode: 'attackMove', x: sx, y: sy };
          } else {
            this.issueFieldOrderAtScreen(sx, sy, 'attackMove', false);
          }
          return;
        }

        if (this.commandMode === 'move' || this.commandMode === 'attackMove') {
          if (pointer.wasTouch) {
            this.pendingTapOrder = { mode: this.commandMode, x: sx, y: sy };
          } else {
            this.issueFieldOrderAtScreen(sx, sy, this.commandMode, false);
          }
          return;
        }

        // โหมดเลือกตัวละครปกติ: เริ่มลากกรอบเลือก
        this.isDraggingBox = true;
        this.dragStartScreen = { x: sx, y: sy };
        this.dragCurScreen = { x: sx, y: sy };
      }.bind(this));

      // เลื่อนเมาส์หรือลากนิ้ว
      this.input.on('pointermove', function (pointer) {
        if (this.isPinching) {
          const p1 = this.input.pointer1;
          const p2 = this.input.pointer2;
          if (p1 && p2 && p1.isDown && p2.isDown) {
            const dist = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
            const mid = { x: (p1.x + p2.x) * 0.5, y: (p1.y + p2.y) * 0.5 };
            if (this.pinchLastDist > 0) {
              const ratio = dist / this.pinchLastDist;
              if (Math.abs(ratio - 1) > 0.004) {
                this.setCameraZoom(this.mainCam.zoom * ratio);
              }
            }
            const dx = (mid.x - this.pinchLastMid.x) / this.mainCam.zoom;
            const dy = (mid.y - this.pinchLastMid.y) / this.mainCam.zoom;
            this.mainCam.scrollX -= dx;
            this.mainCam.scrollY -= dy;
            this.clampCameraScroll();
            this.pinchLastDist = dist;
            this.pinchLastMid = mid;
          } else {
            this.isPinching = false;
          }
          return;
        }
        if (this.isDraggingMinimap) {
          if (pointer.isDown) {
            this.moveCameraFromMinimap(pointer.x, pointer.y);
          } else {
            this.isDraggingMinimap = false;
          }
          return;
        }
        if (this.isPanningCamera) {
          const dx = (pointer.x - this.panLastScreen.x) / this.mainCam.zoom;
          const dy = (pointer.y - this.panLastScreen.y) / this.mainCam.zoom;
          this.mainCam.scrollX -= dx;
          this.mainCam.scrollY -= dy;
          this.clampCameraScroll();
          this.panLastScreen = { x: pointer.x, y: pointer.y };
          return;
        }
        if (this.isRightMouseDown) {
          const movedFromStart = Math.hypot(
            pointer.x - this.rightDownScreen.x,
            pointer.y - this.rightDownScreen.y
          );
          if (this.rightDidPan || movedFromStart > 12) {
            this.rightDidPan = true;
            const dx = (pointer.x - this.panLastScreen.x) / this.mainCam.zoom;
            const dy = (pointer.y - this.panLastScreen.y) / this.mainCam.zoom;
            this.mainCam.scrollX -= dx;
            this.mainCam.scrollY -= dy;
            this.clampCameraScroll();
            this.panLastScreen = { x: pointer.x, y: pointer.y };
          }
          return;
        }
        if (this.isDraggingBox) {
          this.dragCurScreen = { x: pointer.x, y: pointer.y };
          this.drawDragBox();
        }
      }.bind(this));

      // ปล่อยเมาส์หรือปล่อยนิ้ว
      this.input.on('pointerup', function (pointer) {
        if (this.isPinching) {
          const p1 = this.input.pointer1;
          const p2 = this.input.pointer2;
          if (!p1 || !p2 || !p1.isDown || !p2.isDown) {
            this.isPinching = false;
          }
          return;
        }
        if (this.pendingTapOrder) {
          const ord = this.pendingTapOrder;
          this.pendingTapOrder = null;
          if (Math.hypot(pointer.x - ord.x, pointer.y - ord.y) <= 24) {
            this.issueFieldOrderAtScreen(pointer.x, pointer.y, ord.mode, true);
          }
          return;
        }
        if (this.isDraggingMinimap) {
          this.isDraggingMinimap = false;
          return;
        }
        if (this.isPanningCamera) {
          this.isPanningCamera = false;
          return;
        }
        if (this.isRightMouseDown) {
          const didPan = this.rightDidPan;
          this.isRightMouseDown = false;
          this.rightDidPan = false;
          if (!didPan) {
            const forceAttackMove = this.keys.SHIFT.isDown;
            this.issueFieldOrderAtScreen(pointer.x, pointer.y, forceAttackMove ? 'attackMove' : 'move', pointer.wasTouch);
          }
          return;
        }
        if (this.isDraggingBox) {
          this.isDraggingBox = false;
          this.dragBoxGfx.clear();
          const distDrag = Math.hypot(
            pointer.x - this.dragStartScreen.x,
            pointer.y - this.dragStartScreen.y
          );
          const dragThreshold = pointer.wasTouch ? 18 : 10;
          if (distDrag > dragThreshold) {
            this.selectUnitsInScreenBox(
              this.dragStartScreen.x, this.dragStartScreen.y,
              pointer.x, pointer.y
            );
          } else {
            this.selectSingleUnitAtScreen(pointer.x, pointer.y, pointer.wasTouch);
          }
        }
      }.bind(this));
    }

    isPointInMinimap(sx, sy) {
      const r = this.minimapRect;
      return sx >= r.x && sx <= r.x + r.w && sy >= r.y && sy <= r.y + r.h;
    }

    // แปลงจุดคลิกบน Minimap ทรงข้าวหลามตัด -> พิกัดโลก -> ย้ายกล้องทันที (Review Focus 5)
    moveCameraFromMinimap(sx, sy) {
      const nx = (sx - this.minimapCenter.x) / this.minimapHalfW;
      const ny = (sy - this.minimapCenter.y) / this.minimapHalfH;
      // สูตรย้อนกลับจากข้าวหลามตัด (nx = (wx - wy)/S, ny = (wx + wy)/S - 1)
      const sumFrac = ny + 1;
      const diffFrac = nx;
      const wx = Phaser.Math.Clamp((sumFrac + diffFrac) * 0.5 * CONFIG.WORLD_SIZE, 80, CONFIG.WORLD_SIZE - 80);
      const wy = Phaser.Math.Clamp((sumFrac - diffFrac) * 0.5 * CONFIG.WORLD_SIZE, 80, CONFIG.WORLD_SIZE - 80);
      this.centerCameraOnWorld(wx, wy);
    }

    drawDragBox() {
      this.dragBoxGfx.clear();
      const x = Math.min(this.dragStartScreen.x, this.dragCurScreen.x);
      const y = Math.min(this.dragStartScreen.y, this.dragCurScreen.y);
      const w = Math.abs(this.dragCurScreen.x - this.dragStartScreen.x);
      const h = Math.abs(this.dragCurScreen.y - this.dragStartScreen.y);
      this.dragBoxGfx.fillStyle(0x22c55e, 0.16);
      this.dragBoxGfx.fillRect(x, y, w, h);
      this.dragBoxGfx.lineStyle(2, 0x4ade80, 0.95);
      this.dragBoxGfx.strokeRect(x, y, w, h);
    }

    // ลากกรอบเลือกยูนิตบนหน้าจอ — แปลงมุมกรอบผ่าน mainCam.getWorldPoint เพื่อให้แม่นทุกค่าซูม (Review Focus 5)
    selectUnitsInScreenBox(sx1, sy1, sx2, sy2) {
      const p1 = this.mainCam.getWorldPoint(Math.min(sx1, sx2), Math.min(sy1, sy2));
      const p2 = this.mainCam.getWorldPoint(Math.max(sx1, sx2), Math.max(sy1, sy2));
      const picked = [];
      for (let i = 0; i < this.state.units.length; i++) {
        const u = this.state.units[i];
        if (u.owner !== this.humanSlot) continue;
        const iso = this.worldToIso(u.x, u.y);
        // ตรวจทั้งจุดเท้าและจุดกึ่งกลางลำตัว (iso.y - 26) ให้ลากครอบได้ตรงสายตา
        const midY = iso.y - 26;
        if (iso.x >= p1.x && iso.x <= p2.x && ((iso.y >= p1.y && iso.y <= p2.y) || (midY >= p1.y && midY <= p2.y))) {
          picked.push(u.id);
        }
      }
      if (picked.length > 0) {
        this.selectedUnitIds = new Set(picked);
      } else {
        this.selectedUnitIds.clear();
      }
      this.refreshSelectionText();
    }

    // คลิกซ้ายหรือแตะเลือกยูนิต 1 ตัว หรือดับเบิลคลิกเลือกทั้งหมดในหน้าจอ (รัศมีใหญ่ขึ้นเมื่อแตะนิ้วบนมือถือ)
    selectSingleUnitAtScreen(sx, sy, isTouch) {
      const isoClick = this.mainCam.getWorldPoint(sx, sy);
      const clicked = this.findUnitNearIso(isoClick.x, isoClick.y, this.humanSlot, isTouch);
      const now = this.time.now;

      if (clicked) {
        if (this.lastLeftClickUnitId === clicked.id && now - this.lastLeftClickTime < 380) {
          // ดับเบิลคลิก -> เลือกยูนิตฝ่ายเราทั้งหมดที่อยู่ในกรอบกล้องปัจจุบัน
          const view = this.mainCam.worldView;
          const inView = [];
          for (let i = 0; i < this.state.units.length; i++) {
            const u = this.state.units[i];
            if (u.owner !== this.humanSlot) continue;
            const iso = this.worldToIso(u.x, u.y);
            if (iso.x >= view.x && iso.x <= view.right && iso.y >= view.y && iso.y <= view.bottom) {
              inView.push(u.id);
            }
          }
          this.selectedUnitIds = new Set(inView);
        } else {
          this.selectedUnitIds = new Set([clicked.id]);
        }
        this.lastLeftClickUnitId = clicked.id;
        this.lastLeftClickTime = now;
      } else {
        this.selectedUnitIds.clear();
        this.lastLeftClickUnitId = null;
      }
      this.refreshSelectionText();
    }

    findUnitNearIso(isoX, isoY, ownerFilter, isTouch) {
      let best = null;
      let bestD = isTouch ? 58 : 42;
      for (let i = 0; i < this.state.units.length; i++) {
        const u = this.state.units[i];
        if (ownerFilter === 'enemy') {
          if (u.owner === this.humanSlot) continue;
        } else if (typeof ownerFilter === 'number') {
          if (u.owner !== ownerFilter) continue;
        }
        const iso = this.worldToIso(u.x, u.y);
        const d = Math.hypot(iso.x - isoX, (iso.y - 26) - isoY);
        if (d < bestD) {
          bestD = d;
          best = u;
        }
      }
      return best;
    }

    // สั่งเดิน/บุกตี/ตีศัตรู/ตีฐาน ณ พิกัดหน้าจอ (Review Focus 5)
    issueFieldOrderAtScreen(sx, sy, defaultMoveType, isTouch) {
      if (this.selectedUnitIds.size === 0) {
        this.selectAllUnits();
      }
      const unitIds = Array.from(this.selectedUnitIds);
      if (unitIds.length === 0) return;

      const isoClick = this.mainCam.getWorldPoint(sx, sy);
      const worldPt = MAPS_API.isoToWorld(isoClick.x, isoClick.y, CONFIG);

      // ตรวจว่าคลิกบนยูนิตศัตรูหรือไม่
      const enemyTarget = this.findUnitNearIso(isoClick.x, isoClick.y, 'enemy', isTouch);
      if (enemyTarget) {
        this.issueCommand({
          type: 'attackUnit',
          slot: this.humanSlot,
          unitIds: unitIds,
          targetId: enemyTarget.id
        });
        this.spawnClickMarker(enemyTarget.x, enemyTarget.y, 0xef4444);
        return;
      }

      // ตรวจว่าคลิกบนฐานโรงเรียนศัตรูหรือไม่
      for (let i = 0; i < this.state.zones.length; i++) {
        const z = this.state.zones[i];
        if (z.type !== 'school' || z.owner === this.humanSlot || z.hp <= 0) continue;
        const zIso = this.worldToIso(z.x, z.y);
        if (Math.hypot(zIso.x - isoClick.x, (zIso.y - 36) - isoClick.y) < 78) {
          this.issueCommand({
            type: 'attackZone',
            slot: this.humanSlot,
            unitIds: unitIds,
            targetId: z.id
          });
          this.spawnClickMarker(z.x, z.y, 0xef4444);
          return;
        }
      }

      // สั่งเดินปกติ (move) หรือเดินบุก (attackMove) ไปพิกัดโลก
      this.issueCommand({
        type: defaultMoveType,
        slot: this.humanSlot,
        unitIds: unitIds,
        tx: worldPt.x,
        ty: worldPt.y
      });
      this.spawnClickMarker(worldPt.x, worldPt.y, defaultMoveType === 'attackMove' ? 0xf97316 : 0x22c55e);
    }

    selectAllUnits() {
      const own = this.state.units.filter(function (u) {
        return u.owner === this.humanSlot;
      }.bind(this));
      this.selectedUnitIds = new Set(own.map(function (u) { return u.id; }));
      this.refreshSelectionText();
    }

    selectLeader(focusCamera) {
      const leader = this.state.units.find(function (u) {
        return u.owner === this.humanSlot && u.role === 'leader';
      }.bind(this));
      if (leader) {
        this.selectedUnitIds = new Set([leader.id]);
        if (focusCamera) {
          this.centerCameraOnWorld(leader.x, leader.y);
        }
      } else {
        this.showToast('หัวโจกกำลังรอเกิดใหม่ที่โรงเรียน');
      }
      this.refreshSelectionText();
    }

    cycleCommandMode() {
      const order = ['select', 'move', 'attackMove', 'pan'];
      const nextIdx = (order.indexOf(this.commandMode) + 1) % order.length;
      this.commandMode = order[nextIdx];
      if (this.commandMode === 'select') {
        this.modeBtnLabel.setText('โหมด: เลือกตัว');
        this.modeBtnBg.setFillStyle(0x334155, 0.95);
      } else if (this.commandMode === 'move') {
        this.modeBtnLabel.setText('โหมด: เดิน/ถอย');
        this.modeBtnBg.setFillStyle(0x15803d, 0.95);
      } else if (this.commandMode === 'attackMove') {
        this.modeBtnLabel.setText('โหมด: บุกตี');
        this.modeBtnBg.setFillStyle(0xc2410c, 0.95);
      } else {
        this.modeBtnLabel.setText('โหมด: ลากจอ');
        this.modeBtnBg.setFillStyle(0x0284c7, 0.95);
      }
    }

    togglePause() {
      if (this.isOnline) {
        this.showToast('โหมดออนไลน์ไม่สามารถหยุดเวลาของห้องได้');
        return;
      }
      this.isPaused = !this.isPaused;
      this.pauseBtnLabel.setText(this.isPaused ? '▶ เล่นต่อ' : '⏸ พัก');
      this.showToast(this.isPaused ? 'พักเกมชั่วคราว (กด P เพื่อเล่นต่อ)' : 'กลับเข้าสู่เกมแล้ว');
    }

    buyShopItem(itemId) {
      if (this.matchEnded) return;
      const unitIds = Array.from(this.selectedUnitIds);
      this.issueCommand({
        type: 'buyItem',
        slot: this.humanSlot,
        itemId: itemId,
        unitIds: unitIds
      });
    }

    // ส่งคำสั่งเข้า GameLogic.applyCommand (ออฟไลน์) หรือส่งผ่าน Net Engine (ออนไลน์)
    issueCommand(cmd) {
      if (this.isOnline && this.net) {
        Promise.resolve(this.net.sendCommand(cmd)).catch(function () {
          this.showToast('⚠️ ส่งคำสั่งออนไลน์ไม่สำเร็จ — กำลังซิงก์ใหม่');
        }.bind(this));
        return;
      }
      this.state = LOGIC.applyCommand(this.state, cmd, this.mapData, CONFIG);
      this.handleLogicEvents(this.state.events);
      this.syncVisuals(0);
      this.refreshHUD();
    }

    showToast(msg) {
      this.toastText.setText(msg);
      this.toastContainer.setVisible(true);
      this.toastContainer.setAlpha(1);
      if (this.toastTween) {
        this.toastTween.stop();
      }
      this.toastTween = this.tweens.add({
        targets: this.toastContainer,
        alpha: 0,
        delay: 2000,
        duration: 450,
        onComplete: function () {
          this.toastContainer.setVisible(false);
        }.bind(this)
      });
    }

    // วงแหวนเครื่องหมายคลิกพื้น
    spawnClickMarker(wx, wy, colorHex) {
      const iso = this.worldToIso(wx, wy);
      const ring = this.add.ellipse(iso.x, iso.y, 18, 9, colorHex, 0.25);
      ring.setStrokeStyle(2.5, colorHex, 0.95);
      ring.setDepth(-420);
      this.worldLayer.add(ring);
      this.tweens.add({
        targets: ring,
        scaleX: 2.3,
        scaleY: 2.3,
        alpha: 0,
        duration: 360,
        ease: 'Cubic.easeOut',
        onComplete: function () { ring.destroy(); }
      });
    }

    // ตัวเลขดาเมจ/ฮีล/ซื้อของเด้งลอยขึ้น
    spawnFloatingText(wx, wy, text, colorStr) {
      const iso = this.worldToIso(wx, wy);
      const txt = this.add.text(iso.x, iso.y - 54, text, {
        fontFamily: FONT_FAMILY,
        fontSize: '15px',
        fontStyle: '800',
        color: colorStr,
        stroke: '#0f172a',
        strokeThickness: 3.5
      }).setOrigin(0.5);
      txt.setDepth(wx + wy + 3000);
      this.worldLayer.add(txt);

      this.tweens.add({
        targets: txt,
        y: txt.y - 34,
        alpha: 0,
        duration: 720,
        ease: 'Quad.easeOut',
        onComplete: function () { txt.destroy(); }
      });
    }

    // เอฟเฟกต์ฝุ่นใต้เท้าขณะเดินหรือวิ่งเร็ว
    spawnFootstepDust(wx, wy, fast) {
      const iso = this.worldToIso(wx, wy);
      const color = fast ? 0xfef08a : 0xe2e8f0;
      const puff = this.add.ellipse(iso.x, iso.y + 1, fast ? 14 : 10, fast ? 7 : 5, color, fast ? 0.65 : 0.42);
      puff.setDepth(wx + wy - 20);
      this.worldLayer.add(puff);
      this.tweens.add({
        targets: puff,
        scaleX: fast ? 2.1 : 1.7,
        scaleY: fast ? 1.8 : 1.5,
        y: iso.y - 6,
        alpha: 0,
        duration: fast ? 260 : 320,
        ease: 'Quad.easeOut',
        onComplete: function () { puff.destroy(); }
      });
    }

    // เอฟเฟกต์รอยฟาดอาวุธ / ดาวกระแทกหมัด ณ จุดปะทะ
    spawnAttackSlashVfx(fromIso, toIso, weapon, depthVal) {
      const mx = fromIso.x * 0.35 + toIso.x * 0.65;
      const my = (fromIso.y - 26) * 0.35 + (toIso.y - 26) * 0.65;
      const angle = Math.atan2(toIso.y - fromIso.y, toIso.x - fromIso.x);

      const gfx = this.add.graphics();
      gfx.setPosition(mx, my);
      gfx.setRotation(angle);
      gfx.setDepth(depthVal + 1200);
      this.worldLayer.add(gfx);

      if (weapon === 'baton') {
        // รอยฟาดกระบองเหล็กสีฟ้า-ขาวสว่างพร้อมประกายไฟ
        gfx.lineStyle(5, 0x38bdf8, 0.95);
        gfx.beginPath();
        gfx.arc(-6, 0, 26, -1.15, 1.15, false);
        gfx.strokePath();
        gfx.lineStyle(2.5, 0xffffff, 1);
        gfx.beginPath();
        gfx.arc(-4, 0, 22, -0.95, 0.95, false);
        gfx.strokePath();
      } else if (weapon === 'baseballBat') {
        // รอยหวดไม้เบสบอลเจาะเกราะสีแดง-ทองทรงพลัง
        gfx.lineStyle(6, 0xef4444, 0.96);
        gfx.beginPath();
        gfx.arc(-6, 0, 28, -1.2, 1.2, false);
        gfx.strokePath();
        gfx.lineStyle(2.5, 0xfef08a, 1);
        gfx.beginPath();
        gfx.arc(-4, 0, 23, -1.0, 1.0, false);
        gfx.strokePath();
      } else if (weapon === 'broom') {
        // รอยกวาดไม้กวาดด้ามยาวระยะกว้างสีเขียวมรกต-ทอง
        gfx.lineStyle(5, 0x10b981, 0.95);
        gfx.beginPath();
        gfx.arc(-6, 0, 32, -1.25, 1.25, false);
        gfx.strokePath();
        gfx.lineStyle(2, 0xfde047, 1);
        gfx.beginPath();
        gfx.arc(-4, 0, 26, -1.05, 1.05, false);
        gfx.strokePath();
      } else if (weapon === 'wood') {
        // รอยฟาดไม้หน้าสามสีส้ม-ทองโค้งกว้าง
        gfx.lineStyle(5, 0xf59e0b, 0.95);
        gfx.beginPath();
        gfx.arc(-6, 0, 24, -1.1, 1.1, false);
        gfx.strokePath();
        gfx.lineStyle(2, 0xfef08a, 1);
        gfx.beginPath();
        gfx.arc(-4, 0, 19, -0.9, 0.9, false);
        gfx.strokePath();
      } else {
        // ดาวปะทะหมัดเปล่าสไตล์การ์ตูนแอ็กชัน
        gfx.fillStyle(0xfef08a, 0.95);
        gfx.lineStyle(2, 0xf97316, 1);
        gfx.beginPath();
        const spikes = 6;
        for (let i = 0; i < spikes * 2; i++) {
          const r = i % 2 === 0 ? 15 : 6;
          const a = (i * Math.PI) / spikes;
          const px = Math.cos(a) * r;
          const py = Math.sin(a) * r;
          if (i === 0) gfx.moveTo(px, py);
          else gfx.lineTo(px, py);
        }
        gfx.closePath();
        gfx.fillPath();
        gfx.strokePath();
      }

      this.tweens.add({
        targets: gfx,
        scaleX: 1.35,
        scaleY: 1.35,
        alpha: 0,
        duration: 210,
        ease: 'Cubic.easeOut',
        onComplete: function () { gfx.destroy(); }
      });
    }

    // เอฟเฟกต์ตัวละครล้มกระเด็น (KO tumble) ตอนถูกตีจน HP หมด
    spawnKoTumble(vis, dir) {
      if (!vis || !vis.container) return;
      const ghost = this.add.sprite(vis.container.x, vis.container.y, vis.sheetKey, 6);
      ghost.setOrigin(0.5, 0.94);
      ghost.setScale(vis.baseScale);
      ghost.setFlipX(dir < 0);
      ghost.setTint(0xfca5a5);
      ghost.setDepth(vis.container.depth + 20);
      this.worldLayer.add(ghost);

      this.tweens.add({
        targets: ghost,
        x: ghost.x - dir * 32,
        y: ghost.y - 18,
        angle: -dir * 78,
        alpha: 0,
        duration: 420,
        ease: 'Cubic.easeOut',
        onComplete: function () { ghost.destroy(); }
      });
    }

    // แปลงอีเวนต์จาก GameLogic เป็นแอนิเมชันต่อย/เหวี่ยงอาวุธ รอยฟาด เสียง WebAudio คลื่นสกิล และข้อความแจ้งเตือน
    handleLogicEvents(events) {
      if (!Array.isArray(events) || events.length === 0) return;

      for (let i = 0; i < events.length; i++) {
        const ev = events[i];
        if (root.SchoolClashSFX) {
          root.SchoolClashSFX.playForEvent(ev, this.humanSlot);
        }

        if (ev.type === 'hit' || ev.type === 'baseHit') {
          const attackerVis = this.unitVisuals.get(ev.attackerId);
          const targetIso = this.worldToIso(ev.x, ev.y);

          if (attackerVis) {
            // คำนวณทิศพุ่งตัวจริงตามแกน Isometric ไปยังเป้าหมาย
            const dx = targetIso.x - attackerVis.container.x;
            const dy = targetIso.y - attackerVis.container.y;
            const d = Math.hypot(dx, dy) || 1;
            attackerVis.lungeX = (dx / d) * 14;
            attackerVis.lungeY = (dy / d) * 9;
            attackerVis.swingTimer = attackerVis.swingDuration;
            attackerVis.attackAnimTimer = 0.32;
            attackerVis.animState = 'attack';
            attackerVis.body.play('attack_' + attackerVis.assetKey, false);

            // วาดรอยฟาดอาวุธหรือดาวหมัด ณ จุดปะทะ
            this.spawnAttackSlashVfx(
              { x: attackerVis.container.x, y: attackerVis.container.y },
              targetIso,
              ev.weapon,
              ev.x + ev.y
            );
          }

          // เป้าหมายที่ถูกตีจะกระเด็นถอยหลัง + กระพริบขาวชั่วขณะ
          if (ev.type === 'hit') {
            const targetVis = this.unitVisuals.get(ev.targetId);
            if (targetVis) {
              const fromX = attackerVis ? attackerVis.container.x : targetIso.x - 10;
              const fromY = attackerVis ? attackerVis.container.y : targetIso.y;
              const rdx = targetVis.container.x - fromX;
              const rdy = targetVis.container.y - fromY;
              const rd = Math.hypot(rdx, rdy) || 1;
              targetVis.recoilTimer = 0.16;
              targetVis.recoilX = (rdx / rd) * 9;
              targetVis.recoilY = (rdy / rd) * 6;
              targetVis.hitFlashTimer = 0.085;
              targetVis.body.setTint(0xff8a8a);
            }
          } else if (ev.type === 'baseHit') {
            // สั่นและกระพริบอาคารโรงเรียนเมื่อถูกโจมตี
            const zVis = this.zoneVisuals.get(ev.zoneId);
            if (zVis && zVis.sprite) {
              const baseIso = this.worldToIso(ev.x, ev.y);
              zVis.sprite.setTint(0xfca5a5);
              this.tweens.add({
                targets: zVis.sprite,
                x: baseIso.x + 5,
                duration: 45,
                yoyo: true,
                repeat: 1,
                onComplete: function () {
                  zVis.sprite.setX(baseIso.x);
                  if (ev.hp > 0) zVis.sprite.clearTint();
                }
              });
            }
          }

          this.spawnFloatingText(ev.x, ev.y, '-' + ev.damage, ev.weapon === 'baton' ? '#fde047' : '#fb7185');
        } else if (ev.type === 'kill') {
          const deadVis = this.unitVisuals.get(ev.victimId);
          if (deadVis) {
            const dir = deadVis.body.flipX ? -1 : 1;
            this.spawnKoTumble(deadVis, dir);
          }
        } else if (ev.type === 'heal') {
          this.spawnFloatingText(ev.x, ev.y, '+' + ev.amount, '#4ade80');
        } else if (ev.type === 'stun') {
          this.spawnFloatingText(ev.x, ev.y - 10, '★ สตัน!', '#facc15');
        } else if (ev.type === 'buy' && ev.slot === this.humanSlot) {
          const item = CONFIG.SHOP_ITEMS[ev.itemId];
          if (item && typeof ev.x === 'number') {
            this.spawnFloatingText(ev.x, ev.y, '+' + item.shortName, '#38bdf8');
          }
        } else if (ev.type === 'shopDenied' && ev.slot === this.humanSlot) {
          this.showToast(getShopDeniedMessage(ev.reason, ev.itemId));
        } else if (ev.type === 'skill') {
          const schoolCfg = CONFIG.SCHOOLS[ev.school];
          const iso = this.worldToIso(ev.x, ev.y);
          const wave = this.add.ellipse(iso.x, iso.y, 40, 20, schoolCfg.colorHex, 0.22);
          wave.setStrokeStyle(3.5, schoolCfg.colorHex, 0.95);
          wave.setDepth(-410);
          this.worldLayer.add(wave);
          const targetW = ev.radius * 2 * CONFIG.ISO_SCALE_X;
          const targetH = ev.radius * 2 * CONFIG.ISO_SCALE_Y;
          this.tweens.add({
            targets: wave,
            displayWidth: targetW,
            displayHeight: targetH,
            alpha: 0,
            duration: 560,
            ease: 'Cubic.easeOut',
            onComplete: function () { wave.destroy(); }
          });
          this.spawnFloatingText(ev.x, ev.y - 16, schoolCfg.emoji + ' ' + ev.skillName + '!', schoolCfg.color);
          if (ev.slot === this.humanSlot) {
            this.showToast(schoolCfg.emoji + ' เปิดสกิล ' + ev.skillName + '!');
          }
        } else if (ev.type === 'capture') {
          const ownerSchool = CONFIG.SCHOOLS[this.state.players[ev.owner].school];
          this.spawnFloatingText(ev.x, ev.y - 25, ownerSchool.emoji + ' ยึดสำเร็จ!', ownerSchool.color);
          this.showToast(ownerSchool.emoji + ' ' + ownerSchool.name + ' ยึด ' + ev.zoneName + ' สำเร็จ!');
        } else if (ev.type === 'eliminated') {
          const deadSchool = CONFIG.SCHOOLS[this.state.players[ev.slot].school];
          this.showToast('💥 ' + deadSchool.name + ' ฐานแตกและถูกกำจัดแล้ว!');
        }
      }
    }

    // ลูปหลักของฉาก (อัปเดตกล้อง, เดินตรรกะคงที่ FIXED_DT, วาดยูนิต/โซน/Minimap/HUD)
    update(time, deltaMs) {
      const dtSec = Math.min(0.1, deltaMs / 1000);
      this.simTime += dtSec;

      // เลื่อนกล้องด้วยปุ่มลูกศร หรือ WASD ครบทุกทิศ (แก้บั๊ก midPoint และ KeyA แล้ว)
      if (!this.resultContainer.visible && !this.shopModalContainer.visible) {
        const pan = (CONFIG.CAMERA.panSpeed * dtSec) / this.mainCam.zoom;
        let moved = false;
        if (this.keys.LEFT.isDown || this.keys.A.isDown) {
          this.mainCam.scrollX -= pan;
          moved = true;
        }
        if (this.keys.RIGHT.isDown || this.keys.D.isDown) {
          this.mainCam.scrollX += pan;
          moved = true;
        }
        if (this.keys.UP.isDown || this.keys.W.isDown) {
          this.mainCam.scrollY -= pan;
          moved = true;
        }
        if (this.keys.DOWN.isDown || this.keys.S.isDown) {
          this.mainCam.scrollY += pan;
          moved = true;
        }
        if (moved) {
          this.clampCameraScroll();
        }
      }

      // รันตรรกะเกม (รองรับทั้งโหมดออฟไลน์, โหมด Host ออนไลน์ 20Hz/6Hz ด้วยนาฬิกา monotonic, และ Client Interpolate 60fps)
      if (!this.matchEnded) {
        if (this.isOnline && this.net) {
          if (this.isHost) {
            this.stepHostFromMonotonicClock();
          } else {
            const interp = this.net.getInterpolatedState(200);
            if (interp) this.state = interp;
            if (!this.state.players[this.humanSlot].alive && !this.spectatorMode) {
              this.spectatorMode = true;
              this.showToast('💥 ฐานของคุณแตกแล้ว — เข้าสู่โหมดผู้ชม');
            }
          }
        } else if (!this.isPaused) {
          this.accumulator += dtSec;
          const maxSteps = 4;
          let steps = 0;
          while (this.accumulator >= CONFIG.FIXED_DT && steps < maxSteps) {
            this.accumulator -= CONFIG.FIXED_DT;
            steps++;

            this.state = BOT.tickBots(this.state, CONFIG.FIXED_DT, this.mapData, CONFIG);
            this.handleLogicEvents(this.state.events);

            this.state = LOGIC.step(this.state, CONFIG.FIXED_DT, this.mapData, CONFIG);
            this.handleLogicEvents(this.state.events);

            // ตรวจเงื่อนไขแพ้ของผู้เล่นก่อนจบเกม หรือจบเกมจริง
            const winner = LOGIC.checkWinner(this.state, this.mapData);
            if (winner !== null) {
              this.matchEnded = true;
              this.openResultScene(winner);
              break;
            } else if (!this.state.players[this.humanSlot].alive && !this.spectatorMode && !this.resultContainer.visible) {
              this.showResultScreen('eliminated');
              break;
            }
          }
        }
      }

      this.syncVisuals(dtSec);
      this.refreshHUD();
      this.drawMinimap();
    }

    // อัปเดตตำแหน่ง แอนิเมชัน อาวุธ หลอดเลือด และวงยึดโซนทั้งหมด
    syncVisuals(dtSec) {
      const aliveIds = new Set();

      // 1. อัปเดตยูนิตทั้งหมด
      for (let i = 0; i < this.state.units.length; i++) {
        const u = this.state.units[i];
        aliveIds.add(u.id);
        let vis = this.unitVisuals.get(u.id);
        if (!vis) {
          vis = this.createUnitVisual(u);
        }

        // ตรวจการเคลื่อนที่จากพิกัดตรรกะจริง + หน่วงจังหวะ 0.14 วิ เพื่อไม่ให้แอนิเมชันเดินสะดุดระหว่าง 20Hz logic กับ 60fps render
        const logicMoved = Math.hypot(u.x - vis.prevLogicX, u.y - vis.prevLogicY);
        if (logicMoved > 0.35 && u.stunTimer <= 0) {
          vis.prevLogicX = u.x;
          vis.prevLogicY = u.y;
          vis.moveGraceTimer = 0.14;
        } else if (dtSec > 0) {
          vis.moveGraceTimer = Math.max(0, vis.moveGraceTimer - dtSec);
        }

        // เกลี่ยตำแหน่งแสดงผล (renderX, renderY) ให้เดินลื่น 60fps
        if (dtSec <= 0 || Math.hypot(u.x - vis.renderX, u.y - vis.renderY) > 120) {
          vis.renderX = u.x;
          vis.renderY = u.y;
        } else {
          const lerpT = Math.min(1, dtSec * 22);
          vis.renderX += (u.x - vis.renderX) * lerpT;
          vis.renderY += (u.y - vis.renderY) * lerpT;
        }

        const iso = this.worldToIso(vis.renderX, vis.renderY);

        // คำนวณแรงถอยกระเด็น (recoil) และแรงพุ่งตี (lunge)
        let offX = 0;
        let offY = 0;
        if (vis.recoilTimer > 0) {
          vis.recoilTimer = Math.max(0, vis.recoilTimer - dtSec);
          const rRatio = vis.recoilTimer / 0.16;
          offX += vis.recoilX * rRatio;
          offY += vis.recoilY * rRatio;
        }
        if (vis.swingTimer > 0) {
          vis.swingTimer = Math.max(0, vis.swingTimer - dtSec);
          const prog = 1 - vis.swingTimer / vis.swingDuration;
          // 0..0.28 = ง้างถอยหลัง, 0.28..0.72 = พุ่งโจมตีไปด้านหน้า, 0.72..1 = ดึงกลับ
          const lungeCurve = prog < 0.28
            ? -(prog / 0.28) * 0.35
            : Math.sin(((prog - 0.28) / 0.72) * Math.PI);
          offX += vis.lungeX * lungeCurve;
          offY += vis.lungeY * lungeCurve;
        }

        vis.container.setPosition(iso.x + offX, iso.y + offY);
        vis.container.setDepth(vis.renderX + vis.renderY + 10);

        // ล้างเอฟเฟกต์กระพริบขาวตอนโดนตีเมื่อครบเวลา
        if (vis.hitFlashTimer > 0) {
          vis.hitFlashTimer = Math.max(0, vis.hitFlashTimer - dtSec);
          if (vis.hitFlashTimer <= 0) {
            vis.body.clearTint();
          }
        }

        // สลับแอนิเมชัน Sprite Sheet: attack > walk > idle (พร้อมจังหวะฝุ่นเท้าตอนเดิน)
        const isFast = u.hasShoes || u.buffSpdTimer > 0;
        const isMoving = vis.moveGraceTimer > 0 && u.stunTimer <= 0;
        if (vis.attackAnimTimer > 0) {
          vis.attackAnimTimer = Math.max(0, vis.attackAnimTimer - dtSec);
        }

        const desiredState = vis.attackAnimTimer > 0
          ? 'attack'
          : isMoving
            ? 'walk'
            : 'idle';

        if (desiredState !== vis.animState) {
          vis.animState = desiredState;
          if (desiredState === 'walk') {
            vis.body.play('walk_' + vis.assetKey, true);
          } else if (desiredState === 'idle') {
            vis.body.play('idle_' + vis.assetKey, true);
          } else if (desiredState === 'attack') {
            vis.body.play('attack_' + vis.assetKey, false);
          }
        }
        // เร่งความเร็วเฟรมเดินเมื่อใส่รองเท้าผ้าใบหรือเปิดสกิลสายฟ้า
        if (vis.animState === 'walk' && vis.body.anims) {
          vis.body.anims.timeScale = isFast ? 1.35 : 1.0;
        } else if (vis.body.anims) {
          vis.body.anims.timeScale = 1.0;
        }

        // ปล่อยฝุ่นใต้เท้าตามจังหวะเดิน
        if (isMoving && dtSec > 0) {
          vis.walkPhase += dtSec * (isFast ? 14 : 10);
          vis.dustTimer -= dtSec;
          if (vis.dustTimer <= 0) {
            vis.dustTimer = isFast ? 0.14 : 0.24;
            this.spawnFootstepDust(vis.renderX, vis.renderY, isFast);
          }
        }

        const bobY = isMoving ? -Math.abs(Math.sin(vis.walkPhase)) * 3.5 : 0;
        const shadowScale = isMoving ? 1 - Math.abs(Math.sin(vis.walkPhase)) * 0.14 : 1;
        vis.shadow.setScale(shadowScale);

        // พลิกซ้าย-ขวาตาม u.facing
        const dir = u.facing >= 0 ? 1 : -1;
        vis.body.setFlipX(dir < 0);
        vis.body.setPosition(0, bobY);
        vis.body.setRotation(u.stunTimer > 0 ? Math.sin(this.simTime * 22) * 0.12 : 0);

        // ซ้อน Sprite อาวุธที่มือ (wood / baton / broom / baseballBat) พร้อมจังหวะง้าง-เหวี่ยงฟาดซิงก์กับเฟรมโจมตี
        if (u.weapon && CONFIG.SHOP_ITEMS[u.weapon]) {
          const weaponKey = CONFIG.SHOP_ITEMS[u.weapon].iconKey || 'weapon_wood';
          if (vis.weaponSprite.texture.key !== weaponKey) {
            vis.weaponSprite.setTexture(weaponKey);
          }
          const weaponScale = u.weapon === 'broom'
            ? (vis.isLeader ? 0.68 : 0.60)
            : (vis.isLeader ? 0.56 : 0.48);
          vis.weaponSprite.setScale(weaponScale);
          vis.weaponSprite.setVisible(true);
          vis.weaponSprite.setFlipX(dir < 0);
          vis.weaponSprite.setOrigin(dir >= 0 ? 0.18 : 0.82, 0.82);

          let swingAngle = isMoving ? Math.sin(vis.walkPhase) * 0.22 * dir : 0;
          let wOffX = 0;
          let wOffY = 0;
          if (vis.swingTimer > 0) {
            const prog = 1 - vis.swingTimer / vis.swingDuration;
            if (prog < 0.28) {
              // ช่วงง้างถอยหลัง
              const t = prog / 0.28;
              swingAngle = -1.05 * t * dir;
              wOffX = -5 * t * dir;
              wOffY = -6 * t;
            } else if (prog < 0.72) {
              // ช่วงฟาดเหวี่ยงลงเต็มแรง
              const t = (prog - 0.28) / 0.44;
              swingAngle = (-1.05 + 2.65 * t) * dir;
              wOffX = (-5 + 14 * t) * dir;
              wOffY = -6 + 10 * t;
            } else {
              // ช่วงดึงอาวุธกลับสู่ท่าการ์ด
              const t = (prog - 0.72) / 0.28;
              swingAngle = 1.60 * (1 - t) * dir;
              wOffX = 9 * (1 - t) * dir;
              wOffY = 4 * (1 - t);
            }
          }
          vis.weaponSprite.setPosition(
            (vis.isLeader ? 17 : 13) * dir + wOffX,
            (vis.isLeader ? -34 : -26) + bobY + wOffY
          );
          vis.weaponSprite.setRotation(swingAngle);
        } else {
          vis.weaponSprite.setVisible(false);
        }

        // อัปเดตหลอดเลือด เกราะ (แยกสีตามเทียร์ T1/T2/T3) วงแหวนเลือก ออร่าบัฟ และดาวสตัน
        const hpRatio = Phaser.Math.Clamp(u.hp / Math.max(1, u.maxHp), 0, 1);
        vis.hpFill.setDisplaySize(Math.max(1, vis.hpW * hpRatio), 5);
        const armorId = u.armor || (u.hasJacket ? 'jacket' : null);
        if (armorId) {
          vis.jacketBadge.setVisible(true);
          vis.jacketBadge.setText(armorId === 'kendoVest' ? '🛡★' : armorId === 'workCoat' ? '🛡+' : '🛡');
        } else {
          vis.jacketBadge.setVisible(false);
        }
        vis.selectRing.setVisible(this.selectedUnitIds.has(u.id));

        const hasBuff = u.buffAtkTimer > 0 || u.buffDefTimer > 0 || u.buffSpdTimer > 0;
        vis.auraRing.setVisible(vis.isLeader || hasBuff);
        if (hasBuff) {
          const pulse = 1 + Math.sin(this.simTime * 10) * 0.12;
          vis.auraRing.setScale(pulse);
        } else {
          vis.auraRing.setScale(1);
        }

        if (u.stunTimer > 0) {
          vis.stunText.setVisible(true);
          vis.stunText.setX(Math.sin(this.simTime * 16) * 6);
        } else {
          vis.stunText.setVisible(false);
        }
      }

      // ลบ visual ของยูนิตที่ตายแล้ว และตัดออกจากรายการที่เลือก
      this.unitVisuals.forEach(function (vis, uid) {
        if (!aliveIds.has(uid)) {
          vis.container.destroy();
          this.unitVisuals.delete(uid);
          this.selectedUnitIds.delete(uid);
        }
      }.bind(this));

      // 2. อัปเดตวงยึดโซน ป้ายชื่อ และหลอดเลือดฐานทั้ง 9 แห่ง
      this.zoneOverlayGfx.clear();
      const capW = CONFIG.COMBAT.captureRadius * 2 * CONFIG.ISO_SCALE_X;
      const capH = CONFIG.COMBAT.captureRadius * 2 * CONFIG.ISO_SCALE_Y;

      for (let i = 0; i < this.state.zones.length; i++) {
        const z = this.state.zones[i];
        const zVis = this.zoneVisuals.get(z.id);
        const iso = this.worldToIso(z.x, z.y);

        let ownerColor = 0x94a3b8;
        if (z.owner !== null) {
          const sCfg = CONFIG.SCHOOLS[this.state.players[z.owner].school];
          ownerColor = sCfg.colorHex;
        }

        // วาดวงรัศมียึดโซนกลาง (115px Isometric)
        if (z.type !== 'school') {
          this.zoneOverlayGfx.lineStyle(2.5, ownerColor, 0.72);
          this.zoneOverlayGfx.strokeEllipse(iso.x, iso.y, capW, capH);
          this.zoneOverlayGfx.fillStyle(ownerColor, 0.10);
          this.zoneOverlayGfx.fillEllipse(iso.x, iso.y, capW, capH);

          // ถ้ากำลังถูกยึด วาดวงความคืบหน้าซ้อน
          if (z.captureProgress > 0 && z.captureOwner !== null) {
            const capColor = CONFIG.SCHOOLS[this.state.players[z.captureOwner].school].colorHex;
            this.zoneOverlayGfx.lineStyle(4, capColor, 0.95);
            this.zoneOverlayGfx.strokeEllipse(iso.x, iso.y, capW * z.captureProgress, capH * z.captureProgress);
          }
        }

        if (!zVis) continue;
        zVis.ownerDot.setFillStyle(ownerColor);

        if (z.type === 'school') {
          const hpRatio = Phaser.Math.Clamp(z.hp / Math.max(1, z.maxHp), 0, 1);
          zVis.barFill.setDisplaySize(Math.max(0, 114 * hpRatio), 6);
          zVis.barFill.setFillStyle(hpRatio > 0.35 ? ownerColor : 0xef4444);
          if (z.hp <= 0) {
            zVis.sprite.setTint(0x475569);
            zVis.sprite.setAlpha(0.65);
            zVis.titleTxt.setText(zVis.baseName + ' (แตก)');
          } else {
            zVis.sprite.clearTint();
            zVis.sprite.setAlpha(1);
            zVis.titleTxt.setText(zVis.baseName);
          }
        } else {
          if (z.captureProgress > 0 && z.captureOwner !== null) {
            const capColor = CONFIG.SCHOOLS[this.state.players[z.captureOwner].school].colorHex;
            zVis.barFill.setDisplaySize(Math.max(2, 114 * z.captureProgress), 6);
            zVis.barFill.setFillStyle(capColor);
          } else if (z.owner !== null) {
            zVis.barFill.setDisplaySize(114, 6);
            zVis.barFill.setFillStyle(ownerColor);
          } else {
            zVis.barFill.setDisplaySize(0, 6);
          }
        }
      }
    }

    // อัปเดตข้อมูลบน HUD แนวนอน (เวลา เงิน คน ป้าย 4 โรงเรียน สกิล ร้านค้า)
    refreshHUD() {
      const p = this.state.players[this.humanSlot];
      const mins = Math.floor(this.state.timeLeft / 60);
      const secs = Math.floor(this.state.timeLeft % 60);
      this.timerText.setText('⏱ ' + String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0'));
      this.cashText.setText('💰 ' + Math.floor(p.cash) + '฿');

      const unitCount = LOGIC.getUnitCount(this.state, this.humanSlot);
      const popCap = LOGIC.getPopCap(this.state, this.humanSlot, this.mapData, CONFIG);
      this.popText.setText('👥 ' + unitCount + '/' + popCap);

      // อัปเดตป้ายสถานะ 4 โรงเรียน
      for (let slot = 0; slot < 4; slot++) {
        const pl = this.state.players[slot];
        const pill = this.schoolPills[slot];
        let zCount = 0;
        let baseHp = 0;
        for (let i = 0; i < this.state.zones.length; i++) {
          const z = this.state.zones[i];
          if (z.owner === slot) {
            zCount++;
            if (z.type === 'school') baseHp = Math.round(z.hp);
          }
        }
        if (pl.alive) {
          pill.txt.setText(pill.schoolCfg.emoji + ' โซน ' + zCount + ' · HP ' + baseHp);
          pill.bg.setAlpha(0.95);
        } else {
          pill.txt.setText(pill.schoolCfg.emoji + ' แตกแล้ว ✗');
          pill.bg.setAlpha(0.45);
        }
      }

      // อัปเดตปุ่มสกิลหัวโจก
      const schoolCfg = CONFIG.SCHOOLS[p.school];
      const hasLeader = this.state.units.some(function (u) {
        return u.owner === this.humanSlot && u.role === 'leader';
      }.bind(this));

      if (!p.alive) {
        this.skillBtnLabel.setText('ฐานโรงเรียนแตกแล้ว (โหมดผู้ชม)');
        this.skillBtnBg.setFillStyle(0x334155, 0.8);
      } else if (!hasLeader) {
        this.skillBtnLabel.setText('👑 หัวโจกกำลังเกิดใหม่ (' + Math.ceil(p.leaderRespawnTimer) + ' วิ)');
        this.skillBtnBg.setFillStyle(0x475569, 0.9);
      } else if (p.skillCooldown > 0) {
        this.skillBtnLabel.setText(schoolCfg.emoji + ' ' + schoolCfg.skill.name + ' (รอ ' + Math.ceil(p.skillCooldown) + ' วิ)');
        this.skillBtnBg.setFillStyle(0x475569, 0.9);
      } else {
        this.skillBtnLabel.setText(schoolCfg.emoji + ' ' + schoolCfg.skill.name + ' (Q) — พร้อมใช้!');
        this.skillBtnBg.setFillStyle(0xdc2626, 0.98);
      }

      // อัปเดตสถานะความพร้อมของปุ่มร้านค้าทั้ง 6 ช่อง
      for (let i = 0; i < this.shopButtons.length; i++) {
        const sb = this.shopButtons[i];
        const canAfford = p.alive && p.cash >= sb.price && (sb.itemId !== 'recruit' || unitCount < popCap);
        sb.container.setAlpha(canAfford ? 1 : 0.52);
        sb.priceTxt.setColor(canAfford ? '#facc15' : '#f87171');
      }

      this.refreshSelectionText();
      if (this.shopModalContainer && this.shopModalContainer.visible) {
        this.refreshShopModalState();
      }
    }

    refreshSelectionText() {
      const selected = this.state.units.filter(function (u) {
        return u.owner === this.humanSlot && this.selectedUnitIds.has(u.id);
      }.bind(this));

      if (selected.length === 0) {
        this.selectionInfoText.setText('ยังไม่ได้เลือกตัวละคร (ซื้อของจะให้หัวโจกอัตโนมัติ)');
        return;
      }
      if (selected.length === 1) {
        const u = selected[0];
        const schoolCfg = CONFIG.SCHOOLS[this.state.players[this.humanSlot].school];
        const title = u.role === 'leader' ? '👑 ' + schoolCfg.leaderName : '👤 นักเรียน #' + u.id;
        const wItem = u.weapon ? CONFIG.SHOP_ITEMS[u.weapon] : null;
        const aId = u.armor || (u.hasJacket ? 'jacket' : null);
        const aItem = aId ? CONFIG.SHOP_ITEMS[aId] : null;
        const wStr = wItem ? '⚔️ ' + wItem.shortName : '✊ มือเปล่า';
        const aStr = aItem ? ' · 🛡 ' + aItem.shortName : '';
        const sStr = u.hasShoes ? ' 👟' : '';
        this.selectionInfoText.setText(title + ' · HP ' + Math.round(u.hp) + '/' + u.maxHp + ' · ' + wStr + aStr + sStr);
        return;
      }
      const hasL = selected.some(function (u) { return u.role === 'leader'; });
      const armedCount = selected.filter(function (u) { return Boolean(u.weapon); }).length;
      const armoredCount = selected.filter(function (u) { return Boolean(u.armor || u.hasJacket); }).length;
      this.selectionInfoText.setText(
        (hasL ? '👑 หัวโจก + ' : '👥 ') + 'เลือก ' + selected.length + ' คน · ⚔️ ' + armedCount + ' · 🛡 ' + armoredCount
      );
    }

    // วาด Minimap ทรงข้าวหลามตัด Isometric + จุดโซน + จุดยูนิต + กรอบกล้องปัจจุบัน
    drawMinimap() {
      const gfx = this.minimapGfx;
      gfx.clear();

      const cx = this.minimapCenter.x;
      const cy = this.minimapCenter.y;
      const hw = this.minimapHalfW;
      const hh = this.minimapHalfH;
      const S = CONFIG.WORLD_SIZE;

      function toMM(wx, wy) {
        const nx = (wx - wy) / S;
        const ny = (wx + wy) / S - 1;
        return { x: cx + nx * hw, y: cy + ny * hh };
      }

      // พื้นข้าวหลามตัดของ Minimap
      gfx.fillStyle(0x274c2e, 1);
      gfx.beginPath();
      gfx.moveTo(cx, cy - hh);
      gfx.lineTo(cx + hw, cy);
      gfx.lineTo(cx, cy + hh);
      gfx.lineTo(cx - hw, cy);
      gfx.closePath();
      gfx.fillPath();
      gfx.lineStyle(1.5, 0x64748b, 0.9);
      gfx.strokePath();

      // เส้นถนนบาง ๆ บน Minimap
      gfx.lineStyle(1, 0x94a3b8, 0.4);
      for (let i = 0; i < this.mapData.roads.length; i++) {
        const r = this.mapData.roads[i];
        const a = toMM(r.from.x, r.from.y);
        const b = toMM(r.to.x, r.to.y);
        gfx.lineBetween(a.x, a.y, b.x, b.y);
      }

      // โซนทั้ง 9 แห่ง
      for (let i = 0; i < this.state.zones.length; i++) {
        const z = this.state.zones[i];
        const pt = toMM(z.x, z.y);
        let col = 0xcbd5e1;
        if (z.owner !== null) {
          col = CONFIG.SCHOOLS[this.state.players[z.owner].school].colorHex;
        }
        const rad = z.type === 'school' ? 5 : z.type === 'center' ? 4.5 : 3.5;
        gfx.fillStyle(col, z.type === 'school' && z.hp <= 0 ? 0.35 : 1);
        gfx.fillCircle(pt.x, pt.y, rad);
      }

      // จุดยูนิตทุกตัว
      for (let i = 0; i < this.state.units.length; i++) {
        const u = this.state.units[i];
        const pt = toMM(u.x, u.y);
        const col = CONFIG.SCHOOLS[this.state.players[u.owner].school].colorHex;
        gfx.fillStyle(u.role === 'leader' ? 0xffffff : col, 1);
        gfx.fillCircle(pt.x, pt.y, u.role === 'leader' ? 3 : 2);
      }

      // กรอบกล้องปัจจุบันบน Minimap (Review Focus 5)
      const wv = this.mainCam.worldView;
      const cTL = MAPS_API.isoToWorld(wv.x, wv.y, CONFIG);
      const cBR = MAPS_API.isoToWorld(wv.right, wv.bottom, CONFIG);
      const mmTL = toMM(cTL.x, cTL.y);
      const mmBR = toMM(cBR.x, cBR.y);
      const cTR = MAPS_API.isoToWorld(wv.right, wv.y, CONFIG);
      const cBL = MAPS_API.isoToWorld(wv.x, wv.bottom, CONFIG);
      const mmTR = toMM(cTR.x, cTR.y);
      const mmBL = toMM(cBL.x, cBL.y);

      const minX = Phaser.Math.Clamp(Math.min(mmTL.x, mmTR.x, mmBL.x, mmBR.x), cx - hw, cx + hw);
      const maxX = Phaser.Math.Clamp(Math.max(mmTL.x, mmTR.x, mmBL.x, mmBR.x), cx - hw, cx + hw);
      const minY = Phaser.Math.Clamp(Math.min(mmTL.y, mmTR.y, mmBL.y, mmBR.y), cy - hh, cy + hh);
      const maxY = Phaser.Math.Clamp(Math.max(mmTL.y, mmTR.y, mmBL.y, mmBR.y), cy - hh, cy + hh);

      gfx.lineStyle(1.5, 0xffffff, 0.95);
      gfx.strokeRect(minX, minY, Math.max(8, maxX - minX), Math.max(6, maxY - minY));
    }
  }

  root.SchoolClashGameScene = GameScene;
})(typeof window !== 'undefined' ? window : globalThis);
