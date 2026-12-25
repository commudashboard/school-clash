// ฉากโลก 3D ต่อเนื่อง 3 โซน เมืองท่าศิลาเวหา ("คืนคลื่นซ้อน")
// 1. ลานวิทยุของวิทยาลัย (หอเสาอากาศสีแดง, พัดลมหมุน, สายสีเหลืองนำทาง, น้ำขังสะท้อนป้ายร้านซ่อมลุงเมฆ)
// 2. ตลาดใต้ราง (ทางรถไฟยกระดับที่จางเมื่อบังกล้อง, แผงเหล็ก, รถเข็น, ผ้าใบ, ซอยแคบ 2 เส้น, เบรกเกอร์เปิดประตูทางลัด)
// 3. สนามฟุตซอลริมคลอง (ไฟขาวสนามกีฬา, เส้นสนามบอกระยะ, รั้วริมคลอง, ลำโพง 2 มุมสนาม)

import * as THREE from 'three';
import { WORLD_NPCS, WORLD_OBSTACLES } from '../nf/data/mapData';
import type { WorldEvent, WorldState } from '../nf/types';
import { EnemyActor3D, ModularHeroRig, NpcActor3D, loadNfModelBundle, worldAngleToYaw, type NfModelBundle } from './NfActorRig';
import { NfCameraController } from './NfCamera';
import { NfVfxLayer } from './NfVfx';

