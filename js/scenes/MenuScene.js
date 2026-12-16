// ฉากเมนูหลัก (MenuScene) — ตั้งชื่อผู้เล่น, เลือกระดับบอท, เข้าเล่นออฟไลน์/ออนไลน์ และหน้าวิธีเล่น (Phase 3 & 6)
(function (root) {
  'use strict';

  const CONFIG = root.SchoolClashConfig;
  const FONT_FAMILY = 'Kanit, sans-serif';

  function playSfx(name) {
    if (root.SchoolClashSFX && typeof root.SchoolClashSFX.play === 'function') {
      root.SchoolClashSFX.play(name);
    }
  }

  class MenuScene extends Phaser.Scene {
    constructor() {
      super({ key: 'MenuScene' });
    }

    init(data) {
      this.playerName = (data && data.playerName) || this.loadSavedName();
      this.botLevel = (data && data.botLevel) || 'normal';
    }

    loadSavedName() {
      try {
        return (root.localStorage && root.localStorage.getItem('sc_player_name')) || 'หัวโจกหน้าใหม่';
      } catch (_) {
        return 'หัวโจกหน้าใหม่';
      }
    }

    savePlayerName(name) {
      const clean = String(name || '').trim().slice(0, 16) || 'หัวโจกหน้าใหม่';
      this.playerName = clean;
      try {
        if (root.localStorage) root.localStorage.setItem('sc_player_name', clean);
      } catch (_) {}
      return clean;
    }

    create() {
      const W = CONFIG.GAME_WIDTH;
      const H = CONFIG.GAME_HEIGHT;
      const cx = W / 2;

      // พื้นหลังสนามจำลองเข้มพร้อมกริด Isometric จางๆ
      this.add.rectangle(cx, H / 2, W, H, 0x0b1220);
      const deco = this.add.graphics();
      deco.lineStyle(1, 0x1e293b, 0.7);
      for (let i = -8; i <= 12; i++) {
        deco.lineBetween(i * 140, 0, i * 140 + 720, H);
        deco.lineBetween(i * 140, H, i * 140 + 720, 0);
      }
      deco.fillStyle(0x1e293b, 0.55);
      deco.fillRoundedRect(cx - 460, 44, 920, 632, 24);
      deco.lineStyle(2.5, 0x334155, 0.9);
      deco.strokeRoundedRect(cx - 460, 44, 920, 632, 24);

      // แถวภาพโปรไฟล์ 4 หัวโจกประดับด้านบน (เว้นขอบขวาบนให้ปุ่มเสียงไม่ซ้อนทับ)
      const schoolIds = CONFIG.SCHOOL_ORDER;
      for (let i = 0; i < schoolIds.length; i++) {
        const sid = schoolIds[i];
        const cfg = CONFIG.SCHOOLS[sid];
        const px = cx - 255 + i * 170;
        const py = 134;
        const pImg = this.add.image(px, py, 'portrait_' + sid);
        pImg.setDisplaySize(76, 76);
        this.add.text(px, py + 48, cfg.emoji + ' ' + cfg.leaderName, {
          fontFamily: FONT_FAMILY, fontSize: '13px', fontStyle: '700', color: cfg.color
        }).setOrigin(0.5);
      }

      // หัวเรื่องเกม
      this.add.text(cx, 224, '⚡ ศึกโรงเรียน — SCHOOL CLASH', {
        fontFamily: FONT_FAMILY,
        fontSize: '44px',
        fontStyle: '800',
        color: '#facc15',
        stroke: '#020617',
        strokeThickness: 6
      }).setOrigin(0.5);

      this.add.text(cx, 266, 'เกมกลยุทธ์ Isometric RTS 4 โรงเรียน · เริ่มเท่าเทียมมือเปล่า · อัปเกรดอาวุธ & เกราะ · เล่นฟรีได้ทั้งออฟไลน์และออนไลน์', {
        fontFamily: FONT_FAMILY,
        fontSize: '15px',
        fontStyle: '500',
        color: '#cbd5e1'
      }).setOrigin(0.5);

      // ปุ่มเสียงมุมขวาบนของการ์ด (วางพ้นกรอบรูปโปรไฟล์ชัดเจน)
      this.soundBtn = this.makeButton(cx + 382, 76, 128, 34, this.getSoundLabel(), 0x334155, function () {
        if (root.SchoolClashSFX) {
          root.SchoolClashSFX.unlock();
          root.SchoolClashSFX.toggleMute();
        }
        this.soundBtn.label.setText(this.getSoundLabel());
        playSfx('click');
      }.bind(this));

      // กล่องแสดงชื่อผู้เล่น (กดแก้ไขได้ผ่านช่องกรอก DOM ด้านบนหรือคลิกปุ่มแก้ไข)
      this.add.text(cx - 210, 326, 'ชื่อผู้เล่น:', {
        fontFamily: FONT_FAMILY, fontSize: '16px', fontStyle: '700', color: '#fef08a'
      }).setOrigin(1, 0.5);

      this.nameBoxBg = this.add.rectangle(cx - 48, 326, 290, 42, 0x0f172a, 0.96)
        .setStrokeStyle(2, 0xf59e0b, 0.9)
        .setInteractive({ useHandCursor: true });
      this.nameDisplayTxt = this.add.text(cx - 48, 326, this.playerName, {
        fontFamily: FONT_FAMILY, fontSize: '18px', fontStyle: '700', color: '#f8fafc'
      }).setOrigin(0.5);

      const editNameBtn = this.makeButton(cx + 162, 326, 110, 42, '✏️ เปลี่ยนชื่อ', 0x475569, function () {
        playSfx('click');
        this.openNameDock();
      }.bind(this));
      this.nameBoxBg.on('pointerdown', function () {
        playSfx('click');
        this.openNameDock();
      }.bind(this));

      // ปุ่มเลือกระดับความยากบอท
      this.add.text(cx - 210, 386, 'ระดับบอท:', {
        fontFamily: FONT_FAMILY, fontSize: '16px', fontStyle: '700', color: '#94a3b8'
      }).setOrigin(1, 0.5);

      this.diffButtons = [];
      const diffDefs = [
        { id: 'easy', label: 'ง่าย (ชิล)', color: 0x15803d },
        { id: 'normal', label: 'ปกติ (สมดุล)', color: 0x1d4ed8 },
        { id: 'hard', label: 'โหด (ไว/เก่ง)', color: 0xb91c1c }
      ];
      for (let i = 0; i < diffDefs.length; i++) {
        const d = diffDefs[i];
        const bx = cx - 122 + i * 158;
        const btn = this.makeButton(bx, 386, 144, 38, d.label, d.color, function () {
          playSfx('click');
          this.botLevel = d.id;
          this.refreshDiffButtons();
        }.bind(this));
        this.diffButtons.push({ id: d.id, color: d.color, bg: btn.bg, label: btn.label });
      }
      this.refreshDiffButtons();

      // ปุ่มหลัก 3 ปุ่ม
      this.makeButton(cx - 190, 474, 350, 64, '⚔️ เล่นออฟไลน์ (เลือกโรงเรียน & แผนที่)', 0xd97706, function () {
        this.syncNameFromDom();
        playSfx('click');
        this.hideDomDock();
        this.scene.start('SelectScene', {
          playerName: this.playerName,
          botLevel: this.botLevel
        });
      }.bind(this), '18px');

      this.makeButton(cx + 190, 474, 350, 64, '🌐 เล่นออนไลน์กับเพื่อน (Firebase ฟรี)', 0x2563eb, function () {
        this.syncNameFromDom();
        playSfx('click');
        this.hideDomDock();
        this.scene.start('LobbyScene', {
          playerName: this.playerName,
          botLevel: this.botLevel
        });
      }.bind(this), '18px');

      this.makeButton(cx - 270, 558, 244, 48, '📖 วิธีเล่น & คีย์ลัด', 0x334155, function () {
        playSfx('click');
        this.hideDomDock();
        this.howToContainer.setVisible(true);
      }.bind(this), '15px');

      const rpgBtn = this.makeButton(cx, 558, 272, 52, '🔥 ผจญภัย 3D (RPG · ใหม่!)', 0x7c3aed, function () {
        this.syncNameFromDom();
        this.savePlayerName(this.playerName);
        playSfx('click');
        this.hideDomDock();
        if (root.location) {
          root.location.href = './rpg.html';
        }
      }.bind(this), '16px');
      rpgBtn.bg.setStrokeStyle(2.5, 0xfacc15, 1);

      this.makeButton(cx + 270, 558, 244, 48, '⚡ เล่นด่วน RTS (สายฟ้า)', 0x16a34a, function () {
        this.syncNameFromDom();
        playSfx('click');
        this.hideDomDock();
        this.scene.start('GameScene', {
          mode: 'offline',
          playerName: this.playerName,
          schoolId: 'lightning',
          botLevel: this.botLevel,
          mapId: 'map01'
        });
      }.bind(this), '15px');

      // แถบสถานะล่างสุด
      const onlineReady = !!(root.SchoolClashFirebaseConfig && root.SchoolClashFirebaseConfig.isConfigured());
      this.add.text(
        cx,
        636,
        onlineReady
          ? '🟢 ระบบออนไลน์ Firebase พร้อมเชื่อมต่อ · รองรับ PC, มือถือแนวนอน และ PWA'
          : '🟡 โหมดออฟไลน์พร้อมเล่น 100% · โหมดออนไลน์พร้อมใช้ทันทีหลังใส่ค่า Firebase Spark ฟรีใน js/firebase-config.js',
        { fontFamily: FONT_FAMILY, fontSize: '13px', color: '#94a3b8' }
      ).setOrigin(0.5);

      // หน้าต่างวิธีเล่น (Phase 6 How-To-Play Modal)
      this.createHowToPlayModal();

      // ปลดล็อกเสียง WebAudio เมื่อผู้ใช้คลิกครั้งแรก
      this.input.once('pointerdown', function () {
        if (root.SchoolClashSFX) root.SchoolClashSFX.unlock();
      });

      this.events.once('shutdown', function () {
        this.hideDomDock();
      }.bind(this));
      this.events.once('destroy', function () {
        this.hideDomDock();
      }.bind(this));
    }

    getSoundLabel() {
      const muted = root.SchoolClashSFX && root.SchoolClashSFX.isMuted();
      return muted ? '🔇 เสียง: ปิด' : '🔊 เสียง: เปิด';
    }

    refreshDiffButtons() {
      for (let i = 0; i < this.diffButtons.length; i++) {
        const b = this.diffButtons[i];
        const active = b.id === this.botLevel;
        b.bg.setFillStyle(active ? b.color : 0x1e293b, 1);
        b.bg.setStrokeStyle(2, active ? 0xfacc15 : 0x475569, 1);
      }
    }

    openNameDock() {
      const dock = root.document && root.document.getElementById('sc-name-dock');
      const input = root.document && root.document.getElementById('sc-name-input');
      const okBtn = root.document && root.document.getElementById('sc-name-ok');
      if (!dock || !input) return;

      input.value = this.playerName;
      dock.classList.add('visible');
      input.focus();
      input.select();

      const commit = function () {
        const saved = this.savePlayerName(input.value);
        this.nameDisplayTxt.setText(saved);
        dock.classList.remove('visible');
      }.bind(this);

      input.onkeydown = function (ev) {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          commit();
        } else if (ev.key === 'Escape') {
          dock.classList.remove('visible');
        }
      };
      if (okBtn) {
        okBtn.onclick = commit;
      }
    }

    syncNameFromDom() {
      const input = root.document && root.document.getElementById('sc-name-input');
      const dock = root.document && root.document.getElementById('sc-name-dock');
      if (dock && dock.classList.contains('visible') && input) {
        const saved = this.savePlayerName(input.value);
        this.nameDisplayTxt.setText(saved);
      }
    }

    hideDomDock() {
      const dock = root.document && root.document.getElementById('sc-name-dock');
      if (dock) dock.classList.remove('visible');
      const codeDock = root.document && root.document.getElementById('sc-code-dock');
      if (codeDock) codeDock.classList.remove('visible');
    }

    createHowToPlayModal() {
      const cx = CONFIG.GAME_WIDTH / 2;
      const cy = CONFIG.GAME_HEIGHT / 2;
      this.howToContainer = this.add.container(cx, cy).setDepth(9500).setVisible(false);

      const bgDim = this.add.rectangle(0, 0, CONFIG.GAME_WIDTH, CONFIG.GAME_HEIGHT, 0x020617, 0.8)
        .setInteractive();
      bgDim.on('pointerdown', function () {
        this.howToContainer.setVisible(false);
      }.bind(this));

      const panel = this.add.rectangle(0, 0, 860, 520, 0x0f172a, 0.98)
        .setStrokeStyle(2.5, 0xf59e0b, 1)
        .setInteractive();

      const title = this.add.text(-395, -230, '📖 คู่มือวิธีเล่น ศึกโรงเรียน (School Clash)', {
        fontFamily: FONT_FAMILY, fontSize: '24px', fontStyle: '800', color: '#facc15'
      });

      const closeBtn = this.makeButton(365, -216, 100, 36, '✕ ปิด', 0x475569, function () {
        playSfx('click');
        this.howToContainer.setVisible(false);
      }.bind(this));

      const guideText = [
        '🎯 เป้าหมายการชนะ:',
        '   • ทำลายฐานโรงเรียนศัตรูครบทั้ง 3 แห่ง หรือครองโซนมากที่สุดเมื่อครบ 10 นาที',
        '   • ทุกโรงเรียนเริ่มด้วยค่าพลังเท่ากันและมือเปล่า — ชนะกันด้วยแท็กติก การยึดโซน และการซื้อของ!',
        '',
        '🖱️ การควบคุมบนคอมพิวเตอร์:',
        '   • คลิกซ้าย / ลากกรอบ: เลือกนักเรียน  |  คลิกขวา: สั่งเดิน / ตีศัตรู / ตีฐาน  |  กด F + คลิกซ้าย: เดินบุก (Attack-Move)',
        '   • เลื่อนกล้องดูโซนอื่น: WASD / ปุ่มลูกศร / ลากคลิกขวาค้าง (>12px) / Space+ลากซ้าย / คลิก Minimap',
        '   • คีย์ลัด: E เลือกทั้งหมด · H โฟกัสหัวโจก · Q สกิลหัวโจก · B ร้านอาวุธ · G ร้านเสื้อเกราะ · 1-6 ซื้อด่วน · P พักเกม',
        '',
        '📱 การควบคุมบนมือถือแนวนอน:',
        '   • ใช้ 2 นิ้วลากเพื่อเลื่อนจอ และถ่าง/หุบ 2 นิ้วเพื่อซูมเข้า-ออก (Pinch-to-Zoom)',
        '   • กดปุ่ม "โหมด" มุมซ้ายล่างเพื่อสลับ เลือกตัว / เดิน-ถอย / บุกตี / ลากจอ ได้ด้วยมือเดียว',
        '',
        '🛒 ร้านค้าอาวุธ & เสื้อเกราะ (3 เทียร์):',
        '   • อาวุธ: ไม้หน้าสาม (T1) → กระบองเหล็ก (T2 สตัน) → ไม้กวาดด้ามยาว (T3 ระยะไกล) หรือ ไม้เบสบอล (T3 เจาะเกราะ)',
        '   • เกราะ: แจ็คเก็ตหนา (T1) → เสื้อช็อปบุซับ (T2) → เกราะอกเคนโด้ (T3 ฟื้นเลือด +1/วิ) — ซื้อเทียร์สูงทับเทียร์ต่ำได้'
      ].join('\n');

      const body = this.add.text(-395, -172, guideText, {
        fontFamily: FONT_FAMILY,
        fontSize: '14px',
        color: '#e2e8f0',
        lineSpacing: 6
      });

      this.howToContainer.add([bgDim, panel, title, closeBtn.container, body]);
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
        color: '#f8fafc'
      }).setOrigin(0.5);

      bg.on('pointerover', function () {
        bg.setStrokeStyle(2, 0xfacc15, 1);
      });
      bg.on('pointerout', function () {
        bg.setStrokeStyle(2, 0x94a3b8, 0.75);
      });
      bg.on('pointerdown', function (pointer) {
        if (pointer.rightButtonDown()) return;
        onClick();
      });

      container.add([bg, label]);
      return { container: container, bg: bg, label: label };
    }
  }

  root.SchoolClashMenuScene = MenuScene;
})(typeof window !== 'undefined' ? window : globalThis);
