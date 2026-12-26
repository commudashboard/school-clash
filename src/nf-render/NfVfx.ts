// ระบบ VFX Phase 2 ของ "คืนคลื่นซ้อน":
// - รอยเสียง [Q] ครบ 3 รูปทรง (พัด / เส้นตรงเครื่องยิงหมุด / วงกลมโล่-ส้อมเสียง) เส้นประ + 3 ขีดนับถอยหลัง + แชร์ในปาร์ตี้
// - สายสะดุดหมุดแม่เหล็ก 3D, คลื่นฮีล/โล่ปาร์ตี้, แรงดึงปิดวง, สวนกลับรับแล้วคืน
// - รองรับ "ลดเอฟเฟกต์เพื่อน" (allyVfxReduced) โดยยังคงคำเตือนอันตรายของศัตรูชัด 100%

import * as THREE from 'three';
import type { DangerTelegraph, SoundTraceState, TripwireZone, WorldEvent } from '../nf/types';
import { worldAngleToYaw } from './NfActorRig';

interface TransientMesh {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  spin: number;
  baseOpacity: number;
}

interface SparkItem {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface FloatingLabel {
  sprite: THREE.Sprite;
  vy: number;
  life: number;
  maxLife: number;
  sx: number;
  sy: number;
}

function createHatchedDangerTexture(isRail: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = isRail ? 'rgba(185, 28, 28, 0.34)' : 'rgba(225, 29, 72, 0.28)';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = isRail ? 'rgba(248, 113, 113, 0.72)' : 'rgba(251, 113, 133, 0.75)';
  ctx.lineWidth = 14;
  for (let i = -256; i < 512; i += 38) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();
  }

