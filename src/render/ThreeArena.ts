// ตัวเรนเดอร์ฉาก 3D สไตล์ RAN Online ด้วย Three.js (มุมกล้องเฉียงสูง ~48° + โมเดล 3D แท้ + 22 ท่าแอนิเมชันจริง)
// ถนนแอสฟัลต์ ทางม้าลาย ลานกระเบื้องอิฐหน้าสถาบัน โคมไฟถนนพร้อมเงาจริง และดาดฟ้าพระจันทร์สีเลือดสำหรับด่านบอส

import * as THREE from 'three';
import { ARENA_HEIGHT, ARENA_WIDTH } from '../game/logic';
import type { EnemyState, GameEvent, GameState } from '../game/types';
import { AnimatedActor3D, loadCharacterBundle, type AnimKey, type LoadedCharacterBundle } from './ModelLoader';
import { ThreeVfx, logicToWorldX, logicToWorldZ, worldToLogic } from './ThreeVfx';

interface EnemyVisual3D {
  actor: AnimatedActor3D;
  auraMesh: THREE.Mesh;
  hpCanvas: HTMLCanvasElement;
  hpCtx: CanvasRenderingContext2D;
  hpTex: THREE.CanvasTexture;
  hpSprite: THREE.Sprite;
  lastHpRatio: number;
  lastActionTag: string;
  strikeCount: number;
}

// สร้างเทกซ์เจอร์พื้นถนนแอสฟัลต์ + ทางม้าลาย + ลานกระเบื้องอิฐแบบในภาพ RAN Online!
function createRanCampusGroundTexture(isBoss: boolean, isSoccer: boolean): THREE.CanvasTexture {
  const w = 1024;
  const h = 576;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    if (isSoccer) {
      // สนามฟุตบอลยามค่ำ
      ctx.fillStyle = '#153628';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)';
        ctx.fillRect(i * (w / 12), 0, w / 12, h);
      }
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = 4;
      ctx.strokeRect(64, 52, w - 128, h - 104);
      ctx.beginPath();
      ctx.moveTo(w / 2, 52);
      ctx.lineTo(w / 2, h - 52);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 82, 0, Math.PI * 2);
      ctx.stroke();
    } else if (isBoss) {
      // ดาดฟ้าคอนกรีตสถาบันใต้จันทร์สีเลือด
      ctx.fillStyle = '#251e28';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
      ctx.lineWidth = 2;
      for (let x = 0; x <= w; x += 64) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y <= h; y += 64) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      // สัญลักษณ์วงลานประลองหัวโจกสีแดงทองกลางดาดฟ้า
      ctx.strokeStyle = 'rgba(225, 29, 72, 0.55)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 130, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, 102, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // ถนนแอสฟัลต์ + ทางม้าลายขาว + ลานกระเบื้องอิฐแดงหน้าสถาบัน (ตรงตามภาพอ้างอิง RAN Online!)
      ctx.fillStyle = '#2d3138';
      ctx.fillRect(0, 0, w, h);

      // เกรนพื้นยางมะตอยสมจริง
      let s = 123456;
      for (let i = 0; i < 6500; i++) {
        s = (s * 1664525 + 1013904223) >>> 0;
        const px = s % w;
        s = (s * 1664525 + 1013904223) >>> 0;
        const py = s % h;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.08)';
        ctx.fillRect(px, py, 2, 2);
      }

      // โซนลานกระเบื้องอิฐหน้าประตูโรงเรียนด้านบนกลาง (แบบ Sacred Gate ใน RAN Online)
      const px0 = 260;
      const pw = 504;
      const ph = 185;
      ctx.fillStyle = '#5c4740';
      ctx.fillRect(px0, 0, pw, ph);
      for (let r = 0; r < 14; r++) {
        for (let c = 0; c < 26; c++) {
          const bx = px0 + c * 20 + (r % 2) * 10;
          const by = r * 13;
          if (bx > px0 + pw - 14) continue;
          ctx.fillStyle = (r + c) % 3 === 0 ? '#6e5248' : (r + c) % 2 === 0 ? '#59423a' : '#4a3833';
          ctx.fillRect(bx, by, 18, 11);
        }
      }
      // ขอบฟุตบาทคอนกรีตรอบลานอิฐ
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 6;
      ctx.strokeRect(px0, 2, pw, ph);

      // เส้นจราจรสีขาว & เส้นเหลืองริมถนนฝั่งซ้ายแบบในรูป RAN Online
      ctx.strokeStyle = 'rgba(234, 179, 8, 0.72)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(28, 0);
      ctx.lineTo(28, h);
      ctx.moveTo(40, 0);
      ctx.lineTo(40, h);
      ctx.stroke();

      // เส้นกรอบจราจรและเส้นแบ่งช่องหน้าลานโรงเรียน
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.55)';
      ctx.lineWidth = 6;
      ctx.strokeRect(260, 212, 504, 240);
      ctx.beginPath();
      ctx.moveTo(512, 212);
      ctx.lineTo(512, 452);
      ctx.stroke();

      // ทางม้าลายขาวฝั่งซ้าย
      ctx.fillStyle = 'rgba(241, 245, 249, 0.62)';
      for (let i = 0; i < 6; i++) {
        ctx.fillRect(92, 224 + i * 36, 128, 18);
      }
      // เส้นประฝั่งขวา
      for (let i = 0; i < 6; i++) {
        ctx.fillRect(816, 224 + i * 36, 110, 16);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createHpBarResources(isBoss: boolean, label?: string): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  tex: THREE.CanvasTexture;
  sprite: THREE.Sprite;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = isBoss ? 84 : 44;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(isBoss ? 3.2 : 1.75, isBoss ? 1.05 : 0.3, 1);
  drawHpBar(ctx, canvas.width, canvas.height, 1, isBoss, label);
  tex.needsUpdate = true;
  return { canvas, ctx, tex, sprite };
}

