// ระบบ HUD โลหะมืดสไตล์ RAN Online, ไอคอนสกิล SVG, Radial Cooldown และ Minimap แคชพื้นหลัง (สเปก AGY + Codex)
(function (root) {
  'use strict';

  const CONFIG = root.SchoolClashRpgConfig;
  const MAPS = root.SchoolClashRpgMaps;

  const SKILL_ICON_MAP = Object.freeze({
    'fist:Q': '#ic-fist-q',
    'fist:E': '#ic-fist-e',
    'sword:Q': '#ic-sword-q',
    'sword:E': '#ic-sword-e',
    'spear:Q': '#ic-spear-q',
    'spear:E': '#ic-spear-e'
  });

  const WEAPON_ICON_MAP = Object.freeze({
    fist: '#ic-fist',
    sword: '#ic-sword',
    spear: '#ic-spear'
  });

  function createHud(callbacks) {
    const cb = callbacks || {};

    // แคช DOM References ทั้งหมดครั้งเดียวตอนเริ่มเกม (สเปก Codex)
    const elName = document.getElementById('hud-player-name');
    const elLv = document.getElementById('hud-player-lv');
    const elAvatarUse = document.getElementById('hud-avatar-use');
    const elWallet = document.getElementById('hud-wallet');

    const elHpFill = document.getElementById('bar-hp-fill');
    const elHpText = document.getElementById('bar-hp-text');
    const elMpFill = document.getElementById('bar-mp-fill');
    const elMpText = document.getElementById('bar-mp-text');
    const elSpFill = document.getElementById('bar-sp-fill');
    const elSpText = document.getElementById('bar-sp-text');
    const elExpFill = document.getElementById('bar-exp-fill');
    const elExpText = document.getElementById('bar-exp-text');

    const elTargetBox = document.getElementById('hud-target');
    const elTargetName = document.getElementById('hud-target-name');
    const elTargetState = document.getElementById('hud-target-state');
    const elTargetHpFill = document.getElementById('hud-target-hp-fill');
    const elTargetHpText = document.getElementById('hud-target-hp-text');

    const elZoneName = document.getElementById('hud-zone-name');
    const elCoords = document.getElementById('hud-coords');
    const minimapCanvas = document.getElementById('minimap-canvas');
    const minimapCtx = minimapCanvas ? minimapCanvas.getContext('2d') : null;

    const elLogList = document.getElementById('hud-log-list');
    const elToastWrap = document.getElementById('hud-toast-wrap');
    const elFade = document.getElementById('fade-curtain');
    const elStatDot = document.getElementById('hud-stat-dot');

    const slotHpSub = document.getElementById('slot-hp-sub');
    const slotMpSub = document.getElementById('slot-mp-sub');
    const slotQUse = document.getElementById('slot-q-use');
    const slotQSub = document.getElementById('slot-q-sub');
    const slotQCd = document.getElementById('slot-q-cd');
    const slotEUse = document.getElementById('slot-e-use');
    const slotESub = document.getElementById('slot-e-sub');
    const slotECd = document.getElementById('slot-e-cd');
    const slotDodgeCd = document.getElementById('slot-dodge-cd');
    const mobAtkUse = document.getElementById('mob-atk-use');
    const mobQUse = document.getElementById('mob-q-use');
    const mobEUse = document.getElementById('mob-e-use');

    const weaponBtns = Array.prototype.slice.call(document.querySelectorAll('[data-weapon]'));
    const zoneBtns = Array.prototype.slice.call(document.querySelectorAll('[data-zone]'));

    const upgradeBackdrop = document.getElementById('modal-upgrade');
    const upgradeBody = document.getElementById('modal-upgrade-body');
    const statsBackdrop = document.getElementById('modal-stats');
    const statsBody = document.getElementById('modal-stats-body');
    const helpBackdrop = document.getElementById('modal-help');

    let selectedUpgradeWeapon = 'sword';
    let lastState = null;
    let lastIconWeaponId = null;

    // แคชพื้นหลัง Minimap ต่อโซน + จำกัดอัตราการวาด 12 Hz (สเปก Codex)
    const minimapBgCache = Object.create(null);
    let lastMinimapTime = -1;

    function getMinimapTransform(zone, W, H) {
      const b = zone.bounds;
      const pad = 7;
      const scale = Math.min((W - pad * 2) / (b.maxX - b.minX), (H - pad * 2) / (b.maxZ - b.minZ));
      const ox = (W - (b.maxX - b.minX) * scale) * 0.5;
      const oz = (H - (b.maxZ - b.minZ) * scale) * 0.5;
      return {
        scale: scale,
        toX: function (x) { return ox + (x - b.minX) * scale; },
        toY: function (z) { return oz + (z - b.minZ) * scale; }
      };
    }

    function getZoneMinimapBg(zoneId, W, H) {
      const key = zoneId + ':' + W + 'x' + H;
      if (minimapBgCache[key]) return minimapBgCache[key];
      const off = document.createElement('canvas');
      off.width = W;
      off.height = H;
      const ctx = off.getContext('2d');
      const zone = MAPS.getZone(zoneId);
      const b = zone.bounds;
      const tf = getMinimapTransform(zone, W, H);

      ctx.fillStyle = '#070b12';
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = zone.theme === 'outdoor' ? '#1c2b22' : (zone.theme === 'classroom' ? '#36291e' : '#1f2836');
      ctx.fillRect(tf.toX(b.minX), tf.toY(b.minZ), (b.maxX - b.minX) * tf.scale, (b.maxZ - b.minZ) * tf.scale);
      ctx.strokeStyle = '#515a67';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(tf.toX(b.minX), tf.toY(b.minZ), (b.maxX - b.minX) * tf.scale, (b.maxZ - b.minZ) * tf.scale);

      ctx.fillStyle = '#6c7a8e';
      for (let i = 0; i < zone.colliders.length; i++) {
        const c = zone.colliders[i];
        ctx.fillRect(tf.toX(c.minX), tf.toY(c.minZ), (c.maxX - c.minX) * tf.scale, (c.maxZ - c.minZ) * tf.scale);
      }

      for (let i = 0; i < zone.doors.length; i++) {
        const d = zone.doors[i];
        const r = d.triggerRect;
        ctx.fillStyle = d.targetZone ? '#469cff' : '#d4b06a';
        ctx.fillRect(tf.toX(r.minX), tf.toY(r.minZ), Math.max(4, (r.maxX - r.minX) * tf.scale), Math.max(4, (r.maxZ - r.minZ) * tf.scale));
      }

      minimapBgCache[key] = off;
      return off;
    }

    function drawMinimap(state) {
      if (!minimapCtx || !minimapCanvas) return;
      if (lastMinimapTime >= 0 && state.time - lastMinimapTime < 0.08 && lastMinimapTime <= state.time) return;
      lastMinimapTime = state.time;

      const ctx = minimapCtx;
      const W = minimapCanvas.width;
      const H = minimapCanvas.height;
      const zone = MAPS.getZone(state.zoneId);
      const tf = getMinimapTransform(zone, W, H);

      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(getZoneMinimapBg(state.zoneId, W, H), 0, 0);

      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        if (!e.alive) continue;
        ctx.beginPath();
        ctx.fillStyle = e.type === 'senior_bully' ? '#ef4444' : (e.type === 'wood_doll' ? '#d4b06a' : '#fb923c');
        ctx.arc(tf.toX(e.x), tf.toY(e.z), e.type === 'senior_bully' ? 4.0 : 2.6, 0, Math.PI * 2);
        ctx.fill();
      }

      const px = tf.toX(state.player.x);
      const py = tf.toY(state.player.z);
      ctx.beginPath();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.moveTo(px, py);
      ctx.lineTo(px + Math.sin(state.player.facing) * 8, py + Math.cos(state.player.facing) * 8);
      ctx.stroke();

      ctx.beginPath();
      ctx.fillStyle = '#469cff';
      ctx.arc(px, py, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    function addLog(text, kind) {
      if (!elLogList) return;
      const div = document.createElement('div');
      div.className = 'log-entry ' + (kind || 'system');
      div.textContent = '• ' + text;
      elLogList.appendChild(div);
      while (elLogList.children.length > 18) elLogList.removeChild(elLogList.firstChild);
      elLogList.scrollTop = elLogList.scrollHeight;
    }

    function showToast(text, color) {
      if (!elToastWrap) return;
      const div = document.createElement('div');
      div.className = 'hud-toast';
      if (color) {
        div.style.borderColor = color;
        div.style.color = color;
      }
      div.textContent = text;
      elToastWrap.appendChild(div);
      setTimeout(function () {
        if (div.parentNode) div.parentNode.removeChild(div);
      }, 2600);
    }

    // หน้าต่างตีบวก (+0..+9)
    function renderUpgradeModal(state) {
      if (!upgradeBody || !state) return;
      const p = state.player;
      const wId = CONFIG.WEAPONS[selectedUpgradeWeapon] ? selectedUpgradeWeapon : p.weaponId;
      const w = CONFIG.WEAPONS[wId];
      const curLv = p.upgrades[wId] || 0;
      const curAura = CONFIG.getUpgradeAura(curLv);
      const nextRow = CONFIG.UPGRADE_TABLE[curLv] || null;
      const curPity = p.pity[wId] || 0;

      let tabsHtml = '<div class="weapon-tabs">';
      for (let i = 0; i < CONFIG.WEAPON_ORDER.length; i++) {
        const id = CONFIG.WEAPON_ORDER[i];
        const wd = CONFIG.WEAPONS[id];
        const lv = p.upgrades[id] || 0;
        tabsHtml += '<button type="button" class="weapon-tab' + (id === wId ? ' active' : '') + '" data-up-weapon="' + id + '">' +
          wd.shortName + ' +' + lv + '</button>';
      }
      tabsHtml += '</div>';

      let detailHtml = '<div class="upgrade-card">';
      detailHtml += '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">';
      detailHtml += '<strong style="font-size:16px;color:' + curAura.color + ';">' + w.name + ' +' + curLv + '</strong>';
      detailHtml += '<span style="font-size:12px;color:#cbd5e1;">ออร่า: <strong style="color:' + curAura.color + ';">' + curAura.label + '</strong></span>';
      detailHtml += '</div>';
      detailHtml += '<div style="font-size:12px;color:#93a1b5;margin-bottom:8px;">กระเป๋า: หินตีบวก <strong style="color:#7dd3fc;">' + p.upgradeStones + '</strong> ก้อน · เงิน <strong style="color:#facc15;">' + p.gold + 'G</strong></div>';

      if (nextRow) {
        const nextAura = CONFIG.getUpgradeAura(nextRow.to);
        const guaranteed = curPity >= nextRow.pityMax;
        const canAfford = p.upgradeStones >= nextRow.stones && p.gold >= nextRow.gold;
        detailHtml += '<div style="font-size:13px;line-height:1.6;margin-bottom:10px;">';
        detailHtml += '• ขั้นถัดไป: <strong>+' + nextRow.to + '</strong> (ออร่า <span style="color:' + nextAura.color + ';font-weight:700;">' + nextAura.label + '</span>)<br/>';
        detailHtml += '• โอกาสสำเร็จ: <strong style="color:#4ade80;">' + (guaranteed ? '100% (การันตี Pity!)' : Math.round(nextRow.chance * 100) + '%') + '</strong> · <span style="color:#f4d89b;">ไม่แตก ไม่ลดขั้น</span><br/>';
        detailHtml += '• แต้มสะสม Pity: <strong>' + curPity + ' / ' + nextRow.pityMax + '</strong><br/>';
        detailHtml += '• วัตถุดิบ: ' + nextRow.stones + ' หินตีบวก + ' + nextRow.gold + 'G';
        detailHtml += '</div>';
        detailHtml += '<button type="button" id="btn-do-upgrade" class="primary-btn"' + (canAfford ? '' : ' disabled') + '>ตีบวกเป็น +' + nextRow.to + '</button>';
      } else {
        detailHtml += '<div style="color:#c084fc;font-weight:800;font-size:15px;text-align:center;padding:8px 0;">ตีบวกถึงขั้นสูงสุด +9 ออร่าสายฟ้าม่วง-ทองแล้ว!</div>';
      }
      detailHtml += '</div>';
      detailHtml += '<div style="font-size:11px;color:#93a1b5;">หินตีบวกและเงินหาได้จากการตีหุ่นไม้ Wood Doll ในลานฝึก หรือปราบรุ่นพี่เกเรในห้องเรียน 2/1</div>';

      upgradeBody.innerHTML = tabsHtml + detailHtml;
      const tabBtns = upgradeBody.querySelectorAll('[data-up-weapon]');
      for (let i = 0; i < tabBtns.length; i++) {
        tabBtns[i].addEventListener('click', function () {
          selectedUpgradeWeapon = this.getAttribute('data-up-weapon');
          renderUpgradeModal(lastState);
        });
      }
      const doBtn = document.getElementById('btn-do-upgrade');
      if (doBtn) {
        doBtn.addEventListener('click', function () {
          if (cb.onUpgrade) cb.onUpgrade(wId);
          renderUpgradeModal(lastState);
        });
      }
    }

    // หน้าต่างสเตตัส & ชุดนักเรียน/ร้านยา (C)
    function renderStatsModal(state) {
      if (!statsBody || !state) return;
      const p = state.player;
      const derived = CONFIG.computeDerivedStats(p);

      const statMeta = [
        { key: 'str', label: 'STR (ตีแรง)', val: p.stats.str },
        { key: 'dex', label: 'DEX (คริ/ไว)', val: p.stats.dex },
        { key: 'vit', label: 'VIT (เลือด/เกราะ)', val: p.stats.vit },
        { key: 'int', label: 'INT (สกิล/MP)', val: p.stats.int }
      ];

      let html = '<div style="font-size:13px;margin-bottom:8px;color:#cbd5e1;">';
      html += 'ATK: <strong style="color:#fb923c;">' + derived.atk + '</strong> · DEF: <strong style="color:#7dd3fc;">' + derived.def + '</strong> · CRIT: <strong style="color:#fde047;">' + Math.round(derived.critChance * 100) + '%</strong> · แต้มคงเหลือ: <strong style="color:#4ade80;">' + p.statPoints + '</strong>';
      html += '</div>';

      html += '<div class="stat-grid">';
      for (let i = 0; i < statMeta.length; i++) {
        const s = statMeta[i];
        html += '<div class="stat-card"><div><div style="font-size:12px;color:#93a1b5;">' + s.label + '</div><strong style="font-size:16px;">' + s.val + '</strong></div>' +
          '<button type="button" class="stat-plus" data-stat="' + s.key + '"' + (p.statPoints > 0 ? '' : ' disabled') + '>+1</button></div>';
      }
      html += '</div>';

      html += '<div style="font-size:13px;font-weight:700;color:#f4d89b;margin:6px 0;">ชุดนักเรียน & เสื้อเกราะ (เงิน: ' + p.gold + 'G)</div>';
      html += '<div class="armor-list">';
      for (let i = 0; i < CONFIG.ARMOR_ORDER.length; i++) {
        const aId = CONFIG.ARMOR_ORDER[i];
        const a = CONFIG.ARMORS[aId];
        const owned = p.ownedArmors.indexOf(aId) !== -1;
        const equipped = p.armorId === aId;
        html += '<div class="armor-row' + (equipped ? ' equipped' : '') + '">';
        html += '<div><strong>' + a.name + '</strong><div style="font-size:11px;color:#93a1b5;">HP +' + a.hpBonus + ' · DEF +' + a.defBonus + '</div></div>';
        html += '<button type="button" class="small-action-btn' + (equipped ? ' equipped' : '') + '" data-armor="' + aId + '">' +
          (equipped ? 'กำลังสวมใส่' : (owned ? 'สวมใส่' : 'ซื้อ ' + a.costGold + 'G')) + '</button>';
        html += '</div>';
      }
      html += '</div>';

      html += '<div style="display:flex;gap:8px;margin-top:12px;">';
      html += '<button type="button" class="small-action-btn" style="flex:1;background:#991b1b;border-color:#f87171;" id="btn-buy-hp">ซื้อน้ำแดง +HP (20G)</button>';
      html += '<button type="button" class="small-action-btn" style="flex:1;background:#1d4ed8;border-color:#60a5fa;" id="btn-buy-mp">ซื้อน้ำฟ้า +MP (20G)</button>';
      html += '</div>';

      statsBody.innerHTML = html;
      const statBtns = statsBody.querySelectorAll('[data-stat]');
      for (let i = 0; i < statBtns.length; i++) {
        statBtns[i].addEventListener('click', function () {
          if (cb.onAllocateStat) cb.onAllocateStat(this.getAttribute('data-stat'));
          renderStatsModal(lastState);
        });
      }
      const armorBtns = statsBody.querySelectorAll('[data-armor]');
      for (let i = 0; i < armorBtns.length; i++) {
        armorBtns[i].addEventListener('click', function () {
          if (cb.onArmor) cb.onArmor(this.getAttribute('data-armor'));
          renderStatsModal(lastState);
        });
      }
      const buyHp = document.getElementById('btn-buy-hp');
      if (buyHp) buyHp.addEventListener('click', function () { if (cb.onBuyPotion) cb.onBuyPotion('hp_potion'); renderStatsModal(lastState); });
      const buyMp = document.getElementById('btn-buy-mp');
      if (buyMp) buyMp.addEventListener('click', function () { if (cb.onBuyPotion) cb.onBuyPotion('mp_potion'); renderStatsModal(lastState); });
    }

    function closeAllModals() {
      if (upgradeBackdrop) upgradeBackdrop.classList.remove('open');
      if (statsBackdrop) statsBackdrop.classList.remove('open');
      if (helpBackdrop) helpBackdrop.classList.remove('open');
    }

    function openUpgrade(state) {
      closeAllModals();
      lastState = state;
      selectedUpgradeWeapon = state.player.weaponId;
      renderUpgradeModal(state);
      if (upgradeBackdrop) upgradeBackdrop.classList.add('open');
    }

    function openStats(state) {
      closeAllModals();
      lastState = state;
      renderStatsModal(state);
      if (statsBackdrop) statsBackdrop.classList.add('open');
    }

    function openHelp() {
      closeAllModals();
      if (helpBackdrop) helpBackdrop.classList.add('open');
    }

    function isAnyModalOpen() {
      return !!(
        (upgradeBackdrop && upgradeBackdrop.classList.contains('open')) ||
        (statsBackdrop && statsBackdrop.classList.contains('open')) ||
        (helpBackdrop && helpBackdrop.classList.contains('open'))
      );
    }

    // วาด Radial Cooldown Sweep (360deg * remaining / total)
    function setRadialCd(el, rem, total) {
      if (!el) return;
      if (rem > 0.05) {
        const deg = Math.min(360, Math.max(0, (rem / Math.max(0.1, total)) * 360));
        el.classList.add('active');
        el.style.background = 'conic-gradient(rgba(4,7,13,0.82) ' + deg.toFixed(1) + 'deg, rgba(4,7,13,0.18) 0deg)';
        el.textContent = rem.toFixed(1);
      } else {
        el.classList.remove('active');
        el.style.background = '';
      }
    }

    function update(state) {
      lastState = state;
      const p = state.player;
      const w = CONFIG.WEAPONS[p.weaponId];
      const zone = MAPS.getZone(state.zoneId);
      const nextExp = CONFIG.expToNextLevel(p.level);

      // อัปเดตไอคอน SVG เฉพาะตอนเปลี่ยนอาวุธ (ไม่เขียน DOM ซ้ำทุกเฟรม — สเปก Codex)
      if (lastIconWeaponId !== p.weaponId) {
        lastIconWeaponId = p.weaponId;
        const wRef = WEAPON_ICON_MAP[p.weaponId] || '#ic-sword';
        const qRef = SKILL_ICON_MAP[p.weaponId + ':Q'] || '#ic-sword-q';
        const eRef = SKILL_ICON_MAP[p.weaponId + ':E'] || '#ic-sword-e';
        if (elAvatarUse) elAvatarUse.setAttribute('href', wRef);
        if (mobAtkUse) mobAtkUse.setAttribute('href', wRef);
        if (slotQUse) slotQUse.setAttribute('href', qRef);
        if (slotEUse) slotEUse.setAttribute('href', eRef);
        if (mobQUse) mobQUse.setAttribute('href', qRef);
        if (mobEUse) mobEUse.setAttribute('href', eRef);
      }

      if (elName) elName.textContent = p.name;
      if (elLv) elLv.textContent = 'Lv.' + p.level;
      if (elWallet) elWallet.textContent = p.gold + 'G · ' + p.upgradeStones + ' หิน';

      if (elHpFill) elHpFill.style.width = Math.max(0, Math.min(100, (p.hp / p.maxHp) * 100)) + '%';
      if (elHpText) elHpText.textContent = Math.ceil(p.hp) + ' / ' + p.maxHp;
      if (elMpFill) elMpFill.style.width = Math.max(0, Math.min(100, (p.mp / p.maxMp) * 100)) + '%';
      if (elMpText) elMpText.textContent = Math.floor(p.mp) + ' / ' + p.maxMp;
      if (elSpFill) elSpFill.style.width = Math.max(0, Math.min(100, (p.sp / p.maxSp) * 100)) + '%';
      if (elSpText) elSpText.textContent = Math.floor(p.sp) + ' / ' + p.maxSp;
      if (elExpFill) elExpFill.style.width = Math.max(0, Math.min(100, (p.xp / nextExp) * 100)) + '%';
      if (elExpText) elExpText.textContent = p.xp + ' / ' + nextExp;

      if (elZoneName) elZoneName.textContent = zone.shortName;
      if (elCoords) elCoords.textContent = '(' + Math.round(p.x) + '/' + Math.round(p.z) + ')';

      if (slotHpSub) slotHpSub.textContent = 'x' + p.hpPotions;
      if (slotMpSub) slotMpSub.textContent = 'x' + p.mpPotions;
      if (slotQSub) slotQSub.textContent = w.skillQ.mpCost + 'MP';
      if (slotESub) slotESub.textContent = w.skillW.mpCost + 'MP';

      setRadialCd(slotQCd, p.skillQCooldown, w.skillQ.cooldown);
      setRadialCd(slotECd, p.skillWCooldown, w.skillW.cooldown);
      setRadialCd(slotDodgeCd, p.dodgeCooldown, CONFIG.DODGE_COOLDOWN);

      for (let i = 0; i < weaponBtns.length; i++) {
        const b = weaponBtns[i];
        const wId = b.getAttribute('data-weapon');
        b.classList.toggle('active', wId === p.weaponId);
        const sub = b.querySelector('.slot-sub');
        if (sub) sub.textContent = '+' + (p.upgrades[wId] || 0);
      }

      for (let i = 0; i < zoneBtns.length; i++) {
        zoneBtns[i].classList.toggle('active', zoneBtns[i].getAttribute('data-zone') === state.zoneId);
      }

      if (elStatDot) {
        elStatDot.style.display = p.statPoints > 0 ? 'inline-block' : 'none';
        elStatDot.textContent = String(p.statPoints);
      }

      let focusEnemy = null;
      let bestDist = 11.0;
      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        if (!e.alive) continue;
        const d = Math.hypot(e.x - p.x, e.z - p.z);
        if (e.type === 'senior_bully' && d < 14) {
          focusEnemy = e;
          break;
        }
        if (d < bestDist && (e.hp < e.maxHp || e.aiState !== 'idle')) {
          bestDist = d;
          focusEnemy = e;
        }
      }

      if (elTargetBox) {
        if (focusEnemy) {
          elTargetBox.classList.add('visible');
          elTargetName.textContent = focusEnemy.name + ' (Lv.' + focusEnemy.level + ')';
          elTargetHpFill.style.width = Math.max(0, Math.min(100, (focusEnemy.hp / focusEnemy.maxHp) * 100)) + '%';
          elTargetHpText.textContent = Math.ceil(focusEnemy.hp) + ' / ' + focusEnemy.maxHp;
          if (focusEnemy.aiState === 'telegraph_charge') {
            elTargetState.textContent = 'เตรียมพุ่งชน!';
            elTargetState.className = 'target-state';
          } else if (focusEnemy.aiState === 'telegraph_spin') {
            elTargetState.textContent = 'เตรียมเหวี่ยงเก้าอี้!';
            elTargetState.className = 'target-state';
          } else if (focusEnemy.aiState === 'recovery') {
            elTargetState.textContent = 'เหนื่อยค้าง ตีสวนเลย!';
            elTargetState.className = 'target-state open';
          } else if (focusEnemy.aiState === 'stunned') {
            elTargetState.textContent = 'ติดสตัน!';
            elTargetState.className = 'target-state open';
          } else {
            elTargetState.textContent = focusEnemy.type === 'senior_bully' ? 'Mini-Boss' : 'เป้าหมาย';
            elTargetState.className = 'target-state';
          }
        } else {
          elTargetBox.classList.remove('visible');
        }
      }

      if (elFade) {
        if (state.transition) {
          const pFrac = Math.min(1, state.transition.timer / Math.max(0.01, state.transition.duration));
          elFade.style.opacity = state.transition.phase === 'fade_out' ? String(pFrac) : String(1 - pFrac);
        } else {
          elFade.style.opacity = '0';
        }
      }

      drawMinimap(state);
    }

    return {
      update: update,
      addLog: addLog,
      showToast: showToast,
      openUpgrade: openUpgrade,
      openStats: openStats,
      openHelp: openHelp,
      closeAllModals: closeAllModals,
      isAnyModalOpen: isAnyModalOpen
    };
  }

  root.SchoolClashRpgHud = Object.freeze({
    createHud: createHud
  });
})(typeof window !== 'undefined' ? window : globalThis);