  if (isRail) {
    ctx.fillStyle = '#fecaca';
    ctx.fillRect(26, 0, 12, 256);
    ctx.fillRect(218, 0, 12, 256);
    ctx.fillStyle = 'rgba(254, 202, 202, 0.55)';
    for (let y = 12; y < 256; y += 36) {
      ctx.fillRect(16, y, 224, 10);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export class NfVfxLayer {
  public readonly root = new THREE.Group();
  private readonly traceGroup = new THREE.Group();
  private readonly wireGroup = new THREE.Group();
  private readonly telegraphGroup = new THREE.Group();
  private readonly clickMarker: THREE.Mesh;

  private readonly sparkGeo = new THREE.OctahedronGeometry(0.085, 0);
  private readonly dangerHatchTex = createHatchedDangerTexture(false);
  private readonly railHatchTex = createHatchedDangerTexture(true);

  private arcs: TransientMesh[] = [];
  private sparks: SparkItem[] = [];
  private labels: FloatingLabel[] = [];
  private telegraphMeshes = new Map<string, THREE.Mesh>();
  private lastTracesSig = '';
  private lastWireSig = '';
  private clickMarkerLife = 0;
  private rng = 918273;

  constructor() {
    this.root.add(this.traceGroup);
    this.root.add(this.wireGroup);
    this.root.add(this.telegraphGroup);

    const cmGeo = new THREE.RingGeometry(0.24, 0.36, 20);
    cmGeo.rotateX(-Math.PI / 2);
    this.clickMarker = new THREE.Mesh(
      cmGeo,
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    this.clickMarker.position.y = 0.06;
    this.clickMarker.visible = false;
    this.root.add(this.clickMarker);
  }

  private rand(): number {
    this.rng = (this.rng + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.rng ^ (this.rng >>> 15), 1 | this.rng);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  public showClickMarker(x: number, z: number): void {
    this.clickMarker.position.set(x, 0.06, z);
    this.clickMarker.visible = true;
    this.clickMarkerLife = 0.55;
  }

  public handleEvent(ev: WorldEvent, myPlayerId: string, allyVfxReduced: boolean): void {
    const isAllyEv = 'actorId' in ev && ev.actorId !== myPlayerId;
    const allyDim = isAllyEv && allyVfxReduced ? 0.25 : 1.0;

    switch (ev.type) {
      case 'attackStart': {
        const color =
          ev.weaponKind === 'railgun'
            ? 0x38bdf8
            : ev.weaponKind === 'shield'
              ? 0xf97316
              : ev.weaponKind === 'tuning_fork'
                ? 0x4ade80
                : ev.heavy
                  ? 0xf59e0b
                  : 0x93c5fd;

        if (ev.shape === 'rect') {
          this.spawnBeamRect(ev.x, ev.z, ev.angle, ev.reach, Math.max(0.35, ev.width * 0.5), color, 0.22, 0.85 * allyDim);
        } else if (ev.shape === 'circle') {
          this.spawnRingWave(ev.targetX, ev.targetZ, ev.reach, color, 0.28, 0.82 * allyDim);
        } else {
          this.spawnSlashFan(ev.x, ev.z, ev.angle, ev.reach, ev.arcDeg, color, ev.heavy ? 0.24 : 0.14, 0.85 * allyDim);
        }
        break;
      }
      case 'hit': {
        const sparkColor = ev.isCrit
          ? 0xfacc15
          : ev.blockedFront
            ? 0x94a3b8
            : ev.isTraceReplay
              ? 0x38bdf8
              : ev.material === 'metal'
                ? 0xfbbf24
                : 0xf97316;
        if (!isAllyEv || !allyVfxReduced) {
          this.spawnSparks(ev.x, 1.15, ev.z, ev.isCrit ? 18 : ev.heavy ? 14 : 7, sparkColor, ev.isCrit || ev.heavy ? 6.0 : 3.6);
        }
        const label = ev.blockedFront
          ? `${ev.damage} (กันหน้า)`
          : ev.isReflect
            ? `สะท้อน ${ev.damage}!`
            : ev.isTraceReplay
              ? `Q ${ev.damage}!`
              : ev.isCrit
                ? `CRIT ${ev.damage}!`
                : String(ev.damage);
        const hex = ev.blockedFront
          ? '#cbd5e1'
          : ev.isReflect
            ? '#fb923c'
            : ev.isTraceReplay
              ? '#38bdf8'
              : ev.isCrit
                ? '#fde047'
                : ev.heavy
                  ? '#facc15'
                  : '#ffffff';
        this.spawnLabel(ev.x, 2.05, ev.z, label, hex, Boolean(ev.isCrit || ev.heavy || ev.isTraceReplay || ev.isReflect));
        break;
      }
      case 'attackMiss': {
        this.spawnLabel(ev.x, 2.1, ev.z, 'พลาด!', '#94a3b8', false);
        break;
      }
      case 'playerDodge': {
        this.spawnRingWave(ev.x, ev.z, 1.3, 0x4ade80, 0.24, 0.72);
        this.spawnLabel(ev.x, 2.25, ev.z, 'หลบได้!', '#4ade80', true);
        break;
      }
      case 'gatherPull': {
        this.spawnRingWave(ev.x, ev.z, ev.radius * 0.55, 0xfacc15, 0.42, 0.78 * allyDim);
        this.spawnLabel(ev.x, 2.45, ev.z, ev.pulled > 0 ? `รวบมอน ×${ev.pulled}!` : 'คลื่นรวมมอน', '#facc15', true);
        break;
      }
      case 'zoneWarp': {
        this.spawnRingWave(ev.x, ev.z, 2.2, 0x38bdf8, 0.42, 0.88);
        this.spawnSparks(ev.x, 1.0, ev.z, 16, 0x38bdf8, 4.8);
        break;
      }
      case 'platformVaultOpened': {
        this.spawnRingWave(ev.x, ev.z, 5.5, 0x4ade80, 0.6, 0.92);
        this.spawnSparks(ev.x, 1.5, ev.z, 28, 0xfacc15, 7.2);
        this.spawnLabel(ev.x, 2.8, ev.z, '🔓 เปิดคลังสัญญาณสำเร็จ!', '#4ade80', true);
        break;
      }
      case 'parryCounter': {
        this.spawnRingWave(ev.x, ev.z, 2.8, 0xfacc15, 0.34, 0.92 * allyDim);
        this.spawnLabel(ev.x, 2.35, ev.z, `รับแล้วคืน! +${ev.restoredStamina} ST`, '#facc15', true);
        break;
      }
      case 'partyHeal': {
        this.spawnRingWave(ev.x, ev.z, ev.radius, 0x4ade80, 0.42, 0.78 * allyDim);
        this.spawnLabel(ev.x, 2.4, ev.z, `+${ev.amount} HP`, '#4ade80', true);
        break;
      }
      case 'partyShield': {
        this.spawnRingWave(ev.x, ev.z, ev.radius, 0x38bdf8, 0.42, 0.78 * allyDim);
        this.spawnLabel(ev.x, 2.4, ev.z, `โล่คลื่น +${ev.amount}`, '#38bdf8', true);
        break;
      }
      case 'tauntPulse': {
        this.spawnRingWave(ev.x, ev.z, ev.radius, 0xf97316, 0.36, 0.75 * allyDim);
        this.spawnLabel(ev.x, 2.35, ev.z, 'เรียกสายตา!', '#fb923c', true);
        break;
      }
      case 'spikesRecalled': {
        const ang = Math.atan2(ev.toZ - ev.fromZ, ev.toX - ev.fromX);
        const len = Math.hypot(ev.toX - ev.fromX, ev.toZ - ev.fromZ);
        this.spawnBeamRect(ev.fromX, ev.fromZ, ang, len, 1.3, 0x38bdf8, 0.32, 0.88 * allyDim);
        break;
      }
      case 'interrupt': {
        this.spawnLabel(ev.x, 2.45, ev.z, 'ขัดจังหวะ!', '#facc15', true);
        this.spawnSparks(ev.x, 1.35, ev.z, 12, 0xfacc15, 5.2);
        break;
      }
      case 'playerHurt': {
        this.spawnLabel(ev.x, 2.15, ev.z, ev.blocked ? `กัน -${ev.damage}` : `-${ev.damage}`, ev.blocked ? '#38bdf8' : '#fb7185', true);
        break;
      }
      case 'dash': {
        if (!isAllyEv || !allyVfxReduced) this.spawnSparks(ev.x, 0.5, ev.z, 8, 0x38bdf8, 3.2);
        break;
      }
      case 'traceFired': {
        if (ev.shape === 'rect') {
          this.spawnBeamRect(ev.x, ev.z, ev.angle, ev.reach, ev.width, 0x38bdf8, 0.32, 0.9);
        } else if (ev.shape === 'circle') {
          this.spawnRingWave(ev.x, ev.z, ev.reach, 0x38bdf8, 0.34, 0.9);
        } else {
          this.spawnSlashFan(ev.x, ev.z, ev.angle, ev.reach, ev.arcDeg, 0x38bdf8, 0.32, 0.9);
          this.spawnSlashFan(ev.x, ev.z, ev.angle, ev.reach * 0.92, ev.arcDeg, 0xf59e0b, 0.26, 0.85);
        }
        this.spawnSparks(ev.x, 0.85, ev.z, 16, 0xf59e0b, 6.0);
        break;
      }
      case 'bossRailBlast': {
        // คำเตือน/คลื่นโจมตีศัตรูแสดงชัด 100% เสมอ (ไม่ถูกลดโดย allyVfxReduced!)
        this.spawnBeamRect(ev.x, ev.z, ev.angle, ev.length, ev.width, ev.isEcho ? 0xf59e0b : 0xf43f5e, 0.36, 0.9);
        const midX = ev.x + Math.cos(ev.angle) * ev.length * 0.5;
        const midZ = ev.z + Math.sin(ev.angle) * ev.length * 0.5;
        this.spawnSparks(midX, 0.9, midZ, 22, ev.isEcho ? 0xf59e0b : 0xf43f5e, 7.5);
        break;
      }
      case 'speakerBroken': {
        this.spawnSparks(ev.x, 2.0, ev.z, 26, 0xfacc15, 7.2);
        this.spawnLabel(ev.x, 2.9, ev.z, 'ลำโพงพัง! เสียงซ้ำดับ', '#4ade80', true);
        break;
      }
      case 'breakerFlipped': {
        this.spawnSparks(ev.x, 1.3, ev.z, 18, 0x4ade80, 5.0);
        this.spawnLabel(ev.x, 2.3, ev.z, 'เปิดทางลัดแล้ว!', '#4ade80', true);
        break;
      }
      case 'relaySwitch': {
        this.spawnSparks(ev.x, 1.3, ev.z, 18, ev.detour ? 0xf97316 : 0x38bdf8, 5.2);
        this.spawnLabel(ev.x, 2.35, ev.z, ev.detour ? 'สับรางทางอ้อม!' : 'สับรางทางตรง!', ev.detour ? '#fb923c' : '#38bdf8', true);
        break;
      }
      case 'relayPulse': {
        this.spawnRingWave(ev.x, ev.z, ev.radius, 0x38bdf8, 0.34, 0.88);
        this.spawnSparks(ev.x, 1.0, ev.z, 14, 0x38bdf8, 5.5);
        this.spawnLabel(ev.x, 2.35, ev.z, 'คลื่นผลัก!', '#38bdf8', true);
        break;
      }
      default:
        break;
    }
  }

  private spawnSlashFan(x: number, z: number, angle: number, reach: number, arcDeg: number, color: number, duration: number, opacity: number): void {
    const rad = (arcDeg * Math.PI) / 180;
    const geo = new THREE.RingGeometry(reach * 0.62, reach, 22, 1, -rad * 0.5, rad);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, 1.02, z);
    mesh.rotation.y = -angle;
    this.root.add(mesh);
    this.arcs.push({ mesh, life: duration, maxLife: duration, spin: 0.8, baseOpacity: opacity });
  }

  private spawnBeamRect(x: number, z: number, angle: number, length: number, width: number, color: number, duration: number, opacity: number): void {
    const geo = new THREE.PlaneGeometry(width, length);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x + Math.cos(angle) * length * 0.5, 0.95, z + Math.sin(angle) * length * 0.5);
    mesh.rotation.y = worldAngleToYaw(angle);
    this.root.add(mesh);
    this.arcs.push({ mesh, life: duration, maxLife: duration, spin: 0, baseOpacity: opacity });
  }

  private spawnRingWave(x: number, z: number, radius: number, color: number, duration: number, opacity: number): void {
    const geo = new THREE.RingGeometry(radius * 0.72, radius, 28);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, 0.25, z);
    this.root.add(mesh);
    this.arcs.push({ mesh, life: duration, maxLife: duration, spin: 0.4, baseOpacity: opacity });
  }

  private spawnSparks(x: number, y: number, z: number, count: number, color: number, maxSpd: number): void {
    for (let i = 0; i < count; i++) {
      const ang = this.rand() * Math.PI * 2;
      const spd = 1.2 + this.rand() * maxSpd;
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.set(x, y, z);
      this.root.add(mesh);
      const life = 0.2 + this.rand() * 0.22;
      this.sparks.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: 1.5 + this.rand() * 3.4,
        vz: Math.sin(ang) * spd,
        life,
        maxLife: life
      });
    }
  }