function drawHpBar(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  ratio: number,
  isBoss: boolean,
  label?: string
): void {
  ctx.clearRect(0, 0, w, h);
  if (isBoss && label) {
    ctx.font = '800 28px "Kanit", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#090b14';
    ctx.strokeText(label, w / 2, 24);
    ctx.fillStyle = '#facc15';
    ctx.fillText(label, w / 2, 24);
  }
  const by = isBoss ? 48 : 10;
  const bh = isBoss ? 22 : 20;
  ctx.fillStyle = 'rgba(9, 11, 20, 0.88)';
  ctx.fillRect(14, by, w - 28, bh);
  ctx.fillStyle = isBoss ? '#e11d48' : '#f43f5e';
  ctx.fillRect(18, by + 4, Math.max(0, (w - 36) * Math.min(1, Math.max(0, ratio))), bh - 8);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, by, w - 28, bh);
}

export class ThreeArena {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;
  public readonly canvas: HTMLCanvasElement;

  private readonly envGroup = new THREE.Group();
  private readonly actorGroup = new THREE.Group();
  private readonly vfx = new ThreeVfx();
  private readonly raycaster = new THREE.Raycaster();
  // ระนาบเล็งระดับเอวตัวละคร (Y=0.9m) ลด Parallax เมื่อวางเมาส์บนตัวศัตรูจากมุมกล้องเฉียงสูง ~46°
  private readonly aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.9);
  private readonly rayNdc = new THREE.Vector2();
  private readonly rayHit = new THREE.Vector3();

  private bundle!: LoadedCharacterBundle;
  private heroActor!: AnimatedActor3D;
  private heroRing!: THREE.Mesh;
  private heroShieldSphere!: THREE.Mesh;
  private heroAimArrow!: THREE.Mesh;
  private heroLastActionTag = '';
  private heroLastActionTimer = 0;
  private heroYaw = 0;

  private enemyVisuals = new Map<string, EnemyVisual3D>();
  private renderedNodeId = '';
  private shakeSeed = 777333;
  private camFocusX = 0;
  private camFocusZ = 0;

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(ARENA_WIDTH, ARENA_HEIGHT, false);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.24;

    this.canvas = this.renderer.domElement;
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.display = 'block';

    // มุมกล้อง 3D เฉียงสูง ~46° สไตล์ RAN Online (เห็นตัวละครใหญ่ชัดเต็มตาพร้อมถนนและประตูโรงเรียน)
    this.camera = new THREE.PerspectiveCamera(38, ARENA_WIDTH / ARENA_HEIGHT, 0.5, 140);
    this.camera.position.set(0, 14.2, 13.8);
    this.camera.lookAt(0, 0.85, 0);

    this.scene.add(this.envGroup);
    this.scene.add(this.actorGroup);
    this.scene.add(this.vfx.root);
  }

  public async init(host: HTMLElement): Promise<void> {
    host.appendChild(this.canvas);
    this.bundle = await loadCharacterBundle();
    this.setupHero();
    this.buildCampusEnvironment('gate_courtyard');
  }

  private setupHero(): void {
    this.heroActor = new AnimatedActor3D('hero', this.bundle, 1.32);
    this.actorGroup.add(this.heroActor.root);

    // วงฐานทองสไตล์เกม Action RPG ใต้เท้าพระเอก
    const ringGeo = new THREE.RingGeometry(0.76, 0.9, 32);
    ringGeo.rotateX(-Math.PI / 2);
    this.heroRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
    );
    this.heroRing.position.y = 0.05;
    this.heroActor.root.add(this.heroRing);

    // ลูกศรบอกทิศเล็งบนพื้น
    const arrowShape = new THREE.ConeGeometry(0.2, 0.48, 4);
    arrowShape.rotateX(Math.PI / 2);
    this.heroAimArrow = new THREE.Mesh(
      arrowShape,
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.92 })
    );
    this.heroAimArrow.position.set(0, 0.12, 1.32);
    this.heroActor.root.add(this.heroAimArrow);

    // เกราะพลัง Iron Counter 3D
    this.heroShieldSphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.5, 20, 16),
      new THREE.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.24,
        wireframe: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.heroShieldSphere.position.y = 1.25;
    this.heroShieldSphere.visible = false;
    this.heroActor.root.add(this.heroShieldSphere);
  }

  private buildCampusEnvironment(nodeId: string): void {
    this.renderedNodeId = nodeId;
    this.vfx.clear();

    const geos = new Set<THREE.BufferGeometry>();
    const mats = new Set<THREE.Material>();
    const texs = new Set<THREE.Texture>();
    while (this.envGroup.children.length > 0) {
      const obj = this.envGroup.children[0];
      this.envGroup.remove(obj);
      obj.traverse((c) => {
        if (c instanceof THREE.Light) {
          c.dispose();
        } else if (c instanceof THREE.Mesh) {
          geos.add(c.geometry);
          const ms = Array.isArray(c.material) ? c.material : [c.material];
          for (const m of ms) {
            mats.add(m);
            if ('map' in m && m.map instanceof THREE.Texture) texs.add(m.map);
          }
        }
      });
    }
    geos.forEach((g) => g.dispose());
    texs.forEach((t) => t.dispose());
    mats.forEach((m) => m.dispose());

    const isBoss = nodeId === 'rooftop_boss';
    const isSoccer = nodeId === 'soccer_field';
    const isCafe = nodeId === 'cafeteria';

    const skyHex = isBoss ? 0x1b0714 : isSoccer ? 0x071920 : isCafe ? 0x190e24 : 0x0d1426;
    this.scene.background = new THREE.Color(skyHex);
    this.scene.fog = new THREE.FogExp2(skyHex, 0.017);

    // แสงสว่าง 3D หลัก + แสงสะท้อนท้องฟ้ายามค่ำ + เงาตกกระทบจริงบนถนน
    const hemi = new THREE.HemisphereLight(isBoss ? 0xfda4af : 0xbfdbfe, 0x273549, 1.15);
    this.envGroup.add(hemi);

    const dirLight = new THREE.DirectionalLight(isBoss ? 0xffa8b8 : 0xfff7e2, 1.95);
    dirLight.position.set(10, 22, 12);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(2048, 2048);
    dirLight.shadow.camera.near = 2;
    dirLight.shadow.camera.far = 65;
    dirLight.shadow.camera.left = -22;
    dirLight.shadow.camera.right = 22;
    dirLight.shadow.camera.top = 16;
    dirLight.shadow.camera.bottom = -16;
    dirLight.shadow.bias = -0.0005;
    this.envGroup.add(dirLight);

    // พื้นลานโรงเรียน 3D (ถนนแอสฟัลต์ + ทางม้าลาย + ลานกระเบื้องอิฐแบบในรูป RAN Online!)
    const groundTex = createRanCampusGroundTexture(isBoss, isSoccer);
    const groundGeo = new THREE.PlaneGeometry(36, 22);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      map: groundTex,
      roughness: 0.78,
      metalness: 0.08
    });
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.receiveShadow = true;
    this.envGroup.add(ground);

    // อาคารเรียน RAN Academy + เสาไฟถนน + ซุ้มประตูด้านหลังสนาม (Z = -8.5)
    const wallMat = new THREE.MeshStandardMaterial({ color: isBoss ? 0x261522 : 0x1d2538, roughness: 0.85 });
    const trimMat = new THREE.MeshStandardMaterial({ color: isBoss ? 0xe11d48 : 0x38bdf8, emissive: isBoss ? 0xe11d48 : 0x0284c7, emissiveIntensity: 0.45 });
    const winWarmMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    const winCoolMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });

    if (!isBoss) {
      // อาคารเรียนซ้าย-กลาง-ขวา
      const buildings: Array<[number, number, number, number]> = [
        [-12, 8, 5.2, -10.5],
        [0, 12, 6.2, -11.2],
        [12, 8, 5.2, -10.5]
      ];
      for (const [bx, bw, bh, bz] of buildings) {
        const bldg = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 3.6), wallMat);
        bldg.position.set(bx, bh * 0.5, bz);
        bldg.receiveShadow = true;
        this.envGroup.add(bldg);

        const roofTrim = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.2, 0.25, 3.8), trimMat);
        roofTrim.position.set(bx, bh + 0.1, bz);
        this.envGroup.add(roofTrim);

        // หน้าต่างห้องเรียนเปิดไฟเรียงเป็นแถว
        const cols = Math.floor(bw / 1.4);
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < cols; c++) {
            const lit = (r * 3 + c * 5 + Math.abs(bx)) % 4 !== 0;
            if (!lit) continue;
            const win = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.65), (r + c) % 3 === 0 ? winCoolMat : winWarmMat);
            win.position.set(bx - bw * 0.42 + c * 1.35, 1.8 + r * 1.65, bz + 1.82);
            this.envGroup.add(win);
          }
        }
      }

      // เสาซุ้มประตูโรงเรียน + ป้ายไฟ RAN ACADEMY
      const pillarMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
      for (const gx of [-3.4, 3.4]) {
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.85, 3.6, 0.85), pillarMat);
        pillar.position.set(gx, 1.8, -7.8);
        pillar.castShadow = true;
        this.envGroup.add(pillar);
      }
      const gateArch = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.75, 0.65), new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5 }));
      gateArch.position.set(0, 3.7, -7.8);
      this.envGroup.add(gateArch);

      // ป้ายไฟนีออนบนซุ้มประตู
      const signCanvas = document.createElement('canvas');
      signCanvas.width = 512;
      signCanvas.height = 96;
      const sctx = signCanvas.getContext('2d')!;
      sctx.fillStyle = '#090d1a';
      sctx.fillRect(0, 0, 512, 96);
      sctx.strokeStyle = '#e11d48';
      sctx.lineWidth = 8;
      sctx.strokeRect(4, 4, 504, 88);
      sctx.font = '900 44px "Orbitron", "Kanit", sans-serif';
      sctx.textAlign = 'center';
      sctx.textBaseline = 'middle';
      sctx.fillStyle = '#facc15';
      sctx.fillText('⚡ RAN ACADEMY', 256, 50);
      const signTex = new THREE.CanvasTexture(signCanvas);
      const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 1.15), new THREE.MeshBasicMaterial({ map: signTex }));
      signMesh.position.set(0, 3.72, -7.45);
      this.envGroup.add(signMesh);

      // รั้วโรงเรียนซ้าย-ขวา
      const fenceBarGeo = new THREE.BoxGeometry(0.1, 1.9, 0.1);
      for (let fx = -15.5; fx <= 15.5; fx += 0.9) {
        if (Math.abs(fx) < 3.6) continue;
        const bar = new THREE.Mesh(fenceBarGeo, pillarMat);
        bar.position.set(fx, 0.95, -7.8);
        this.envGroup.add(bar);
      }
    } else {
      // ด่านบอสดาดฟ้า: พระจันทร์สีเลือดขนาดยักษ์ + รั้วเหล็กขอบดาดฟ้า
      const moon = new THREE.Mesh(
        new THREE.SphereGeometry(3.4, 24, 24),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e })
      );
      moon.position.set(0, 9.5, -18);
      this.envGroup.add(moon);

      const railMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });
      const railTop = new THREE.Mesh(new THREE.BoxGeometry(34, 0.18, 0.18), trimMat);
      railTop.position.set(0, 2.1, -8.2);
      this.envGroup.add(railTop);
      for (let px = -15; px <= 15; px += 3) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.2, 0.22), railMat);
        post.position.set(px, 1.1, -8.2);
        this.envGroup.add(post);
      }
    }

    // 4 เสาโคมไฟถนนส่องแสงจริงลงพื้นแอสฟัลต์
    const lampColor = isBoss ? 0xf43f5e : isSoccer ? 0x38bdf8 : 0xfbbf24;
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.5 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: lampColor });
    for (const lx of [-11.5, -4.8, 4.8, 11.5]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 4.6, 8), poleMat);
      pole.position.set(lx, 2.3, -7.2);
      pole.castShadow = true;
      this.envGroup.add(pole);

      const head = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.24, 0.45), bulbMat);
      head.position.set(lx, 4.6, -6.95);
      this.envGroup.add(head);

      const ptLight = new THREE.PointLight(lampColor, 2.6, 14, 1.4);
      ptLight.position.set(lx, 4.3, -6.2);
      this.envGroup.add(ptLight);
    }
  }

  private createEnemyVisual(en: EnemyState): EnemyVisual3D {
    const scale = en.kind === 'boss' ? 1.65 : en.kind === 'bruiser' ? 1.36 : 1.24;
    const actor = new AnimatedActor3D(en.kind, this.bundle, scale);
    this.actorGroup.add(actor.root);

    const rimColor =
      en.kind === 'boss' ? 0xe11d48 : en.kind === 'bruiser' ? 0xf59e0b : en.kind === 'striker' ? 0x38bdf8 : 0xa855f7;
    const ringGeo = new THREE.RingGeometry(0.6 * scale, 0.72 * scale, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const auraMesh = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: rimColor, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
    );
    auraMesh.position.y = 0.045;
    actor.root.add(auraMesh);

    const isBoss = en.kind === 'boss';
    const hpRes = createHpBarResources(isBoss, isBoss ? '👑 พี่สิงห์เหล็ก' : undefined);
    hpRes.sprite.position.set(0, isBoss ? 3.85 : 2.3 * scale, 0);
    actor.root.add(hpRes.sprite);

    return {
      actor,
      auraMesh,
      hpCanvas: hpRes.canvas,
      hpCtx: hpRes.ctx,
      hpTex: hpRes.tex,
      hpSprite: hpRes.sprite,
      lastHpRatio: 1,
      lastActionTag: '',
      strikeCount: 0
    };
  }

  private syncHero(state: GameState, dt: number, animDt: number): void {
    const p = state.player;
    const wx = logicToWorldX(p.x);
    const wz = logicToWorldZ(p.y);
    this.heroActor.root.position.set(wx, 0, wz);
    // รีเซ็ตความสูงกระโดดก่อนเลือกท่าทุกเฟรม ป้องกันลอยค้างเมื่อ cancel slash3 ด้วย Dash
    this.heroActor.modelRoot.position.y = 0;

    if (state.phase === 'defeat') {
      this.heroActor.play('death', { fade: 0.12, timeScale: 1.0 });
      this.heroActor.setFlash(null);
      this.heroShieldSphere.visible = false;
      this.heroActor.update(dt);
      return;
    }

    // หมุนตัวละคร 3D หันหน้าไปยังทิศวิ่งหรือทิศเล็งโจมตีอย่างนุ่มนวล!
    const speed = Math.hypot(p.vx, p.vy);
    let desiredYaw = this.heroYaw;
    if (p.dashTimer > 0) {
      desiredYaw = Math.atan2(p.dashDirX, p.dashDirY);
    } else if (p.actionAnimTimer > 0) {
      desiredYaw = Math.atan2(Math.cos(p.aimAngle), Math.sin(p.aimAngle));
    } else if (speed > 18) {
      desiredYaw = Math.atan2(p.vx, p.vy);
    } else {
      desiredYaw = Math.atan2(Math.cos(p.aimAngle), Math.sin(p.aimAngle));
    }

    let diff = desiredYaw - this.heroYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.heroYaw += diff * Math.min(1, dt * 16);
    this.heroActor.modelRoot.rotation.y = this.heroYaw;

    // ปรับทิศลูกศรเล็งบนพื้น
    const aimYaw = Math.atan2(Math.cos(p.aimAngle), Math.sin(p.aimAngle));
    this.heroAimArrow.position.set(Math.sin(aimYaw) * 1.32, 0.12, Math.cos(aimYaw) * 1.32);
    this.heroAimArrow.rotation.y = aimYaw;

    // เลือกแอนิเมชัน 3D จริงผ่าน AnimationMixer (Crossfade ลื่น 60fps!)
    let actionTag = 'idle';
    if (p.dashTimer > 0) {
      actionTag = 'dash';
      this.heroActor.play('roll', { fade: 0.06, timeScale: 2.3 });
    } else if (p.actionAnimTimer > 0 && p.actionAnimKind !== 'none') {
      const k = p.actionAnimKind;
      actionTag = `${k}:${Math.ceil(p.actionAnimDuration * 100)}`;
      const isNewTrigger = actionTag !== this.heroLastActionTag || p.actionAnimTimer > this.heroLastActionTimer + 0.001;
      if (k === 'slash1') {
        this.heroActor.play('slash', { fade: 0.06, timeScale: 2.0, forceRestart: isNewTrigger });
      } else if (k === 'slash2') {
        this.heroActor.play('kick_r', { fade: 0.06, timeScale: 1.9, forceRestart: isNewTrigger });
      } else if (k === 'slash3' || k === 'cleave') {
        this.heroActor.play('slash', { fade: 0.06, timeScale: 1.55, forceRestart: isNewTrigger });
        const u = 1 - p.actionAnimTimer / Math.max(0.01, p.actionAnimDuration);
        if (k === 'slash3') {
          this.heroActor.modelRoot.position.y = Math.sin(Math.min(1, u) * Math.PI) * 1.1;
          this.heroActor.modelRoot.rotation.y = this.heroYaw + u * Math.PI * 2;
        }
      } else if (k === 'cyclone') {
        this.heroActor.play('slash', { fade: 0.05, timeScale: 2.1, forceRestart: isNewTrigger });
        const u = 1 - p.actionAnimTimer / Math.max(0.01, p.actionAnimDuration);
        this.heroActor.modelRoot.rotation.y = this.heroYaw + u * Math.PI * 4;
      } else if (k === 'pierce') {
        this.heroActor.play('roll', { fade: 0.05, timeScale: 2.1, forceRestart: isNewTrigger });
      } else if (k === 'cast') {
        this.heroActor.play('cast', { fade: 0.06, timeScale: 1.8, forceRestart: isNewTrigger });
      } else if (k === 'guard') {
        this.heroActor.play('idle_sword', { fade: 0.06, timeScale: 1.0 });
      }
    } else {
      if (speed > 18) {
        actionTag = 'run';
        const runScale = (speed / 280) * 1.25;
        this.heroActor.play('run', { fade: 0.12, timeScale: runScale });
      } else {
        actionTag = 'idle';
        this.heroActor.play('idle_sword', { fade: 0.16, timeScale: 1.0 });
      }
    }
    this.heroLastActionTag = actionTag;
    this.heroLastActionTimer = p.actionAnimTimer;

    // เอฟเฟกต์ Hit Flash / i-frame / เกราะ / Overdrive Aura
    if (p.hitFlashTimer > 0) {
      this.heroActor.setFlash(0xe11d48, 0.85);
    } else if (p.iframeTimer > 0) {
      this.heroActor.setFlash(0x38bdf8, 0.45);
    } else {
      this.heroActor.setFlash(null);
    }

    this.heroShieldSphere.visible = p.shield > 0;
    if (p.shield > 0) this.heroShieldSphere.rotation.y += dt * 1.8;

    const ringMat = this.heroRing.material as THREE.MeshBasicMaterial;
    if (p.overdrive >= p.maxOverdrive) {
      ringMat.color.setHex(0xfacc15);
      const pulse = 1.15 + Math.sin(state.time * 10) * 0.12;
      this.heroRing.scale.setScalar(pulse);
      if (this.heroActor.weaponLight) this.heroActor.weaponLight.color.setHex(0xfacc15);
    } else {
      ringMat.color.setHex(p.hasteTimer > 0 ? 0x4ade80 : 0x38bdf8);
      this.heroRing.scale.setScalar(1);
      if (this.heroActor.weaponLight) this.heroActor.weaponLight.color.setHex(0x38bdf8);
    }

    this.heroActor.update(animDt);
  }

  private syncEnemies(state: GameState, dt: number, animDt: number): void {
    const aliveIds = new Set<string>();
    const px = logicToWorldX(state.player.x);
    const pz = logicToWorldZ(state.player.y);

    for (const en of state.enemies) {
      aliveIds.add(en.id);
      let vis = this.enemyVisuals.get(en.id);
      if (!vis) {
        vis = this.createEnemyVisual(en);
        this.enemyVisuals.set(en.id, vis);
      }

      const wx = logicToWorldX(en.x);
      const wz = logicToWorldZ(en.y);
      vis.actor.root.position.set(wx, 0, wz);

      // หันหน้าเข้าหาผู้เล่น 360 องศาอย่างเป็นธรรมชาติแบบ RAN Online
      const targetYaw = Math.atan2(px - wx, pz - wz);
      let diff = targetYaw - vis.actor.modelRoot.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      vis.actor.modelRoot.rotation.y += diff * Math.min(1, dt * 10);

      // เล่นแอนิเมชัน 3D จริงตามพฤติกรรมศัตรูแต่ละคลาส
      const speed = Math.hypot(en.vx, en.vy);
      let tag = 'idle';
      if (en.stunTimer > 0) {
        tag = 'stun';
        vis.actor.play('hit', { fade: 0.08, timeScale: 0.7 });
      } else if (en.strikeAnimTimer > 0) {
        tag = `strike:${en.strikeKind}`;
        const fresh = tag !== vis.lastActionTag;
        if (fresh) vis.strikeCount += 1;
        let anim: AnimKey = 'slash';
        if (en.kind === 'brawler') anim = vis.strikeCount % 2 === 0 ? 'kick_r' : 'punch_r';
        else if (en.strikeKind === 'dash') anim = 'kick_r';
        else anim = 'slash';
        // ถ้าต่อเนื่องจากท่า windup บนคลิป slash เดียวกัน ให้ฟาดต่อเนื่องเลยไม่ต้องรีเซ็ตกลับเฟรม 0
        const continueFromWindup = vis.lastActionTag === 'windup' && anim === 'slash';
        vis.actor.play(anim, {
          fade: 0.06,
          timeScale: continueFromWindup ? 2.25 : 1.65,
          forceRestart: fresh && !continueFromWindup
        });
      } else if (en.windupTimer > 0) {
        tag = 'windup';
        // ง้างช้าๆ ให้ผู้เล่นอ่านออกก่อนฟาด!
        vis.actor.play(en.kind === 'brawler' ? 'punch_l' : 'slash', { fade: 0.1, timeScale: 0.32 });
      } else if (speed > 12) {
        tag = 'run';
        vis.actor.play('run', { fade: 0.12, timeScale: en.kind === 'striker' ? 1.35 : en.kind === 'boss' ? 0.92 : 1.05 });
      } else {
        tag = 'idle';
        vis.actor.play(en.kind === 'boss' ? 'idle_sword' : 'idle', { fade: 0.15, timeScale: 1.0 });
      }
      vis.lastActionTag = tag;

      if (en.hitFlashTimer > 0) {
        vis.actor.setFlash(0xffffff, 0.85);
      } else if (en.stunTimer > 0) {
        vis.actor.setFlash(0x38bdf8, 0.55);
      } else if (en.windupTimer > 0) {
        vis.actor.setFlash(0xfacc15, 0.35);
      } else if (en.burnTimer > 0) {
        vis.actor.setFlash(0xf97316, 0.4);
      } else {
        vis.actor.setFlash(null);
      }

      if (en.kind === 'boss' && en.bossPhase === 2) {
        const pulse = 1.2 + Math.sin(state.time * 9) * 0.14;
        vis.auraMesh.scale.setScalar(pulse);
        (vis.auraMesh.material as THREE.MeshBasicMaterial).color.setHex(0xfacc15);
      }

      const ratio = en.hp / Math.max(1, en.maxHp);
      if (Math.abs(ratio - vis.lastHpRatio) > 0.005) {
        vis.lastHpRatio = ratio;
        drawHpBar(
          vis.hpCtx,
          vis.hpCanvas.width,
          vis.hpCanvas.height,
          ratio,
          en.kind === 'boss',
          en.kind === 'boss' ? '👑 พี่สิงห์เหล็ก' : undefined
        );
        vis.hpTex.needsUpdate = true;
      }

      vis.actor.update(animDt);
    }

    for (const [id, vis] of this.enemyVisuals) {
      if (!aliveIds.has(id)) {
        this.actorGroup.remove(vis.actor.root);
        vis.actor.dispose();
        vis.auraMesh.geometry.dispose();
        (vis.auraMesh.material as THREE.Material).dispose();
        vis.hpTex.dispose();
        (vis.hpSprite.material as THREE.Material).dispose();
        this.enemyVisuals.delete(id);
      }
    }
  }

  private nextShake(mag: number): number {
    this.shakeSeed = (this.shakeSeed + 0x6d2b79f5) >>> 0;
    const r = ((this.shakeSeed ^ (this.shakeSeed >>> 15)) >>> 0) / 4294967296;
    return (r * 2 - 1) * mag;
  }

  public sync(state: GameState, events: readonly GameEvent[], dt: number): void {
    if (state.currentNodeId !== this.renderedNodeId) {
      this.buildCampusEnvironment(state.currentNodeId);
    }

    for (const ev of events) {
      this.vfx.handleEvent(ev);
    }

    // หยุดเวลาท่าแอนิเมชันระหว่าง Hitstop และคัตอินท่าไม้ตาย Overdrive เพื่อความหนักแน่นสไตล์ Persona 5
    const frozen = state.phase === 'combat' && (state.cutInTimer > 0 || state.hitstopTimer > 0);
    const animDt = frozen ? 0 : dt;

    this.syncHero(state, dt, animDt);
    this.syncEnemies(state, dt, animDt);
    this.vfx.syncTelegraphs(state.telegraphs, state.time);
    this.vfx.syncProjectiles(state.projectiles);
    this.vfx.update(dt, state.time);

    // กล้อง 3D เฉียงสูงสไตล์ RAN Online ตามผู้เล่นอย่างนุ่มนวลพร้อม Screen Shake
    const targetCamX = logicToWorldX(state.player.x) * 0.35;
    const targetCamZ = logicToWorldZ(state.player.y) * 0.25;
    this.camFocusX += (targetCamX - this.camFocusX) * Math.min(1, dt * 5);
    this.camFocusZ += (targetCamZ - this.camFocusZ) * Math.min(1, dt * 5);

    const shake = state.screenShake > 0.3 ? state.screenShake * 0.045 : 0;
    const sx = shake > 0 ? this.nextShake(shake) : 0;
    const sz = shake > 0 ? this.nextShake(shake) : 0;

    this.camera.position.set(this.camFocusX + sx, 14.2, this.camFocusZ + 13.8 + sz);
    this.camera.lookAt(this.camFocusX + sx * 0.4, 0.85, this.camFocusZ - 0.5 + sz * 0.4);

    this.renderer.render(this.scene, this.camera);
  }

  // แปลงพิกัดเมาส์บนจอเป็นพิกัดระดับเอวตัวละคร 3D (Raycasting) แล้วแปลงกลับเข้าพิกัด logic.ts เป๊ะๆ
  public clientToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: ARENA_WIDTH * 0.5, y: ARENA_HEIGHT * 0.5 };

    this.rayNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.rayNdc, this.camera);

    if (this.raycaster.ray.intersectPlane(this.aimPlane, this.rayHit)) {
      return worldToLogic(this.rayHit.x, this.rayHit.z);
    }
    return { x: ARENA_WIDTH * 0.5, y: ARENA_HEIGHT * 0.5 };
  }
}
