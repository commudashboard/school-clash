// ฉากเลือกโรงเรียน หัวโจก แผนที่ และระดับบอท (SelectScene) — Phase 3 & Phase 6
(function (root) {
  'use strict';

  const CONFIG = root.SchoolClashConfig;
  const MAPS_API = root.SchoolClashMaps;
  const FONT_FAMILY = 'Kanit, sans-serif';

  function playSfx(name) {
    if (root.SchoolClashSFX && typeof root.SchoolClashSFX.play === 'function') {
      root.SchoolClashSFX.play(name);
    }
  }

  class SelectScene extends Phaser.Scene {
    constructor() {
      super({ key: 'SelectScene' });
    }

    init(data) {
      this.playerName = (data && data.playerName) || 'หัวโจกหน้าใหม่';
      this.selectedSchool = (data && data.schoolId) || 'lightning';
      this.botLevel = (data && data.botLevel) || 'normal';
      const mapIds = Object.keys(MAPS_API.MAPS);
      this.selectedMapId = (data && data.mapId && MAPS_API.MAPS[data.mapId]) ? data.mapId : mapIds[0];
    }

    create() {
      const W = CONFIG.GAME_WIDTH;
      const H = CONFIG.GAME_HEIGHT;
      const cx = W / 2;

      this.add.rectangle(cx, H / 2, W, H, 0x0b1220);

      // แถบหัวด้านบน
      this.add.rectangle(cx, 38, W, 76, 0x0f172a, 0.96).setStrokeStyle(1.5, 0x334155);
      this.makeButton(86, 38, 128, 40, '← เมนูหลัก', 0x334155, function () {
        playSfx('click');
        this.scene.start('MenuScene', { playerName: this.playerName, botLevel: this.botLevel });
      }.bind(this));

      this.add.text(cx, 28, '🏫 เลือกโรงเรียน หัวโจก และสนามรบ', {
        fontFamily: FONT_FAMILY, fontSize: '26px', fontStyle: '800', color: '#facc15'
      }).setOrigin(0.5);

      this.add.text(cx, 56, 'ผู้เล่น: ' + this.playerName + '  ·  ทุกโรงเรียนเริ่มค่าพลังเท่ากันแบบมือเปล่า ต่างกันเฉพาะสกิลประจำหัวโจก!', {
        fontFamily: FONT_FAMILY, fontSize: '13px', color: '#94a3b8'
      }).setOrigin(0.5);

      // การ์ดเลือก 4 โรงเรียนพร้อมภาพโปรไฟล์และรายละเอียดสกิล
      this.schoolCards = [];
      const order = CONFIG.SCHOOL_ORDER;
      for (let i = 0; i < order.length; i++) {
        const sid = order[i];
        const cfg = CONFIG.SCHOOLS[sid];
        const cardX = 188 + i * 300;
        const cardY = 278;

        const container = this.add.container(cardX, cardY);
        const bg = this.add.rectangle(0, 0, 276, 344, 0x1e293b, 0.96)
          .setStrokeStyle(3, 0x475569)
          .setInteractive({ useHandCursor: true });

        const portrait = this.add.image(0, -96, 'portrait_' + sid);
        portrait.setDisplaySize(124, 124);

        const badge = this.add.text(0, -18, cfg.emoji + ' ' + cfg.name, {
          fontFamily: FONT_FAMILY, fontSize: '20px', fontStyle: '800', color: '#f8fafc'
        }).setOrigin(0.5);

        const leaderTxt = this.add.text(0, 8, 'หัวโจก: ' + cfg.leaderName, {
          fontFamily: FONT_FAMILY, fontSize: '14px', fontStyle: '700', color: cfg.color
        }).setOrigin(0.5);

        const skillBox = this.add.rectangle(0, 74, 246, 98, 0x0f172a, 0.92)
          .setStrokeStyle(1.5, cfg.colorHex, 0.8);

        const skillTitle = this.add.text(0, 42, '⚡ สกิล (Q): ' + cfg.skill.name, {
          fontFamily: FONT_FAMILY, fontSize: '14px', fontStyle: '700', color: '#fef08a'
        }).setOrigin(0.5);

        const skillDesc = this.add.text(0, 82, cfg.skill.description, {
          fontFamily: FONT_FAMILY, fontSize: '12px', color: '#cbd5e1',
          align: 'center', wordWrap: { width: 226 }
        }).setOrigin(0.5);

        const statNote = this.add.text(0, 144, 'เริ่มเกม: 4 คน · มือเปล่า · HP 100 · ATK 10', {
          fontFamily: FONT_FAMILY, fontSize: '11px', color: '#94a3b8'
        }).setOrigin(0.5);

        bg.on('pointerdown', function (pointer) {
          if (pointer.rightButtonDown()) return;
          playSfx('click');
          this.selectedSchool = sid;
          this.refreshCards();
        }.bind(this));

        container.add([bg, portrait, badge, leaderTxt, skillBox, skillTitle, skillDesc, statNote]);
        this.schoolCards.push({ id: sid, bg: bg, colorHex: cfg.colorHex, container: container });
      }
      this.refreshCards();

      // แผงด้านล่าง: เลือกแผนที่ + เลือกระดับบอท + ปุ่มเริ่มเกม
      this.add.rectangle(cx, 590, 1180, 212, 0x0f172a, 0.95)
        .setStrokeStyle(2, 0x334155);

      // เลือกแผนที่ (ดึงรายการแผนที่ทั้งหมดจาก MAPS_API.MAPS อัตโนมัติ)
      this.add.text(90, 514, '🗺️ เลือกสนามรบ:', {
        fontFamily: FONT_FAMILY, fontSize: '16px', fontStyle: '700', color: '#fef08a'
      });

      this.mapButtons = [];
      const mapIds = Object.keys(MAPS_API.MAPS);
      for (let i = 0; i < mapIds.length; i++) {
        const mid = mapIds[i];
        const m = MAPS_API.MAPS[mid];
        const mx = 228 + i * 282;
        const btn = this.makeButton(mx, 566, 266, 62, (i + 1) + '. ' + m.name + '\n' + (m.subtitle || 'สมมาตร 4 มุม · 9 โซน'), 0x1e293b, function () {
          playSfx('click');
          this.selectedMapId = mid;
          this.refreshMapButtons();
        }.bind(this), '13px');
        this.mapButtons.push({ id: mid, bg: btn.bg });
      }
      this.refreshMapButtons();

      // เลือกระดับบอท
      this.add.text(90, 624, '🤖 ระดับบอท:', {
        fontFamily: FONT_FAMILY, fontSize: '15px', fontStyle: '700', color: '#94a3b8'
      });

      this.diffButtons = [];
      const diffs = [
        { id: 'easy', label: 'ง่าย', color: 0x15803d },
        { id: 'normal', label: 'ปกติ', color: 0x1d4ed8 },
        { id: 'hard', label: 'โหด', color: 0xb91c1c }
      ];
      for (let i = 0; i < diffs.length; i++) {
        const d = diffs[i];
        const btn = this.makeButton(264 + i * 114, 636, 102, 34, d.label, d.color, function () {
          playSfx('click');
          this.botLevel = d.id;
          this.refreshDiffButtons();
        }.bind(this), '13px');
        this.diffButtons.push({ id: d.id, color: d.color, bg: btn.bg });
      }
      this.refreshDiffButtons();

      // ปุ่มเริ่มศึกใหญ่ด้านขวาล่าง
      this.makeButton(1038, 592, 300, 92, '▶ เปิดศึกเลย!\n(เริ่มแมตช์ 4 โรงเรียน)', 0x16a34a, function () {
        playSfx('skill');
        this.scene.start('GameScene', {
          mode: 'offline',
          playerName: this.playerName,
          schoolId: this.selectedSchool,
          botLevel: this.botLevel,
          mapId: this.selectedMapId
        });
      }.bind(this), '22px');
    }

    refreshCards() {
      for (let i = 0; i < this.schoolCards.length; i++) {
        const c = this.schoolCards[i];
        const active = c.id === this.selectedSchool;
        c.bg.setFillStyle(active ? 0x26354d : 0x1e293b, 0.98);
        c.bg.setStrokeStyle(active ? 4 : 2, active ? 0xfacc15 : c.colorHex, active ? 1 : 0.55);
        c.container.setScale(active ? 1.03 : 0.98);
      }
    }

    refreshMapButtons() {
      for (let i = 0; i < this.mapButtons.length; i++) {
        const b = this.mapButtons[i];
        const active = b.id === this.selectedMapId;
        b.bg.setFillStyle(active ? 0x0f766e : 0x1e293b, 1);
        b.bg.setStrokeStyle(2.5, active ? 0xfacc15 : 0x475569, 1);
      }
    }

    refreshDiffButtons() {
      for (let i = 0; i < this.diffButtons.length; i++) {
        const b = this.diffButtons[i];
        const active = b.id === this.botLevel;
        b.bg.setFillStyle(active ? b.color : 0x1e293b, 1);
        b.bg.setStrokeStyle(2, active ? 0xfacc15 : 0x475569, 1);
      }
    }

    makeButton(x, y, w, h, text, fillColor, onClick, fontSize) {
      const container = this.add.container(x, y);
      const bg = this.add.rectangle(0, 0, w, h, fillColor, 0.96)
        .setStrokeStyle(2, 0x94a3b8, 0.75)
        .setInteractive({ useHandCursor: true });
      const label = this.add.text(0, 0, text, {
        fontFamily: FONT_FAMILY,
        fontSize: fontSize || '14px',
        fontStyle: '700',
        color: '#f8fafc',
        align: 'center'
      }).setOrigin(0.5);

      bg.on('pointerover', function () { bg.setAlpha(1); });
      bg.on('pointerout', function () { bg.setAlpha(0.92); });
      bg.on('pointerdown', function (pointer) {
        if (pointer.rightButtonDown()) return;
        onClick();
      });

      container.add([bg, label]);
      return { container: container, bg: bg, label: label };
    }
  }

  root.SchoolClashSelectScene = SelectScene;
})(typeof window !== 'undefined' ? window : globalThis);