  private spawnLabel(x: number, y: number, z: number, text: string, colorHex: string, big: boolean): void {
    if (!text) return;
    const canvas = document.createElement('canvas');
    canvas.width = 300;
    canvas.height = 84;
    const ctx = canvas.getContext('2d')!;
    ctx.font = `800 ${big ? 36 : 28}px "Kanit", "Orbitron", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(5, 8, 16, 0.92)';
    ctx.strokeText(text, 150, 44);
    ctx.fillStyle = colorHex;
    ctx.fillText(text, 150, 44);

    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    const sx = big ? 2.25 : 1.75;
    const sy = big ? 0.65 : 0.52;
    sprite.scale.set(sx, sy, 1);
    sprite.position.set(x, y, z);
    this.root.add(sprite);
    this.labels.push({ sprite, vy: 1.35, life: 0.72, maxLife: 0.72, sx, sy });
  }

  // วาดรอยเสียง [Q] ครบทุกรูปทรง (fan / rect / circle) พร้อมเส้นประและ 3 ขีดนับถอยหลัง!
  public syncSoundTraces(traces: readonly SoundTraceState[], time: number): void {
    const clear = () => {
      while (this.traceGroup.children.length > 0) {
        const c = this.traceGroup.children[0];
        this.traceGroup.remove(c);
        c.traverse((o) => {
          if (o instanceof THREE.Mesh || o instanceof THREE.Line) {
            o.geometry.dispose();
            const ms = Array.isArray(o.material) ? o.material : [o.material];
            ms.forEach((m) => m.dispose());
          }
        });
      }
    };

    const active = traces.filter((t) => !t.consumed);
    const sig = active
      .map((t) => `${t.id}:${Math.max(1, Math.min(3, Math.ceil((t.remaining / t.maxDuration) * 3)))}:${t.armed ? 1 : 0}:${t.sharedWithParty ? 1 : 0}`)
      .join('|');

    if (sig !== this.lastTracesSig) {
      clear();
      this.lastTracesSig = sig;

      for (const trace of active) {
        const ticksLeft = Math.max(1, Math.min(3, Math.ceil((trace.remaining / trace.maxDuration) * 3)));
        const color = trace.armed ? 0x38bdf8 : trace.sharedWithParty ? 0xf59e0b : 0xfacc15;

        let cx = trace.x;
        let cz = trace.z;

        if (trace.shape === 'rect') {
          const hw = Math.max(0.4, trace.width * 0.5);
          const len = trace.reach;
          const fillGeo = new THREE.PlaneGeometry(trace.width, len);
          fillGeo.rotateX(-Math.PI / 2);
          const fill = new THREE.Mesh(
            fillGeo,
            new THREE.MeshBasicMaterial({ color, transparent: true, opacity: trace.armed ? 0.3 : 0.14, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
          );
          cx = trace.x + Math.cos(trace.angle) * len * 0.5;
          cz = trace.z + Math.sin(trace.angle) * len * 0.5;
          fill.position.set(cx, 0.07, cz);
          fill.rotation.y = worldAngleToYaw(trace.angle);
          this.traceGroup.add(fill);

          const pts = [
            new THREE.Vector3(-hw, 0, -len * 0.5),
            new THREE.Vector3(hw, 0, -len * 0.5),
            new THREE.Vector3(hw, 0, len * 0.5),
            new THREE.Vector3(-hw, 0, len * 0.5),
            new THREE.Vector3(-hw, 0, -len * 0.5)
          ];
          const line = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(pts),
            new THREE.LineDashedMaterial({ color, dashSize: 0.36, gapSize: 0.22, transparent: true, opacity: 0.95 })
          );
          line.computeLineDistances();
          line.position.set(cx, 0.1, cz);
          line.rotation.y = worldAngleToYaw(trace.angle);
          this.traceGroup.add(line);
        } else if (trace.shape === 'circle') {
          const fillGeo = new THREE.CircleGeometry(trace.reach, 28);
          fillGeo.rotateX(-Math.PI / 2);
          const fill = new THREE.Mesh(
            fillGeo,
            new THREE.MeshBasicMaterial({ color, transparent: true, opacity: trace.armed ? 0.3 : 0.14, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
          );
          fill.position.set(trace.x, 0.07, trace.z);
          this.traceGroup.add(fill);

          const pts: THREE.Vector3[] = [];
          for (let i = 0; i <= 28; i++) {
            const a = (i / 28) * Math.PI * 2;
            pts.push(new THREE.Vector3(Math.cos(a) * trace.reach, 0, Math.sin(a) * trace.reach));
          }
          const line = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(pts),
            new THREE.LineDashedMaterial({ color, dashSize: 0.34, gapSize: 0.2, transparent: true, opacity: 0.95 })
          );
          line.computeLineDistances();
          line.position.set(trace.x, 0.1, trace.z);
          this.traceGroup.add(line);
        } else {
          const rad = (trace.arcDeg * Math.PI) / 180;
          const half = rad * 0.5;
          const fillGeo = new THREE.CircleGeometry(trace.reach, 24, -half, rad);
          fillGeo.rotateX(-Math.PI / 2);
          const fill = new THREE.Mesh(
            fillGeo,
            new THREE.MeshBasicMaterial({ color, transparent: true, opacity: trace.armed ? 0.28 : 0.12, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
          );
          fill.position.set(trace.x, 0.07, trace.z);
          fill.rotation.y = -trace.angle;
          this.traceGroup.add(fill);

          const pts: THREE.Vector3[] = [new THREE.Vector3(0, 0, 0)];
          for (let i = 0; i <= 22; i++) {
            const a = -half + (rad * i) / 22;
            pts.push(new THREE.Vector3(Math.cos(a) * trace.reach, 0, -Math.sin(a) * trace.reach));
          }
          pts.push(new THREE.Vector3(0, 0, 0));
          const line = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(pts),
            new THREE.LineDashedMaterial({ color, dashSize: 0.32, gapSize: 0.2, transparent: true, opacity: 0.95 })
          );
          line.computeLineDistances();
          line.position.set(trace.x, 0.1, trace.z);
          line.rotation.y = -trace.angle;
          this.traceGroup.add(line);
          cx = trace.x + Math.cos(trace.angle) * (trace.reach * 0.52);
          cz = trace.z + Math.sin(trace.angle) * (trace.reach * 0.52);
        }

        // 3 ขีดนับถอยหลัง
        for (let i = 0; i < 3; i++) {
          const on = i < ticksLeft;
          const bar = new THREE.Mesh(
            new THREE.BoxGeometry(0.42, 0.08, 0.14),
            new THREE.MeshBasicMaterial({ color: on ? (trace.armed ? 0x38bdf8 : 0xfacc15) : 0x334155, transparent: true, opacity: on ? 0.95 : 0.35 })
          );
          const offset = (i - 1) * 0.56;
          bar.position.set(cx - Math.sin(trace.angle) * offset, 0.22, cz + Math.cos(trace.angle) * offset);
          bar.rotation.y = -trace.angle;
          this.traceGroup.add(bar);
        }
      }
    }

    const anyArmed = active.some((t) => t.armed);
    this.traceGroup.position.y = anyArmed ? Math.sin(time * 36) * 0.04 : 0;
  }

  // วาดสายสะดุดหมุดแม่เหล็ก (สกิล 3 เครื่องยิงหมุด)
  public syncTripwires(wires: readonly TripwireZone[]): void {
    const sig = wires.map((w) => w.id).join('|');
    if (sig === this.lastWireSig) return;
    this.lastWireSig = sig;

    while (this.wireGroup.children.length > 0) {
      const c = this.wireGroup.children[0];
      this.wireGroup.remove(c);
      c.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Line) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
    }

    for (const w of wires) {
      const pinGeo = new THREE.CylinderGeometry(0.1, 0.14, 0.65, 8);
      const pinMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.9 });
      const pA = new THREE.Mesh(pinGeo, pinMat);
      pA.position.set(w.ax, 0.32, w.az);
      this.wireGroup.add(pA);

      const pB = new THREE.Mesh(pinGeo.clone(), pinMat.clone());
      pB.position.set(w.bx, 0.32, w.bz);
      this.wireGroup.add(pB);

      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          new THREE.Vector3(w.ax, 0.42, w.az),
          new THREE.Vector3(w.bx, 0.42, w.bz)
        ]),
        new THREE.LineBasicMaterial({ color: 0x38bdf8 })
      );
      this.wireGroup.add(line);
    }
  }

  public syncTelegraphs(telegraphs: readonly DangerTelegraph[]): void {
    const activeIds = new Set<string>();

    for (const tg of telegraphs) {
      activeIds.add(tg.id);
      const p = Math.min(1, tg.elapsed / Math.max(0.01, tg.duration));
      const isRail = tg.sourceEnemyId === 'boss_stationmaster' || Boolean(tg.isBossEcho);
      let mesh = this.telegraphMeshes.get(tg.id);

      if (!mesh) {
        if (tg.shape === 'rect') {
          const geo = new THREE.PlaneGeometry(tg.width, tg.length);
          geo.rotateX(-Math.PI / 2);
          const mat = new THREE.MeshBasicMaterial({
            map: isRail ? this.railHatchTex : this.dangerHatchTex,
            color: tg.isBossEcho ? 0xf59e0b : 0xffffff,
            transparent: true,
            opacity: 0.48 + p * 0.45,
            side: THREE.DoubleSide,
            depthWrite: false
          });
          mesh = new THREE.Mesh(geo, mat);
          mesh.position.set(
            tg.x + Math.cos(tg.angle) * tg.length * 0.5,
            0.08,
            tg.z + Math.sin(tg.angle) * tg.length * 0.5
          );
          mesh.rotation.y = worldAngleToYaw(tg.angle);
        } else if (tg.shape === 'fan') {
          const rad = (120 * Math.PI) / 180;
          const geo = new THREE.CircleGeometry(tg.radius, 20, -rad * 0.5, rad);
          geo.rotateX(-Math.PI / 2);
          const mat = new THREE.MeshBasicMaterial({
            map: this.dangerHatchTex,
            transparent: true,
            opacity: 0.45 + p * 0.45,
            side: THREE.DoubleSide,
            depthWrite: false
          });
          mesh = new THREE.Mesh(geo, mat);
          mesh.position.set(tg.x, 0.08, tg.z);
          mesh.rotation.y = -tg.angle;
        } else {
          const geo = new THREE.CircleGeometry(tg.radius, 24);
          geo.rotateX(-Math.PI / 2);
          const mat = new THREE.MeshBasicMaterial({
            map: this.dangerHatchTex,
            transparent: true,
            opacity: 0.45 + p * 0.45,
            side: THREE.DoubleSide,
            depthWrite: false
          });
          mesh = new THREE.Mesh(geo, mat);
          mesh.position.set(tg.x, 0.08, tg.z);
        }
        this.telegraphGroup.add(mesh);
        this.telegraphMeshes.set(tg.id, mesh);
      } else {
        (mesh.material as THREE.MeshBasicMaterial).opacity = (tg.shape === 'rect' ? 0.48 : 0.45) + p * 0.45;
      }
    }

    for (const [id, mesh] of this.telegraphMeshes) {
      if (!activeIds.has(id)) {
        this.telegraphGroup.remove(mesh);
        mesh.geometry.dispose();
        (mesh.material as THREE.Material).dispose();
        this.telegraphMeshes.delete(id);
      }
    }
  }

  public update(dt: number): void {
    if (this.clickMarkerLife > 0) {
      this.clickMarkerLife -= dt;
      if (this.clickMarkerLife <= 0) {
        this.clickMarker.visible = false;
      } else {
        const t = 1 - this.clickMarkerLife / 0.55;
        this.clickMarker.scale.setScalar(1 + t * 0.45);
        (this.clickMarker.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
      }
    }

    this.arcs = this.arcs.filter((a) => {
      a.life -= dt;
      if (a.life <= 0) {
        this.root.remove(a.mesh);
        a.mesh.geometry.dispose();
        (a.mesh.material as THREE.Material).dispose();
        return false;
      }
      const t = 1 - a.life / a.maxLife;
      if (a.spin > 0) a.mesh.rotation.y += a.spin * dt;
      (a.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * a.baseOpacity;
      return true;
    });

    this.sparks = this.sparks.filter((s) => {
      s.life -= dt;
      if (s.life <= 0) {
        this.root.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        return false;
      }
      s.vy -= 12 * dt;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y = Math.max(0.05, s.mesh.position.y + s.vy * dt);
      s.mesh.position.z += s.vz * dt;
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = s.life / s.maxLife;
      return true;
    });

    this.labels = this.labels.filter((l) => {
      l.life -= dt;
      if (l.life <= 0) {
        this.root.remove(l.sprite);
        const m = l.sprite.material as THREE.SpriteMaterial;
        m.map?.dispose();
        m.dispose();
        return false;
      }
      l.sprite.position.y += l.vy * dt;
      l.vy *= 0.92;
      const t = 1 - l.life / l.maxLife;
      const pop = t < 0.16 ? 1.25 - t * 1.4 : 1;
      l.sprite.scale.set(l.sx * pop, l.sy * pop, 1);
      (l.sprite.material as THREE.SpriteMaterial).opacity = t > 0.65 ? (1 - t) / 0.35 : 1;
      return true;
    });
  }
}
