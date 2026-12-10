// ฉากโหลดทรัพยากร (BootScene) — โหลดภาพ PNG ทั้งหมดของเกม ศึกโรงเรียน (School Clash) และส่งต่อไปหน้าเมนู/ห้องออนไลน์
(function (root) {
  'use strict';

  const CONFIG = root.SchoolClashConfig;
  const FONT_FAMILY = 'Kanit, sans-serif';

  class BootScene extends Phaser.Scene {
    constructor() {
      super({ key: 'BootScene' });
    }

    preload() {
      const cx = CONFIG.GAME_WIDTH / 2;
      const cy = CONFIG.GAME_HEIGHT / 2;

      // พื้นหลังและแถบความคืบหน้าการโหลดภาษาไทย
      this.add.rectangle(cx, cy, CONFIG.GAME_WIDTH, CONFIG.GAME_HEIGHT, 0x0f172a);
      this.add.text(cx, cy - 96, '⚡ ศึกโรงเรียน — School Clash', {
        fontFamily: FONT_FAMILY,
        fontSize: '40px',
        fontStyle: '800',
        color: '#facc15',
        stroke: '#020617',
        strokeThickness: 6
      }).setOrigin(0.5);

      const statusText = this.add.text(cx, cy - 36, 'กำลังเตรียมสนามและตัวละคร...', {
        fontFamily: FONT_FAMILY,
        fontSize: '18px',
        fontStyle: '600',
        color: '#cbd5e1'
      }).setOrigin(0.5);

      const barW = 460;
      const barH = 22;
      this.add.rectangle(cx, cy + 14, barW + 6, barH + 6, 0x1e293b)
        .setStrokeStyle(2, 0x475569);
      const fillBar = this.add.rectangle(cx - barW / 2, cy + 14, 4, barH, 0xf59e0b)
        .setOrigin(0, 0.5);
      const pctText = this.add.text(cx, cy + 48, '0%', {
        fontFamily: FONT_FAMILY,
        fontSize: '15px',
        fontStyle: '700',
        color: '#94a3b8'
      }).setOrigin(0.5);

      this.load.on('progress', function (val) {
        fillBar.width = Math.max(4, Math.round(barW * val));
        pctText.setText(Math.round(val * 100) + '%');
      });

      this.load.on('complete', function () {
        statusText.setText('พร้อมเปิดศึกแล้ว!');
      });

      // 1. อาคารและโซน 9 ไฟล์
      this.load.image('school_red', './assets/buildings/school_red.png');
      this.load.image('school_blue', './assets/buildings/school_blue.png');
      this.load.image('school_green', './assets/buildings/school_green.png');
      this.load.image('school_yellow', './assets/buildings/school_yellow.png');
      this.load.image('infirmary', './assets/buildings/infirmary.png');
      this.load.image('cafeteria', './assets/buildings/cafeteria.png');
      this.load.image('shop_zone', './assets/buildings/shop_zone.png');
      this.load.image('football_field', './assets/buildings/football_field.png');
      this.load.image('tree', './assets/buildings/tree.png');

      // 2. ตัวละครนิ่ง 8 ไฟล์ (ใช้บนการ์ด/UI/จ้างคน)
      this.load.image('student_red', './assets/sprites/student_red.png');
      this.load.image('student_blue', './assets/sprites/student_blue.png');
      this.load.image('student_green', './assets/sprites/student_green.png');
      this.load.image('student_yellow', './assets/sprites/student_yellow.png');
      this.load.image('leader_red', './assets/sprites/leader_red.png');
      this.load.image('leader_blue', './assets/sprites/leader_blue.png');
      this.load.image('leader_green', './assets/sprites/leader_green.png');
      this.load.image('leader_yellow', './assets/sprites/leader_yellow.png');

      // 3. แผ่นสไปรต์แอนิเมชัน 8 เฟรม (idle / walk / attack) 8 ไฟล์
      this.load.spritesheet('student_red_sheet', './assets/sprites/student_red_sheet.png', { frameWidth: 96, frameHeight: 116 });
      this.load.spritesheet('student_blue_sheet', './assets/sprites/student_blue_sheet.png', { frameWidth: 96, frameHeight: 116 });
      this.load.spritesheet('student_green_sheet', './assets/sprites/student_green_sheet.png', { frameWidth: 96, frameHeight: 116 });
      this.load.spritesheet('student_yellow_sheet', './assets/sprites/student_yellow_sheet.png', { frameWidth: 96, frameHeight: 116 });
      this.load.spritesheet('leader_red_sheet', './assets/sprites/leader_red_sheet.png', { frameWidth: 120, frameHeight: 144 });
      this.load.spritesheet('leader_blue_sheet', './assets/sprites/leader_blue_sheet.png', { frameWidth: 120, frameHeight: 144 });
      this.load.spritesheet('leader_green_sheet', './assets/sprites/leader_green_sheet.png', { frameWidth: 120, frameHeight: 144 });
      this.load.spritesheet('leader_yellow_sheet', './assets/sprites/leader_yellow_sheet.png', { frameWidth: 120, frameHeight: 144 });

      // 4. อาวุธ 4 ไฟล์ + ไอคอนร้านค้า 5 ไฟล์
      this.load.image('weapon_wood', './assets/sprites/weapon_wood.png');
      this.load.image('weapon_baton', './assets/sprites/weapon_baton.png');
      this.load.image('weapon_broom', './assets/sprites/weapon_broom.png');
      this.load.image('weapon_baseballBat', './assets/sprites/weapon_baseballBat.png');
      this.load.image('icon_jacket', './assets/icons/icon_jacket.png');
      this.load.image('icon_workCoat', './assets/icons/icon_workCoat.png');
      this.load.image('icon_kendoVest', './assets/icons/icon_kendoVest.png');
      this.load.image('icon_shoes', './assets/icons/icon_shoes.png');
      this.load.image('icon_drink', './assets/icons/icon_drink.png');

      // 5. ภาพโปรไฟล์หัวโจกทั้ง 4 โรงเรียน (Phase 3)
      this.load.image('portrait_lightning', './assets/portraits/portrait_lightning.png');
      this.load.image('portrait_iron', './assets/portraits/portrait_iron.png');
      this.load.image('portrait_flower', './assets/portraits/portrait_flower.png');
      this.load.image('portrait_wisdom', './assets/portraits/portrait_wisdom.png');
    }

    create() {
      // ตรวจพารามิเตอร์ URL ?room=XXXX เพื่อพาผู้เล่นเข้าสู่หน้าห้องออนไลน์โดยตรง
      let roomCode = '';
      let autostart = false;
      try {
        const params = new URLSearchParams(root.location ? root.location.search : '');
        const rawRoom = (params.get('room') || '').trim().replace(/[^0-9]/g, '');
        roomCode = rawRoom.length === 4 ? rawRoom : '';
        autostart = params.get('quick') === '1';
      } catch (_) {}

      const savedName = (function () {
        try {
          return (root.localStorage && root.localStorage.getItem('sc_player_name')) || 'หัวโจกหน้าใหม่';
        } catch (_) {
          return 'หัวโจกหน้าใหม่';
        }
      })();

      if (roomCode && this.scene.get('LobbyScene')) {
        this.scene.start('LobbyScene', {
          playerName: savedName,
          autoJoinCode: roomCode
        });
        return;
      }

      if (autostart) {
        this.scene.start('GameScene', {
          mode: 'offline',
          playerName: savedName,
          schoolId: 'lightning',
          botLevel: 'normal',
          mapId: 'map01'
        });
        return;
      }

      this.scene.start('MenuScene', { playerName: savedName });
    }
  }

  root.SchoolClashBootScene = BootScene;
})(typeof window !== 'undefined' ? window : globalThis);
