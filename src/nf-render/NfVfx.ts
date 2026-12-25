// ระบบ VFX ของ "คืนคลื่นซ้อน":
// แยกภาษาภาพชัดเจน 100%:
// - รอยเสียงผู้เล่น [Q]: เส้นประสีอำพัน-ฟ้า + ขีดนับถอยหลัง 3 ขีด
// - พื้นที่อันตรายศัตรู: ลายเฉียงทึบสีแดงเข้ม
// - แนวทางรถไฟบอส: รางเหล็กคู่ + หมอนรองรางเรืองแสงแดง

import * as THREE from 'three';
import type { DangerTelegraph, SoundTraceState, WorldEvent } from '../nf/types';
import { worldAngleToYaw } from './NfActorRig';

interface TransientArc {
  mesh: THREE.Mesh;
  life: number;
  maxLife: number;
  spin: number;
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

// สร้างเทกซ์เจอร์ลายเฉียงทึบสีแดงสำหรับพื้นที่อันตรายศัตรู
function createHatchedDangerTexture(isRail: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = isRail ? 'rgba(185, 28, 28, 0.34)' : 'rgba(225, 29, 72, 0.28)';
  ctx.fillRect(0, 0, 256, 256);

  // ลายเฉียงทึบชัดเจน
  ctx.strokeStyle = isRail ? 'rgba(248, 113, 113, 0.72)' : 'rgba(251, 113, 133, 0.75)';
  ctx.lineWidth = 14;
  for (let i = -256; i < 512; i += 38) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();
  }

