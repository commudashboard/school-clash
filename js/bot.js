// ระบบสมองบอท AI ล้วนสำหรับเกม ศึกโรงเรียน (School Clash)
// ทำงานด้วยข้อมูลสถานะเกมล้วน แยกออกจากชั้นเรนเดอร์และไม่มีการสุ่มนอกระบบ
(function (root) {
  'use strict';

  function getLogic() {
    if (root && root.SchoolClashLogic) {
      return root.SchoolClashLogic;
    }
    if (typeof require === 'function') {
      return require('./logic.js');
    }
    throw new Error('ไม่พบโมดูล SchoolClashLogic');
  }

  function dist(ax, ay, bx, by) {
    return Math.hypot(ax - bx, ay - by);
  }

  // คำนวณจุดยืนในรัศมียึดโซน (115px) แต่พ้นรัศมีตัวอาคาร (75px) เพื่อไม่ให้ยูนิตชนอาคาร
  function getZoneStandPoint(zone, fromX, fromY, config) {
    if (zone.type === 'center') {
      return { x: zone.x, y: zone.y };
    }
    const dx = fromX - zone.x;
    const dy = fromY - zone.y;
    const d = Math.hypot(dx, dy);
    const standDist = 92; // อยู่ระหว่าง pushout 75px และ capture 115px
    const ux = d > 1e-4 ? dx / d : 0;
    const uy = d > 1e-4 ? dy / d : 1;
    const margin = config.WORLD_MARGIN;
    const maxC = config.WORLD_SIZE - config.WORLD_MARGIN;
    return {
      x: Math.max(margin, Math.min(maxC, zone.x + ux * standDist)),
      y: Math.max(margin, Math.min(maxC, zone.y + uy * standDist))
    };
  }

  // ประเมินสถานการณ์และคืนรายการคำสั่งที่บอทฝ่าย slot ควรทำในรอบนี้ตามลำดับ 1 -> 2 -> 3 -> 4 (Spec ข้อ 4.7)
  function decideCommands(state, slot, mapData, config) {
    const logic = getLogic();
    const player = state.players[slot];
    if (!player || !player.alive) {
      return [];
    }

    const diff = config.BOT_DIFFICULTY[player.botLevel] || config.BOT_DIFFICULTY.normal;
    const commands = [];
    const myUnits = state.units.filter(function (u) {
      return u.owner === slot && u.hp > 0;
    });
    const enemyUnits = state.units.filter(function (u) {
      return u.owner !== slot && u.hp > 0;
    });
    const myBase = state.zones.find(function (z) {
      return z.type === 'school' && z.owner === slot;
    });
    const leader = myUnits.find(function (u) {
      return u.role === 'leader';
    });

    if (!myBase) {
      return commands;
    }

    // ถ้าไม่เหลือยูนิตแต่ฐานยังอยู่และมีเงิน ให้รีบจ้างลูกน้องฟื้นกำลังทันที
    const popCap = logic.getPopCap(state, slot, mapData, config);
    const leaderReserved = !leader && player.leaderRespawnTimer > 0 ? 1 : 0;
    let effectivePop = myUnits.length + leaderReserved;
    let budget = player.cash;

    if (myUnits.length === 0) {
      if (effectivePop < popCap && budget >= config.SHOP_ITEMS.recruit.price) {
        commands.push({ type: 'buyItem', slot: slot, itemId: 'recruit' });
      }
      return commands;
    }

    const reservedIds = new Set();

    // =========================================================================
    // ลำดับที่ 1: ป้องกันฐานโรงเรียนเมื่อถูกโจมตีหรือมีศัตรูประชิด (มาก่อนการถอยตาม Spec ข้อ 4.7)
    // =========================================================================
    const recentlyHit = state.elapsed - myBase.lastDamagedAt <= 6;
    const alertRadius = recentlyHit ? 480 : 320;
    const baseThreats = enemyUnits
      .filter(function (e) {
        return dist(myBase.x, myBase.y, e.x, e.y) <= alertRadius;
      })
      .sort(function (a, b) {
        return dist(myBase.x, myBase.y, a.x, a.y) - dist(myBase.x, myBase.y, b.x, b.y);
      });

    if (baseThreats.length > 0) {
      const mainThreat = baseThreats[0];
      const baseCritical = myBase.hp <= myBase.maxHp * 0.35 || myUnits.length === 1;
      const defenderPool = myUnits
        .filter(function (u) {
          // ถ้าฐานยังไม่วิกฤตและมีลูกน้องช่วยกัน ให้เว้นหัวโจกที่เลือดต่ำกว่าเกณฑ์ไปถอยฮีลได้
          if (!baseCritical && leader && u.id === leader.id && leader.hp / leader.maxHp < diff.retreatHpRatio && myUnits.length > 1) {
            return false;
          }
          return true;
        })
        .sort(function (a, b) {
          return dist(a.x, a.y, myBase.x, myBase.y) - dist(b.x, b.y, myBase.x, myBase.y);
        });

      const defenders = defenderPool.length > 0 ? defenderPool : myUnits.slice();
      const defendCount = Math.min(defenders.length, Math.max(2, Math.ceil(defenders.length * 0.75)));
      const chosenDefenders = defenders.slice(0, defendCount);
      chosenDefenders.forEach(function (u) {
        reservedIds.add(u.id);
      });
      commands.push({
        type: 'attackUnit',
        slot: slot,
        unitIds: chosenDefenders.map(function (u) { return u.id; }),
        targetId: mainThreat.id
      });
    }

    // =========================================================================
    // ลำดับที่ 2: กดสกิลหัวโจกเมื่อปะทะ และบริหารงบซื้ออาวุธ/เกราะ/จ้างคน (ไม่สั่งซ้ำซ้อน)
    // =========================================================================
    if (leader && player.skillCooldown <= 0) {
      const enemiesNearLeader = enemyUnits.filter(function (e) {
        return dist(leader.x, leader.y, e.x, e.y) <= 260;
      });
      const woundedAllies = myUnits.filter(function (u) {
        return dist(leader.x, leader.y, u.x, u.y) <= config.COMBAT.skillRadius && u.hp < u.maxHp * 0.85;
      });

      if (player.school === 'flower') {
        // สกิลปลุกใจ (ฮีล) ใช้เฉพาะเมื่อมีฝ่ายเราที่บาดเจ็บจริงในรัศมี
        if (woundedAllies.length >= 2 || (woundedAllies.length >= 1 && leader.hp < leader.maxHp * 0.65)) {
          commands.push({ type: 'useSkill', slot: slot });
        }
      } else if (enemiesNearLeader.length >= 2 || (enemiesNearLeader.length >= 1 && leader.hp < leader.maxHp * 0.7)) {
        commands.push({ type: 'useSkill', slot: slot });
      }
    }

    // 2.1 ถ้าหัวโจกบาดเจ็บหนัก (< 45%) ซื้อน้ำดื่มฉุกเฉินก่อน
    if (leader && leader.hp < leader.maxHp * 0.45 && budget >= config.SHOP_ITEMS.drink.price) {
      commands.push({ type: 'buyItem', slot: slot, itemId: 'drink', unitIds: [leader.id] });
      budget -= config.SHOP_ITEMS.drink.price;
    }

    // 2.2 จ้างลูกน้องเพิ่มเมื่อกำลังพลต่ำกว่าเกณฑ์ หรือยังมีที่ว่าง Pop Cap
    const needCoreSquad = myUnits.length < diff.minCaptureSquad && effectivePop < popCap;
    if (needCoreSquad && budget >= config.SHOP_ITEMS.recruit.price) {
      commands.push({ type: 'buyItem', slot: slot, itemId: 'recruit' });
      budget -= config.SHOP_ITEMS.recruit.price;
      effectivePop += 1;
    }

    // 2.3 เลือกเทียร์เป้าหมายตามจำนวนโซนกลางที่ครองและเวลาแข่ง (ตามดีไซน์ Codex)
    const myMidCountForShop = state.zones.filter(function (z) {
      return z.type !== 'school' && z.owner === slot;
    }).length;
    const targetTier = (myMidCountForShop >= 2 || state.elapsed >= 120)
      ? 3
      : myMidCountForShop === 1
        ? 2
        : 1;

    // เรียงลำดับสิทธิ์รับอุปกรณ์: หัวโจกก่อนแล้วเรียง ID
    const gearOrder = myUnits.slice().sort(function (a, b) {
      if (a.role !== b.role) return a.role === 'leader' ? -1 : 1;
      return a.id - b.id;
    });

    function getUnitWeaponTier(u) {
      return u.weapon && config.SHOP_ITEMS[u.weapon] ? (config.SHOP_ITEMS[u.weapon].tier || 0) : 0;
    }
    function getUnitArmorTier(u) {
      const aId = u.armor !== undefined ? u.armor : (u.hasJacket ? 'jacket' : null);
      return aId && config.SHOP_ITEMS[aId] ? (config.SHOP_ITEMS[aId].tier || 0) : 0;
    }

    const desiredArmorId = targetTier === 3 ? 'kendoVest' : targetTier === 2 ? 'workCoat' : 'jacket';
    function chooseDesiredWeaponId(unit) {
      if (targetTier === 1) return 'wood';
      if (targetTier === 2) return 'baton';
      // T3: เลือกไม้เบสบอลเจาะเกราะเมื่อมีศัตรูใส่เกราะใกล้ตัว มิฉะนั้นเลือกไม้กวาดระยะยาว
      const armoredEnemyNear = enemyUnits.some(function (e) {
        const hasArmor = Boolean(e.armor || e.hasJacket);
        return hasArmor && dist(unit.x, unit.y, e.x, e.y) <= config.COMBAT.aggroRange;
      });
      return armoredEnemyNear ? 'baseballBat' : 'broom';
    }

    function tryBuyCategory(category) {
      for (let i = 0; i < gearOrder.length; i++) {
        const u = gearOrder[i];
        const itemId = category === 'armor' ? desiredArmorId : chooseDesiredWeaponId(u);
        const item = config.SHOP_ITEMS[itemId];
        const curTier = category === 'armor' ? getUnitArmorTier(u) : getUnitWeaponTier(u);
        if (item.tier > curTier) {
          // ถ้างบยังไม่พอราคาเทียร์เป้าหมาย ให้เก็บเงินข้ามรอบ (ไม่ซื้อเทียร์ต่ำกว่าเป้าหมาย)
          if (budget >= item.price) {
            commands.push({ type: 'buyItem', slot: slot, itemId: itemId, unitIds: [u.id] });
            budget -= item.price;
            return true;
          }
          return false;
        }
      }
      return false;
    }

    // ถ้าฐานถูกคุกคามให้ซื้อเกราะก่อน มิฉะนั้นซื้ออาวุธก่อน (ได้ 1 ชิ้นต่อรอบตัดสินใจ)
    const primaryCat = baseThreats.length > 0 ? 'armor' : 'weapon';
    const secondaryCat = primaryCat === 'armor' ? 'weapon' : 'armor';
    if (!tryBuyCategory(primaryCat)) {
      tryBuyCategory(secondaryCat);
    }

    // หากยังมีงบเหลือและยังไม่เต็ม Pop Cap ให้จ้างลูกน้องเพิ่ม
    if (!needCoreSquad && effectivePop < popCap && budget >= config.SHOP_ITEMS.recruit.price) {
      commands.push({ type: 'buyItem', slot: slot, itemId: 'recruit' });
      budget -= config.SHOP_ITEMS.recruit.price;
      effectivePop += 1;
    }

    // =========================================================================
    // ลำดับที่ 3: รักษาตัวหัวโจกเมื่อเลือดต่ำกว่าเกณฑ์ (< 35% ในระดับปกติ)
    // =========================================================================
    if (leader && !reservedIds.has(leader.id) && leader.hp / leader.maxHp < diff.retreatHpRatio) {
      const myHealZones = state.zones
        .filter(function (z) {
          return z.owner === slot && (z.type === 'heal' || z.type === 'center');
        })
        .sort(function (a, b) {
          return dist(leader.x, leader.y, a.x, a.y) - dist(leader.x, leader.y, b.x, b.y);
        });
      const safeZone = myHealZones.length > 0 ? myHealZones[0] : myBase;
      const safePt = getZoneStandPoint(safeZone, leader.x, leader.y, config);
      const distFromZoneCenter = dist(leader.x, leader.y, safeZone.x, safeZone.y);
      const hasOffensiveOrder = leader.order.type === 'attackUnit' || leader.order.type === 'attackZone' || leader.order.type === 'attackMove';

      // ถ้ายู่นอกวงฮีล 115px หรือยังมีคำสั่งบุกเดิมค้างอยู่ ให้สั่ง move กลับเข้าจุดปลอดภัยทันที
      if (distFromZoneCenter > config.COMBAT.captureRadius - 10 || hasOffensiveOrder) {
        commands.push({
          type: 'move',
          slot: slot,
          unitIds: [leader.id],
          tx: safePt.x,
          ty: safePt.y
        });
      }
      reservedIds.add(leader.id);
    }

    // =========================================================================
    // ลำดับที่ 4: ส่งกองกำลังยึดโซนกลาง (พร้อมไล่ตีผู้ขวางวงยึด) และรวมทัพบุกฐานศัตรู
    // =========================================================================
    const available = myUnits.filter(function (u) {
      return !reservedIds.has(u.id);
    });

    if (available.length === 0) {
      return commands;
    }

    const neutralMidZones = state.zones
      .filter(function (z) {
        return z.type !== 'school' && z.owner === null;
      })
      .sort(function (a, b) {
        return dist(myBase.x, myBase.y, a.x, a.y) - dist(myBase.x, myBase.y, b.x, b.y);
      });

    const enemyMidZones = state.zones
      .filter(function (z) {
        return z.type !== 'school' && z.owner !== null && z.owner !== slot;
      })
      .sort(function (a, b) {
        return dist(myBase.x, myBase.y, a.x, a.y) - dist(myBase.x, myBase.y, b.x, b.y);
      });

    const myMidCount = state.zones.filter(function (z) {
      return z.type !== 'school' && z.owner === slot;
    }).length;

    // ถ้ารวมกองกำลังได้มากพอ (>= 6 คน) และยึดโซนข้างเคียงบ้างแล้ว ให้บุกฐานศัตรูที่อ่อนแอที่สุด
    if (available.length >= diff.minAttackSquad && (neutralMidZones.length === 0 || myMidCount >= 1)) {
      const enemySchools = state.zones
        .filter(function (z) {
          return z.type === 'school' && z.owner !== slot && z.hp > 0;
        })
        .sort(function (a, b) {
          const scoreA = a.hp + dist(myBase.x, myBase.y, a.x, a.y) * 0.25;
          const scoreB = b.hp + dist(myBase.x, myBase.y, b.x, b.y) * 0.25;
          return scoreA - scoreB;
        });

      if (enemySchools.length > 0) {
        const targetSchool = enemySchools[0];
        const guardsNearTarget = enemyUnits.filter(function (e) {
          return dist(targetSchool.x, targetSchool.y, e.x, e.y) <= 230;
        });
        const squadIds = available.map(function (u) { return u.id; });
        if (guardsNearTarget.length > 0) {
          commands.push({
            type: 'attackMove',
            slot: slot,
            unitIds: squadIds,
            tx: targetSchool.x,
            ty: targetSchool.y
          });
        } else {
          commands.push({
            type: 'attackZone',
            slot: slot,
            unitIds: squadIds,
            targetId: targetSchool.id
          });
        }
        return commands;
      }
    }

    // ส่งกลุ่มยูนิต (>= 3 คน) ไปยึดโซนกลางที่ยังเป็นกลางหรือโซนศัตรูที่ใกล้ที่สุด
    if (available.length >= diff.minCaptureSquad) {
      const targetZone = neutralMidZones.length > 0
        ? neutralMidZones[0]
        : enemyMidZones.length > 0
          ? enemyMidZones[0]
          : null;

      if (targetZone) {
        // ถ้ามีศัตรูยืนขวางอยู่ในวงยึด 115px ให้สั่งรุมตีผู้ขวางก่อน (ป้องกัน deadlock ข้ามฝั่งวง)
        const contestEnemies = enemyUnits
          .filter(function (e) {
            return dist(e.x, e.y, targetZone.x, targetZone.y) <= config.COMBAT.captureRadius + 20;
          })
          .sort(function (a, b) {
            return dist(a.x, a.y, targetZone.x, targetZone.y) - dist(b.x, b.y, targetZone.x, targetZone.y);
          });

        if (contestEnemies.length > 0) {
          commands.push({
            type: 'attackUnit',
            slot: slot,
            unitIds: available.map(function (u) { return u.id; }),
            targetId: contestEnemies[0].id
          });
          return commands;
        }

        const standPt = getZoneStandPoint(targetZone, myBase.x, myBase.y, config);
        const needOrder = available.filter(function (u) {
          if (dist(u.x, u.y, targetZone.x, targetZone.y) <= config.COMBAT.captureRadius - 10) {
            return false;
          }
          if (u.order.type === 'attackMove' && dist(u.order.tx, u.order.ty, standPt.x, standPt.y) < 35) {
            return false;
          }
          return true;
        });

        if (needOrder.length > 0) {
          commands.push({
            type: 'attackMove',
            slot: slot,
            unitIds: needOrder.map(function (u) { return u.id; }),
            tx: standPt.x,
            ty: standPt.y
          });
        }
      }
    }

    return commands;
  }

  // อัปเดตตัวจับเวลาและรันการตัดสินใจของบอททุกตัวในเกม (Pure Function คืน Deep Clone เสมอ)
  function tickBots(state, dt, mapData, config) {
    const logic = getLogic();
    const stepDt = typeof dt === 'number' && dt > 0 ? dt : config.FIXED_DT;

    // โคลนลึกเสมอเพื่อให้ snapshot ที่คืนมาแก้ได้อิสระโดยไม่กระทบ state ต้นฉบับ
    let current = logic.cloneState(state);
    const collectedEvents = [];

    for (let slot = 0; slot < current.players.length; slot++) {
      const p = current.players[slot];
      if (!p || !p.alive || !p.isBot) continue;

      const diff = config.BOT_DIFFICULTY[p.botLevel] || config.BOT_DIFFICULTY.normal;
      const prevTimer = typeof current.botTimers[slot] === 'number' ? current.botTimers[slot] : 0;
      const nextTimer = prevTimer - stepDt;

      if (nextTimer <= 0) {
        current.botTimers[slot] = diff.decisionInterval;
        const cmds = decideCommands(current, slot, mapData, config);
        for (let i = 0; i < cmds.length; i++) {
          const nextState = logic.applyCommand(current, cmds[i], mapData, config);
          if (nextState.events && nextState.events.length > 0) {
            for (let eIdx = 0; eIdx < nextState.events.length; eIdx++) {
              collectedEvents.push(nextState.events[eIdx]);
            }
          }
          current = nextState;
        }
      } else {
        current.botTimers[slot] = nextTimer;
      }
    }

    current.events = collectedEvents;
    return current;
  }

  const BotAI = {
    decideCommands: decideCommands,
    tickBots: tickBots
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = BotAI;
  }
  if (root) {
    root.SchoolClashBot = BotAI;
  }
})(typeof window !== 'undefined' ? window : globalThis);
