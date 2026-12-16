// ตรรกะเกมล้วนสำหรับ ศึกโรงเรียน 3D Action RPG (สไตล์ RAN Online)
// ห้ามอ้างอิง THREE / Phaser · ห้ามใช้ Math.random() (ใช้ Mulberry32) · State เป็น JSON 100%
(function (root) {
  'use strict';

  const CONFIG = root.SchoolClashRpgConfig || (typeof require === 'function' ? require('./rpg-config.js') : null);
  const MAPS = root.SchoolClashRpgMaps || (typeof require === 'function' ? require('./rpg-maps.js') : null);

  // ตัวสุ่มแบบ Deterministic Mulberry32 (ไม่มี Math.random() ในตรรกะเกม)
  function nextRandom(state) {
    state.rngState = (state.rngState + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state.rngState ^ (state.rngState >>> 15), 1 | state.rngState);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function normalizeAngle(rad) {
    let a = rad;
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  // ระยะสั้นสุดจากจุด (px, pz) ไปยังส่วนของเส้นตรง (ax, az)-(bx, bz) สำหรับ Swept Charge Hit Check
  function distPointToSegment(px, pz, ax, az, bx, bz) {
    const abx = bx - ax;
    const abz = bz - az;
    const lenSq = abx * abx + abz * abz;
    if (lenSq <= 1e-8) return Math.hypot(px - ax, pz - az);
    const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
    return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
  }

  // เคลื่อนที่แบบแบ่งก้าว <= 0.15m กันการพุ่ง Dash ทะลุโต๊ะหรือรถบัส (Codex P1)
  function moveSweptCircle(startX, startZ, dx, dz, radius, zone) {
    const dist = Math.hypot(dx, dz);
    if (dist <= 1e-6) return { x: startX, z: startZ };
    const steps = Math.max(1, Math.ceil(dist / 0.15));
    const sx = dx / steps;
    const sz = dz / steps;
    let cx = startX;
    let cz = startZ;
    for (let i = 0; i < steps; i++) {
      const next = MAPS.resolveCircleBoundsAndColliders(cx + sx, cz + sz, radius, zone);
      cx = next.x;
      cz = next.z;
    }
    return { x: cx, z: cz };
  }

  function pushEvent(state, evt) {
    state.events.push(evt);
  }

  // สร้างรายชื่อศัตรูประจำโซนจากข้อมูลผังแผนที่
  function spawnEnemiesForZone(zoneId) {
    const zone = MAPS.getZone(zoneId);
    const list = [];
    for (let i = 0; i < zone.spawns.length; i++) {
      const sp = zone.spawns[i];
      const def = CONFIG.ENEMIES[sp.enemyType];
      if (!def) continue;
      list.push({
        id: sp.id,
        type: sp.enemyType,
        name: def.name,
        level: def.level,
        x: sp.x,
        z: sp.z,
        spawnX: sp.x,
        spawnZ: sp.z,
        facing: def.isDummy ? 0 : -Math.PI / 2,
        vx: 0,
        vz: 0,
        hp: def.maxHp,
        maxHp: def.maxHp,
        alive: true,
        respawnTimer: 0,
        aiState: 'idle', // idle | chase | telegraph_charge | charge | telegraph_spin | spin | telegraph_melee | recovery | stunned
        aiTimer: 0,
        aiDuration: 0,
        attackCooldown: 0.6,
        hitDealtThisAttack: false,
        telegraphKind: null, // 'line' | 'circle' | null
        telegraphFacing: 0,
        telegraphOriginX: sp.x,
        telegraphOriginZ: sp.z,
        telegraphRange: 0,
        telegraphWidth: 0,
        hitFlashTimer: 0
      });
    }
    return list;
  }

  // สร้างสถานะเริ่มต้นของเกม (รับข้อมูลเซฟเดิมมาต่อยอดได้)
  function createInitialState(options) {
    const opts = options || {};
    const saved = opts.saved || null;
    const zoneId = (opts.zoneId && MAPS.ZONES[opts.zoneId])
      ? opts.zoneId
      : (saved && saved.zoneId && MAPS.ZONES[saved.zoneId] ? saved.zoneId : 'training_yard');
    const zone = MAPS.getZone(zoneId);
    const spawn = zone.defaultSpawn;

    const baseStats = (saved && saved.stats)
      ? {
          str: Math.max(1, Math.floor(saved.stats.str || 10)),
          dex: Math.max(1, Math.floor(saved.stats.dex || 10)),
          vit: Math.max(1, Math.floor(saved.stats.vit || 10)),
          int: Math.max(1, Math.floor(saved.stats.int || 8))
        }
      : { str: 10, dex: 10, vit: 10, int: 8 };

    const upgrades = {
      fist: Math.max(0, Math.min(CONFIG.MAX_UPGRADE, Math.floor((saved && saved.upgrades && saved.upgrades.fist) || 0))),
      sword: Math.max(0, Math.min(CONFIG.MAX_UPGRADE, Math.floor((saved && saved.upgrades && saved.upgrades.sword !== undefined) ? saved.upgrades.sword : 1))),
      spear: Math.max(0, Math.min(CONFIG.MAX_UPGRADE, Math.floor((saved && saved.upgrades && saved.upgrades.spear) || 0)))
    };

    const pity = {
      fist: Math.max(0, Math.floor((saved && saved.pity && saved.pity.fist) || 0)),
      sword: Math.max(0, Math.floor((saved && saved.pity && saved.pity.sword) || 0)),
      spear: Math.max(0, Math.floor((saved && saved.pity && saved.pity.spear) || 0))
    };

    const ownedArmors = (saved && Array.isArray(saved.ownedArmors) && saved.ownedArmors.length > 0)
      ? saved.ownedArmors.filter(function (a) { return !!CONFIG.ARMORS[a]; })
      : ['uniform_std'];
    if (ownedArmors.indexOf('uniform_std') === -1) ownedArmors.unshift('uniform_std');

    const weaponId = (saved && CONFIG.WEAPONS[saved.weaponId]) ? saved.weaponId : 'sword';
    const armorId = (saved && CONFIG.ARMORS[saved.armorId] && ownedArmors.indexOf(saved.armorId) !== -1) ? saved.armorId : 'uniform_std';

    const player = {
      name: String((opts.playerName || (saved && saved.name) || 'นักเรียนใหม่')).trim().slice(0, 16) || 'นักเรียนใหม่',
      level: Math.max(1, Math.min(CONFIG.MAX_LEVEL, Math.floor((saved && saved.level) || 1))),
      xp: Math.max(0, Math.floor((saved && saved.xp) || 0)),
      statPoints: Math.max(0, Math.floor((saved && saved.statPoints) || 0)),
      stats: baseStats,
      weaponId: weaponId,
      armorId: armorId,
      ownedArmors: ownedArmors,
      upgrades: upgrades,
      pity: pity,
      gold: Math.max(0, Math.floor((saved && saved.gold !== undefined) ? saved.gold : 150)),
      upgradeStones: Math.max(0, Math.floor((saved && saved.upgradeStones !== undefined) ? saved.upgradeStones : 5)),
      hpPotions: Math.max(0, Math.floor((saved && saved.hpPotions !== undefined) ? saved.hpPotions : 5)),
      mpPotions: Math.max(0, Math.floor((saved && saved.mpPotions !== undefined) ? saved.mpPotions : 5)),
      kills: Math.max(0, Math.floor((saved && saved.kills) || 0)),

      x: spawn.x,
      z: spawn.z,
      vx: 0,
      vz: 0,
      facing: spawn.facing,
      hp: 1,
      maxHp: 1,
      mp: 1,
      maxMp: 1,
      sp: 1,
      maxSp: 1,
      alive: true,
      respawnTimer: 0,

      attackCooldown: 0,
      attackAnimTimer: 0,
      attackAnimKind: 'basic',
      pendingImpact: null, // จังหวะ impact หลังง้างท่า (65ms ปกติ / 95ms สกิล — สเปก Codex P1)
      comboStep: 0,
      comboResetTimer: 0,
      skillQCooldown: 0,
      skillWCooldown: 0,
      potionCooldown: 0,

      dodgeTimer: 0,
      dodgeIframeTimer: 0,
      dodgeCooldown: 0,
      dodgeDirX: 0,
      dodgeDirZ: 1,

      doorLockTimer: CONFIG.DOOR_LOCK_SEC,
      lockedDoorCooldown: 0,
      hitFlashTimer: 0
    };

    const derived = CONFIG.computeDerivedStats(player);
    player.maxHp = derived.maxHp;
    player.maxMp = derived.maxMp;
    player.maxSp = derived.maxSp;
    player.hp = (saved && typeof saved.hp === 'number' && saved.hp > 0) ? Math.min(derived.maxHp, Math.round(saved.hp)) : derived.maxHp;
    player.mp = (saved && typeof saved.mp === 'number' && saved.mp >= 0) ? Math.min(derived.maxMp, Math.round(saved.mp)) : derived.maxMp;
    player.sp = derived.maxSp;

    const state = {
      time: 0,
      rngState: (opts.seed !== undefined ? (opts.seed >>> 0) : 0x5c3d2026) || 1,
      hitStopTimer: 0,
      zoneId: zoneId,
      player: player,
      enemies: spawnEnemiesForZone(zoneId),
      transition: null, // { phase: 'fade_out'|'fade_in', timer, duration, door }
      events: []
    };

    pushEvent(state, {
      type: 'log',
      kind: 'system',
      text: 'ยินดีต้อนรับสู่ ศึกโรงเรียน 3D! อยู่ที่ ' + zone.name + ' — กดคลิกซ้าย/J ตี, Q/E ปล่อยสกิล, Space กลิ้งหลบ'
    });

    return state;
  }

  // ซิงก์ค่าพลังสูงสุดหลังอัปเลเวล, เปลี่ยนอาวุธ, เปลี่ยนชุด หรือตีบวก
  function refreshPlayerDerived(player, refillVitals) {
    const derived = CONFIG.computeDerivedStats(player);
    player.maxHp = derived.maxHp;
    player.maxMp = derived.maxMp;
    player.maxSp = derived.maxSp;
    if (refillVitals) {
      player.hp = derived.maxHp;
      player.mp = derived.maxMp;
      player.sp = derived.maxSp;
    } else {
      player.hp = Math.min(player.hp, derived.maxHp);
      player.mp = Math.min(player.mp, derived.maxMp);
      player.sp = Math.min(player.sp, derived.maxSp);
    }
    return derived;
  }

  // สลับสายอาวุธ (หมัด / ดาบ / หอก)
  function switchWeapon(state, weaponId) {
    if (!CONFIG.WEAPONS[weaponId]) return false;
    if (state.player.weaponId === weaponId) return false;
    state.player.weaponId = weaponId;
    state.player.comboStep = 0;
    refreshPlayerDerived(state.player, false);
    const w = CONFIG.WEAPONS[weaponId];
    const up = state.player.upgrades[weaponId] || 0;
    pushEvent(state, { type: 'sfx', name: 'click' });
    pushEvent(state, {
      type: 'log',
      kind: 'system',
      text: 'สลับอาวุธเป็น ' + w.emoji + ' ' + w.name + (up > 0 ? ' +' + up : '') + ' (' + w.skillQ.name + ' / ' + w.skillW.name + ')'
    });
    return true;
  }

  // อัปแต้มสเตตัส (str / dex / vit / int)
  function allocateStat(state, statKey) {
    const p = state.player;
    if (p.statPoints <= 0) return false;
    if (statKey !== 'str' && statKey !== 'dex' && statKey !== 'vit' && statKey !== 'int') return false;
    p.stats[statKey] += 1;
    p.statPoints -= 1;
    refreshPlayerDerived(p, false);
    pushEvent(state, { type: 'sfx', name: 'buy' });
    pushEvent(state, { type: 'log', kind: 'system', text: 'อัปค่า ' + statKey.toUpperCase() + ' เป็น ' + p.stats[statKey] });
    return true;
  }

  // ซื้อหรือสวมใส่ชุดนักเรียน/เสื้อเกราะ
  function equipOrBuyArmor(state, armorId) {
    const p = state.player;
    const armor = CONFIG.ARMORS[armorId];
    if (!armor) return { ok: false, reason: 'ไม่พบชุดนี้' };

    const owned = p.ownedArmors.indexOf(armorId) !== -1;
    if (!owned) {
      if (p.gold < armor.costGold) {
        pushEvent(state, { type: 'sfx', name: 'denied' });
        pushEvent(state, { type: 'toast', text: 'เงินไม่พอซื้อ ' + armor.name + ' (ต้องการ ' + armor.costGold + 'G)', color: '#f87171' });
        return { ok: false, reason: 'เงินไม่พอ' };
      }
      p.gold -= armor.costGold;
      p.ownedArmors.push(armorId);
    }
    p.armorId = armorId;
    refreshPlayerDerived(p, false);
    pushEvent(state, { type: 'sfx', name: 'buy' });
    pushEvent(state, { type: 'toast', text: 'สวมใส่ ' + armor.name + ' สำเร็จ!', color: '#4ade80' });
    pushEvent(state, { type: 'log', kind: 'system', text: 'สวมใส่ ' + armor.name + ' (HP +' + armor.hpBonus + ', DEF +' + armor.defBonus + ')' });
    return { ok: true };
  }

  // ซื้อยาฟื้นฟู HP หรือ MP
  function buyPotion(state, potionId) {
    const p = state.player;
    const def = CONFIG.CONSUMABLES[potionId];
    if (!def) return { ok: false, reason: 'ไม่พบไอเทม' };
    if (p.gold < def.costGold) {
      pushEvent(state, { type: 'sfx', name: 'denied' });
      return { ok: false, reason: 'เงินไม่พอ' };
    }
    p.gold -= def.costGold;
    if (potionId === 'hp_potion') p.hpPotions += 1;
    else p.mpPotions += 1;
    pushEvent(state, { type: 'sfx', name: 'buy' });
    return { ok: true };
  }

  // ใช้ยาฟื้นฟู (1: HP, 2: MP)
  function usePotion(state, potionId) {
    const p = state.player;
    if (!p.alive || p.potionCooldown > 0) return false;
    const def = CONFIG.CONSUMABLES[potionId];
    if (!def) return false;
    if (potionId === 'hp_potion') {
      if (p.hpPotions <= 0 || p.hp >= p.maxHp) return false;
      p.hpPotions -= 1;
      const healed = Math.min(p.maxHp - p.hp, def.hpRestore);
      p.hp += healed;
      p.potionCooldown = def.cooldown;
      pushEvent(state, { type: 'sfx', name: 'heal' });
      pushEvent(state, { type: 'damage_number', x: p.x, z: p.z, amount: healed, isHeal: true, label: '+HP' });
      return true;
    }
    if (potionId === 'mp_potion') {
      if (p.mpPotions <= 0 || p.mp >= p.maxMp) return false;
      p.mpPotions -= 1;
      const restored = Math.min(p.maxMp - p.mp, def.mpRestore);
      p.mp += restored;
      p.potionCooldown = def.cooldown;
      pushEvent(state, { type: 'sfx', name: 'heal' });
      pushEvent(state, { type: 'damage_number', x: p.x, z: p.z, amount: restored, isMp: true, label: '+MP' });
      return true;
    }
    return false;
  }

  // ระบบตีบวกเรืองแสง +0..+9 (ไม่แตก ไม่ลดขั้น มี Pity การันตี 100%)
  function attemptUpgrade(state, weaponId) {
    const p = state.player;
    const wId = CONFIG.WEAPONS[weaponId] ? weaponId : p.weaponId;
    const currentLv = p.upgrades[wId] || 0;
    if (currentLv >= CONFIG.MAX_UPGRADE) {
      return { ok: false, reason: 'ตีบวกถึงขั้นสูงสุด +9 แล้ว!' };
    }
    const row = CONFIG.UPGRADE_TABLE[currentLv];
    if (!row) return { ok: false, reason: 'ไม่พบข้อมูลขั้นตีบวก' };

    if (p.upgradeStones < row.stones) {
      pushEvent(state, { type: 'sfx', name: 'denied' });
      pushEvent(state, { type: 'toast', text: 'หินตีบวกไม่พอ (ต้องการ ' + row.stones + ' ก้อน)', color: '#f87171' });
      return { ok: false, reason: 'หินตีบวกไม่พอ' };
    }
    if (p.gold < row.gold) {
      pushEvent(state, { type: 'sfx', name: 'denied' });
      pushEvent(state, { type: 'toast', text: 'เงินไม่พอตีบวก (ต้องการ ' + row.gold + 'G)', color: '#f87171' });
      return { ok: false, reason: 'เงินไม่พอ' };
    }

    p.upgradeStones -= row.stones;
    p.gold -= row.gold;

    const currentPity = p.pity[wId] || 0;
    const guaranteed = currentPity >= row.pityMax;
    const roll = nextRandom(state);
    const success = guaranteed || roll < row.chance;
    const w = CONFIG.WEAPONS[wId];

    if (success) {
      p.upgrades[wId] = currentLv + 1;
      p.pity[wId] = 0;
      refreshPlayerDerived(p, false);
      const aura = CONFIG.getUpgradeAura(p.upgrades[wId]);
      pushEvent(state, { type: 'sfx', name: 'victory' });
      pushEvent(state, { type: 'vfx', kind: 'upgrade_success', x: p.x, z: p.z, color: aura.color, upgradeLv: p.upgrades[wId] });
      pushEvent(state, {
        type: 'toast',
        text: '✨ ตีบวกสำเร็จ! ' + w.name + ' +' + p.upgrades[wId] + ' (ออร่า' + aura.label + ')',
        color: aura.color
      });
      pushEvent(state, {
        type: 'log',
        kind: 'system',
        text: 'ตีบวกสำเร็จ: ' + w.name + ' +' + p.upgrades[wId] + (guaranteed ? ' [การันตี Pity!]' : '')
      });
      return { ok: true, success: true, newLevel: p.upgrades[wId], guaranteed: guaranteed };
    }

    // ตีบวกพลาด: ไม่แตก ไม่ลดขั้น และสะสมแต้ม Pity +1
    p.pity[wId] = currentPity + 1;
    pushEvent(state, { type: 'sfx', name: 'denied' });
    pushEvent(state, {
      type: 'toast',
      text: 'ตีบวกพลาด (อาวุธไม่แตก! สะสม Pity ' + p.pity[wId] + '/' + row.pityMax + ')',
      color: '#fbbf24'
    });
    pushEvent(state, {
      type: 'log',
      kind: 'system',
      text: 'ตีบวก ' + w.name + ' +' + (currentLv + 1) + ' พลาด (ไม่แตก · Pity ' + p.pity[wId] + '/' + row.pityMax + ')'
    });
    return { ok: true, success: false, newLevel: currentLv, pity: p.pity[wId], pityMax: row.pityMax };
  }

  // มอบค่า XP และตรวจสอบการอัปเลเวล
  function grantXp(state, amount) {
    const p = state.player;
    if (amount <= 0) return;
    p.xp += amount;
    while (p.level < CONFIG.MAX_LEVEL) {
      const need = CONFIG.expToNextLevel(p.level);
      if (p.xp < need) break;
      p.xp -= need;
      p.level += 1;
      p.statPoints += 3;
      refreshPlayerDerived(p, true);
      pushEvent(state, { type: 'sfx', name: 'capture' });
      pushEvent(state, { type: 'vfx', kind: 'level_up', x: p.x, z: p.z, color: '#facc15' });
      pushEvent(state, { type: 'toast', text: '⭐ LEVEL UP! เลเวล ' + p.level + ' (+3 แต้มสเตตัส & ฟื้นพลังเต็ม!)', color: '#facc15' });
      pushEvent(state, { type: 'log', kind: 'system', text: 'อัปเลเวลเป็น Lv.' + p.level + '! ได้รับ +3 แต้มสเตตัส' });
    }
  }

  // Soft Auto-Aim: หันหน้าหามอนสเตอร์ที่ใกล้ที่สุดในกรวยด้านหน้าเพื่อให้ตีไม่วืดทั้ง PC และมือถือ
  function findSoftAutoAimTarget(state, maxRange) {
    const p = state.player;
    const fx = Math.sin(p.facing);
    const fz = Math.cos(p.facing);
    let best = null;
    let bestScore = Infinity;

    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (!e.alive) continue;
      const dx = e.x - p.x;
      const dz = e.z - p.z;
      const dist = Math.hypot(dx, dz);
      if (dist > maxRange || dist < 1e-5) continue;

      const dot = (dx * fx + dz * fz) / dist;
      // ถ้าอยู่ในกรวยด้านหน้า ±68° หรือประชิดมาก (< 2.5 ช่อง)
      if (dot >= 0.37 || dist <= 2.5) {
        const anglePenalty = (1 - Math.max(-1, dot)) * 1.4;
        const score = dist + anglePenalty;
        if (score < bestScore) {
          bestScore = score;
          best = e;
        }
      }
    }
    return best;
  }

  // ตรวจว่าศัตรูอยู่ในรูปทรงการโจมตีหรือไม่ (cone / line / circle)
  function isEnemyInAttackShape(p, e, enemyRadius, shape) {
    const dx = e.x - p.x;
    const dz = e.z - p.z;
    const dist = Math.hypot(dx, dz);

    if (shape.kind === 'circle') {
      return dist <= shape.radius + enemyRadius;
    }

    const fx = Math.sin(p.facing);
    const fz = Math.cos(p.facing);

    if (shape.kind === 'line') {
      const proj = dx * fx + dz * fz;
      if (proj < -0.35 || proj > shape.range + enemyRadius) return false;
      const perp = Math.abs(dx * fz - dz * fx);
      return perp <= (shape.lineWidth * 0.5) + enemyRadius;
    }

    // cone
    if (dist > shape.range + enemyRadius) return false;
    if (dist <= 1.05 + enemyRadius) return true;
    const angleToEnemy = Math.atan2(dx, dz);
    const diff = Math.abs(normalizeAngle(angleToEnemy - p.facing));
    return diff <= ((shape.arcDeg * Math.PI) / 180) * 0.5;
  }

  // คำนวณและส่งดาเมจจากผู้เล่นไปยังศัตรูที่โดนโจมตี
  function performPlayerHitCheck(state, opts) {
    const p = state.player;
    const derived = CONFIG.computeDerivedStats(p);
    const zone = MAPS.getZone(state.zoneId);
    let hitCount = 0;

    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (!e.alive) continue;
      const eDef = CONFIG.ENEMIES[e.type];
      if (!isEnemyInAttackShape(p, e, eDef.radius, opts.shape)) continue;

      const isCrit = nextRandom(state) < derived.critChance;
      const variance = 0.92 + nextRandom(state) * 0.16;
      const effectiveDef = Math.max(0, eDef.def * (1 - (opts.armorPen || 0)));
      const raw = (derived.atk * opts.mult * (opts.isSkill ? derived.skillPower : 1) - effectiveDef * 0.55) * variance;
      const dmg = Math.max(8, Math.round(raw * (isCrit ? derived.critMult : 1)));

      e.hp = Math.max(0, e.hp - dmg);
      e.hitFlashTimer = 0.18;
      hitCount += 1;

      // แรงผลักถอย (ไม่ผลักหุ่นไม้ฝึกที่ปักหลัก)
      if (!eDef.isDummy && opts.knockback > 0) {
        const dx = e.x - p.x;
        const dz = e.z - p.z;
        const d = Math.hypot(dx, dz) || 1;
        const pushed = MAPS.resolveCircleBoundsAndColliders(
          e.x + (dx / d) * opts.knockback * 0.42,
          e.z + (dz / d) * opts.knockback * 0.42,
          eDef.radius,
          zone
        );
        e.x = pushed.x;
        e.z = pushed.z;
      }

      // สตันศัตรู (เช่น หมัด Q พุ่งต่อยทะลวง สามารถขัดจังหวะท่าเตือนแดงได้!)
      if (!eDef.isDummy && opts.stunSec > 0 && e.hp > 0) {
        e.aiState = 'stunned';
        e.aiTimer = opts.stunSec;
        e.aiDuration = opts.stunSec;
        e.telegraphKind = null;
        pushEvent(state, { type: 'sfx', name: 'stun' });
      }

      pushEvent(state, {
        type: 'damage_number',
        x: e.x,
        z: e.z,
        amount: dmg,
        isCrit: isCrit,
        isPlayer: false,
        label: isCrit ? 'STRIKE!' : ''
      });
      pushEvent(state, {
        type: 'vfx',
        kind: 'hit_spark',
        x: e.x,
        z: e.z,
        facing: p.facing,
        color: isCrit ? '#fde047' : (opts.vfxColor || '#7dd3fc'),
        isCrit: isCrit
      });
      if (isCrit) {
        pushEvent(state, { type: 'shake', strength: 0.11, duration: 0.14 });
      } else if (opts.heavyHit || opts.isSkill) {
        pushEvent(state, { type: 'shake', strength: 0.07, duration: 0.12 });
      } else {
        pushEvent(state, { type: 'shake', strength: 0.025, duration: 0.09 });
      }

      // ศัตรูสิ้นสภาพ → แจก XP, เงิน และสุ่มของดรอป
      if (e.hp <= 0) {
        e.alive = false;
        e.respawnTimer = eDef.respawnSec;
        e.aiState = 'idle';
        e.telegraphKind = null;
        p.kills += 1;
        p.gold += eDef.gold;

        const droppedStone = nextRandom(state) < eDef.stoneChance;
        const droppedPot = nextRandom(state) < eDef.potionChance;
        if (droppedStone) p.upgradeStones += 1;
        if (droppedPot) p.hpPotions += 1;

        const drops = ['+' + eDef.xp + ' XP', '+' + eDef.gold + 'G'];
        if (droppedStone) drops.push('💎 หินตีบวก x1');
        if (droppedPot) drops.push('🧪 น้ำแดง x1');

        pushEvent(state, { type: 'sfx', name: 'ko' });
        pushEvent(state, { type: 'vfx', kind: 'enemy_ko', x: e.x, z: e.z, color: '#f97316' });
        pushEvent(state, { type: 'log', kind: 'combat', text: 'ปราบ ' + e.name + ' สำเร็จ! ได้รับ ' + drops.join(' · ') });
        if (droppedStone || eDef.isElite) {
          pushEvent(state, { type: 'toast', text: '🎁 ' + e.name + ' ดรอป: ' + drops.join(' '), color: '#fde047' });
        }
        grantXp(state, eDef.xp);
      }
    }

    if (hitCount > 0) {
      // Hit-Stop สั้น 40ms เมื่อฟาดโดนหนักหรือใช้สกิล
      if (opts.isSkill || opts.heavyHit) {
        state.hitStopTimer = CONFIG.HIT_STOP_SEC;
      }
      pushEvent(state, { type: 'sfx', name: opts.sfx || 'punch' });
    } else {
      pushEvent(state, { type: 'sfx', name: opts.isSkill ? (opts.sfx || 'skill') : 'broom' });
    }

    return hitCount;
  }

  // เริ่มการโจมตีปกติตามสายอาวุธที่ถืออยู่
  function triggerBasicAttack(state) {
    const p = state.player;
    if (!p.alive || p.attackCooldown > 0 || p.dodgeTimer > 0) return false;
    const w = CONFIG.WEAPONS[p.weaponId];
    const target = findSoftAutoAimTarget(state, w.range + 2.0);
    if (target) {
      p.facing = Math.atan2(target.x - p.x, target.z - p.z);
    }

    const mult = w.comboMults[p.comboStep % w.comboMults.length];
    const isFinisher = (p.comboStep % w.comboMults.length) === (w.comboMults.length - 1);
    p.comboStep = (p.comboStep + 1) % w.comboMults.length;
    p.comboResetTimer = 1.35;
    p.attackCooldown = w.cooldown;
    p.attackAnimTimer = Math.min(0.32, w.cooldown);
    p.attackAnimKind = 'basic_' + p.weaponId;

    const aura = CONFIG.getUpgradeAura(p.upgrades[p.weaponId] || 0);
    const vfxColor = aura.intensity > 0 ? aura.color : w.color;
    const shape = (p.weaponId === 'spear')
      ? { kind: 'line', range: w.range, lineWidth: w.lineWidth }
      : { kind: 'cone', range: w.range, arcDeg: w.arcDeg };

    // ผูก hit check, VFX คลื่นดาบ, เสียงกระแทก และ screen shake ที่จังหวะ impact 65ms (Codex P1)
    p.pendingImpact = {
      timer: 0.065,
      vfx: {
        type: 'vfx',
        kind: 'basic_' + p.weaponId,
        facing: p.facing,
        color: vfxColor,
        range: w.range,
        arcDeg: w.arcDeg,
        lineWidth: w.lineWidth || 1.2,
        isFinisher: isFinisher
      },
      hit: {
        shape: shape,
        mult: mult,
        knockback: w.knockback * (isFinisher ? 1.35 : 1),
        armorPen: w.armorPen,
        sfx: w.sfx,
        vfxColor: vfxColor,
        isSkill: false,
        heavyHit: isFinisher
      }
    };
    return true;
  }

  // ใช้สกิล Q หรือ E (slot 'Q' | 'W' — เปลี่ยนอัตโนมัติตามอาวุธที่ถือ, ห้ามยิงซ้อนใน tick เดียว)
  function triggerSkill(state, slot) {
    const p = state.player;
    if (!p.alive || p.dodgeTimer > 0 || p.attackCooldown > 0) return false;
    const w = CONFIG.WEAPONS[p.weaponId];
    const skill = slot === 'Q' ? w.skillQ : w.skillW;
    const cdField = slot === 'Q' ? 'skillQCooldown' : 'skillWCooldown';

    if (p[cdField] > 0) return false;
    if (p.mp < skill.mpCost) {
      pushEvent(state, { type: 'sfx', name: 'denied' });
      pushEvent(state, { type: 'toast', text: 'MP ไม่พอสำหรับ ' + skill.name + ' (ใช้ ' + skill.mpCost + ' MP)', color: '#60a5fa' });
      return false;
    }

    const aimRange = Math.max(skill.range || 0, skill.radius || 0) + (skill.dashDist || 0) + 1.5;
    const target = findSoftAutoAimTarget(state, aimRange);
    if (target) {
      p.facing = Math.atan2(target.x - p.x, target.z - p.z);
    }

    p.mp -= skill.mpCost;
    p[cdField] = skill.cooldown;
    p.attackCooldown = 0.36;
    p.attackAnimTimer = 0.36;
    p.attackAnimKind = skill.vfx;

    // หากสกิลมีระยะพุ่งเข้าประชิด (เช่น หมัด Q) ใช้ Swept Circle <=0.15m กันทะลุโต๊ะ (Codex P1)
    if (skill.dashDist > 0) {
      const zone = MAPS.getZone(state.zoneId);
      const nextPos = moveSweptCircle(
        p.x,
        p.z,
        Math.sin(p.facing) * skill.dashDist,
        Math.cos(p.facing) * skill.dashDist,
        CONFIG.PLAYER_RADIUS,
        zone
      );
      p.x = nextPos.x;
      p.z = nextPos.z;
    }

    const aura = CONFIG.getUpgradeAura(p.upgrades[p.weaponId] || 0);
    const vfxColor = aura.intensity > 0 ? aura.color : w.color;

    let shape;
    if (skill.radius) {
      shape = { kind: 'circle', radius: skill.radius };
    } else if (skill.lineWidth) {
      shape = { kind: 'line', range: skill.range, lineWidth: skill.lineWidth };
    } else {
      shape = { kind: 'cone', range: skill.range, arcDeg: skill.arcDeg || 135 };
    }

    // ผูก hit check, VFX สกิล, เสียง และ shake ที่จังหวะ impact 95ms (Codex P1)
    p.pendingImpact = {
      timer: 0.095,
      vfx: {
        type: 'vfx',
        kind: skill.vfx,
        facing: p.facing,
        color: vfxColor,
        range: skill.range || skill.radius || 3.5,
        arcDeg: skill.arcDeg || 145,
        lineWidth: skill.lineWidth || 1.6,
        radius: skill.radius || 3.0
      },
      hit: {
        shape: shape,
        mult: skill.mult,
        knockback: skill.knockback || 2.5,
        armorPen: skill.armorPen || w.armorPen,
        stunSec: skill.stunSec || 0,
        sfx: skill.sfx,
        vfxColor: vfxColor,
        isSkill: true,
        heavyHit: true
      }
    };

    pushEvent(state, { type: 'log', kind: 'combat', text: 'ปล่อยสกิล [' + skill.key + '] ' + skill.name + '!' });
    return true;
  }

  // กลิ้งหลบ (Dodge Roll) พร้อมอมตะชั่วคราว i-frame 0.25 วินาที
  function triggerDodge(state, dirX, dirZ) {
    const p = state.player;
    if (!p.alive || p.dodgeCooldown > 0 || p.dodgeTimer > 0) return false;
    if (p.sp < CONFIG.DODGE_SP_COST) {
      pushEvent(state, { type: 'sfx', name: 'denied' });
      return false;
    }

    let dx = dirX;
    let dz = dirZ;
    const len = Math.hypot(dx, dz);
    if (len > 0.05) {
      dx /= len;
      dz /= len;
      p.facing = Math.atan2(dx, dz);
    } else {
      dx = Math.sin(p.facing);
      dz = Math.cos(p.facing);
    }

    p.sp -= CONFIG.DODGE_SP_COST;
    p.pendingImpact = null;
    p.dodgeTimer = CONFIG.DODGE_DURATION;
    p.dodgeIframeTimer = CONFIG.DODGE_IFRAME;
    p.dodgeCooldown = CONFIG.DODGE_COOLDOWN;
    p.dodgeDirX = dx;
    p.dodgeDirZ = dz;
    pushEvent(state, { type: 'sfx', name: 'broom' });
    pushEvent(state, { type: 'vfx', kind: 'dodge', x: p.x, z: p.z, facing: p.facing, color: '#38bdf8' });
    return true;
  }

  // ส่งดาเมจจากมอนสเตอร์ใส่ผู้เล่น (เคารพ Dodge i-frame 0.25 วิ + Death/Respawn ไม่เสียของ)
  function damagePlayer(state, rawDmg, knockX, knockZ, attackerName) {
    const p = state.player;
    if (!p.alive) return false;
    if (p.dodgeIframeTimer > 0) {
      pushEvent(state, { type: 'damage_number', x: p.x, z: p.z, amount: 0, isDodge: true, label: 'DODGE!' });
      return false;
    }

    const derived = CONFIG.computeDerivedStats(p);
    const dmg = Math.max(4, Math.round(rawDmg - derived.def * 0.45));
    p.hp = Math.max(0, p.hp - dmg);
    p.hitFlashTimer = 0.22;

    const zone = MAPS.getZone(state.zoneId);
    const kn = MAPS.resolveCircleBoundsAndColliders(
      p.x + knockX * 0.45,
      p.z + knockZ * 0.45,
      CONFIG.PLAYER_RADIUS,
      zone
    );
    p.x = kn.x;
    p.z = kn.z;

    pushEvent(state, { type: 'sfx', name: 'punch' });
    pushEvent(state, { type: 'damage_number', x: p.x, z: p.z, amount: dmg, isPlayer: true, label: '' });

    if (p.hp <= 0) {
      p.alive = false;
      p.pendingImpact = null;
      p.respawnTimer = 1.1;
      pushEvent(state, { type: 'sfx', name: 'defeat' });
      pushEvent(state, {
        type: 'toast',
        text: '😵 พลาดท่าให้ ' + attackerName + ' — กำลังพากลับจุดปลอดภัย (ไม่เสียเลเวล/ไอเทม)',
        color: '#f87171'
      });
      pushEvent(state, { type: 'log', kind: 'system', text: 'ล้มลง! กำลังเกิดใหม่ที่จุดปลอดภัยพร้อมเลือดเต็ม' });
    }
    return true;
  }

  // อัปเดต AI มอนสเตอร์ (หุ่นไม้, เด็กแสบ และ รุ่นพี่เกเรเฝ้าห้อง 2/1 ที่มี 2 ท่าเตือนแดง)
  function updateEnemies(state, dt) {
    const p = state.player;
    const zone = MAPS.getZone(state.zoneId);

    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      const def = CONFIG.ENEMIES[e.type];
      if (!def) continue;

      if (e.hitFlashTimer > 0) e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);

      if (!e.alive) {
        e.respawnTimer -= dt;
        if (e.respawnTimer <= 0) {
          e.alive = true;
          e.hp = def.maxHp;
          e.x = e.spawnX;
          e.z = e.spawnZ;
          e.aiState = 'idle';
          e.telegraphKind = null;
          e.attackCooldown = 0.8;
          pushEvent(state, { type: 'vfx', kind: 'spawn', x: e.x, z: e.z, color: '#94a3b8' });
        }
        continue;
      }

      if (def.isDummy) continue;

      if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);

      // สถานะติดสตัน
      if (e.aiState === 'stunned') {
        e.aiTimer -= dt;
        if (e.aiTimer <= 0) {
          e.aiState = 'idle';
        }
        continue;
      }

      // สถานะเหนื่อยค้างหลังออกท่า (เปิดช่องให้ผู้เล่นสวนกลับ!)
      if (e.aiState === 'recovery') {
        e.aiTimer -= dt;
        if (e.aiTimer <= 0) {
          e.aiState = 'idle';
          e.attackCooldown = def.attackCooldown || 1.1;
        }
        continue;
      }

      const dxToP = p.x - e.x;
      const dzToP = p.z - e.z;
      const distToP = Math.hypot(dxToP, dzToP);
      const distFromSpawn = Math.hypot(e.x - e.spawnX, e.z - e.spawnZ);

      // 1) รุ่นพี่เกเรเฝ้าห้อง 2/1: ท่าพุ่งชนไหล่ (Shoulder Charge)
      if (e.aiState === 'telegraph_charge') {
        e.aiTimer -= dt;
        if (e.aiTimer <= 0) {
          e.aiState = 'charge';
          e.aiTimer = def.chargeDurationSec;
          e.aiDuration = def.chargeDurationSec;
          e.hitDealtThisAttack = false;
          e.telegraphKind = null;
          pushEvent(state, { type: 'sfx', name: 'skill' });
        }
        continue;
      }

      if (e.aiState === 'charge') {
        // จำกัด moveDt <= e.aiTimer เพื่อให้ระยะพุ่งเท่ากันทุก FPS (60/30/20 FPS — Codex P1)
        const moveDt = Math.min(dt, Math.max(0, e.aiTimer));
        e.aiTimer -= dt;
        const prevEx = e.x;
        const prevEz = e.z;
        const speed = def.chargeLen / def.chargeDurationSec;
        const fx = Math.sin(e.telegraphFacing);
        const fz = Math.cos(e.telegraphFacing);
        const moved = moveSweptCircle(
          prevEx,
          prevEz,
          fx * speed * moveDt,
          fz * speed * moveDt,
          def.radius,
          zone
        );
        e.x = moved.x;
        e.z = moved.z;

        // ตรวจการชนแบบ Swept Capsule ตลอดเส้นทางการพุ่งให้ตรงกับความกว้างแถบเตือนแดง 100% (Codex P1)
        if (!e.hitDealtThisAttack && p.alive) {
          const sweptDist = distPointToSegment(p.x, p.z, prevEx, prevEz, e.x, e.z);
          if (sweptDist <= def.chargeWidth * 0.5 + CONFIG.PLAYER_RADIUS) {
            e.hitDealtThisAttack = true;
            damagePlayer(state, def.atk * def.chargeDmgMult, fx * 2.2, fz * 2.2, e.name);
          }
        }

        if (e.aiTimer <= 0) {
          // เหนื่อยค้าง 0.9 วิ หลังพุ่งชน
          e.aiState = 'recovery';
          e.aiTimer = def.chargeRecoverySec;
          e.aiDuration = def.chargeRecoverySec;
        }
        continue;
      }

      // 2) รุ่นพี่เกเรเฝ้าห้อง 2/1: ท่าเหวี่ยงเก้าอี้รอบตัว (Chair Spin)
      if (e.aiState === 'telegraph_spin') {
        e.aiTimer -= dt;
        if (e.aiTimer <= 0) {
          e.aiState = 'spin';
          e.aiTimer = def.spinDurationSec;
          e.aiDuration = def.spinDurationSec;
          e.hitDealtThisAttack = false;
          e.telegraphKind = null;
          pushEvent(state, { type: 'sfx', name: 'baseballBat' });
          pushEvent(state, { type: 'vfx', kind: 'enemy_spin', x: e.x, z: e.z, radius: def.spinRadius, color: '#ef4444' });
        }
        continue;
      }

      if (e.aiState === 'spin') {
        e.aiTimer -= dt;
        e.facing = normalizeAngle(e.facing + dt * 22);
        if (!e.hitDealtThisAttack && p.alive && distToP <= def.spinRadius + CONFIG.PLAYER_RADIUS) {
          e.hitDealtThisAttack = true;
          const d = distToP || 1;
          damagePlayer(state, def.atk * def.spinDmgMult, (dxToP / d) * 2.5, (dzToP / d) * 2.5, e.name);
        }
        if (e.aiTimer <= 0) {
          e.aiState = 'recovery';
          e.aiTimer = def.spinRecoverySec;
          e.aiDuration = def.spinRecoverySec;
        }
        continue;
      }

      // 3) มอนสเตอร์ทั่วไป (เด็กแสบห้อง 2/1): ท่าตีก่อนเตือนสั้น
      if (e.aiState === 'telegraph_melee') {
        e.aiTimer -= dt;
        if (e.aiTimer <= 0) {
          e.telegraphKind = null;
          if (p.alive && distToP <= (def.attackRange || 1.8) + CONFIG.PLAYER_RADIUS + 0.35) {
            const d = distToP || 1;
            damagePlayer(state, def.atk, (dxToP / d) * 1.4, (dzToP / d) * 1.4, e.name);
          }
          e.aiState = 'recovery';
          e.aiTimer = def.recoverySec || 0.55;
          e.aiDuration = e.aiTimer;
        }
        continue;
      }

      // หากผู้เล่นตายหรือหนีไกลเกินระยะ Leash ให้เดินกลับจุดเกิด
      if (!p.alive || distFromSpawn > def.leashRadius || (e.aiState === 'idle' && distToP > def.aggroRadius)) {
        if (distFromSpawn > 0.35) {
          const bx = e.spawnX - e.x;
          const bz = e.spawnZ - e.z;
          const bd = Math.hypot(bx, bz) || 1;
          e.facing = Math.atan2(bx, bz);
          const back = MAPS.resolveCircleBoundsAndColliders(
            e.x + (bx / bd) * def.moveSpeed * 0.85 * dt,
            e.z + (bz / bd) * def.moveSpeed * 0.85 * dt,
            def.radius,
            zone
          );
          e.x = back.x;
          e.z = back.z;
        }
        e.aiState = 'idle';
        continue;
      }

      // เข้าโหมดไล่ล่าและตัดสินใจออกท่าเตือนสีแดง
      e.aiState = 'chase';
      e.facing = Math.atan2(dxToP, dzToP);

      if (def.isElite && e.attackCooldown <= 0) {
        if (distToP <= def.spinTriggerDist) {
          e.aiState = 'telegraph_spin';
          e.aiTimer = def.spinTelegraphSec;
          e.aiDuration = def.spinTelegraphSec;
          e.telegraphKind = 'circle';
          e.telegraphOriginX = e.x;
          e.telegraphOriginZ = e.z;
          e.telegraphRange = def.spinRadius;
          continue;
        }
        if (distToP <= def.chargeLen + 1.4) {
          e.aiState = 'telegraph_charge';
          e.aiTimer = def.chargeTelegraphSec;
          e.aiDuration = def.chargeTelegraphSec;
          e.telegraphKind = 'line';
          e.telegraphFacing = e.facing;
          e.telegraphOriginX = e.x;
          e.telegraphOriginZ = e.z;
          e.telegraphRange = def.chargeLen;
          e.telegraphWidth = def.chargeWidth;
          continue;
        }
      } else if (!def.isElite && e.attackCooldown <= 0 && distToP <= (def.attackRange || 1.8)) {
        e.aiState = 'telegraph_melee';
        e.aiTimer = def.telegraphSec || 0.5;
        e.aiDuration = e.aiTimer;
        e.telegraphKind = 'circle';
        e.telegraphOriginX = e.x;
        e.telegraphOriginZ = e.z;
        e.telegraphRange = (def.attackRange || 1.8) + 0.15;
        continue;
      }

      // เดินเข้าหาผู้เล่นโดยไม่เบียดซ้อนทับ
      const stopDist = def.radius + CONFIG.PLAYER_RADIUS + 0.45;
      if (distToP > stopDist) {
        const moved = MAPS.resolveCircleBoundsAndColliders(
          e.x + (dxToP / distToP) * def.moveSpeed * dt,
          e.z + (dzToP / distToP) * def.moveSpeed * dt,
          def.radius,
          zone
        );
        e.x = moved.x;
        e.z = moved.z;
      }
    }
  }

  // ตรวจประตูเปลี่ยนโซน (Door Hysteresis: ล็อก 0.45 วิ + จุดเกิดห่างประตู >= 2 ช่อง + Fade 180ms/220ms)
  function checkDoors(state) {
    const p = state.player;
    if (!p.alive || state.transition || p.doorLockTimer > 0) return;
    const zone = MAPS.getZone(state.zoneId);

    for (let i = 0; i < zone.doors.length; i++) {
      const door = zone.doors[i];
      if (!MAPS.pointInRect(p.x, p.z, door.triggerRect)) continue;

      if (!door.targetZone) {
        if (p.lockedDoorCooldown <= 0) {
          p.lockedDoorCooldown = 2.2;
          pushEvent(state, { type: 'sfx', name: 'click' });
          pushEvent(state, { type: 'toast', text: door.lockedMessage || 'พื้นที่นี้ยังไม่เปิด', color: '#38bdf8' });
        }
        return;
      }

      state.transition = {
        phase: 'fade_out',
        timer: 0,
        duration: CONFIG.DOOR_FADE_OUT_SEC,
        door: door
      };
      pushEvent(state, { type: 'sfx', name: 'click' });
      return;
    }
  }

  // อัปเดตสถานะการเฟดสลับโซน
  function updateTransition(state, dt) {
    const tr = state.transition;
    if (!tr) return false;
    tr.timer += dt;

    if (tr.phase === 'fade_out' && tr.timer >= tr.duration) {
      const door = tr.door;
      const targetZone = MAPS.getZone(door.targetZone);
      state.zoneId = targetZone.id;
      state.enemies = spawnEnemiesForZone(targetZone.id);

      const p = state.player;
      p.x = door.spawnPoint.x;
      p.z = door.spawnPoint.z;
      p.vx = 0;
      p.vz = 0;
      p.facing = door.spawnFacing;
      p.doorLockTimer = CONFIG.DOOR_LOCK_SEC;
      p.dodgeTimer = 0;
      p.pendingImpact = null;

      pushEvent(state, {
        type: 'zone_changed',
        zoneId: targetZone.id,
        zoneName: targetZone.name,
        spawnFacing: door.spawnFacing,
        cameraYaw: typeof door.cameraYaw === 'number' ? door.cameraYaw : 0
      });
      pushEvent(state, { type: 'log', kind: 'system', text: 'เข้าสู่โซน: ' + targetZone.name });

      tr.phase = 'fade_in';
      tr.timer = 0;
      tr.duration = CONFIG.DOOR_FADE_IN_SEC;
      return true;
    }

    if (tr.phase === 'fade_in' && tr.timer >= tr.duration) {
      state.transition = null;
      return false;
    }

    return true;
  }

  // วาร์ปด่วนข้ามโซน (ใช้จากปุ่มทดสอบหรือ HUD เพื่อไปห้อง 2/1 / ลานฝึก / โถง ได้ทันที)
  function warpToZone(state, zoneId) {
    if (!MAPS.ZONES[zoneId] || state.transition) return false;
    const z = MAPS.getZone(zoneId);
    state.transition = {
      phase: 'fade_out',
      timer: 0,
      duration: CONFIG.DOOR_FADE_OUT_SEC,
      door: {
        id: 'warp_' + zoneId,
        targetZone: zoneId,
        spawnPoint: { x: z.defaultSpawn.x, z: z.defaultSpawn.z },
        spawnFacing: z.defaultSpawn.facing,
        cameraYaw: z.id === 'training_yard' ? 0 : -Math.PI / 2
      }
    };
    return true;
  }

  // ก้าวหลักของเอนจิน RPG (Pure Deterministic Step)
  function step(state, input, rawDt) {
    const dt = Math.min(0.05, Math.max(0, Number(rawDt) || 0));
    if (dt <= 0) return state;

    state.time += dt;
    const inp = input || {};
    const p = state.player;

    // 1) เฟดเปลี่ยนฉาก: ล็อกอินพุตจนกว่าฉากปลายทางพร้อม
    if (state.transition) {
      updateTransition(state, dt);
      return state;
    }

    // 2) Hit-Stop สั้น 40ms เพิ่มความสะใจเวลาฟาดโดนหนัก
    if (state.hitStopTimer > 0) {
      state.hitStopTimer = Math.max(0, state.hitStopTimer - dt);
      return state;
    }

    // 3) ลดตัวนับคูลดาวน์และฟื้น SP/MP อัตโนมัติ
    if (p.attackCooldown > 0) p.attackCooldown = Math.max(0, p.attackCooldown - dt);
    if (p.attackAnimTimer > 0) p.attackAnimTimer = Math.max(0, p.attackAnimTimer - dt);
    if (p.comboResetTimer > 0) {
      p.comboResetTimer = Math.max(0, p.comboResetTimer - dt);
      if (p.comboResetTimer === 0) p.comboStep = 0;
    }
    if (p.skillQCooldown > 0) p.skillQCooldown = Math.max(0, p.skillQCooldown - dt);
    if (p.skillWCooldown > 0) p.skillWCooldown = Math.max(0, p.skillWCooldown - dt);
    if (p.potionCooldown > 0) p.potionCooldown = Math.max(0, p.potionCooldown - dt);
    if (p.dodgeCooldown > 0) p.dodgeCooldown = Math.max(0, p.dodgeCooldown - dt);
    if (p.dodgeIframeTimer > 0) p.dodgeIframeTimer = Math.max(0, p.dodgeIframeTimer - dt);
    if (p.doorLockTimer > 0) p.doorLockTimer = Math.max(0, p.doorLockTimer - dt);
    if (p.lockedDoorCooldown > 0) p.lockedDoorCooldown = Math.max(0, p.lockedDoorCooldown - dt);
    if (p.hitFlashTimer > 0) p.hitFlashTimer = Math.max(0, p.hitFlashTimer - dt);

    // 4) Death / Respawn Loop (ไม่เสียเลเวล ไม่เสียไอเทม)
    if (!p.alive) {
      p.respawnTimer -= dt;
      if (p.respawnTimer <= 0) {
        const zone = MAPS.getZone(state.zoneId);
        p.alive = true;
        p.x = zone.safeRespawn.x;
        p.z = zone.safeRespawn.z;
        p.facing = zone.safeRespawn.facing;
        p.doorLockTimer = CONFIG.DOOR_LOCK_SEC;
        refreshPlayerDerived(p, true);
        pushEvent(state, { type: 'sfx', name: 'heal' });
        pushEvent(state, { type: 'vfx', kind: 'level_up', x: p.x, z: p.z, color: '#4ade80' });
      }
      updateEnemies(state, dt);
      return state;
    }

    // ฟื้น MP และ SP ต่อเนื่อง
    p.sp = Math.min(p.maxSp, p.sp + 16 * dt);
    p.mp = Math.min(p.maxMp, p.mp + 3.2 * dt);

    // 5) ปล่อยจังหวะ Impact ที่ตั้งเวลาไว้ (65ms ปกติ / 95ms สกิล) + รับคำสั่งแอ็กชันทีละ 1 รายการต่อ tick
    if (p.pendingImpact) {
      p.pendingImpact.timer -= dt;
      if (p.pendingImpact.timer <= 0) {
        const imp = p.pendingImpact;
        p.pendingImpact = null;
        if (imp.vfx) {
          pushEvent(state, Object.assign({ x: p.x, z: p.z }, imp.vfx));
        }
        performPlayerHitCheck(state, imp.hit);
      }
    }

    if (inp.useHpPot) usePotion(state, 'hp_potion');
    if (inp.useMpPot) usePotion(state, 'mp_potion');
    if (inp.dodge) {
      triggerDodge(state, inp.moveX || 0, inp.moveZ || 0);
    } else if (inp.skillQ) {
      triggerSkill(state, 'Q');
    } else if (inp.skillW) {
      triggerSkill(state, 'W');
    } else if (inp.attack) {
      triggerBasicAttack(state);
    }

    // 6) เคลื่อนที่ + Circle-vs-AABB Slide-along-wall
    const zone = MAPS.getZone(state.zoneId);
    const derived = CONFIG.computeDerivedStats(p);
    let vx = 0;
    let vz = 0;

    if (p.dodgeTimer > 0) {
      p.dodgeTimer = Math.max(0, p.dodgeTimer - dt);
      const speed = derived.moveSpeed * CONFIG.DODGE_SPEED_MULT;
      vx = p.dodgeDirX * speed;
      vz = p.dodgeDirZ * speed;
    } else {
      let mx = Number(inp.moveX) || 0;
      let mz = Number(inp.moveZ) || 0;
      const mag = Math.hypot(mx, mz);
      if (mag > 0.05) {
        const clamped = Math.min(1, mag);
        mx = (mx / mag) * clamped;
        mz = (mz / mag) * clamped;
        const moveFactor = p.attackAnimTimer > 0.14 ? 0.35 : 1.0;
        vx = mx * derived.moveSpeed * moveFactor;
        vz = mz * derived.moveSpeed * moveFactor;
        if (p.attackAnimTimer <= 0.1) {
          p.facing = Math.atan2(mx, mz);
        }
      }
    }

    p.vx = vx;
    p.vz = vz;
    if (vx !== 0 || vz !== 0) {
      const next = MAPS.resolveCircleBoundsAndColliders(
        p.x + vx * dt,
        p.z + vz * dt,
        CONFIG.PLAYER_RADIUS,
        zone
      );
      p.x = next.x;
      p.z = next.z;
    }

    // 7) อัปเดตศัตรู และตรวจประตูเปลี่ยนโซน
    updateEnemies(state, dt);
    checkDoors(state);

    return state;
  }

  function drainEvents(state) {
    if (!state.events.length) return [];
    const copy = state.events.slice();
    state.events.length = 0;
    return copy;
  }

  // สร้างข้อมูลสรุปสำหรับเซฟลง localStorage / Firebase
  function extractSaveSnapshot(state) {
    const p = state.player;
    return {
      version: 1,
      zoneId: state.zoneId,
      name: p.name,
      level: p.level,
      xp: p.xp,
      statPoints: p.statPoints,
      stats: { str: p.stats.str, dex: p.stats.dex, vit: p.stats.vit, int: p.stats.int },
      weaponId: p.weaponId,
      armorId: p.armorId,
      ownedArmors: p.ownedArmors.slice(),
      upgrades: { fist: p.upgrades.fist, sword: p.upgrades.sword, spear: p.upgrades.spear },
      pity: { fist: p.pity.fist, sword: p.pity.sword, spear: p.pity.spear },
      gold: p.gold,
      upgradeStones: p.upgradeStones,
      hpPotions: p.hpPotions,
      mpPotions: p.mpPotions,
      kills: p.kills,
      hp: p.hp,
      mp: p.mp
    };
  }

  const api = Object.freeze({
    nextRandom: nextRandom,
    createInitialState: createInitialState,
    refreshPlayerDerived: refreshPlayerDerived,
    switchWeapon: switchWeapon,
    allocateStat: allocateStat,
    equipOrBuyArmor: equipOrBuyArmor,
    buyPotion: buyPotion,
    usePotion: usePotion,
    attemptUpgrade: attemptUpgrade,
    grantXp: grantXp,
    triggerBasicAttack: triggerBasicAttack,
    triggerSkill: triggerSkill,
    triggerDodge: triggerDodge,
    warpToZone: warpToZone,
    step: step,
    drainEvents: drainEvents,
    extractSaveSnapshot: extractSaveSnapshot
  });

  root.SchoolClashRpgLogic = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