  if (isRail) {
    // รางรถไฟคู่สองข้าง + หมอนรองราง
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
  private readonly telegraphGroup = new THREE.Group();
  private readonly clickMarker: THREE.Mesh;

  private readonly sparkGeo = new THREE.OctahedronGeometry(0.085, 0);
  private readonly dangerHatchTex = createHatchedDangerTexture(false);
  private readonly railHatchTex = createHatchedDangerTexture(true);

  private arcs: TransientArc[] = [];
  private sparks: SparkItem[] = [];
  private labels: FloatingLabel[] = [];
  private lastTraceSig = '';
  private clickMarkerLife = 0;
  private rng = 918273;

  constructor() {
    this.root.add(this.traceGroup);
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

  public handleEvent(ev: WorldEvent): void {
    switch (ev.type) {
      case 'attackStart': {
        // แสดงเส้นแสงอำพันสั้นๆ ตามปลายกระบองเฉพาะท่าหนัก
        const color = ev.heavy ? 0xf59e0b : 0x93c5fd;
        const reach = ev.animKey === 'skill_sweep' ? 3.0 : ev.heavy ? 2.25 : 1.75;
        const arc = ev.animKey === 'skill_sweep' ? 150 : ev.heavy ? 120 : 95;
        this.spawnSlashFan(ev.x, ev.z, ev.angle, reach, arc, color, ev.heavy ? 0.24 : 0.14);
        break;
      }
      case 'hit': {
        // ห้ามแสดงแสงกระแทกหรือเลขดาเมจถ้าฟาดพลาด — แสดงเฉพาะเมื่อมี hit event จริง!
        const sparkColor = ev.blockedFront ? 0x94a3b8 : ev.isTraceReplay ? 0x38bdf8 : ev.material === 'metal' ? 0xfbbf24 : 0xf97316;
        this.spawnSparks(ev.x, 1.15, ev.z, ev.heavy ? 14 : 7, sparkColor, ev.heavy ? 5.6 : 3.6);
        const label = ev.blockedFront ? `${ev.damage} (กันหน้า)` : ev.isTraceReplay ? `Q ${ev.damage}!` : String(ev.damage);
        const hex = ev.blockedFront ? '#cbd5e1' : ev.isTraceReplay ? '#38bdf8' : ev.heavy ? '#facc15' : '#ffffff';
        this.spawnLabel(ev.x, 2.05, ev.z, label, hex, ev.heavy || ev.isTraceReplay);
        break;
      }
      case 'interrupt': {
        this.spawnLabel(ev.x, 2.45, ev.z, 'ขัดจังหวะ!', '#facc15', true);
        this.spawnSparks(ev.x, 1.35, ev.z, 12, 0xfacc15, 5.2);
        break;
      }
      case 'playerHurt': {
        this.spawnLabel(ev.x, 2.15, ev.z, `-${ev.damage}`, '#fb7185', true);
        break;
      }
      case 'dash': {
        this.spawnSparks(ev.x, 0.5, ev.z, 8, 0x38bdf8, 3.2);
        break;
      }
      case 'traceFired': {
        this.spawnSlashFan(ev.x, ev.z, ev.angle, ev.reach, ev.arcDeg, 0x38bdf8, 0.32);
        this.spawnSlashFan(ev.x, ev.z, ev.angle, ev.reach * 0.92, ev.arcDeg, 0xf59e0b, 0.26);
        this.spawnSparks(ev.x, 0.85, ev.z, 18, 0xf59e0b, 6.2);
        break;
      }
      case 'bossRailBlast': {
        // คลื่นขบวนรถไฟผีพุ่งผ่านแนวราง!
        const geo = new THREE.PlaneGeometry(ev.width, ev.length);
        geo.rotateX(-Math.PI / 2);
        const mat = new THREE.MeshBasicMaterial({
          color: ev.isEcho ? 0xf59e0b : 0xf43f5e,
          transparent: true,
          opacity: 0.88,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const mesh = new THREE.Mesh(geo, mat);
        const midX = ev.x + Math.cos(ev.angle) * ev.length * 0.5;
        const midZ = ev.z + Math.sin(ev.angle) * ev.length * 0.5;
        mesh.position.set(midX, 0.35, midZ);
        mesh.rotation.y = worldAngleToYaw(ev.angle);
        this.root.add(mesh);
        this.arcs.push({ mesh, life: 0.36, maxLife: 0.36, spin: 0 });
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
      case 'levelUp': {
        this.spawnLabel(0, 0, 0, '', '#facc15', true); // แจ้งผ่าน HUD + SFX
        break;
      }
      default:
        break;
    }
  }

  private spawnSlashFan(x: number, z: number, angle: number, reach: number, arcDeg: number, color: number, duration: number): void {
    const rad = (arcDeg * Math.PI) / 180;
    const geo = new THREE.RingGeometry(reach * 0.62, reach, 22, 1, -rad * 0.5, rad);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, 1.02, z);
    // RingGeometry มุม 0 ชี้ +X; หมุนรอบ Y เป็น -angle เพื่อตรงกับ (cos(angle), sin(angle))
    mesh.rotation.y = -angle;
    this.root.add(mesh);
    this.arcs.push({ mesh, life: duration, maxLife: duration, spin: 0.8 });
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
    canvas.width = 280;
    canvas.height = 84;
    const ctx = canvas.getContext('2d')!;
    ctx.font = `800 ${big ? 38 : 30}px "Kanit", "Orbitron", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 7;
    ctx.strokeStyle = 'rgba(5, 8, 16, 0.92)';
    ctx.strokeText(text, 140, 44);
    ctx.fillStyle = colorHex;
    ctx.fillText(text, 140, 44);

    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(mat);
    const sx = big ? 2.15 : 1.7;
    const sy = big ? 0.65 : 0.52;
    sprite.scale.set(sx, sy, 1);
    sprite.position.set(x, y, z);
    this.root.add(sprite);
    this.labels.push({ sprite, vy: 1.35, life: 0.72, maxLife: 0.72, sx, sy });
  }

  // วาด "รอยเสียง [Q]" ด้วยเส้นประ + 3 ขีดนับถอยหลัง (ต่างจากพื้นที่อันตรายศัตรูอย่างสิ้นเชิง!)
  public syncSoundTrace(trace: SoundTraceState | null, time: number): void {
    const clearTrace = () => {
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

    if (!trace || trace.consumed) {
      if (this.lastTraceSig !== '') {
        clearTrace();
        this.lastTraceSig = '';
      }
      return;
    }

    const ticksLeft = Math.max(1, Math.min(3, Math.ceil((trace.remaining / trace.maxDuration) * 3)));
    const sig = `${trace.id}:${ticksLeft}:${trace.armed ? 1 : 0}`;
    if (sig !== this.lastTraceSig) {
      clearTrace();
      this.lastTraceSig = sig;

      const color = trace.armed ? 0x38bdf8 : 0xf59e0b;
      const rad = (trace.arcDeg * Math.PI) / 180;
      const half = rad * 0.5;

      // พื้นโปร่งแสงบางๆ ภายในแนวรอยเสียง
      const fillGeo = new THREE.CircleGeometry(trace.reach, 24, -half, rad);
      fillGeo.rotateX(-Math.PI / 2);
      const fill = new THREE.Mesh(
        fillGeo,
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: trace.armed ? 0.28 : 0.12,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      fill.position.set(trace.x, 0.07, trace.z);
      fill.rotation.y = -trace.angle;
      this.traceGroup.add(fill);

      // ขอบเส้นประรอบรูปพัด (Dashed Border!)
      const pts: THREE.Vector3[] = [new THREE.Vector3(0, 0, 0)];
      const segs = 22;
      for (let i = 0; i <= segs; i++) {
        const a = -half + (rad * i) / segs;
        pts.push(new THREE.Vector3(Math.cos(a) * trace.reach, 0, -Math.sin(a) * trace.reach));
      }
      pts.push(new THREE.Vector3(0, 0, 0));

      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      const lineMat = new THREE.LineDashedMaterial({
        color,
        dashSize: 0.32,
        gapSize: 0.2,
        transparent: true,
        opacity: 0.95
      });
      const line = new THREE.Line(lineGeo, lineMat);
      line.computeLineDistances();
      line.position.set(trace.x, 0.1, trace.z);
      line.rotation.y = -trace.angle;
      this.traceGroup.add(line);

      // ขีดนับถอยหลัง 3 ขีดวางเรียงเด่นกลางรอยเสียง!
      const cx = trace.x + Math.cos(trace.angle) * (trace.reach * 0.52);
      const cz = trace.z + Math.sin(trace.angle) * (trace.reach * 0.52);
      for (let i = 0; i < 3; i++) {
        const active = i < ticksLeft;
        const bar = new THREE.Mesh(
          new THREE.BoxGeometry(0.42, 0.08, 0.14),
          new THREE.MeshBasicMaterial({
            color: active ? (trace.armed ? 0x38bdf8 : 0xfacc15) : 0x334155,
            transparent: true,
            opacity: active ? 0.95 : 0.35
          })
        );
        const offset = (i - 1) * 0.56;
        bar.position.set(cx - Math.sin(trace.angle) * offset, 0.22, cz + Math.cos(trace.angle) * offset);
        bar.rotation.y = -trace.angle;
        this.traceGroup.add(bar);
      }
    }

    // เต้นเป็นจังหวะเมื่อกด Q เตือน 0.4 วิ
    if (trace.armed) {
      this.traceGroup.position.y = Math.sin(time * 36) * 0.04;
    } else {
      this.traceGroup.position.y = 0;
    }
  }

  // วาดพื้นที่อันตรายศัตรู (ลายเฉียงทึบสีแดง + รางรถไฟของบอส)
  public syncTelegraphs(telegraphs: readonly DangerTelegraph[]): void {
    while (this.telegraphGroup.children.length > 0) {
      const c = this.telegraphGroup.children[0];
      this.telegraphGroup.remove(c);
      if (c instanceof THREE.Mesh) {
        c.geometry.dispose();
        (c.material as THREE.Material).dispose();
      }
    }

    for (const tg of telegraphs) {
      const p = Math.min(1, tg.elapsed / Math.max(0.01, tg.duration));
      const isRail = tg.sourceEnemyId === 'boss_stationmaster' || Boolean(tg.isBossEcho);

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
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(
          tg.x + Math.cos(tg.angle) * tg.length * 0.5,
          0.08,
          tg.z + Math.sin(tg.angle) * tg.length * 0.5
        );
        mesh.rotation.y = worldAngleToYaw(tg.angle);
        this.telegraphGroup.add(mesh);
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
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(tg.x, 0.08, tg.z);
        mesh.rotation.y = -tg.angle;
        this.telegraphGroup.add(mesh);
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
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(tg.x, 0.08, tg.z);
        this.telegraphGroup.add(mesh);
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
      (a.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.88;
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
