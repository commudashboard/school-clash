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

  // ประเมินสถานการณ์และคืนรายการคำสั่งที่บอทฝ่าย slot ควรทำในรอบนี้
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

    if (myUnits.length === 0 || !myBase) {
      return commands;
    }

    const reservedIds = new Set();

    // =========================================================================
    // ลำดับที่ 2 (ส่วนสกิลและร้านค้า): ใช้สกิลหัวโจกเมื่อปะทะ และบริหารเงินซื้อของ/จ้างคน
    // =========================================================================
    if (leader && player.skillCooldown <= 0) {
      const enemiesNearLeader = enemyUnits.filter(function (e) {
        return dist(leader.x, leader.y, e.x, e.y) <= 260;
      });
      const woundedAllies = myUnits.filter(function (u) {
        return dist(leader.x, leader.y, u.x, u.y) <= config.COMBAT.skillRadius && u.hp < u.maxHp * 0.78;
      });
      const shouldUseHeal = player.school === 'flower' && woundedAllies.length >= 2;
      const shouldUseCombatSkill = enemiesNearLeader.length >= 2 || (enemiesNearLeader.length >= 1 && leader.hp < leader.maxHp * 0.7);
      if (shouldUseHeal || shouldUseCombatSkill) {
        commands.push({ type: 'useSkill', slot: slot });
      }
    }

    // บริหารงบประมาณในรอบนี้ (ไม่ซื้อเกินเงินที่มี)
    let budget = player.cash;
    const popCap = logic.getPopCap(state, slot, mapData, config);
    let unitCount = myUnits.length;

    // 2.1 ถ้าหัวโจกบาดเจ็บหนัก (< 45%) ซื้อน้ำดื่มฉุกเฉินก่อน
    if (leader && leader.hp < leader.maxHp * 0.45 && budget >= config.SHOP_ITEMS.drink.price) {
      commands.push({ type: 'buyItem', slot: slot, itemId: 'drink', unitIds: [leader.id] });
      budget -= config.SHOP_ITEMS.drink.price;
    }

    // 2.2 ซื้ออาวุธ/เกราะให้หัวโจกก่อน (ไม้หน้าสาม -> กระบองเหล็ก -> แจ็คเก็ต)
    if (leader) {
      if (leader.weapon === null && budget >= config.SHOP_ITEMS.wood.price) {
        commands.push({ type: 'buyItem', slot: slot, itemId: 'wood', unitIds: [leader.id] });
        budget -= config.SHOP_ITEMS.wood.price;
      } else if (leader.weapon === 'wood' && budget >= config.SHOP_ITEMS.baton.price) {
        commands.push({ type: 'buyItem', slot: slot, itemId: 'baton', unitIds: [leader.id] });
        budget -= config.SHOP_ITEMS.baton.price;
      } else if (!leader.hasJacket && budget >= config.SHOP_ITEMS.jacket.price && unitCount >= 4) {
        commands.push({ type: 'buyItem', slot: slot, itemId: 'jacket', unitIds: [leader.id] });
        budget -= config.SHOP_ITEMS.jacket.price;
      }
    }

    // 2.3 จ้างลูกน้องเพิ่มเมื่อยังมีที่ว่าง Pop Cap
    if (unitCount < popCap && budget >= config.SHOP_ITEMS.recruit.price) {
      commands.push({ type: 'buyItem', slot: slot, itemId: 'recruit' });
      budget -= config.SHOP_ITEMS.recruit.price;
      unitCount += 1;
    }

    // 2.4 ติดอาวุธให้ลูกน้องแนวหน้า (ไม้หน้าสาม หรืออัปเกรดกระบองเมื่อเงินเหลือ)
    const unarmedStudents = myUnits.filter(function (u) {
      return u.role === 'student' && u.weapon === null;
    });
    if (unarmedStudents.length > 0 && budget >= config.SHOP_ITEMS.wood.price) {
      const targetStudent = unarmedStudents[0];
      commands.push({ type: 'buyItem', slot: slot, itemId: 'wood', unitIds: [targetStudent.id] });
      budget -= config.SHOP_ITEMS.wood.price;
    } else if (budget >= config.SHOP_ITEMS.baton.price + 40) {
      const upgradeCandidate = myUnits.find(function (u) {
        return u.weapon !== 'baton';
      });
      if (upgradeCandidate) {
        commands.push({ type: 'buyItem', slot: slot, itemId: 'baton', unitIds: [upgradeCandidate.id] });
        budget -= config.SHOP_ITEMS.baton.price;
      }
    } else if (budget >= config.SHOP_ITEMS.jacket.price + 30) {
      const noJacketUnit = myUnits.find(function (u) {
        return !u.hasJacket;
      });
      if (noJacketUnit) {
        commands.push({ type: 'buyItem', slot: slot, itemId: 'jacket', unitIds: [noJacketUnit.id] });
        budget -= config.SHOP_ITEMS.jacket.price;
      }
    }

    // =========================================================================
    // ลำดับที่ 3: รักษาตัวหัวโจกเมื่อเลือดต่ำกว่าเกณฑ์ (< 35% ในระดับปกติ)
    // =========================================================================
    if (leader && leader.hp / leader.maxHp < diff.retreatHpRatio) {
      const myHealZones = state.zones
        .filter(function (z) {
          return z.owner === slot && (z.type === 'heal' || z.type === 'center');
        })
        .sort(function (a, b) {
          return dist(leader.x, leader.y, a.x, a.y) - dist(leader.x, leader.y, b.x, b.y);
        });
      const safeZone = myHealZones.length > 0 ? myHealZones[0] : myBase;
      const safePt = getZoneStandPoint(safeZone, leader.x, leader.y, config);
      if (dist(leader.x, leader.y, safePt.x, safePt.y) > 45) {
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
    // ลำดับที่ 1: ป้องกันฐานโรงเรียนเมื่อถูกโจมตีหรือมีศัตรูประชิด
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
      const defenders = myUnits
        .filter(function (u) {
          return !reservedIds.has(u.id);
        })
        .sort(function (a, b) {
          return dist(a.x, a.y, myBase.x, myBase.y) - dist(b.x, b.y, myBase.x, myBase.y);
        });

      if (defenders.length > 0) {
        const defendCount = Math.max(2, Math.ceil(defenders.length * 0.75));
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
    }

    // =========================================================================
    // ลำดับที่ 4: ส่งกองกำลังยึดโซนกลางและรวมทัพบุกฐานศัตรูที่อ่อนแอที่สุด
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
        // ถ้ามีศัตรูเฝ้าใกล้ฐานเป้าหมาย ใช้ attackMove เพื่อให้เข้าปะทะผู้เฝ้าก่อน ถ้าโล่งสั่งตีฐานตรง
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
        const standPt = getZoneStandPoint(targetZone, myBase.x, myBase.y, config);
        // เลือกเฉพาะตัวที่ยังไม่ได้กำลังมุ่งหน้าไปจุดเดียวกัน เพื่อลดการสั่งซ้ำจนตัวสั่น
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

  // อัปเดตตัวจับเวลาและรันการตัดสินใจของบอททุกตัวในเกม (Pure Function)
  function tickBots(state, dt, mapData, config) {
    const logic = getLogic();
    const stepDt = typeof dt === 'number' && dt > 0 ? dt : config.FIXED_DT;

    // โคลนตื้นสำหรับชั้นบนสุดและ botTimers เพื่อไม่ mutate state เดิม
    let current = Object.assign({}, state, {
      botTimers: Object.assign({}, state.botTimers),
      events: []
    });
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
