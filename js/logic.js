// ตรรกะเกม Isometric RTS ล้วนของ ศึกโรงเรียน (School Clash)
// เป็น Pure Functions + ตัวสุ่ม Mulberry32 กำหนด seed แยกออกจากชั้นเรนเดอร์ 100%
(function (root) {
  'use strict';

  // ตัวสุ่ม Mulberry32 แบบกำหนด seed (deterministic 100%, คืนค่า [0, 1) พร้อมสถานะถัดไป)
  function nextRandom(rngState) {
    const nextState = ((rngState >>> 0) + 0x6D2B79F5) >>> 0;
    let r = Math.imul(nextState ^ (nextState >>> 15), nextState | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    const value = ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    return { value: value, rngState: nextState };
  }

  // โคลนสถานะเกมทั้งหมดแบบลึกเพื่อให้ฟังก์ชันทุกตัวบริสุทธิ์ (Immutable)
  function cloneState(state) {
    return {
      tick: state.tick,
      timeLeft: state.timeLeft,
      elapsed: state.elapsed || 0,
      rngState: state.rngState >>> 0,
      nextUnitId: state.nextUnitId,
      mapId: state.mapId,
      players: state.players.map(function (p) {
        return {
          slot: p.slot,
          name: p.name,
          school: p.school,
          isBot: p.isBot,
          botLevel: p.botLevel,
          alive: p.alive,
          cash: p.cash,
          leaderRespawnTimer: p.leaderRespawnTimer,
          skillCooldown: p.skillCooldown,
          spawnTimer: p.spawnTimer || 0,
          kills: p.kills,
          totalRecruited: p.totalRecruited
        };
      }),
      zones: state.zones.map(function (z) {
        return {
          id: z.id,
          type: z.type,
          name: z.name,
          x: z.x,
          y: z.y,
          owner: z.owner,
          hp: z.hp,
          maxHp: z.maxHp,
          lastDamagedAt: z.lastDamagedAt,
          captureOwner: z.captureOwner,
          captureProgress: z.captureProgress
        };
      }),
      units: state.units.map(function (u) {
        return {
          id: u.id,
          owner: u.owner,
          role: u.role,
          x: u.x,
          y: u.y,
          hp: u.hp,
          maxHp: u.maxHp,
          weapon: u.weapon || null,
          armor: u.armor !== undefined ? u.armor : (u.hasJacket ? 'jacket' : null),
          hasJacket: Boolean(u.armor || u.hasJacket),
          hasShoes: Boolean(u.hasShoes),
          order: {
            type: u.order.type,
            tx: u.order.tx,
            ty: u.order.ty,
            targetId: u.order.targetId
          },
          attackCooldown: u.attackCooldown,
          stunTimer: u.stunTimer,
          buffAtkTimer: u.buffAtkTimer,
          buffDefTimer: u.buffDefTimer,
          buffSpdTimer: u.buffSpdTimer,
          facing: u.facing
        };
      }),
      botTimers: Object.assign({}, state.botTimers),
      events: []
    };
  }

  function clamp(val, min, max) {
    return val < min ? min : val > max ? max : val;
  }

  function distSq(ax, ay, bx, by) {
    const dx = ax - bx;
    const dy = ay - by;
    return dx * dx + dy * dy;
  }

  function dist(ax, ay, bx, by) {
    return Math.hypot(ax - bx, ay - by);
  }

  // สร้างอ็อบเจกต์ยูนิตใหม่
  function createUnitObject(id, owner, role, x, y, config) {
    const base = config.UNITS[role];
    return {
      id: id,
      owner: owner,
      role: role,
      x: x,
      y: y,
      hp: base.maxHp,
      maxHp: base.maxHp,
      weapon: null,
      armor: null,
      hasJacket: false,
      hasShoes: false,
      order: { type: 'idle', tx: x, ty: y, targetId: null },
      attackCooldown: 0,
      stunTimer: 0,
      buffAtkTimer: 0,
      buffDefTimer: 0,
      buffSpdTimer: 0,
      facing: owner === 0 || owner === 1 ? 1 : -1
    };
  }

  // หาจุดเกิดหน้าประตูโรงเรียนของฝ่ายที่ระบุ
  function getSchoolSpawnPoint(state, slot, mapData, config, spreadIndex) {
    const mapZone = mapData.zones.find(function (z) {
      return z.type === 'school' && z.initialOwner === slot;
    }) || mapData.zones[slot];
    const baseOffX = typeof mapZone.spawnOffsetX === 'number' ? mapZone.spawnOffsetX : 95;
    const baseOffY = typeof mapZone.spawnOffsetY === 'number' ? mapZone.spawnOffsetY : 95;
    const angle = (spreadIndex || 0) * 0.95;
    const radius = spreadIndex === 0 ? 0 : 28;
    const x = clamp(
      mapZone.x + baseOffX + Math.cos(angle) * radius,
      config.WORLD_MARGIN,
      config.WORLD_SIZE - config.WORLD_MARGIN
    );
    const y = clamp(
      mapZone.y + baseOffY + Math.sin(angle) * radius,
      config.WORLD_MARGIN,
      config.WORLD_SIZE - config.WORLD_MARGIN
    );
    return { x: x, y: y };
  }

  // สร้างสถานะเริ่มต้นของแมตช์ (4 โรงเรียน, หัวโจก 1 + นักเรียน 3 ต่อฝ่าย, เงิน 120฿)
  function createInitialState(options) {
    const mapData = options.mapData;
    const config = options.config;
    const seed = typeof options.seed === 'number' ? options.seed >>> 0 : 123456;
    const schoolOrder = config.SCHOOL_ORDER || ['lightning', 'iron', 'flower', 'wisdom'];

    const defaultPlayers = schoolOrder.map(function (schoolId, slot) {
      const schoolCfg = config.SCHOOLS[schoolId];
      return {
        slot: slot,
        name: slot === 0 ? 'ผู้เล่น (' + schoolCfg.shortName + ')' : 'บอท ' + schoolCfg.shortName,
        school: schoolId,
        isBot: slot !== 0,
        botLevel: 'normal'
      };
    });

    const inputPlayers = Array.isArray(options.players) && options.players.length === 4
      ? options.players
      : defaultPlayers;

    const players = inputPlayers.map(function (p, idx) {
      const slot = typeof p.slot === 'number' ? p.slot : idx;
      const schoolId = p.school || schoolOrder[slot];
      return {
        slot: slot,
        name: p.name || config.SCHOOLS[schoolId].name,
        school: schoolId,
        isBot: Boolean(p.isBot),
        botLevel: p.botLevel || 'normal',
        alive: true,
        cash: config.STARTING_CASH,
        leaderRespawnTimer: 0,
        skillCooldown: 0,
        spawnTimer: 0,
        kills: 0,
        totalRecruited: 0
      };
    });

    const zones = mapData.zones.map(function (z) {
      const isSchool = z.type === 'school';
      const maxHp = isSchool ? config.ZONES.school.maxHp : 0;
      return {
        id: z.id,
        type: z.type,
        name: z.name,
        x: z.x,
        y: z.y,
        owner: z.initialOwner,
        hp: maxHp,
        maxHp: maxHp,
        lastDamagedAt: -999,
        captureOwner: null,
        captureProgress: 0
      };
    });

    const state = {
      tick: 0,
      timeLeft: config.MATCH_DURATION,
      elapsed: 0,
      rngState: seed,
      nextUnitId: 1,
      mapId: mapData.id || 'map01',
      players: players,
      zones: zones,
      units: [],
      botTimers: {},
      events: []
    };

    // วางหัวโจก 1 คน + นักเรียน 3 คน หน้าฐานแต่ละโรงเรียน
    for (let slot = 0; slot < players.length; slot++) {
      const leaderPt = getSchoolSpawnPoint(state, slot, mapData, config, 0);
      state.units.push(createUnitObject(state.nextUnitId++, slot, 'leader', leaderPt.x, leaderPt.y, config));
      const studentCount = config.UNITS.student.startingCount || 3;
      for (let i = 1; i <= studentCount; i++) {
        const pt = getSchoolSpawnPoint(state, slot, mapData, config, i);
        state.units.push(createUnitObject(state.nextUnitId++, slot, 'student', pt.x, pt.y, config));
      }
      if (players[slot].isBot) {
        state.botTimers[slot] = 1.6 + 0.25 * slot;
      }
    }

    return state;
  }

  // คำนวณจำนวนประชากรสูงสุด (Pop Cap) ของฝ่ายที่ระบุจากโซนที่ครอบครอง
  function getPopCap(state, slot, mapData, config) {
    let cap = 0;
    for (let i = 0; i < state.zones.length; i++) {
      const z = state.zones[i];
      if (z.owner === slot) {
        const zCfg = config.ZONES[z.type];
        if (zCfg && zCfg.popCapBonus) {
          cap += zCfg.popCapBonus;
        }
      }
    }
    return cap;
  }

  // นับจำนวนยูนิตที่ยังมีชีวิตของฝ่ายที่ระบุ
  function getUnitCount(state, slot) {
    let count = 0;
    for (let i = 0; i < state.units.length; i++) {
      if (state.units[i].owner === slot) {
        count++;
      }
    }
    return count;
  }

  // นับจำนวนประชากรรวมช่องจองของหัวโจกที่กำลังรอเกิดใหม่ เพื่อกันเกิดเกิน Pop Cap
  function getReservedPopCount(state, slot) {
    const aliveCount = getUnitCount(state, slot);
    const p = state.players[slot];
    if (!p || !p.alive || p.leaderRespawnTimer <= 0) {
      return aliveCount;
    }
    const hasLeader = state.units.some(function (u) {
      return u.owner === slot && u.role === 'leader' && u.hp > 0;
    });
    return hasLeader ? aliveCount : aliveCount + 1;
  }

  // เลื่อนจุดหมายที่ตกลงกลางฐานอาคารออกมาที่ขอบวง 75px ด้านที่ยูนิตเดินเข้า เพื่อไม่ให้ยูนิตค้างสถานะ move
  function projectOutsideBuildings(tx, ty, fromX, fromY, zones, config) {
    let rx = tx;
    let ry = ty;
    const minClear = config.COMBAT.buildingPushoutRadius + 6;
    const margin = config.WORLD_MARGIN;
    const maxCoord = config.WORLD_SIZE - config.WORLD_MARGIN;

    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (z.type === 'center') continue;
      const dx = rx - z.x;
      const dy = ry - z.y;
      const d = Math.hypot(dx, dy);
      if (d < minClear) {
        let ux;
        let uy;
        if (d > 1e-4) {
          ux = dx / d;
          uy = dy / d;
        } else {
          const approachX = fromX - z.x;
          const approachY = fromY - z.y;
          const ad = Math.hypot(approachX, approachY);
          ux = ad > 1e-4 ? approachX / ad : 0;
          uy = ad > 1e-4 ? approachY / ad : 1;
        }
        rx = clamp(z.x + ux * minClear, margin, maxCoord);
        ry = clamp(z.y + uy * minClear, margin, maxCoord);
      }
    }
    return { x: rx, y: ry };
  }

  // คำนวณค่าพลังจริงของยูนิต (รวมความสามารถโรงเรียน + อาวุธ/เกราะ/รองเท้า + บัฟสกิลหัวโจก)
  function getUnitStats(state, unit, config) {
    const base = config.UNITS[unit.role];
    const player = state.players[unit.owner];
    const schoolCfg = player ? config.SCHOOLS[player.school] : null;
    const passive = schoolCfg && schoolCfg.passive ? schoolCfg.passive : {};

    let maxHp = base.maxHp;
    let atk = base.atk;
    let range = base.range;
    let speed = base.speed;
    let attackCooldown = base.attackCooldown;
    let skillDamageReduce = passive.damageReduce || 0;
    let armorDamageReduce = 0;
    let armorPierce = 0;
    let regenPerSec = 0;
    let stunChance = 0;
    let stunDuration = 0;

    // โบนัสติดตัว (หากมีการกำหนดใน passive)
    if (passive.moveSpeedMult) {
      speed *= passive.moveSpeedMult;
    }

    // โบนัสอาวุธ (ไม้หน้าสาม / กระบองเหล็ก / ไม้กวาดด้ามยาว / ไม้เบสบอลชมรม)
    if (unit.weapon && config.SHOP_ITEMS[unit.weapon]) {
      const wItem = config.SHOP_ITEMS[unit.weapon];
      atk += wItem.atkBonus || 0;
      range += wItem.rangeBonus || 0;
      if (wItem.atkSpeedMult && wItem.atkSpeedMult > 0) {
        attackCooldown /= wItem.atkSpeedMult;
      }
      armorPierce = wItem.armorPierce || 0;
      stunChance = wItem.stunChance || 0;
      stunDuration = wItem.stunDuration || 0;
    }

    // โบนัสเสื้อเกราะ (อ่านจาก unit.armor เพียงแหล่งเดียว และรองรับ state เดิมจาก hasJacket)
    const armorId = unit.armor !== undefined ? unit.armor : (unit.hasJacket ? 'jacket' : null);
    if (armorId && config.SHOP_ITEMS[armorId]) {
      const aItem = config.SHOP_ITEMS[armorId];
      maxHp += aItem.maxHpBonus || 0;
      armorDamageReduce += aItem.damageReduce || 0;
      regenPerSec += aItem.regenPerSec || 0;
    }

    // โบนัสรองเท้าผ้าใบ
    if (unit.hasShoes) {
      speed *= config.SHOP_ITEMS.shoes.speedMult;
    }

    // บัฟสกิลหัวโจกที่กำลังทำงานอยู่
    if (unit.buffSpdTimer > 0) {
      const spdSkill = config.SCHOOLS.lightning.skill;
      speed *= spdSkill.moveSpeedMult;
      attackCooldown /= spdSkill.atkSpeedMult;
    }
    if (unit.buffDefTimer > 0) {
      skillDamageReduce += config.SCHOOLS.iron.skill.damageReduce;
    }
    if (unit.buffAtkTimer > 0) {
      atk = Math.round(atk * config.SCHOOLS.wisdom.skill.atkMult);
    }

    const damageReduce = clamp(armorDamageReduce + skillDamageReduce, 0, config.COMBAT.maxDamageReduce);

    return {
      maxHp: maxHp,
      atk: atk,
      range: range,
      speed: speed,
      attackCooldown: attackCooldown,
      damageReduce: damageReduce,
      armorDamageReduce: armorDamageReduce,
      skillDamageReduce: skillDamageReduce,
      armorPierce: armorPierce,
      regenPerSec: regenPerSec,
      stunChance: stunChance,
      stunDuration: stunDuration
    };
  }

  // ประมวลผลคำสั่งจากผู้เล่นหรือบอท (Pure Function — คืนสถานะใหม่เสมอ)
  function applyCommand(state, cmd, mapData, config) {
    const next = cloneState(state);
    if (!cmd || typeof cmd.slot !== 'number') {
      return next;
    }
    const player = next.players[cmd.slot];
    if (!player || !player.alive) {
      return next;
    }

    const margin = config.WORLD_MARGIN;
    const maxCoord = config.WORLD_SIZE - config.WORLD_MARGIN;

    if (cmd.type === 'move' || cmd.type === 'attackMove') {
      const idSet = new Set(Array.isArray(cmd.unitIds) ? cmd.unitIds : []);
      const rawTx = clamp(Number(cmd.tx) || 0, margin, maxCoord);
      const rawTy = clamp(Number(cmd.ty) || 0, margin, maxCoord);
      for (let i = 0; i < next.units.length; i++) {
        const u = next.units[i];
        if (u.owner === cmd.slot && idSet.has(u.id)) {
          const proj = projectOutsideBuildings(rawTx, rawTy, u.x, u.y, next.zones, config);
          u.order = { type: cmd.type, tx: proj.x, ty: proj.y, targetId: null };
        }
      }
      return next;
    }

    if (cmd.type === 'attackUnit') {
      const target = next.units.find(function (u) {
        return u.id === cmd.targetId && u.owner !== cmd.slot && u.hp > 0;
      });
      if (!target) {
        return next;
      }
      const idSet = new Set(Array.isArray(cmd.unitIds) ? cmd.unitIds : []);
      for (let i = 0; i < next.units.length; i++) {
        const u = next.units[i];
        if (u.owner === cmd.slot && idSet.has(u.id)) {
          u.order = { type: 'attackUnit', tx: target.x, ty: target.y, targetId: target.id };
        }
      }
      return next;
    }

    if (cmd.type === 'attackZone') {
      const zone = next.zones.find(function (z) {
        return z.id === cmd.targetId && z.type === 'school' && z.owner !== cmd.slot && z.hp > 0;
      });
      if (!zone) {
        return next;
      }
      const idSet = new Set(Array.isArray(cmd.unitIds) ? cmd.unitIds : []);
      for (let i = 0; i < next.units.length; i++) {
        const u = next.units[i];
        if (u.owner === cmd.slot && idSet.has(u.id)) {
          u.order = { type: 'attackZone', tx: zone.x, ty: zone.y, targetId: zone.id };
        }
      }
      return next;
    }

    if (cmd.type === 'buyItem') {
      const item = config.SHOP_ITEMS[cmd.itemId];
      if (!item) {
        next.events.push({ type: 'shopDenied', slot: cmd.slot, itemId: cmd.itemId, reason: 'invalidItem' });
        return next;
      }

      // เคสจ้างลูกน้องเพิ่ม (recruit) — นับรวมช่องจองหัวโจกที่กำลังเกิดใหม่
      if (item.id === 'recruit') {
        const currentPop = getReservedPopCount(next, cmd.slot);
        const popCap = getPopCap(next, cmd.slot, mapData, config);
        if (currentPop >= popCap) {
          next.events.push({ type: 'shopDenied', slot: cmd.slot, itemId: 'recruit', reason: 'popCapFull' });
          return next;
        }
        if (player.cash < item.price) {
          next.events.push({ type: 'shopDenied', slot: cmd.slot, itemId: 'recruit', reason: 'insufficientCash' });
          return next;
        }
        player.cash -= item.price;
        player.totalRecruited += 1;
        const rnd = nextRandom(next.rngState);
        next.rngState = rnd.rngState;
        const pt = getSchoolSpawnPoint(next, cmd.slot, mapData, config, 1 + Math.floor(rnd.value * 6));
        const newUnit = createUnitObject(next.nextUnitId++, cmd.slot, 'student', pt.x, pt.y, config);
        next.units.push(newUnit);
        next.events.push({
          type: 'buy',
          slot: cmd.slot,
          itemId: 'recruit',
          unitId: newUnit.id,
          price: item.price,
          x: newUnit.x,
          y: newUnit.y
        });
        return next;
      }

      // เคสซื้ออุปกรณ์/ยาให้ยูนิตที่เลือก (ถ้าไม่ได้เลือกให้ซื้อให้หัวโจกที่ยังมีชีวิต)
      let candidates = [];
      if (Array.isArray(cmd.unitIds) && cmd.unitIds.length > 0) {
        const seen = new Set();
        for (let i = 0; i < cmd.unitIds.length; i++) {
          const uid = cmd.unitIds[i];
          if (seen.has(uid)) continue;
          seen.add(uid);
          const found = next.units.find(function (u) {
            return u.id === uid && u.owner === cmd.slot && u.hp > 0;
          });
          if (found) {
            candidates.push(found);
          }
        }
      } else {
        const leader = next.units.find(function (u) {
          return u.owner === cmd.slot && u.role === 'leader' && u.hp > 0;
        });
        if (leader) {
          candidates.push(leader);
        }
      }

      if (candidates.length === 0) {
        next.events.push({ type: 'shopDenied', slot: cmd.slot, itemId: item.id, reason: 'noSelection' });
        return next;
      }

      // จัดลำดับสิทธิ์: หัวโจกมาก่อนเสมอ แล้วเรียงตาม ID
      candidates.sort(function (a, b) {
        if (a.role !== b.role) {
          return a.role === 'leader' ? -1 : 1;
        }
        return a.id - b.id;
      });

      // คัดกรองเฉพาะตัวที่มีสิทธิ์รับไอเทมด้วยกฎอัปเกรดเทียร์ร่วม (newItem.tier > currentTier ห้ามลดขั้นหรือสลับ T3<->T3)
      const eligible = candidates.filter(function (u) {
        if (item.slotType === 'weapon') {
          const curTier = u.weapon && config.SHOP_ITEMS[u.weapon] ? (config.SHOP_ITEMS[u.weapon].tier || 0) : 0;
          return (item.tier || 0) > curTier;
        }
        if (item.slotType === 'armor') {
          const curArmorId = u.armor !== undefined ? u.armor : (u.hasJacket ? 'jacket' : null);
          const curTier = curArmorId && config.SHOP_ITEMS[curArmorId] ? (config.SHOP_ITEMS[curArmorId].tier || 0) : 0;
          return (item.tier || 0) > curTier;
        }
        if (item.id === 'shoes') {
          return !u.hasShoes;
        }
        if (item.id === 'drink') {
          return u.hp < u.maxHp;
        }
        return false;
      });

      if (eligible.length === 0) {
        const reason = item.id === 'drink' ? 'fullHp' : 'alreadyEquipped';
        next.events.push({ type: 'shopDenied', slot: cmd.slot, itemId: item.id, reason: reason });
        return next;
      }

      let purchased = 0;
      for (let i = 0; i < eligible.length; i++) {
        if (player.cash < item.price) {
          break;
        }
        const u = eligible[i];
        player.cash -= item.price;
        purchased++;

        if (item.slotType === 'weapon') {
          u.weapon = item.id;
        } else if (item.slotType === 'armor') {
          const curArmorId = u.armor !== undefined ? u.armor : (u.hasJacket ? 'jacket' : null);
          const oldArmor = curArmorId ? config.SHOP_ITEMS[curArmorId] : null;
          const oldBonus = oldArmor ? (oldArmor.maxHpBonus || 0) : 0;
          const delta = (item.maxHpBonus || 0) - oldBonus;
          u.armor = item.id;
          u.hasJacket = true;
          u.maxHp = config.UNITS[u.role].maxHp + (item.maxHpBonus || 0);
          u.hp = Math.min(u.maxHp, u.hp + delta);
        } else if (item.id === 'shoes') {
          u.hasShoes = true;
        } else if (item.id === 'drink') {
          const healAmount = Math.min(item.healAmount, u.maxHp - u.hp);
          u.hp += healAmount;
          next.events.push({
            type: 'heal',
            slot: cmd.slot,
            unitId: u.id,
            amount: Math.round(healAmount),
            x: u.x,
            y: u.y
          });
        }

        next.events.push({
          type: 'buy',
          slot: cmd.slot,
          itemId: item.id,
          unitId: u.id,
          price: item.price,
          x: u.x,
          y: u.y
        });
      }

      if (purchased === 0) {
        next.events.push({ type: 'shopDenied', slot: cmd.slot, itemId: item.id, reason: 'insufficientCash' });
      }
      return next;
    }

    if (cmd.type === 'useSkill') {
      const leader = next.units.find(function (u) {
        return u.owner === cmd.slot && u.role === 'leader' && u.hp > 0;
      });
      if (!leader) {
        next.events.push({ type: 'skillDenied', slot: cmd.slot, reason: 'noLeader' });
        return next;
      }
      if (player.skillCooldown > 0) {
        next.events.push({ type: 'skillDenied', slot: cmd.slot, reason: 'cooldown' });
        return next;
      }
      const schoolCfg = config.SCHOOLS[player.school];
      const skill = schoolCfg.skill;
      player.skillCooldown = skill.cooldown;

      const radSq = skill.radius * skill.radius;
      const affectedIds = [];
      for (let i = 0; i < next.units.length; i++) {
        const u = next.units[i];
        if (u.owner !== cmd.slot || u.hp <= 0) continue;
        if (distSq(leader.x, leader.y, u.x, u.y) <= radSq) {
          affectedIds.push(u.id);
          if (skill.id === 'speedFury') {
            u.buffSpdTimer = Math.max(u.buffSpdTimer, skill.duration);
          } else if (skill.id === 'ironGuard') {
            u.buffDefTimer = Math.max(u.buffDefTimer, skill.duration);
          } else if (skill.id === 'rallyHeal') {
            const gained = Math.min(skill.healAmount, u.maxHp - u.hp);
            if (gained > 0) {
              u.hp += gained;
              next.events.push({
                type: 'heal',
                slot: cmd.slot,
                unitId: u.id,
                amount: Math.round(gained),
                x: u.x,
                y: u.y
              });
            }
          } else if (skill.id === 'battleCry') {
            u.buffAtkTimer = Math.max(u.buffAtkTimer, skill.duration);
          }
        }
      }

      next.events.push({
        type: 'skill',
        slot: cmd.slot,
        school: player.school,
        skillId: skill.id,
        skillName: skill.name,
        x: leader.x,
        y: leader.y,
        radius: skill.radius,
        affectedIds: affectedIds
      });
      return next;
    }

    return next;
  }

  // เคลื่อนที่ยูนิตเข้าหาจุดหมาย พร้อม Open-Plaza Tangent Slide รอบฐานอาคาร 75px
  function moveUnitToward(u, tx, ty, speed, dt, zones, config) {
    const dx = tx - u.x;
    const dy = ty - u.y;
    const d = Math.hypot(dx, dy);
    if (d <= 1e-6) {
      return;
    }
    const stepDist = Math.min(d, speed * dt);
    let vx = (dx / d) * stepDist;
    let vy = (dy / d) * stepDist;

    let nx = u.x + vx;
    let ny = u.y + vy;

    // ตรวจและเลื่อนเลียบขอบอาคาร (Open-Plaza circular pushout + tangent slide)
    const obsRadius = config.COMBAT.buildingPushoutRadius;
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (z.type === 'center') continue; // สนามฟุตบอลกลางเดินข้ามสนามได้
      const ox = nx - z.x;
      const oy = ny - z.y;
      const od = Math.hypot(ox, oy);
      if (od < obsRadius) {
        const ux = od > 1e-6 ? ox / od : 1;
        const uy = od > 1e-6 ? oy / od : 0;
        // แรงเลื่อนตามแนวสัมผัสเพื่ออ้อมอาคารโดยไม่ติดมุม
        const t1x = -uy;
        const t1y = ux;
        const t2x = uy;
        const t2y = -ux;
        const dot1 = t1x * dx + t1y * dy;
        const slideX = dot1 >= 0 ? t1x : t2x;
        const slideY = dot1 >= 0 ? t1y : t2y;
        const slideAmt = stepDist * 0.65;
        nx = z.x + ux * obsRadius + slideX * slideAmt;
        ny = z.y + uy * obsRadius + slideY * slideAmt;
        // ย้ำให้อยู่นอกวงกลมอาคารจริง
        const reDx = nx - z.x;
        const reDy = ny - z.y;
        const reD = Math.hypot(reDx, reDy);
        if (reD < obsRadius) {
          const rx = reD > 1e-6 ? reDx / reD : ux;
          const ry = reD > 1e-6 ? reDy / reD : uy;
          nx = z.x + rx * obsRadius;
          ny = z.y + ry * obsRadius;
        }
      }
    }

    const moveDeltaIsoX = (nx - u.x) - (ny - u.y);
    if (Math.abs(moveDeltaIsoX) > 0.05) {
      u.facing = moveDeltaIsoX >= 0 ? 1 : -1;
    }

    u.x = clamp(nx, config.WORLD_MARGIN, config.WORLD_SIZE - config.WORLD_MARGIN);
    u.y = clamp(ny, config.WORLD_MARGIN, config.WORLD_SIZE - config.WORLD_MARGIN);
  }

  // คำนวณทิศหันหน้าของยูนิตตามมุมมอง Isometric
  function faceToward(u, tx, ty) {
    const isoDelta = (tx - u.x) - (ty - u.y);
    if (Math.abs(isoDelta) > 0.01) {
      u.facing = isoDelta >= 0 ? 1 : -1;
    }
  }

  // เดินเกมไปข้างหน้า 1 จังหวะเวลา dt (Pure Function)
  function step(state, dt, mapData, config) {
    const next = cloneState(state);
    const stepDt = typeof dt === 'number' && dt > 0 ? dt : config.FIXED_DT;

    // หากหมดเวลาหรือเหลือผู้รอดชีวิตคนเดียวแล้ว ให้คงสถานะไว้
    if (next.timeLeft <= 0) {
      return next;
    }

    next.tick += 1;
    next.elapsed += stepDt;
    next.timeLeft = Math.max(0, next.timeLeft - stepDt);

    // 1. อัปเดตคูลดาวน์ รายได้ การผลิตนักเรียนอัตโนมัติ และการเกิดใหม่ของหัวโจก
    for (let slot = 0; slot < next.players.length; slot++) {
      const p = next.players[slot];
      if (!p.alive) continue;

      if (p.skillCooldown > 0) {
        p.skillCooldown = Math.max(0, p.skillCooldown - stepDt);
      }

      // คำนวณรายได้และโบนัสเร่งผลิตจากโซนที่ครอบครอง
      let incomePerSec = 0;
      let economyZones = 0;
      for (let zIdx = 0; zIdx < next.zones.length; zIdx++) {
        const z = next.zones[zIdx];
        if (z.owner === slot) {
          const zCfg = config.ZONES[z.type];
          incomePerSec += zCfg.incomePerSec || 0;
          if (z.type === 'economy') {
            economyZones++;
          }
        }
      }
      const schoolCfg = config.SCHOOLS[p.school];
      const incomeMult = schoolCfg.passive && schoolCfg.passive.incomeMult ? schoolCfg.passive.incomeMult : 1;
      p.cash += incomePerSec * incomeMult * stepDt;

      // เช็กการเกิดใหม่ของหัวโจก (20 วิ)
      const hasLeader = next.units.some(function (u) {
        return u.owner === slot && u.role === 'leader' && u.hp > 0;
      });
      if (!hasLeader && p.leaderRespawnTimer > 0) {
        p.leaderRespawnTimer = Math.max(0, p.leaderRespawnTimer - stepDt);
        if (p.leaderRespawnTimer <= 0) {
          const lPt = getSchoolSpawnPoint(next, slot, mapData, config, 0);
          const newLeader = createUnitObject(next.nextUnitId++, slot, 'leader', lPt.x, lPt.y, config);
          next.units.push(newLeader);
          next.events.push({
            type: 'leaderRespawn',
            slot: slot,
            unitId: newLeader.id,
            x: newLeader.x,
            y: newLeader.y
          });
        }
      }

      // ผลิตนักเรียนอัตโนมัติทุก 9 วิ (เร่งด้วย Passive โรงเรียนดอกไม้ +20% และโซนเศรษฐกิจ +15%/แห่ง)
      const popCap = getPopCap(next, slot, mapData, config);
      const unitCount = getReservedPopCount(next, slot);
      const spawnInterval = config.ZONES.school.spawnInterval;
      if (unitCount < popCap) {
        const passiveSpawn = schoolCfg.passive && schoolCfg.passive.spawnRateMult ? schoolCfg.passive.spawnRateMult : 1;
        const rateMult = passiveSpawn + economyZones * config.ZONES.economy.spawnRateBonus;
        p.spawnTimer += stepDt * rateMult;
        if (p.spawnTimer >= spawnInterval) {
          p.spawnTimer -= spawnInterval;
          const rnd = nextRandom(next.rngState);
          next.rngState = rnd.rngState;
          const sPt = getSchoolSpawnPoint(next, slot, mapData, config, 1 + Math.floor(rnd.value * 6));
          const spawned = createUnitObject(next.nextUnitId++, slot, 'student', sPt.x, sPt.y, config);
          next.units.push(spawned);
          next.events.push({
            type: 'spawn',
            slot: slot,
            unitId: spawned.id,
            x: spawned.x,
            y: spawned.y
          });
        }
      } else {
        p.spawnTimer = Math.min(p.spawnTimer, spawnInterval);
      }
    }

    // สร้างตารางค้นหาเร็วสำหรับยูนิตและโซน
    const unitById = new Map();
    for (let i = 0; i < next.units.length; i++) {
      unitById.set(next.units[i].id, next.units[i]);
    }
    const zoneById = new Map();
    for (let i = 0; i < next.zones.length; i++) {
      zoneById.set(next.zones[i].id, next.zones[i]);
    }

    // 2. อัปเดตเวลายูนิต การเคลื่อนที่ การตรวจจับศัตรู (Auto-Aggro) และการต่อสู้
    const aggroSq = config.COMBAT.aggroRange * config.COMBAT.aggroRange;
    const arrivalSq = config.COMBAT.arrivalRadius * config.COMBAT.arrivalRadius;
    const schoolHitRadius = config.COMBAT.schoolAttackRadius;
    const newlyKilledIds = new Set();
    const eliminatedSlots = new Set();
    const destroyedZoneIds = new Set();

    function markOwnerEliminated(ownerSlot, zone) {
      if (ownerSlot === null || !next.players[ownerSlot] || !next.players[ownerSlot].alive) {
        return;
      }
      next.players[ownerSlot].alive = false;
      next.players[ownerSlot].leaderRespawnTimer = 0;
      eliminatedSlots.add(ownerSlot);
      destroyedZoneIds.add(zone.id);
      next.events.push({
        type: 'eliminated',
        slot: ownerSlot,
        zoneId: zone.id,
        x: zone.x,
        y: zone.y
      });
    }

    function findNearestEnemyUnit(u) {
      let best = null;
      let bestDSq = aggroSq;
      for (let j = 0; j < next.units.length; j++) {
        const other = next.units[j];
        if (other.owner === u.owner || other.hp <= 0) continue;
        if (!next.players[other.owner] || !next.players[other.owner].alive) continue;
        const d2 = distSq(u.x, u.y, other.x, other.y);
        if (d2 <= bestDSq) {
          bestDSq = d2;
          best = other;
        }
      }
      return best;
    }

    function findNearestEnemySchool(u, maxRange) {
      let best = null;
      let bestD = maxRange;
      for (let j = 0; j < next.zones.length; j++) {
        const z = next.zones[j];
        if (z.type !== 'school' || z.owner === u.owner || z.hp <= 0) continue;
        const d = dist(u.x, u.y, z.x, z.y);
        if (d <= bestD) {
          bestD = d;
          best = z;
        }
      }
      return best;
    }

    function performUnitAttack(attacker, attackerStats, target) {
      const targetStats = getUnitStats(next, target, config);
      // เจาะเกราะ (เช่น ไม้เบสบอล 40%) ลดเฉพาะส่วนลดดาเมจจากเสื้อเกราะ ไม่ลดส่วนสกิล
      const effectiveDR = clamp(
        targetStats.armorDamageReduce * (1 - (attackerStats.armorPierce || 0)) + targetStats.skillDamageReduce,
        0,
        config.COMBAT.maxDamageReduce
      );
      const damage = Math.max(1, Math.round(attackerStats.atk * (1 - effectiveDR)));
      target.hp = Math.max(0, target.hp - damage);
      attacker.attackCooldown = attackerStats.attackCooldown;
      faceToward(attacker, target.x, target.y);

      next.events.push({
        type: 'hit',
        attackerId: attacker.id,
        attackerSlot: attacker.owner,
        targetId: target.id,
        targetSlot: target.owner,
        damage: damage,
        weapon: attacker.weapon,
        x: target.x,
        y: target.y
      });

      // สุ่มสตันจากกระบองเหล็กด้วย Mulberry32
      if (target.hp > 0 && attackerStats.stunChance > 0) {
        const rnd = nextRandom(next.rngState);
        next.rngState = rnd.rngState;
        if (rnd.value < attackerStats.stunChance) {
          target.stunTimer = Math.max(target.stunTimer, attackerStats.stunDuration);
          next.events.push({
            type: 'stun',
            unitId: target.id,
            x: target.x,
            y: target.y
          });
        }
      }

      // จัดการตอนศัตรูล้ม (จ่ายโบนัสเงิน + เริ่มนับเวลาเกิดใหม่ถ้าเป็นหัวโจก)
      if (target.hp <= 0 && !newlyKilledIds.has(target.id)) {
        newlyKilledIds.add(target.id);
        const killerPlayer = next.players[attacker.owner];
        const victimPlayer = next.players[target.owner];
        const killerSchool = config.SCHOOLS[killerPlayer.school];
        const killMult = killerSchool.passive && killerSchool.passive.killBonusMult ? killerSchool.passive.killBonusMult : 1;
        const reward = config.UNITS[target.role].killReward * killMult;
        killerPlayer.kills += 1;
        killerPlayer.cash += reward;

        if (target.role === 'leader' && victimPlayer && victimPlayer.alive) {
          victimPlayer.leaderRespawnTimer = config.COMBAT.leaderRespawnTime;
        }

        next.events.push({
          type: 'kill',
          killerSlot: attacker.owner,
          victimSlot: target.owner,
          victimId: target.id,
          victimRole: target.role,
          reward: reward,
          x: target.x,
          y: target.y
        });
      }
    }

    function performZoneAttack(attacker, attackerStats, zone) {
      const damage = Math.max(1, Math.round(attackerStats.atk));
      zone.hp = Math.max(0, zone.hp - damage);
      zone.lastDamagedAt = next.elapsed;
      attacker.attackCooldown = attackerStats.attackCooldown;
      faceToward(attacker, zone.x, zone.y);

      next.events.push({
        type: 'baseHit',
        attackerId: attacker.id,
        attackerSlot: attacker.owner,
        zoneId: zone.id,
        ownerSlot: zone.owner,
        damage: damage,
        weapon: attacker.weapon,
        hp: zone.hp,
        x: zone.x,
        y: zone.y
      });

      // ถ้าฐานโรงเรียน HP เหลือ 0 ให้ตัดสิทธิ์ฝ่ายนั้นทันทีใน tick นี้ ห้ามตีสวนเปลี่ยนผู้ชนะ
      if (zone.hp <= 0 && zone.type === 'school' && zone.owner !== null) {
        markOwnerEliminated(zone.owner, zone);
      }
    }

    for (let i = 0; i < next.units.length; i++) {
      const u = next.units[i];
      if (u.hp <= 0 || !next.players[u.owner] || !next.players[u.owner].alive) continue;

      if (u.attackCooldown > 0) u.attackCooldown = Math.max(0, u.attackCooldown - stepDt);
      if (u.stunTimer > 0) u.stunTimer = Math.max(0, u.stunTimer - stepDt);
      if (u.buffAtkTimer > 0) u.buffAtkTimer = Math.max(0, u.buffAtkTimer - stepDt);
      if (u.buffDefTimer > 0) u.buffDefTimer = Math.max(0, u.buffDefTimer - stepDt);
      if (u.buffSpdTimer > 0) u.buffSpdTimer = Math.max(0, u.buffSpdTimer - stepDt);

      const stats = getUnitStats(next, u, config);
      // ฟื้นเลือดต่อเนื่องจากเกราะเคนโด้ (regenPerSec * dt) เฉพาะยูนิตที่ยังมีชีวิต
      if (stats.regenPerSec > 0 && u.hp < u.maxHp) {
        u.hp = Math.min(u.maxHp, u.hp + stats.regenPerSec * stepDt);
      }

      // ติดสตันอยู่ หยุดเดินและหยุดตีชั่วคราว
      if (u.stunTimer > 0) continue;

      const order = u.order;

      // กรณีคำสั่ง move: เดินตรงสู่จุดหมาย ห้ามหยุดสู้ตาม Auto-Aggro (Review Focus 2)
      if (order.type === 'move') {
        if (distSq(u.x, u.y, order.tx, order.ty) <= arrivalSq) {
          u.order = { type: 'idle', tx: u.x, ty: u.y, targetId: null };
        } else {
          moveUnitToward(u, order.tx, order.ty, stats.speed, stepDt, next.zones, config);
        }
        continue;
      }

      // กรณีสั่งรุมตียูนิตเฉพาะตัว
      if (order.type === 'attackUnit') {
        const target = unitById.get(order.targetId);
        if (!target || target.hp <= 0 || target.owner === u.owner || !next.players[target.owner] || !next.players[target.owner].alive) {
          u.order = { type: 'idle', tx: u.x, ty: u.y, targetId: null };
        } else {
          const targetRadius = config.UNITS[target.role].radius;
          const d = dist(u.x, u.y, target.x, target.y);
          if (d <= stats.range + targetRadius) {
            if (u.attackCooldown <= 0) {
              performUnitAttack(u, stats, target);
            }
          } else {
            moveUnitToward(u, target.x, target.y, stats.speed, stepDt, next.zones, config);
          }
          continue;
        }
      }

      // กรณีสั่งตีฐานโรงเรียน
      if (order.type === 'attackZone') {
        const zone = zoneById.get(order.targetId);
        if (!zone || zone.type !== 'school' || zone.owner === u.owner || zone.hp <= 0) {
          u.order = { type: 'idle', tx: u.x, ty: u.y, targetId: null };
        } else {
          const d = dist(u.x, u.y, zone.x, zone.y);
          if (d <= stats.range + schoolHitRadius) {
            if (u.attackCooldown <= 0) {
              performZoneAttack(u, stats, zone);
            }
          } else {
            moveUnitToward(u, zone.x, zone.y, stats.speed, stepDt, next.zones, config);
          }
          continue;
        }
      }

      // กรณี idle หรือ attackMove: ตรวจ Auto-Aggro ศัตรูในระยะ 170px
      const enemyUnit = findNearestEnemyUnit(u);
      if (enemyUnit) {
        const enemyRadius = config.UNITS[enemyUnit.role].radius;
        const d = dist(u.x, u.y, enemyUnit.x, enemyUnit.y);
        if (d <= stats.range + enemyRadius) {
          if (u.attackCooldown <= 0) {
            performUnitAttack(u, stats, enemyUnit);
          }
        } else {
          moveUnitToward(u, enemyUnit.x, enemyUnit.y, stats.speed, stepDt, next.zones, config);
        }
        continue;
      }

      // ถ้าไม่มีคนศัตรูใกล้ ๆ ให้เช็กฐานโรงเรียนศัตรูในระยะใกล้
      const enemySchool = findNearestEnemySchool(u, stats.range + schoolHitRadius + (order.type === 'attackMove' ? 100 : 35));
      if (enemySchool) {
        const d = dist(u.x, u.y, enemySchool.x, enemySchool.y);
        if (d <= stats.range + schoolHitRadius) {
          if (u.attackCooldown <= 0) {
            performZoneAttack(u, stats, enemySchool);
          }
        } else {
          moveUnitToward(u, enemySchool.x, enemySchool.y, stats.speed, stepDt, next.zones, config);
        }
        continue;
      }

      // เดินต่อไปยังจุดหมายหากเป็นคำสั่ง attackMove
      if (order.type === 'attackMove') {
        if (distSq(u.x, u.y, order.tx, order.ty) <= arrivalSq) {
          u.order = { type: 'idle', tx: u.x, ty: u.y, targetId: null };
        } else {
          moveUnitToward(u, order.tx, order.ty, stats.speed, stepDt, next.zones, config);
        }
      }
    }

    // 3. ลบยูนิตที่ตายแล้ว และเคลียร์คำสั่งที่เล็งยูนิตที่ตาย
    if (newlyKilledIds.size > 0) {
      next.units = next.units.filter(function (u) {
        return u.hp > 0;
      });
      for (let i = 0; i < next.units.length; i++) {
        const u = next.units[i];
        if (u.order.type === 'attackUnit' && newlyKilledIds.has(u.order.targetId)) {
          u.order = { type: 'idle', tx: u.x, ty: u.y, targetId: null };
        }
      }
    }

    // 4. ตรวจฐานโรงเรียนแตก (Review Focus 3 — รวมทั้งที่ถูกตีแตกในลูปหรือค่าตั้งต้น HP <= 0)
    for (let i = 0; i < next.zones.length; i++) {
      const z = next.zones[i];
      if (z.type === 'school' && z.hp <= 0 && z.owner !== null) {
        markOwnerEliminated(z.owner, z);
      }
    }

    if (eliminatedSlots.size > 0) {
      // สลายยูนิตของฝ่ายที่ฐานแตก และจำ ID ไว้เคลียร์คำสั่งฝ่ายอื่น
      const vanishedUnitIds = new Set();
      next.units = next.units.filter(function (u) {
        if (eliminatedSlots.has(u.owner)) {
          vanishedUnitIds.add(u.id);
          return false;
        }
        return true;
      });

      // คืนโซนข้างเคียงทั้งหมดของฝ่ายที่แพ้กลับเป็นกลาง
      for (let i = 0; i < next.zones.length; i++) {
        const z = next.zones[i];
        if (z.type !== 'school') {
          if (eliminatedSlots.has(z.owner)) {
            z.owner = null;
            z.captureOwner = null;
            z.captureProgress = 0;
          } else if (eliminatedSlots.has(z.captureOwner)) {
            z.captureOwner = null;
            z.captureProgress = 0;
          }
        }
      }

      // ยกเลิกคำสั่งของฝ่ายอื่นที่เล็งฐานหรือยูนิตของฝ่ายที่ถูกกำจัด
      for (let i = 0; i < next.units.length; i++) {
        const u = next.units[i];
        if (
          (u.order.type === 'attackZone' && destroyedZoneIds.has(u.order.targetId)) ||
          (u.order.type === 'attackUnit' && vanishedUnitIds.has(u.order.targetId))
        ) {
          u.order = { type: 'idle', tx: u.x, ty: u.y, targetId: null };
        }
      }
    }

    // 5. แรงแยกตัวระหว่างยูนิต (Separation) และดันออกนอกฐานอาคาร 75px
    const sepRad = config.COMBAT.separationRadius;
    const sepForce = config.COMBAT.separationForce;
    const pushX = new Array(next.units.length).fill(0);
    const pushY = new Array(next.units.length).fill(0);

    for (let i = 0; i < next.units.length; i++) {
      for (let j = i + 1; j < next.units.length; j++) {
        const a = next.units[i];
        const b = next.units[j];
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let d = Math.hypot(dx, dy);
        if (d < sepRad) {
          if (d < 1e-4) {
            // ป้องกันการหารด้วยศูนย์แบบ deterministic ตาม ID
            const angle = ((a.id * 37 + b.id * 17) % 360) * (Math.PI / 180);
            dx = Math.cos(angle);
            dy = Math.sin(angle);
            d = 1;
          }
          const strength = ((sepRad - d) / sepRad) * sepForce * stepDt;
          const fx = (dx / d) * strength;
          const fy = (dy / d) * strength;
          pushX[i] += fx;
          pushY[i] += fy;
          pushX[j] -= fx;
          pushY[j] -= fy;
        }
      }
    }

    const obsRadius = config.COMBAT.buildingPushoutRadius;
    for (let i = 0; i < next.units.length; i++) {
      const u = next.units[i];
      u.x += pushX[i];
      u.y += pushY[i];

      for (let zIdx = 0; zIdx < next.zones.length; zIdx++) {
        const z = next.zones[zIdx];
        if (z.type === 'center') continue;
        const dx = u.x - z.x;
        const dy = u.y - z.y;
        const d = Math.hypot(dx, dy);
        if (d < obsRadius) {
          const ux = d > 1e-4 ? dx / d : Math.cos(u.id);
          const uy = d > 1e-4 ? dy / d : Math.sin(u.id);
          u.x = z.x + ux * obsRadius;
          u.y = z.y + uy * obsRadius;
        }
      }

      u.x = clamp(u.x, config.WORLD_MARGIN, config.WORLD_SIZE - config.WORLD_MARGIN);
      u.y = clamp(u.y, config.WORLD_MARGIN, config.WORLD_SIZE - config.WORLD_MARGIN);
    }

    // 6. อัปเดตการฟื้นเลือดฐานโรงเรียน การยึดโซนกลาง และการฮีลจากโซน
    const capRadSq = config.COMBAT.captureRadius * config.COMBAT.captureRadius;
    const capTime = config.COMBAT.captureTime;
    const maxCapUnits = config.COMBAT.maxCaptureUnits;
    const maxCapMult = config.COMBAT.maxCaptureSpeedMult;

    for (let zIdx = 0; zIdx < next.zones.length; zIdx++) {
      const z = next.zones[zIdx];
      const zCfg = config.ZONES[z.type];

      // ฟื้นเลือดฐานโรงเรียน (+2 HP/วิ เมื่อไม่ถูกโจมตีเกิน 6 วิ)
      if (z.type === 'school') {
        if (z.hp > 0 && z.hp < z.maxHp && next.elapsed - z.lastDamagedAt >= zCfg.regenDelay) {
          z.hp = Math.min(z.maxHp, z.hp + zCfg.regenPerSec * stepDt);
        }
        continue;
      }

      // ตรวจยูนิตที่ยืนอยู่ในรัศมียึดโซน 115px
      const counts = {};
      const presentSlots = [];
      for (let uIdx = 0; uIdx < next.units.length; uIdx++) {
        const u = next.units[uIdx];
        if (distSq(u.x, u.y, z.x, z.y) <= capRadSq) {
          if (!counts[u.owner]) {
            counts[u.owner] = 0;
            presentSlots.push(u.owner);
          }
          counts[u.owner]++;
        }
      }

      // มีฝ่ายเดียวในวงยึด -> เดินหลอดยึด (ถ้ามี >= 2 ฝ่ายถือว่าถูกแย่ง ให้หยุดค้างไม่รีเซ็ต)
      if (presentSlots.length === 1) {
        const captor = presentSlots[0];
        const cCount = counts[captor];
        const speedMult = 1 + ((Math.min(cCount, maxCapUnits) - 1) / (maxCapUnits - 1)) * (maxCapMult - 1);
        const delta = (stepDt * speedMult) / capTime;

        if (z.owner === captor) {
          z.captureOwner = null;
          z.captureProgress = 0;
        } else {
          if (z.captureOwner !== null && z.captureOwner !== captor && z.captureProgress > 0) {
            // ลดหลอดของคู่แข่งที่เคยยึดค้างไว้ก่อน
            z.captureProgress = Math.max(0, z.captureProgress - delta);
            if (z.captureProgress <= 0) {
              z.captureOwner = captor;
            }
          } else {
            z.captureOwner = captor;
            z.captureProgress = Math.min(1, z.captureProgress + delta);
            if (z.captureProgress >= 1 - 1e-9) {
              const prevOwner = z.owner;
              z.owner = captor;
              z.captureOwner = null;
              z.captureProgress = 0;
              next.events.push({
                type: 'capture',
                zoneId: z.id,
                zoneName: z.name,
                owner: captor,
                prevOwner: prevOwner,
                x: z.x,
                y: z.y
              });
            }
          }
        }
      }

      // ฮีลให้ยูนิตฝ่ายเจ้าของที่ยืนในรัศมีโซน (ห้องพยาบาล +10 HP/วิ, สนามฟุตบอล +4 HP/วิ)
      if (z.owner !== null && zCfg.healPerSec > 0) {
        for (let uIdx = 0; uIdx < next.units.length; uIdx++) {
          const u = next.units[uIdx];
          if (u.owner === z.owner && u.hp < u.maxHp && distSq(u.x, u.y, z.x, z.y) <= capRadSq) {
            u.hp = Math.min(u.maxHp, u.hp + zCfg.healPerSec * stepDt);
          }
        }
      }
    }

    return next;
  }

  // จัดอันดับทั้ง 4 โรงเรียน (ผู้รอดชีวิต > จำนวนโซน > จำนวนคน > เลือดฐาน > จำนวนคิล)
  function getRankings(state, mapData) {
    const rows = state.players.map(function (p) {
      let zonesOwned = 0;
      let baseHp = 0;
      for (let i = 0; i < state.zones.length; i++) {
        const z = state.zones[i];
        if (z.owner === p.slot) {
          if (z.type === 'school') {
            baseHp = Math.round(z.hp);
            if (z.hp > 0) {
              zonesOwned++;
            }
          } else {
            zonesOwned++;
          }
        }
      }
      const unitCount = getUnitCount(state, p.slot);
      const score = (p.alive ? 10000 : 0) + zonesOwned * 100 + unitCount * 10 + p.kills * 2;
      return {
        slot: p.slot,
        name: p.name,
        school: p.school,
        alive: p.alive,
        zonesOwned: zonesOwned,
        unitCount: unitCount,
        baseHp: baseHp,
        kills: p.kills,
        cash: Math.floor(p.cash),
        score: score
      };
    });

    rows.sort(function (a, b) {
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      if (a.zonesOwned !== b.zonesOwned) return b.zonesOwned - a.zonesOwned;
      if (a.unitCount !== b.unitCount) return b.unitCount - a.unitCount;
      if (a.baseHp !== b.baseHp) return b.baseHp - a.baseHp;
      if (a.kills !== b.kills) return b.kills - a.kills;
      return a.slot - b.slot;
    });

    return rows;
  }

  // ตรวจสอบผู้ชนะ (เหลือโรงเรียนเดียว หรือหมดเวลา 10 นาที)
  function checkWinner(state, mapData) {
    const alivePlayers = state.players.filter(function (p) {
      return p.alive;
    });
    if (alivePlayers.length === 1) {
      return alivePlayers[0].slot;
    }
    if (alivePlayers.length === 0 || state.timeLeft <= 0) {
      const rankings = getRankings(state, mapData);
      return rankings.length > 0 ? rankings[0].slot : 0;
    }
    return null;
  }

  const GameLogic = {
    nextRandom: nextRandom,
    cloneState: cloneState,
    createInitialState: createInitialState,
    getPopCap: getPopCap,
    getUnitCount: getUnitCount,
    getUnitStats: getUnitStats,
    applyCommand: applyCommand,
    step: step,
    getRankings: getRankings,
    checkWinner: checkWinner
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = GameLogic;
  }
  if (root) {
    root.SchoolClashLogic = GameLogic;
  }
})(typeof window !== 'undefined' ? window : globalThis);