// สร้างเทกซ์เจอร์พื้นผิวปูนเก่า รอยซ่อม และแอ่งน้ำขังสะท้อนแสง (Albedo + Roughness Map!)
function createWetNightWorldTextures(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const w = 1536;
  const h = 640;
  const alb = document.createElement('canvas');
  alb.width = w;
  alb.height = h;
  const ctx = alb.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = w;
  rough.height = h;
  const rctx = rough.getContext('2d')!;

  // แมปพิกัด X (-22..52 = 74m) -> 0..w, Z (-15..15 = 30m) -> 0..h
  const toPxX = (x: number) => ((x + 22) / 74) * w;
  const toPxZ = (z: number) => ((z + 15) / 30) * h;

  // พื้นผิวเริ่มต้น: ปูนซีเมนต์เปียกโทนฟ้าหม่นยามค่ำ
  ctx.fillStyle = '#252c38';
  ctx.fillRect(0, 0, w, h);
  rctx.fillStyle = '#c8c8c8'; // ผิวปูนหยาบ (roughness ~0.78)
  rctx.fillRect(0, 0, w, h);

  // เกรนปูนและรอยซ่อมยางมะตอย
  let s = 314159;
  for (let i = 0; i < 12000; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const x = s % w;
    s = (s * 1664525 + 1013904223) >>> 0;
    const y = s % h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.07)';
    ctx.fillRect(x, y, 2, 2);
  }

  // ===== โซน 1: ลานวิทยุของวิทยาลัย (X -22..4) =====
  const z1Right = toPxX(4);
  ctx.fillStyle = '#2a313e';
  ctx.fillRect(0, 0, z1Right, h);
  // ตารางรอยต่อแผ่นปูนลานวิทยาลัย
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.lineWidth = 2;
  for (let x = -22; x <= 4; x += 2) {
    const px = toPxX(x);
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
    ctx.stroke();
  }
  for (let z = -15; z <= 15; z += 2) {
    const pz = toPxZ(z);
    ctx.beginPath();
    ctx.moveTo(0, pz);
    ctx.lineTo(z1Right, pz);
    ctx.stroke();
  }
  // ขอบทางเดินสีชัดเจน (เห็นง่ายเมื่อซูมออก!)
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
  ctx.lineWidth = 5;
  ctx.strokeRect(toPxX(-20.5), toPxZ(-13.5), toPxX(3.2) - toPxX(-20.5), toPxZ(13.5) - toPxZ(-13.5));

  // ===== โซน 2: ตลาดใต้ราง (X 4..30) =====
  const z2Left = toPxX(4);
  const z2Right = toPxX(30);
  ctx.fillStyle = '#23252d';
  ctx.fillRect(z2Left, 0, z2Right - z2Left, h);
  // เส้นทางเดินซอยเหนือ (Z -7) และซอยใต้ (Z +6) มีขอบเหลือง-ขาวชัดเจน
  ctx.fillStyle = '#2f343f';
  ctx.fillRect(z2Left, toPxZ(-9.6), z2Right - z2Left, toPxZ(-4.2) - toPxZ(-9.6));
  ctx.fillRect(z2Left, toPxZ(3.2), z2Right - z2Left, toPxZ(9.2) - toPxZ(3.2));
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
  ctx.lineWidth = 4;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.moveTo(z2Left, toPxZ(-7.0));
  ctx.lineTo(z2Right, toPxZ(-7.0));
  ctx.moveTo(z2Left, toPxZ(6.2));
  ctx.lineTo(z2Right, toPxZ(6.2));
  ctx.stroke();
  ctx.setLineDash([]);

  // ===== โซน 3: สนามฟุตซอลริมคลอง (X 30..52) =====
  const z3Left = toPxX(30);
  ctx.fillStyle = '#183539'; // พื้นสนามปูนทาสีเขียวอมฟ้าแบบสนามฟุตซอลไทย!
  ctx.fillRect(z3Left, 0, w - z3Left, h);
  ctx.fillStyle = '#1d4045';
  ctx.fillRect(toPxX(32), toPxZ(-11.8), toPxX(50) - toPxX(32), toPxZ(11.8) - toPxZ(-11.8));
  // เส้นสนามฟุตซอลสีขาวคมชัด (ช่วยกะระยะหลบแนวรถไฟบอส!)
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.85)';
  ctx.lineWidth = 5;
  ctx.strokeRect(toPxX(32.5), toPxZ(-11.2), toPxX(49.5) - toPxX(32.5), toPxZ(11.2) - toPxZ(-11.2));
  ctx.beginPath();
  ctx.moveTo(toPxX(41), toPxZ(-11.2));
  ctx.lineTo(toPxX(41), toPxZ(11.2));
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(toPxX(41), toPxZ(0), (3.2 / 30) * h, 0, Math.PI * 2);
  ctx.stroke();
  // กรอบเขตโทษซ้าย-ขวา
  ctx.strokeRect(toPxX(32.5), toPxZ(-4.6), toPxX(36.2) - toPxX(32.5), toPxZ(4.6) - toPxZ(-4.6));
  ctx.strokeRect(toPxX(45.8), toPxZ(-4.6), toPxX(49.5) - toPxX(45.8), toPxZ(4.6) - toPxZ(-4.6));

  // ===== แอ่งน้ำขังหลังฝนหยุด (Roughness ต่ำมาก = สะท้อนไฟส้ม-ฟ้าสวยสมจริง!) =====
  const puddles: Array<[number, number, number, number]> = [
    [-11.5, 6.8, 3.2, 1.8],
    [-8.5, 1.2, 2.8, 1.4],
    [-13.0, -3.5, 2.5, 1.6],
    [7.5, 4.5, 3.0, 1.6],
    [15.5, -7.2, 3.4, 1.5],
    [22.5, 6.0, 3.2, 1.6],
    [37.0, -3.0, 3.5, 2.0]
  ];
  for (const [px, pz, rx, rz] of puddles) {
    const cx = toPxX(px);
    const cz = toPxZ(pz);
    const radX = (rx / 74) * w;
    const radZ = (rz / 30) * h;

    ctx.fillStyle = 'rgba(14, 24, 42, 0.55)';
    ctx.beginPath();
    ctx.ellipse(cx, cz, radX, radZ, 0.2, 0, Math.PI * 2);
    ctx.fill();

    // Roughness map สีเข้มมาก (0.08) เฉพาะในแอ่งน้ำให้เงาสะท้อนไฟร้านส้มวิบวับ!
    rctx.fillStyle = '#141414';
    rctx.beginPath();
    rctx.ellipse(cx, cz, radX, radZ, 0.2, 0, Math.PI * 2);
    rctx.fill();
  }

  const map = new THREE.CanvasTexture(alb);
  map.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = new THREE.CanvasTexture(rough);
  return { map, roughnessMap };
}

