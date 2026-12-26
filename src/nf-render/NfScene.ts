// ฉากโลก 3D ต่อเนื่อง 5 โซน เมืองท่าศิลาเวหา (124m × 30m):
// 1. ลานวิทยุของวิทยาลัย · 2. ตลาดใต้ราง · 3. สนามฟุตซอลริมคลอง · 4. ท่าเรือศิลาเวหา (น้ำขึ้น–น้ำลงเปลี่ยนทางเดินจริง + NPC ฝน)
// พร้อมเรนเดอร์ผู้เล่น Co-op 1–8 คนแบบ Modular 3D เต็มรูปแบบ!

import * as THREE from 'three';
import { WORLD_NPCS, WORLD_OBSTACLES } from '../nf/data/mapData';
import type { WorldEvent, WorldState } from '../nf/types';
import { EnemyActor3D, ModularHeroRig, NpcActor3D, loadNfModelBundle, worldAngleToYaw, type NfModelBundle } from './NfActorRig';
import { NfCameraController } from './NfCamera';
import { NfVfxLayer } from './NfVfx';
import { RelayTrack } from './RelayTrack';

function createWetNightWorldTextures(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const w = 2560;
  const h = 640;
  const alb = document.createElement('canvas');
  alb.width = w;
  alb.height = h;
  const ctx = alb.getContext('2d')!;

  const rough = document.createElement('canvas');
  rough.width = w;
  rough.height = h;
  const rctx = rough.getContext('2d')!;

  const toPxX = (x: number) => ((x + 22) / 124) * w;
  const toPxZ = (z: number) => ((z + 15) / 30) * h;

  ctx.fillStyle = '#252c38';
  ctx.fillRect(0, 0, w, h);
  rctx.fillStyle = '#c8c8c8';
  rctx.fillRect(0, 0, w, h);

  let s = 314159;
  for (let i = 0; i < 15000; i++) {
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
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
  ctx.lineWidth = 5;
  ctx.strokeRect(toPxX(-20.5), toPxZ(-13.5), toPxX(3.2) - toPxX(-20.5), toPxZ(13.5) - toPxZ(-13.5));

  // ===== โซน 2: ตลาดใต้ราง (X 4..30) =====
  const z2Left = toPxX(4);
  const z2Right = toPxX(30);
  ctx.fillStyle = '#23252d';
  ctx.fillRect(z2Left, 0, z2Right - z2Left, h);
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
  const z3Right = toPxX(52);
  ctx.fillStyle = '#183539';
  ctx.fillRect(z3Left, 0, z3Right - z3Left, h);
  ctx.fillStyle = '#1d4045';
  ctx.fillRect(toPxX(32), toPxZ(-11.8), toPxX(50) - toPxX(32), toPxZ(11.8) - toPxZ(-11.8));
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
  ctx.strokeRect(toPxX(32.5), toPxZ(-4.6), toPxX(36.2) - toPxX(32.5), toPxZ(4.6) - toPxZ(-4.6));
  ctx.strokeRect(toPxX(45.8), toPxZ(-4.6), toPxX(49.5) - toPxX(45.8), toPxZ(4.6) - toPxZ(-4.6));

  // ===== โซน 4: ท่าเรือศิลาเวหา (X 52..78) =====
  const z4Left = toPxX(52);
  ctx.fillStyle = '#26303d'; // ลานปูนท่าเรือ
  ctx.fillRect(z4Left, 0, w - z4Left, h);

  // พื้นทะเลสีเข้มใต้ร่องน้ำและทางเดินต่ำ (X 62..70.6)
  ctx.fillStyle = '#091f2e';
  ctx.fillRect(toPxX(62.0), 0, toPxX(70.6) - toPxX(62.0), h);

  // สะพานคอนกรีตสูงกลางท่าเรือ (แห้งตลอดเวลา Z -2.6..2.6)
  ctx.fillStyle = '#3b4758';
  ctx.fillRect(toPxX(61.8), toPxZ(-2.6), toPxX(70.8) - toPxX(61.8), toPxZ(2.6) - toPxZ(-2.6));
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
  ctx.lineWidth = 4;
  ctx.strokeRect(toPxX(61.8), toPxZ(-2.4), toPxX(70.8) - toPxX(61.8), toPxZ(2.4) - toPxZ(-2.4));

  // ทางเดินไม้ระดับต่ำเหนือ–ใต้ (Z -11.4..-6.4 และ Z 6.4..11.4 — ลายแผ่นไม้ชัดเจน!)
  for (const [z0, z1] of [[-11.6, -6.5], [6.5, 11.6]]) {
    ctx.fillStyle = '#5c4028';
    ctx.fillRect(toPxX(62.0), toPxZ(z0), toPxX(70.6) - toPxX(62.0), toPxZ(z1) - toPxZ(z0));
    ctx.strokeStyle = '#362212';
    ctx.lineWidth = 2;
    for (let wx = 62.5; wx < 70.5; wx += 0.75) {
      ctx.beginPath();
      ctx.moveTo(toPxX(wx), toPxZ(z0));
      ctx.lineTo(toPxX(wx), toPxZ(z1));
      ctx.stroke();
    }
  }

  // เส้นเตือนริมท่าด้านขวา (X 71..78)
  ctx.strokeStyle = 'rgba(74, 222, 128, 0.55)';
  ctx.lineWidth = 5;
  ctx.strokeRect(toPxX(71.2), toPxZ(-12.5), toPxX(77.0) - toPxX(71.2), toPxZ(12.5) - toPxZ(-12.5));

  // Tile joints, tactile edging and track sleepers on the abandoned platform.
  for (let x=78;x<102;x++) {
    for (let z=-15;z<15;z++) {
      ctx.fillStyle = (x+z)%2===0 ? '#343045' : '#38354a';
      ctx.fillRect(toPxX(x),toPxZ(z),w/124-1,h/30-1);
    }
    ctx.fillStyle='#191922';
    ctx.fillRect(toPxX(x),toPxZ(-15),w/124,h/9);
    ctx.fillStyle='#555062';
    ctx.fillRect(toPxX(x),toPxZ(-14.7),5,h/10);
    ctx.fillStyle='#fcc665';
    ctx.fillRect(toPxX(x),toPxZ(-10.8),w/124-2,6);
  }
  for (const z of [-14,-12.5,11,12.5]) {
    ctx.fillStyle='#9393ac';
    ctx.fillRect(toPxX(78),toPxZ(z),w-toPxX(78),3);
  }
  ctx.fillStyle='#dec9ff';
  ctx.font='bold 36px sans-serif';
  ctx.fillText('05   ›   ›   ›',toPxX(79),toPxZ(3));
  // แอ่งน้ำขังสะท้อนแสง
  const puddles: Array<[number, number, number, number]> = [
    [-11.5, 6.8, 3.2, 1.8],
    [-8.5, 1.2, 2.8, 1.4],
    [7.5, 4.5, 3.0, 1.6],
    [15.5, -7.2, 3.4, 1.5],
    [22.5, 6.0, 3.2, 1.6],
    [37.0, -3.0, 3.5, 2.0],
    [56.5, 2.5, 3.2, 1.8],
    [74.0, -3.5, 2.8, 1.7], [91, 1, 4, 1.8], [85, -8, 2, 1]
  ];
  for (const [px, pz, rx, rz] of puddles) {
    const cx = toPxX(px);
    const cz = toPxZ(pz);
    const radX = (rx / 124) * w;
    const radZ = (rz / 30) * h;

    ctx.fillStyle = 'rgba(14, 24, 42, 0.52)';
    ctx.beginPath();
    ctx.ellipse(cx, cz, radX, radZ, 0.2, 0, Math.PI * 2);
    ctx.fill();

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
  private readonly track = new RelayTrack();
  private readonly goals = new THREE.Group();
  private readonly plazaLight = new THREE.PointLight(0xff2244, 0, 16);
  public readonly cameraCtrl: NfCameraController;
  public readonly vfx = new NfVfxLayer();

  private bundle!: NfModelBundle;
  private playerRigs = new Map<string, ModularHeroRig>();
  private enemyActors = new Map<string, EnemyActor3D>();
  private npcActors: NpcActor3D[] = [];
  private lootMeshes = new Map<string, THREE.Group>();
  private occluders: THREE.Mesh[] = [];

  private fanBlades: THREE.Group | null = null;
  private moonDir: THREE.DirectionalLight | null = null;
  private towerBeacon: THREE.PointLight | null = null;
  private towerBeaconMesh: THREE.Mesh | null = null;
  private shortcutGateMesh: THREE.Mesh | null = null;
  private breakerLampMat: THREE.MeshStandardMaterial | null = null;
  private tidalWaterMesh: THREE.Mesh | null = null;
  private tideBuoyMats: THREE.MeshStandardMaterial[] = [];
  private alleyLamps: Array<{ light: THREE.PointLight; x: number; baseIntensity: number }> = [];
  private targetBeaconRing: THREE.Mesh;

  constructor(host: HTMLElement) {
    this.plazaLight.position.set(-10, 4, 6);
    this.scene.add(this.track.root, this.plazaLight, this.goals);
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
    this.scene.fog = new THREE.FogExp2(0x0b1220, 0.0145);
    this.scene.add(this.vfx.root);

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
    this.spawnNpcs();
    this.sync(state, [], 0.016);
  }

  private buildWorldEnvironment(): void {
    const hemi = new THREE.HemisphereLight(0x8cb4e8, 0x222d40, 1.24);
    this.scene.add(hemi);

    const moonDir = new THREE.DirectionalLight(0xdceaff, 1.58);
    moonDir.position.set(22, 30, 18);
    moonDir.castShadow = true;
    moonDir.shadow.mapSize.set(2048, 2048);
    moonDir.shadow.camera.near = 2;
    moonDir.shadow.camera.far = 120;
    moonDir.shadow.camera.left = -45;
    moonDir.shadow.camera.right = 45;
    moonDir.shadow.camera.top = 28;
    moonDir.shadow.camera.bottom = -28;
    moonDir.shadow.bias = -0.0005;
    this.scene.add(moonDir);
    this.scene.add(moonDir.target);
    this.moonDir = moonDir;

    // พื้นโลกต่อเนื่อง 5 โซน (124m × 30m: X -22..102)
    const { map, roughnessMap } = createWetNightWorldTextures();
    const groundGeo = new THREE.PlaneGeometry(124, 30);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      map,
      roughnessMap,
      roughness: 0.9,
      metalness: 0.14
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.position.set(40, 0, 0);
    ground.receiveShadow = true;
    this.scene.add(ground);

    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x333c4b, roughness: 0.88, metalness: 0.08 });
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55, metalness: 0.65 });
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x263142, roughness: 0.65, metalness: 0.6 });
    const tarpOrangeMat = new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.82 });
    const tarpBlueMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.82 });

    for (const ob of WORLD_OBSTACLES) {
      // ร่องน้ำและทางเดินจมน้ำแสดงด้วยผิวน้ำทะเลด้านล่างแทนกล่องทึบ
      if (ob.isTidalSubmerged || ob.id.startsWith('pier_water_gap')) continue;

      const w = ob.maxX - ob.minX;
      const d = ob.maxZ - ob.minZ;
      const cx = (ob.minX + ob.maxX) * 0.5;
      const cz = (ob.minZ + ob.maxZ) * 0.5;

      if (ob.id === 'platform_train') {
        const car = new THREE.Mesh(new THREE.BoxGeometry(w,3.1,d),steelMat.clone());
        car.position.set(cx,1.76,cz);
        car.castShadow = true;
        this.occluders.push(car);
        this.scene.add(car);
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(w,.15,d+.05),new THREE.MeshBasicMaterial({color:0x9f77e6}));
        stripe.position.set(cx,1.2,cz);
        this.scene.add(stripe);
        this.occluders.push(stripe);
        for (let i=0;i<12;i++) {
          const door = i%4===1;
          const window = new THREE.Mesh(new THREE.BoxGeometry(1.18,door ? 2.55 : .94,d+.09),
            door || i%3===0 ? fenceMat.clone() : new THREE.MeshBasicMaterial({color:0xffd998}));
          window.position.set(ob.minX+1+i*1.68,door ? 1.54 : 2.04,cz);
          this.scene.add(window);
          this.occluders.push(window);
        }
        continue;
      }
      if (ob.id.startsWith('platform_bench')) {
        for (const [height,y,z,depth] of [[.15,.53,0,d],[.63,.9,-.42,.12]]) {
          const part = new THREE.Mesh(new THREE.BoxGeometry(w,height,depth),tarpBlueMat);
          part.position.set(cx,y,cz+z);
          this.scene.add(part);
        }
        for (const sign of [-1,1]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(.18,.5,.74),steelMat);
          leg.position.set(cx+sign*w*.4,.25,cz);
          this.scene.add(leg);
        }
        continue;
      }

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
        this.scene.add(pillar);
        continue;
      }

      if (ob.id.startsWith('fence_') || ob.id.startsWith('futsal_wall') || ob.id.startsWith('pier_gate')) {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 2.3, d), fenceMat.clone());
        wall.position.set(cx, 1.15, cz);
        wall.castShadow = true;
        this.scene.add(wall);
        this.occluders.push(wall);
        continue;
      }

      if (ob.id === 'mek_shop' || ob.id === 'radio_booth' || ob.id === 'pier_warehouse') {
        const h = ob.id === 'mek_shop' ? 3.5 : ob.id === 'pier_warehouse' ? 4.2 : 2.9;
        const bldg = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), concreteMat.clone());
        bldg.position.set(cx, h * 0.5, cz);
        bldg.castShadow = true;
        bldg.receiveShadow = true;
        this.scene.add(bldg);
        this.occluders.push(bldg);

        const signTex = ob.id === 'mek_shop'
          ? makeSignTexture('🔧 ร้านซ่อมลุงเมฆ', '#1c120a', '#f97316', '#fed7aa')
          : ob.id === 'pier_warehouse'
            ? makeSignTexture('⚓ ท่าเรือศิลาเวหา', '#082026', '#4ade80', '#dcfce7')
            : makeSignTexture('📻 หน่วยวิทยุชุมชน 22.17', '#0c1628', '#38bdf8', '#e0f2fe');
        const sign = new THREE.Mesh(
          new THREE.PlaneGeometry(3.8, 0.85),
          new THREE.MeshBasicMaterial({ map: signTex })
        );
        if (ob.id === 'pier_warehouse') {
          sign.position.set(cx, h - 0.65, ob.maxZ + 0.08);
        } else {
          sign.position.set(ob.maxX + 0.08, h - 0.55, cz);
          sign.rotation.y = Math.PI * 0.5;
        }
        this.scene.add(sign);
        continue;
      }

      if (ob.id === 'pier_container_s') {
        const container = new THREE.Mesh(
          new THREE.BoxGeometry(w, 2.7, d),
          new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.65, metalness: 0.45 })
        );
        container.position.set(cx, 1.35, cz);
        container.castShadow = true;
        this.scene.add(container);
        this.occluders.push(container);
        continue;
      }

      if (ob.id.startsWith('market_')) {
        const table = new THREE.Mesh(new THREE.BoxGeometry(w, 1.05, d), steelMat);
        table.position.set(cx, 0.525, cz);
        table.castShadow = true;
        this.scene.add(table);

        const canopy = new THREE.Mesh(
          new THREE.BoxGeometry(w + 0.3, 0.16, d + 0.3),
          ob.id.includes('n') || ob.id.includes('west') ? tarpOrangeMat.clone() : tarpBlueMat.clone()
        );
        canopy.position.set(cx, 2.55, cz);
        canopy.castShadow = true;
        this.scene.add(canopy);
        this.occluders.push(canopy);

        for (const sx of [ob.minX + 0.12, ob.maxX - 0.12]) {
          for (const sz of [ob.minZ + 0.12, ob.maxZ - 0.12]) {
            const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.55, 6), steelMat);
            leg.position.set(sx, 1.27, sz);
            this.scene.add(leg);
          }
        }
        continue;
      }

      const h = ob.id === 'party_board_stand' ? 2.4 : ob.id === 'locker_bank' ? 2.1 : 1.1;
      const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), concreteMat);
      box.position.set(cx, h * 0.5, cz);
      box.castShadow = true;
      this.scene.add(box);
    }

    // ผิวน้ำทะเลที่ขึ้น–ลงจริงในโซน 4 ท่าเรือ (X 62..70.6) — น้ำขึ้นท่วมทางเดินไม้ต่ำเหนือ/ใต้!
    const waterGeo = new THREE.PlaneGeometry(8.8, 30.0);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x0e4f6e,
      emissive: 0x06283d,
      emissiveIntensity: 0.45,
      roughness: 0.12,
      metalness: 0.35,
      transparent: true,
      opacity: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });
    this.tidalWaterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.tidalWaterMesh.position.set(66.3, -0.18, 0);
    this.scene.add(this.tidalWaterMesh);

    // สะพานคอนกรีตสูงกลางท่าเรือ (ยกสูงพ้นน้ำ Y = 0.24 แห้งเสมอ!)
    const bridge = new THREE.Mesh(
      new THREE.BoxGeometry(9.2, 0.36, 5.1),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.75 })
    );
    bridge.position.set(66.3, 0.18, 0);
    bridge.receiveShadow = true;
    this.scene.add(bridge);

    // ทุ่นไฟบอกระดับน้ำ 2 ฝั่ง (สีเขียว = น้ำลงข้ามทางต่ำได้, สีแดง = น้ำขึ้นจมทางต่ำ!)
    for (const [bx, bz] of [[61.8, -8.5], [61.8, 8.5], [70.8, -8.5], [70.8, 8.5]]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.7, 8), steelMat);
      pole.position.set(bx, 0.85, bz);
      this.scene.add(pole);

      const mat = new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x4ade80, emissiveIntensity: 1.5 });
      this.tideBuoyMats.push(mat);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), mat);
      lamp.position.set(bx, 1.8, bz);
      this.scene.add(lamp);
    }

    // โครงเครนเหล็กท่าเรือสูงเด่นฝั่งตะวันออก (จุดสังเกตโซน 4!)
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.5, metalness: 0.65 });
    for (const cz of [-10.5, 10.5]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.7, 9.5, 0.7), craneMat);
      leg.position.set(75.5, 4.75, cz);
      leg.castShadow = true;
      this.scene.add(leg);
    }
    const craneBeam = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.85, 22.0), craneMat.clone());
    craneBeam.position.set(75.5, 9.5, 0);
    this.scene.add(craneBeam);
    this.occluders.push(craneBeam);

    // หอเสาอากาศวิทยุสีแดง (โซน 1)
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
    this.towerBeaconMesh = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 10), new THREE.MeshBasicMaterial({ color: 0xff2244 }));
    this.towerBeaconMesh.position.y = 16.9;
    towerGroup.add(this.towerBeaconMesh);

    this.towerBeacon = new THREE.PointLight(0xff2244, 4.5, 22);
    this.towerBeacon.position.y = 16.9;
    towerGroup.add(this.towerBeacon);
    this.scene.add(towerGroup);

    // สายไฟสีเหลืองนำทาง
    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-13.8, 0.08, 9.2),
      new THREE.Vector3(-13.0, 0.08, 6.2),
      new THREE.Vector3(-10.2, 0.08, 4.8),
      new THREE.Vector3(-7.6, 0.08, 3.2),
      new THREE.Vector3(-5.6, 0.08, 2.2)
    ]);
    const cableMesh = new THREE.Mesh(
      new THREE.TubeGeometry(cableCurve, 36, 0.075, 6, false),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xeab308, emissiveIntensity: 0.75, roughness: 0.4 })
    );
    this.scene.add(cableMesh);

    // พัดลมเก่าหมุนเหนือโต๊ะวิทยุ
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

    // ทางรถไฟยกระดับเหนือตลาด
    const viaductDeck = new THREE.Mesh(
      new THREE.BoxGeometry(27.5, 0.85, 5.2),
      new THREE.MeshStandardMaterial({ color: 0x262e3d, roughness: 0.9 })
    );
    viaductDeck.position.set(17.0, 6.3, -2.5);
    viaductDeck.castShadow = true;
    this.scene.add(viaductDeck);
    this.occluders.push(viaductDeck);

    // เบรกเกอร์ตลาดใต้ราง
    const brkBox = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.35, 0.45), new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 }));
    brkBox.position.set(20.0, 0.68, -12.3);
    this.scene.add(brkBox);

    this.breakerLampMat = new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xef4444, emissiveIntensity: 1.5 });
    const brkLamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), this.breakerLampMat);
    brkLamp.position.set(20.0, 1.55, -12.1);
    this.scene.add(brkLamp);

    // แสงไฟทั้ง 5 โซน
    const lampDefs: Array<[number, number, number, number, number]> = [
      [-12.2, 4.2, 9.6, 0xfbbf24, 3.8],
      [-13.5, 3.8, -1.0, 0xf97316, 4.4],
      [-6.5, 4.2, 2.2, 0x38bdf8, 3.6],
      [-1.2, 4.2, -5.5, 0xfacc15, 3.0],
      [9.5, 4.8, 5.8, 0xf59e0b, 3.8],
      [18.5, 4.8, -7.0, 0xf59e0b, 3.8],
      [25.5, 4.8, 1.0, 0xf59e0b, 3.6],
      [35.5, 7.5, -10.5, 0xe0f2fe, 6.4],
      [46.5, 7.5, 10.5, 0xe0f2fe, 6.4],
      [58.0, 5.2, -5.5, 0x4ade80, 4.2], // ไฟเขียวท่าเรือจุดพี่ฝน
      [74.5, 7.2, 0.0, 0xf59e0b, 5.4],
      [86,4.8,-5.5,0xba94ff,6.4],
      [94,4.8,5.5,0xffbc6b,6.4]
    ];
    for (const [lx, ly, lz, color, intensity] of lampDefs) {
      const pt = new THREE.PointLight(color, intensity, 20, 1.35);
      pt.position.set(lx, ly, lz);
      this.scene.add(pt);
      this.alleyLamps.push({ light: pt, x: lx, baseIntensity: intensity });

      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color }));
      bulb.position.set(lx, ly + 0.15, lz);
      this.scene.add(bulb);
    }

    // โกลฟุตซอล
    const goalMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.4, roughness: 0.4 });
    for (const gx of [32.3, 49.7]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.15, 3.8), goalMat);
      bar.position.set(gx, 2.1, 0);
      this.goals.add(bar);
      for (const gz of [-1.9, 1.9]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.1, 0.15), goalMat);
        post.position.set(gx, 1.05, gz);
        this.goals.add(post);
      }
    }
  }

  private spawnNpcs(): void {
    for (const npc of WORLD_NPCS) {
      if (npc.kind !== 'npc' || !npc.modelSource) continue;
      const colors =
        npc.id === 'npc_bua'
          ? { main: '#1e3a5f', sub: '#f8fafc', accent: '#38bdf8' }
          : npc.id === 'npc_fon'
            ? { main: '#14532d', sub: '#dcfce7', accent: '#4ade80' }
            : { main: '#4b3621', sub: '#fdba74', accent: '#f97316' };

      const actor = new NpcActor3D(this.bundle, npc.modelSource, colors);
      actor.root.position.set(npc.x, 0, npc.z);
      actor.root.rotation.y = worldAngleToYaw(npc.facingAngle);

      const c = document.createElement('canvas');
      c.width = 280;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      ctx.font = '800 24px "Kanit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.fillText(npc.nameTh, 140, 26);
      ctx.font = '600 15px "Kanit", sans-serif';
      ctx.fillStyle = '#93c5fd';
      ctx.fillText(`[F] ${npc.roleTh}`, 140, 50);
      const tex = new THREE.CanvasTexture(c);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
      sp.scale.set(2.5, 0.58, 1);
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

  public pickEnemyAtClient(state: WorldState, clientX: number, clientY: number): string | null {
    const pt = this.cameraCtrl.clientToWorldPoint(this.canvas, clientX, clientY, true);
    if (!pt) return null;
    let bestId: string | null = null;
    let bestD = Infinity;
    for (const e of state.enemies) {
      if (e.aiPhase === 'dead') continue;
      const d = Math.hypot(e.x - pt.x, e.z - pt.z);
      if (d < bestD && d < 1.65 + e.radius * 0.5) {
        bestD = d;
        bestId = e.id;
      }
    }
    return bestId;
  }

  public sync(state: WorldState, events: readonly WorldEvent[], dt: number): void {
    if (this.moonDir) {
      this.moonDir.position.set(state.player.x + 14, 30, 18);
      this.moonDir.target.position.set(state.player.x, 0, 0);
      this.moonDir.target.updateMatrixWorld();
    }
    this.track.sync(state);
    this.goals.visible = !state.relay;
    this.plazaLight.intensity = state.plaza ? 36 : 0;
    this.plazaLight.color.set(state.plaza?.light ?? '#ff2244');
    for (const actor of this.enemyActors.values()) actor.root.visible = false;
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
      this.towerBeacon.color.copy(this.plazaLight.color);
      (this.towerBeaconMesh.material as THREE.MeshBasicMaterial).color.copy(this.plazaLight.color);
      const blink = Math.sin(state.time * 4.2) > 0.1 ? 1 : 0.15;
      this.towerBeacon.intensity = 4.5 * blink;
      this.towerBeaconMesh.scale.setScalar(0.85 + blink * 0.35);
    }

    if (this.shortcutGateMesh) this.shortcutGateMesh.visible = !state.flags.breakerFlipped;
    if (this.breakerLampMat) {
      const hex = state.flags.breakerFlipped ? 0x4ade80 : 0xef4444;
      this.breakerLampMat.color.setHex(hex);
      this.breakerLampMat.emissive.setHex(hex);
    }

    // อัปเดตระดับน้ำขึ้น–ลงจริงในโซน 4 ท่าเรือ (หลีกเลี่ยงจุด coplanar y=0 พอดีด้วย offset เบาๆ)
    if (this.tidalWaterMesh) {
      const rawY = -0.22 + state.tideLevel * 0.46 + Math.sin(state.time * 2.5) * 0.015;
      this.tidalWaterMesh.position.y = Math.abs(rawY) < 0.025 ? (rawY >= 0 ? 0.025 : -0.025) : rawY;
    }
    const buoyHex = state.tideHigh ? 0xf43f5e : 0x4ade80;
    for (const bm of this.tideBuoyMats) {
      bm.color.setHex(buoyHex);
      bm.emissive.setHex(buoyHex);
    }

    // อัปเดตผู้เล่นทั้งหมด 1–8 คน (ตัวเรา + เพื่อน Co-op ทุกคน!)
    const activePlayerIds = new Set<string>();
    for (const pl of state.players) {
      activePlayerIds.add(pl.id);
      let rig = this.playerRigs.get(pl.id);
      if (!rig) {
        rig = new ModularHeroRig(this.bundle, pl.id !== state.player.id);
        this.scene.add(rig.root);
        this.playerRigs.set(pl.id, rig);
      } else {
        rig.setShowNameTag(pl.id !== state.player.id);
      }
      rig.sync(pl, dt);
    }
    for (const [pid, rig] of this.playerRigs) {
      if (!activePlayerIds.has(pid)) {
        this.scene.remove(rig.root);
        rig.dispose();
        this.playerRigs.delete(pid);
      }
    }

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

    for (const ev of events) {
      this.vfx.handleEvent(ev, state.player.id, state.allyVfxReduced);
    }
    this.vfx.syncSoundTraces(state.soundTraces, state.time);
    this.vfx.syncTripwires(state.tripwires);
    this.vfx.syncTelegraphs(state.telegraphs);
    this.vfx.update(dt);

    const beaconPos: Record<string, [number, number]> = {
      intro_bua: [-5.4, 2.2],
      practice_trace: [-1.2, -5.5],
      market_breaker: state.flags.breakerFlipped ? [16.5, 6.0] : [20.0, -11.6],
      upgrade_baton: [-14.2, -1.0],
      defeat_boss: [44.5, 0.0],
      deliver_tape: [-5.4, 2.2],
      completed: [58.6, -7.2] // นำทางไปพบ "ฝน" ที่ท่าเรือศิลาเวหา!
    };
    const bp = beaconPos[state.questStage];
    this.targetBeaconRing.visible = false;
    if (bp && !state.relay) {
      this.targetBeaconRing.visible = true;
      this.targetBeaconRing.position.set(bp[0], 0.09, bp[1]);
      this.targetBeaconRing.scale.setScalar(1 + Math.sin(state.time * 4) * 0.14);
    }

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
