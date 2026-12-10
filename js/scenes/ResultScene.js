// ฉากสรุปผลการแข่งขัน (ResultScene) — แสดงอันดับ 4 โรงเรียน รูปโปรไฟล์หัวโจก สถิติ และปุ่มเล่นต่อ (Phase 3)
(function (root) {
  'use strict';

  const CONFIG = root.SchoolClashConfig;
  const FONT_FAMILY = 'Kanit, sans-serif';

  function playSfx(name) {
    if (root.SchoolClashSFX && typeof root.SchoolClashSFX.play === 'function') {
      root.SchoolClashSFX.play(name);
    }
  }

  class ResultScene extends Phaser.Scene {
    constructor() {
      super({ key: 'ResultScene' });
    }

    init(data) {
      this.resultData = data || {};
    }

    create() {
      const W = CONFIG.GAME_WIDTH;
      const H = CONFIG.GAME_HEIGHT;
      const cx = W / 2;
      const d = this.resultData;
      const rankings = Array.isArray(d.rankings) ? d.rankings : [];
      const humanSlot = typeof d.humanSlot === 'number' ? d.humanSlot : 0;
      const winnerSlot = typeof d.winnerSlot === 'number' ? d.winnerSlot : (rankings[0] ? rankings[0].slot : 0);
      const isWin = winnerSlot === humanSlot;

      this.add.rectangle(cx, H / 2, W, H, 0x0b1220);

      const panel = this.add.rectangle(cx, H / 2, 920, 620, 0x0f172a, 0.98)
        .setStrokeStyle(3, isWin ? 0xfacc15 : 0x38bdf8, 1);

      const winRank = rankings.find(function (r) { return r.slot === winnerSlot; }) || rankings[0];
      const winSchool = winRank ? CONFIG.SCHOOLS[winRank.school] : CONFIG.SCHOOLS.lightning;

      // รูปโปรไฟล์ผู้ชนะ + หัวข้อ
      if (winSchool) {
        const winPort = this.add.image(cx - 335, 134, 'portrait_' + winSchool.id);
        winPort.setDisplaySize(96, 96);
      }

      this.add.text(cx + 28, 114, isWin ? '🏆 ชัยชนะ! ครองย่านโรงเรียนสำเร็จ!' : '🏁 จบการแข่งขัน!', {
        fontFamily: FONT_FAMILY,
        fontSize: '36px',
        fontStyle: '800',
        color: isWin ? '#facc15' : '#38bdf8'
      }).setOrigin(0.5);

      const elapsed = typeof d.elapsedSec === 'number' ? Math.max(0, Math.floor(d.elapsedSec)) : 0;
      const mm = String(Math.floor(elapsed / 60)).padStart(2, '0');
      const ss = String(elapsed % 60).padStart(2, '0');
      const mapLabel = d.mapName || 'ย่านวิทยาเขตกลาง';

      this.add.text(
        cx + 28,
        158,
        'ผู้ชนะ: ' + winSchool.emoji + ' ' + winSchool.name + (winRank && winRank.name ? ' (' + winRank.name + ')' : '') +
        '  ·  สนาม: ' + mapLabel + '  ·  เวลา: ' + mm + ':' + ss,
        { fontFamily: FONT_FAMILY, fontSize: '16px', color: '#cbd5e1' }
      ).setOrigin(0.5);

      // หัวตาราง 4 โรงเรียน
      const colX = { rank: cx - 375, port: cx - 315, school: cx - 268, zones: cx + 70, kills: cx + 150, units: cx + 230, status: cx + 335 };
      const hdrStyle = { fontFamily: FONT_FAMILY, fontSize: '14px', fontStyle: '700', color: '#94a3b8' };
      this.add.text(colX.rank, 214, 'อันดับ', hdrStyle).setOrigin(0.5);
      this.add.text(colX.school, 214, 'โรงเรียน / ผู้คุมทัพ', hdrStyle).setOrigin(0, 0.5);
      this.add.text(colX.zones, 214, 'โซน', hdrStyle).setOrigin(0.5);
      this.add.text(colX.kills, 214, 'คิล', hdrStyle).setOrigin(0.5);
      this.add.text(colX.units, 214, 'กำลังพล', hdrStyle).setOrigin(0.5);
      this.add.text(colX.status, 214, 'สถานะฐาน', hdrStyle).setOrigin(0.5);

      const rowStyle = { fontFamily: FONT_FAMILY, fontSize: '17px', fontStyle: '600', color: '#f8fafc' };
      for (let i = 0; i < rankings.length; i++) {
        const r = rankings[i];
        const cfg = CONFIG.SCHOOLS[r.school];
        const ry = 268 + i * 74;

        this.add.rectangle(cx, ry, 836, 62, r.slot === humanSlot ? 0x1e3a5f : 0x1e293b, 0.96)
          .setStrokeStyle(2, r.slot === humanSlot ? 0xfacc15 : cfg.colorHex, 0.95);

        const medal = i === 0 ? '🥇 #1' : (i === 1 ? '🥈 #2' : (i === 2 ? '🥉 #3' : '#4'));
        this.add.text(colX.rank, ry, medal, {
          fontFamily: FONT_FAMILY, fontSize: '18px', fontStyle: '800', color: i === 0 ? '#facc15' : '#e2e8f0'
        }).setOrigin(0.5);

        const pImg = this.add.image(colX.port, ry, 'portrait_' + cfg.id);
        pImg.setDisplaySize(46, 46);

        const playerTag = (r.name || cfg.leaderName) + (r.slot === humanSlot ? ' (คุณ)' : '');
        this.add.text(colX.school, ry - 10, cfg.emoji + ' ' + cfg.name, {
          fontFamily: FONT_FAMILY, fontSize: '16px', fontStyle: '800', color: '#f8fafc'
        }).setOrigin(0, 0.5);
        this.add.text(colX.school, ry + 12, playerTag, {
          fontFamily: FONT_FAMILY, fontSize: '13px', color: '#94a3b8'
        }).setOrigin(0, 0.5);

        this.add.text(colX.zones, ry, String(r.zonesOwned), rowStyle).setOrigin(0.5);
        this.add.text(colX.kills, ry, String(r.kills), rowStyle).setOrigin(0.5);
        this.add.text(colX.units, ry, String(r.unitCount), rowStyle).setOrigin(0.5);
        this.add.text(colX.status, ry, r.alive ? 'รอด (' + r.baseHp + ' HP)' : '💥 แตกแล้ว', {
          fontFamily: FONT_FAMILY, fontSize: '15px', fontStyle: '700', color: r.alive ? '#4ade80' : '#f87171'
        }).setOrigin(0.5);
      }

      // ปุ่มการทำงานด้านล่าง
      const isOnline = d.mode === 'online';
      this.makeButton(cx - 255, 606, 230, 52, isOnline ? '🌐 กลับห้องออนไลน์' : '🔄 เล่นอีกครั้ง', 0x16a34a, function () {
        playSfx('click');
        if (isOnline) {
          this.scene.start('LobbyScene', { playerName: d.playerName || 'หัวโจกหน้าใหม่' });
        } else {
          this.scene.start('GameScene', {
            mode: 'offline',
            playerName: d.playerName || 'หัวโจกหน้าใหม่',
            schoolId: d.schoolId || 'lightning',
            botLevel: d.botLevel || 'normal',
            mapId: d.mapId || 'map01'
          });
        }
      }.bind(this));

      this.makeButton(cx, 606, 230, 52, '🏫 เปลี่ยนโรงเรียน', 0x2563eb, function () {
        playSfx('click');
        this.scene.start('SelectScene', {
          playerName: d.playerName || 'หัวโจกหน้าใหม่',
          schoolId: d.schoolId || 'lightning',
          botLevel: d.botLevel || 'normal',
          mapId: d.mapId || 'map01'
        });
      }.bind(this));

      this.makeButton(cx + 255, 606, 230, 52, '🏠 เมนูหลัก', 0x475569, function () {
        playSfx('click');
        this.scene.start('MenuScene', {
          playerName: d.playerName || 'หัวโจกหน้าใหม่',
          botLevel: d.botLevel || 'normal'
        });
      }.bind(this));

      playSfx(isWin ? 'victory' : 'defeat');
    }

    makeButton(x, y, w, h, text, fillColor, onClick) {
      const container = this.add.container(x, y);
      const bg = this.add.rectangle(0, 0, w, h, fillColor, 0.96)
        .setStrokeStyle(2, 0x94a3b8, 0.8)
        .setInteractive({ useHandCursor: true });
      const label = this.add.text(0, 0, text, {
        fontFamily: FONT_FAMILY, fontSize: '16px', fontStyle: '700', color: '#f8fafc'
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

  root.SchoolClashResultScene = ResultScene;
})(typeof window !== 'undefined' ? window : globalThis);