function makeSignTexture(text: string, bg: string, border: string, fg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 112;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 112);
  ctx.strokeStyle = border;
  ctx.lineWidth = 8;
  ctx.strokeRect(5, 5, 502, 102);
  ctx.font = '800 42px "Kanit", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = fg;
  ctx.fillText(text, 256, 58);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class NfSceneRenderer {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly canvas: HTMLCanvasElement;
  public readonly scene = new THREE.Scene();
  public readonly cameraCtrl: NfCameraController;
  public readonly vfx = new NfVfxLayer();

  private bundle!: NfModelBundle;
  private heroRig!: ModularHeroRig;
  private enemyActors = new Map<string, EnemyActor3D>();
  private npcActors: NpcActor3D[] = [];
  private lootMeshes = new Map<string, THREE.Group>();
  private occluders: THREE.Mesh[] = [];

  // ชิ้นส่วนฉากที่ขยับ/เปลี่ยนสถานะได้
  private fanBlades: THREE.Group | null = null;
  private towerBeacon: THREE.PointLight | null = null;
  private towerBeaconMesh: THREE.Mesh | null = null;
  private shortcutGateMesh: THREE.Mesh | null = null;
  private breakerLampMat: THREE.MeshStandardMaterial | null = null;
  private alleyLamps: Array<{ light: THREE.PointLight; x: number; baseIntensity: number }> = [];
  private targetBeaconRing: THREE.Mesh;

  constructor(host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    const w = host.clientWidth || 1280;
    const h = host.clientHeight || 720;
    this.renderer.setSize(w, h, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    this.canvas = this.renderer.domElement;
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.display = 'block';
    host.appendChild(this.canvas);

    this.cameraCtrl = new NfCameraController(w / Math.max(1, h));

    this.scene.background = new THREE.Color(0x0b1220);
    this.scene.fog = new THREE.FogExp2(0x0b1220, 0.0155);
    this.scene.add(this.vfx.root);

    // วงชี้จุดหมายภารกิจบนพื้น (จางๆ ช่วยให้เห็นเป้าหมายถัดไปจากระยะไกล)
    const qbGeo = new THREE.RingGeometry(0.85, 1.05, 28);
    qbGeo.rotateX(-Math.PI / 2);
    this.targetBeaconRing = new THREE.Mesh(
      qbGeo,
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.48, side: THREE.DoubleSide })
    );
    this.targetBeaconRing.position.y = 0.09;
    this.scene.add(this.targetBeaconRing);
  }

  public resize(w: number, h: number): void {
    if (w <= 0 || h <= 0) return;
    this.renderer.setSize(w, h, false);
    this.cameraCtrl.setAspect(w / h);
  }

  public async init(state: WorldState): Promise<void> {
    this.bundle = await loadNfModelBundle();
    this.buildWorldEnvironment();
    this.heroRig = new ModularHeroRig(this.bundle);
    this.heroRig.syncEquipment(state.player.appearance, state.player.equipment);
    this.scene.add(this.heroRig.root);
    this.spawnNpcs();
    this.sync(state, [], 0.016);
  }

  private buildWorldEnvironment(): void {
    // 1. แสงหลักกลางคืนสีฟ้าหม่น + แสงดวงจันทร์สร้างเงาจริง (สว่างพอให้เห็นชุด 3D และพื้นเปียกชัด)
    const hemi = new THREE.HemisphereLight(0x8cb4e8, 0x222d40, 1.24);
    this.scene.add(hemi);

    const moonDir = new THREE.DirectionalLight(0xdceaff, 1.58);
    moonDir.position.set(14, 28, 16);
    moonDir.castShadow = true;
    moonDir.shadow.mapSize.set(2048, 2048);
    moonDir.shadow.camera.near = 2;
    moonDir.shadow.camera.far = 95;
    moonDir.shadow.camera.left = -45;
    moonDir.shadow.camera.right = 45;
    moonDir.shadow.camera.top = 26;
    moonDir.shadow.camera.bottom = -26;
    moonDir.shadow.bias = -0.0005;
    this.scene.add(moonDir);

    // 2. พื้นโลกต่อเนื่อง 74m x 30m (ปูนเปียก + แอ่งน้ำขังสะท้อนแสง + สนามฟุตซอล)
    const { map, roughnessMap } = createWetNightWorldTextures();
    const groundGeo = new THREE.PlaneGeometry(74, 30);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      map,
      roughnessMap,
      roughness: 0.9,
      metalness: 0.14
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.position.set(15, 0, 0);
    ground.receiveShadow = true;
    this.scene.add(ground);

    // 3. สิ่งกีดขวางทั้งหมดตรงตาม WORLD_OBSTACLES เป๊ะ (ชนตรงภาพ 100%)
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x333c4b, roughness: 0.88, metalness: 0.08 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.65 });
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x263142, roughness: 0.65, metalness: 0.6 });
    const tarpOrangeMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.82 });
    const tarpBlueMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.82 });

    for (const ob of WORLD_OBSTACLES) {
      const w = ob.maxX - ob.minX;
      const d = ob.maxZ - ob.minZ;
      const cx = (ob.minX + ob.maxX) * 0.5;
      const cz = (ob.minZ + ob.maxZ) * 0.5;

      if (ob.isShortcutGate) {
        const gate = new THREE.Mesh(
          new THREE.BoxGeometry(w, 2.6, d),
          new THREE.MeshStandardMaterial({
            color: 0x7f1d1d,
            emissive: 0xef4444,
            emissiveIntensity: 0.35,
            metalness: 0.7,
            roughness: 0.4
          })
        );
        gate.position.set(cx, 1.3, cz);
        gate.castShadow = true;
        this.scene.add(gate);
        this.shortcutGateMesh = gate;
        continue;
      }

      if (ob.id.startsWith('viaduct_pillar')) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(w, 6.2, d), concreteMat);
        pillar.position.set(cx, 3.1, cz);
        pillar.castShadow = true;
        pillar.receiveShadow = true;
        this.scene.add(pillar);
        continue;
      }

      if (ob.id.startsWith('fence_') || ob.id.startsWith('futsal_wall')) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 2.3, d), fenceMat);
        wall.position.set(cx, 1.15, cz);
        wall.castShadow = true;
        this.scene.add(wall);
        this.occluders.push(wall);
        continue;
      }

      if (ob.id === 'mek_shop' || ob.id === 'radio_booth') {
        const h = ob.id === 'mek_shop' ? 3.5 : 2.9;
        const bldg = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), concreteMat);
        bldg.position.set(cx, h * 0.5, cz);
        bldg.castShadow = true;
        bldg.receiveShadow = true;
        this.scene.add(bldg);
        this.occluders.push(bldg);

        // ป้ายร้านส้ม-เหลืองสะท้อนน้ำขัง!
        const signTex = ob.id === 'mek_shop'
          ? makeSignTexture('🔧 ร้านซ่อมลุงเมฆ', '#1c120a', '#f97316', '#fed7aa')
          : makeSignTexture('📻 หน่วยวิทยุชุมชน 22.17', '#0c1628', '#38bdf8', '#e0f2fe');
        const sign = new THREE.Mesh(
          new THREE.PlaneGeometry(3.8, 0.85),
          new THREE.MeshBasicMaterial({ map: signTex })
        );
        sign.position.set(ob.maxX + 0.08, h - 0.55, cz);
        sign.rotation.y = Math.PI * 0.5;
        this.scene.add(sign);
        continue;
      }

      if (ob.id.startsWith('market_')) {
        // แผงเหล็ก + หลังคาผ้าใบสีส้ม/น้ำเงิน (จางเมื่อบังกล้อง!)
        const table = new THREE.Mesh(new THREE.BoxGeometry(w, 1.05, d), steelMat);
        table.position.set(cx, 0.525, cz);
        table.castShadow = true;
        table.receiveShadow = true;
        this.scene.add(table);

        const canopy = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.3, 0.16, d + 0.3),
          ob.id.includes('n') || ob.id.includes('west') ? tarpOrangeMat.clone() : tarpBlueMat.clone()
        );
        canopy.position.set(cx, 2.55, cz);
        canopy.castShadow = true;
        this.scene.add(canopy);
        this.occluders.push(canopy);

        // เสาเหล็ก 4 มุมแผง
        for (const sx of [ob.minX + 0.12, ob.maxX - 0.12]) {
          for (const sz of [ob.minZ + 0.12, ob.maxZ - 0.12]) {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.55, 6), steelMat);
            leg.position.set(sx, 1.27, sz);
            this.scene.add(leg);
          }
        }
        continue;
      }

      // กล่องสิ่งปลูกสร้างทั่วไป (ฐานเสาอากาศ / ตู้ฝากของ / กระดานนัดทีม)
      const h = ob.id === 'party_board_stand' ? 2.4 : ob.id === 'locker_bank' ? 2.1 : 1.1;
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), concreteMat);
      box.position.set(cx, h * 0.5, cz);
      box.castShadow = true;
      this.scene.add(box);
    }

    // 4. หอเสาอากาศวิทยุสีแดงสูง 18m (จุดสังเกตหลักมองเห็นจากทุกโซน!)
    const towerGroup = new THREE.Group();
    towerGroup.position.set(-14.4, 1.1, -9.9);
    const redTowerMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45, metalness: 0.55 });
    const whiteTowerMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.5, metalness: 0.4 });
    for (let seg = 0; seg < 6; seg++) {
      const rBot = 1.15 - seg * 0.15;
      const rTop = 1.0 - seg * 0.15;
      const part = new THREE.Mesh(
        new THREE.CylinderGeometry(rTop, rBot, 2.6, 4),
        seg % 2 === 0 ? redTowerMat : whiteTowerMat
      );
      part.position.y = 1.3 + seg * 2.6;
      part.castShadow = true;
      towerGroup.add(part);
    }
    this.towerBeaconMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.35, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xff2244 })
    );
    this.towerBeaconMesh.position.y = 16.9;
    towerGroup.add(this.towerBeaconMesh);

    this.towerBeacon = new THREE.PointLight(0xff2244, 4.5, 22);
    this.towerBeacon.position.y = 16.9;
    towerGroup.add(this.towerBeacon);
    this.scene.add(towerGroup);

    // 5. สายไฟสีเหลืองเรืองแสงบนพื้นนำทางจากจุดเกิด -> โต๊ะวิทยุ -> พี่บัว!
    const cablePts = [
      new THREE.Vector3(-13.8, 0.08, 9.2),
      new THREE.Vector3(-13.0, 0.08, 6.2),
      new THREE.Vector3(-10.2, 0.08, 4.8),
      new THREE.Vector3(-7.6, 0.08, 3.2),
      new THREE.Vector3(-5.6, 0.08, 2.2)
    ];
    const cableCurve = new THREE.CatmullRomCurve3(cablePts);
    const cableMesh = new THREE.Mesh(
      new THREE.TubeGeometry(cableCurve, 36, 0.075, 6, false),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.75, roughness: 0.4 })
    );
    this.scene.add(cableMesh);

    // 6. พัดลมเก่าหมุนเหนือโต๊ะวิทยุตอนเปิดเกม
    const fanBase = new THREE.Group();
    fanBase.position.set(-13.8, 2.2, 6.0);
    this.fanBlades = new THREE.Group();
    const bladeMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.4 });
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.04, 0.18), bladeMat);
      b.rotation.y = (i * Math.PI) / 2;
      this.fanBlades.add(b);
    }
    fanBase.add(this.fanBlades);
    this.scene.add(fanBase);

    // 7. ทางรถไฟยกระดับพาดเหนือตลาดใต้ราง (จางอัตโนมัติเมื่อบังกล้อง!)
    const viaductDeck = new THREE.Mesh(
      new THREE.BoxGeometry(27.5, 0.85, 5.2),
      new THREE.MeshStandardMaterial({ color: 0x262e3d, roughness: 0.9 })
    );
    viaductDeck.position.set(17.0, 6.3, -2.5);
    viaductDeck.castShadow = true;
    this.scene.add(viaductDeck);
    this.occluders.push(viaductDeck);

    // 8. กล่องเบรกเกอร์ตลาดใต้ราง (เปลี่ยนจากแดง -> เขียวเมื่อสับแล้ว!)
    const brkBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 1.35, 0.45),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 })
    );
    brkBox.position.set(20.0, 0.68, -12.3);
    this.scene.add(brkBox);

    this.breakerLampMat = new THREE.MeshStandardMaterial({
      color: 0xef4444,
      emissive: 0xef4444,
      emissiveIntensity: 1.5
    });
    const brkLamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), this.breakerLampMat);
    brkLamp.position.set(20.0, 1.55, -12.1);
    this.scene.add(brkLamp);

    // 9. แสงไฟส้มร้านค้า / ไฟซอย (ดับไล่จากไกลมาใกล้ตอนเปิดเกม!) / ไฟขาวสนามฟุตซอล
    const lampDefs: Array<[number, number, number, number, number]> = [
      [-12.2, 4.2, 9.6, 0xfbbf24, 3.8],  // ไฟอุ่นตรงจุดเกิดและโต๊ะวิทยุ (ส่องตัวละครชัดตอนสร้างตัว!)
      [-13.5, 3.8, -1.0, 0xf97316, 4.4], // ไฟส้มร้านลุงเมฆ
      [-6.5, 4.2, 2.2, 0x38bdf8, 3.6],   // ไฟโต๊ะพี่บัว
      [-1.2, 4.2, -5.5, 0xfacc15, 3.0],  // ไฟลานหุ่นซ้อม
      [9.5, 4.8, 5.8, 0xf59e0b, 3.8],    // ไฟส้มตลาดซอยใต้
      [18.5, 4.8, -7.0, 0xf59e0b, 3.8],  // ไฟส้มตลาดซอยเหนือ
      [25.5, 4.8, 1.0, 0xf59e0b, 3.6],   // ไฟท้ายตลาด
      [35.5, 7.5, -10.5, 0xe0f2fe, 6.4], // ไฟขาวสนามฟุตซอล
      [46.5, 7.5, 10.5, 0xe0f2fe, 6.4]   // ไฟขาวสนามฟุตซอล
    ];
    for (const [lx, ly, lz, color, intensity] of lampDefs) {
      const pt = new THREE.PointLight(color, intensity, 19, 1.35);
      pt.position.set(lx, ly, lz);
      this.scene.add(pt);
      this.alleyLamps.push({ light: pt, x: lx, baseIntensity: intensity });

      const bulb = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 8, 6),
        new THREE.MeshBasicMaterial({ color })
      );
      bulb.position.set(lx, ly + 0.15, lz);
      this.scene.add(bulb);
    }

    // 10. โกลฟุตซอล + รั้วริมคลองฝั่งตะวันออก
    const goalMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.4, roughness: 0.4 });
    for (const gx of [32.3, 49.7]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 3.8), goalMat);
      bar.position.set(gx, 2.1, 0);
      this.scene.add(bar);
      for (const gz of [-1.9, 1.9]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.1, 0.15), goalMat);
        post.position.set(gx, 1.05, gz);
        this.scene.add(post);
      }
    }
  }

  private spawnNpcs(): void {
    for (const npc of WORLD_NPCS) {
      if (npc.kind !== 'npc' || !npc.modelSource) continue;
      const colors = npc.id === 'npc_bua'
        ? { main: '#1e3a5f', sub: '#f8fafc', accent: '#38bdf8' }
        : { main: '#4b3621', sub: '#fdba74', accent: '#f97316' };
      const actor = new NpcActor3D(this.bundle, npc.modelSource, colors);
      actor.root.position.set(npc.x, 0, npc.z);
      actor.root.rotation.y = worldAngleToYaw(npc.facingAngle);

      // ป้ายชื่อลอยเหนือหัว NPC
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      ctx.font = '800 24px "Kanit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.fillText(npc.nameTh, 128, 26);
      ctx.font = '600 16px "Kanit", sans-serif';
      ctx.fillStyle = '#93c5fd';
      ctx.fillText(`[F] ${npc.roleTh}`, 128, 50);
      const tex = new THREE.CanvasTexture(c);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
      sp.scale.set(2.3, 0.58, 1);
      sp.position.set(0, 2.4, 0);
      actor.root.add(sp);

      this.scene.add(actor.root);
      this.npcActors.push(actor);
    }
  }

  private syncLootDrops(state: WorldState, time: number): void {
    const aliveIds = new Set<string>();
    for (const drop of state.loot) {
      aliveIds.add(drop.id);
      let g = this.lootMeshes.get(drop.id);
      if (!g) {
        g = new THREE.Group();
        const isTape = drop.itemId === 'boss_tape';
        const isScrap = drop.itemId === 'scrap_metal';
        const color = isTape ? 0xf43f5e : isScrap ? 0xf59e0b : 0x38bdf8;
        const box = new THREE.Mesh(
          new THREE.OctahedronGeometry(isTape ? 0.34 : 0.26, 0),
          new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.9, roughness: 0.25 })
        );
        box.position.y = 0.42;
        g.add(box);

        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.22, 1.9, 10, 1, true),
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity: 0.32,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          })
        );
        beam.position.y = 0.95;
        g.add(beam);

        this.scene.add(g);
        this.lootMeshes.set(drop.id, g);
      }
      g.position.set(drop.x, Math.sin(time * 4 + drop.x) * 0.08, drop.z);
      g.rotation.y = time * 1.8;
    }

    for (const [id, g] of this.lootMeshes) {
      if (!aliveIds.has(id)) {
        this.scene.remove(g);
        g.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.geometry.dispose();
            (o.material as THREE.Material).dispose();
          }
        });
        this.lootMeshes.delete(id);
      }
    }
  }

  // หา Enemy ID จากการคลิกเมาส์บนจอ 3D
  public pickEnemyAtClient(state: WorldState, clientX: number, clientY: number): string | null {
    const pt = this.cameraCtrl.clientToWorldPoint(this.canvas, clientX, clientY, true);
    if (!pt) return null;
    let bestId: string | null = null;
    let bestD = 1.65;
    for (const e of state.enemies) {
      if (e.aiPhase === 'dead') continue;
      const d = Math.hypot(e.x - pt.x, e.z - pt.z);
      if (d < bestD + e.radius * 0.5) {
        bestD = d;
        bestId = e.id;
      }
    }
    return bestId;
  }

  public sync(state: WorldState, events: readonly WorldEvent[], dt: number): void {
    // 1. เอฟเฟกต์เปิดเกม: ไฟซอยดับไล่จากไกลมาใกล้ช่วง 0..2.2 วิ แล้วติดกลับมาสลัวๆ
    for (const lamp of this.alleyLamps) {
      if (!state.flags.introDone && state.flags.introElapsed < 2.6) {
        const waveX = 48 - state.flags.introElapsed * 28;
        const flick = Math.abs(lamp.x - waveX) < 7 ? 0.12 : 1.0;
        lamp.light.intensity = lamp.baseIntensity * flick;
      } else {
        lamp.light.intensity = lamp.baseIntensity;
      }
    }

    if (this.fanBlades) this.fanBlades.rotation.y += dt * 4.5;
    if (this.towerBeacon && this.towerBeaconMesh) {
      const blink = Math.sin(state.time * 4.2) > 0.1 ? 1 : 0.15;
      this.towerBeacon.intensity = 4.5 * blink;
      this.towerBeaconMesh.scale.setScalar(0.85 + blink * 0.35);
    }

    // 2. ประตูทางลัดเปิดออกจริง + ไฟเบรกเกอร์เปลี่ยนเป็นสีเขียว
    if (this.shortcutGateMesh) {
      this.shortcutGateMesh.visible = !state.flags.breakerFlipped;
    }
    if (this.breakerLampMat) {
      const hex = state.flags.breakerFlipped ? 0x4ade80 : 0xef4444;
      this.breakerLampMat.color.setHex(hex);
      this.breakerLampMat.emissive.setHex(hex);
    }

    // 3. อัปเดตตัวละครพระเอก, NPC, ศัตรู และของตกพื้น
    this.heroRig.sync(state.player, dt);
    for (const npc of this.npcActors) npc.update(dt);

    const boss = state.enemies.find((e) => e.archetype === 'boss_stationmaster');
    const bossInPhase2 = Boolean(boss && boss.aiPhase !== 'dead' && boss.bossPhase === 2);

    for (const enemy of state.enemies) {
      let actor = this.enemyActors.get(enemy.id);
      if (!actor) {
        actor = new EnemyActor3D(this.bundle, enemy);
        this.scene.add(actor.root);
        this.enemyActors.set(enemy.id, actor);
      }
      actor.sync(enemy, state.player.targetEnemyId === enemy.id, bossInPhase2, state.time, dt);
    }

    this.syncLootDrops(state, state.time);

    // 4. VFX (รอยเสียง Q, พื้นที่อันตรายศัตรู, สปาร์ก, ตัวเลขดาเมจ)
    for (const ev of events) {
      this.vfx.handleEvent(ev);
    }
    this.vfx.syncSoundTrace(state.soundTrace, state.time);
    this.vfx.syncTelegraphs(state.telegraphs);
    this.vfx.update(dt);

    // 5. วงนำทางภารกิจบนพื้น (วางที่เป้าหมายปัจจุบันแบบไม่รบกวนสายตา)
    const beaconPos: Record<string, [number, number]> = {
      intro_bua: [-5.4, 2.2],
      practice_trace: [-1.2, -5.5],
      market_breaker: state.flags.breakerFlipped ? [16.5, 6.0] : [20.0, -11.6],
      upgrade_baton: [-14.2, -1.0],
      defeat_boss: [44.5, 0.0],
      deliver_tape: [-5.4, 2.2],
      completed: [-5.4, 2.2]
    };
    const bp = beaconPos[state.questStage];
    if (bp && state.questStage !== 'completed') {
      this.targetBeaconRing.visible = true;
      this.targetBeaconRing.position.set(bp[0], 0.09, bp[1]);
      this.targetBeaconRing.scale.setScalar(1 + Math.sin(state.time * 4) * 0.14);
    } else {
      this.targetBeaconRing.visible = false;
    }

    // 6. กล้อง 40° + ซ่อนหลังคาบังตัวละคร + เรนเดอร์!
    this.cameraCtrl.update(
      state.player.x,
      state.player.z,
      state.player.facingAngle,
      state.screenShakeEnabled ? state.screenShake : 0,
      this.occluders,
      dt
    );
    this.renderer.render(this.scene, this.cameraCtrl.camera);
  }
}
