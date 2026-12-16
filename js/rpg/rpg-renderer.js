// ตัวเรนเดอร์ 3D ฉบับรีเมคสไตล์ RAN Online ด้วย Three.js r147 (WebGL)
// ออกแบบร่วมกับ Codex: ตัวละครสัดส่วนอนิเมะ 1.8m (Lathe + Capsule + ช่อผม + ใบหน้า Texture + hook .glb),
// โทนค่ำ Dusk Sky Dome + พื้นผิวหยาบ 3-Octave + Bump Map, Additive Slash Ribbons, ประกายออร่าอาวุธ +0..+9,
// Screen Shake และระบบ Dispose ทรัพยากร GPU ครบไม่รั่วหน่วยความจำ
(function (root) {
  'use strict';

  const CONFIG = root.SchoolClashRpgConfig;
  const MAPS = root.SchoolClashRpgMaps;

  // ตัวสุ่มแบบ Seeded สำหรับสร้างพื้นผิวหยาบ 3-Octave (Deterministic)
  function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // สร้าง Value Noise วนซ้ำได้แบบ 3 ระดับ (น้ำหนัก 0.55 / 0.30 / 0.15 ตามสเปก Codex)
  function createTileableNoiseGrid(size, seed) {
    const rand = makeRng(seed);
    const grid = new Float32Array(size * size);
    for (let i = 0; i < grid.length; i++) grid[i] = rand();
    return function sample(u, v) {
      const fx = ((u % 1) + 1) % 1 * size;
      const fy = ((v % 1) + 1) % 1 * size;
      const x0 = Math.floor(fx) % size;
      const y0 = Math.floor(fy) % size;
      const x1 = (x0 + 1) % size;
      const y1 = (y0 + 1) % size;
      const tx = fx - Math.floor(fx);
      const ty = fy - Math.floor(fy);
      const sx = tx * tx * (3 - 2 * tx);
      const sy = ty * ty * (3 - 2 * ty);
      const a = grid[y0 * size + x0];
      const b = grid[y0 * size + x1];
      const c = grid[y1 * size + x0];
      const d = grid[y1 * size + x1];
      return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy;
    };
  }

  function fbm3(n1, n2, n3, u, v) {
    return n1(u, v) * 0.55 + n2(u * 2, v * 2) * 0.30 + n3(u * 4, v * 4) * 0.15;
  }

  function hexToRgb(hex) {
    const v = parseInt(hex.replace('#', ''), 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }

  function clampByte(n) {
    return Math.max(0, Math.min(255, Math.round(n)));
  }

  // สร้างคู่ Albedo (sRGB) + Bump Map (Linear) ขนาด 256x256 แบบหยาบสมจริง
  function buildGrittySurfacePair(THREE, opts) {
    const size = 256;
    const n1 = createTileableNoiseGrid(8, opts.seed);
    const n2 = createTileableNoiseGrid(16, opts.seed + 17);
    const n3 = createTileableNoiseGrid(32, opts.seed + 53);

    const albedoCanvas = document.createElement('canvas');
    albedoCanvas.width = size;
    albedoCanvas.height = size;
    const aCtx = albedoCanvas.getContext('2d');
    const aImg = aCtx.createImageData(size, size);

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d');
    const bImg = bCtx.createImageData(size, size);

    const base = hexToRgb(opts.baseHex);
    const alt = hexToRgb(opts.altHex || opts.baseHex);
    const contrast = opts.contrast || 26;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        let h = fbm3(n1, n2, n3, u, v);
        let mix = 0;
        let seamDark = 0;

        if (opts.pattern === 'stone') {
          const row = Math.floor(v * 4);
          const offU = (u + (row % 2) * 0.25) % 1;
          const cellX = (offU * 4) % 1;
          const cellY = (v * 4) % 1;
          if (cellX < 0.055 || cellY < 0.055) {
            seamDark = 0.35;
            h *= 0.35;
          } else {
            mix = ((Math.floor(offU * 4) + row * 3) % 3) * 0.28;
          }
        } else if (opts.pattern === 'wood') {
          const plankY = (v * 8) % 1;
          const plankIdx = Math.floor(v * 8);
          const grain = fbm3(n1, n2, n3, u * 0.5 + plankIdx * 0.19, v * 5.0);
          h = h * 0.35 + grain * 0.65;
          if (plankY < 0.06 || ((u + (plankIdx % 2) * 0.5) % 1) < 0.014) {
            seamDark = 0.42;
            h *= 0.3;
          }
          mix = (plankIdx % 2) * 0.3;
        } else if (opts.pattern === 'terrazzo') {
          const tx = (u * 4) % 1;
          const ty = (v * 4) % 1;
          const checker = (Math.floor(u * 4) + Math.floor(v * 4)) % 2;
          mix = checker * 0.45;
          if (tx < 0.035 || ty < 0.035) {
            seamDark = 0.36;
            h *= 0.35;
          }
        } else if (opts.pattern === 'asphalt') {
          if (Math.abs(h - 0.52) < 0.012 && n3(u * 3, v * 3) > 0.62) {
            seamDark = 0.32;
            h *= 0.35;
          }
        } else if (opts.pattern === 'grass') {
          mix = h > 0.62 ? 0.6 : 0;
        }

        const delta = (h - 0.5) * contrast * 2;
        const r = (base[0] * (1 - mix) + alt[0] * mix + delta) * (1 - seamDark);
        const g = (base[1] * (1 - mix) + alt[1] * mix + delta) * (1 - seamDark);
        const b = (base[2] * (1 - mix) + alt[2] * mix + delta) * (1 - seamDark);

        const idx = (y * size + x) * 4;
        aImg.data[idx] = clampByte(r);
        aImg.data[idx + 1] = clampByte(g);
        aImg.data[idx + 2] = clampByte(b);
        aImg.data[idx + 3] = 255;

        const bv = clampByte(h * 255);
        bImg.data[idx] = bv;
        bImg.data[idx + 1] = bv;
        bImg.data[idx + 2] = bv;
        bImg.data[idx + 3] = 255;
      }
    }

    aCtx.putImageData(aImg, 0, 0);
    bCtx.putImageData(bImg, 0, 0);

    const map = new THREE.CanvasTexture(albedoCanvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.encoding = THREE.sRGBEncoding;
    if (opts.repeatX && opts.repeatY) map.repeat.set(opts.repeatX, opts.repeatY);
    map.needsUpdate = true;

    const bump = new THREE.CanvasTexture(bumpCanvas);
    bump.wrapS = THREE.RepeatWrapping;
    bump.wrapT = THREE.RepeatWrapping;
    bump.encoding = THREE.LinearEncoding;
    if (opts.repeatX && opts.repeatY) bump.repeat.set(opts.repeatX, opts.repeatY);
    bump.needsUpdate = true;

    return { map: map, bump: bump };
  }

  // สร้าง Texture ใบหน้าอนิเมะ (หันด้าน +Z บนทรงกลมหัว)
  function createFaceTexture(THREE, variant) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    const isBully = variant === 'bully';

    // พื้นผิวหน้า
    ctx.fillStyle = isBully ? '#dfb08c' : '#f1c6a4';
    ctx.fillRect(0, 0, 256, 256);

    // เงาใต้คางและแก้ม
    const grad = ctx.createLinearGradient(0, 80, 0, 240);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(120,65,40,0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 80, 256, 160);

    // ตำแหน่งหน้าบน Equirectangular Sphere: ด้าน +Z อยู่ที่ u=0.25 (x=64) หรือหมุนหัวให้ u=0.5 (x=128) หัน +Z
    const cx = 128;
    const ey = 128;

    // ดวงตาคมสไตล์ RAN Online
    for (const side of [-1, 1]) {
      const ex = cx + side * 22;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(ex, ey, 11, isBully ? 6 : 8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isBully ? '#7f1d1d' : '#1e3a8a';
      ctx.beginPath();
      ctx.arc(ex, ey, isBully ? 5 : 6.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ex - 2, ey - 2.2, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // ขอบตาบน + คิ้วเข้ม
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(ex - 12, ey - 5);
      ctx.quadraticCurveTo(ex, ey - 10, ex + 12, ey - 5);
      ctx.stroke();

      ctx.lineWidth = 3.5;
      ctx.beginPath();
      if (isBully) {
        ctx.moveTo(ex - side * 12, ey - 12);
        ctx.lineTo(ex + side * 11, ey - 18);
      } else {
        ctx.moveTo(ex - 11, ey - 15);
        ctx.lineTo(ex + 11, ey - 16);
      }
      ctx.stroke();
    }

    // จมูก & ปาก
    ctx.strokeStyle = 'rgba(110, 62, 42, 0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx, ey + 8);
    ctx.lineTo(cx - 2, ey + 18);
    ctx.stroke();

    ctx.strokeStyle = '#6b2c2c';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    if (isBully) {
      ctx.moveTo(cx - 11, ey + 30);
      ctx.quadraticCurveTo(cx, ey + 26, cx + 11, ey + 31);
    } else {
      ctx.moveTo(cx - 9, ey + 28);
      ctx.quadraticCurveTo(cx, ey + 32, cx + 9, ey + 28);
    }
    ctx.stroke();

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  // สร้าง Texture ชุดนักเรียน/แจ็คเก็ต/เกราะอกบนลำตัว Lathe (มีปกเสื้อ, เนกไท, กระเป๋า, ตะเข็บ)
  function createOutfitTexture(THREE, shirtHex, accentHex, style) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');

    ctx.fillStyle = shirtHex;
    ctx.fillRect(0, 0, 256, 256);

    // เงารอยยับเสื้อและตะเข็บด้านข้าง
    const shade = ctx.createLinearGradient(0, 0, 0, 256);
    shade.addColorStop(0, 'rgba(255,255,255,0.08)');
    shade.addColorStop(0.55, 'rgba(0,0,0,0.02)');
    shade.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 256, 256);

    // ด้านหน้าอก (u=0.5 → x=128)
    const cx = 128;
    // แนวกระดุม / ซิปเสื้อ
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx, 24);
    ctx.lineTo(cx, 240);
    ctx.stroke();

    // ปกเสื้อคอวี
    ctx.fillStyle = style === 'kendo' ? '#0f172a' : '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(cx - 34, 18);
    ctx.lineTo(cx, 72);
    ctx.lineTo(cx + 34, 18);
    ctx.closePath();
    ctx.fill();

    // เนกไท / แถบเกราะหน้าอก
    ctx.fillStyle = accentHex;
    if (style === 'kendo') {
      ctx.fillRect(cx - 46, 62, 92, 118);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 4;
      ctx.strokeRect(cx - 46, 62, 92, 118);
      for (let sy = 86; sy <= 156; sy += 24) {
        ctx.beginPath();
        ctx.moveTo(cx - 44, sy);
        ctx.lineTo(cx + 44, sy);
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      ctx.moveTo(cx - 8, 36);
      ctx.lineTo(cx + 8, 36);
      ctx.lineTo(cx + 12, 178);
      ctx.lineTo(cx, 200);
      ctx.lineTo(cx - 12, 178);
      ctx.closePath();
      ctx.fill();
      // กระเป๋าเสื้อด้านซ้าย + ตราโรงเรียน
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.lineWidth = 2;
      ctx.strokeRect(cx + 22, 82, 26, 28);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(cx + 28, 90, 12, 8);
    }

    // เข็มขัดช่วงเอวล่าง
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 224, 256, 32);
    ctx.fillStyle = '#d4af37';
    ctx.fillRect(cx - 14, 228, 28, 22);

    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  // สร้าง Dusk Sky Dome Gradient (ขอบฟ้า #49546c → กลางฟ้า #23324f → ยอดฟ้า #0c142b)
  function createDuskSkyTexture(THREE) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 256;
    const ctx = c.getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0.0, '#091024');
    grad.addColorStop(0.32, '#172542');
    grad.addColorStop(0.50, '#2a3c5e');
    grad.addColorStop(0.56, '#56596e');
    grad.addColorStop(0.62, '#6b5356'); // แสงเย็นอมส้มหม่นตรงขอบฟ้าสไตล์ RAN Online
    grad.addColorStop(0.75, '#1e2533');
    grad.addColorStop(1.0, '#0f141e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  // สร้าง Sprite วงแสงนุ่มสำหรับอนุภาคออร่าอาวุธและประกายกระทบ
  function createGlowParticleTexture(THREE) {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.8)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.22)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  // สร้างป้ายข้อความ 3D แบบ Canvas
  function createSignTexture(THREE, title, subtitle, bgHex, borderHex, titleHex) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 192;
    const ctx = c.getContext('2d');
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = borderHex;
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, 500, 180);
    ctx.textAlign = 'center';
    ctx.fillStyle = titleHex || '#facc15';
    ctx.font = subtitle ? 'bold 34px Kanit, sans-serif' : 'bold 54px Kanit, sans-serif';
    ctx.fillText(title, 256, subtitle ? 86 : 114);
    if (subtitle) {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
      ctx.font = '20px Kanit, sans-serif';
      ctx.fillText(subtitle, 256, 138);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;
    tex.needsUpdate = true;
    return tex;
  }

  // สร้าง Ribbon คลื่นดาบ/สกิล 24 ช่วงแบบ Dynamic BufferGeometry + Vertex Colors (สเปก Codex)
  function createSlashRibbonGeometry(THREE, innerR, outerR, arcRad, segments, coreHex, edgeHex) {
    const segs = segments || 24;
    const vertsPerRing = segs + 1;
    // 3 แถวรัศมี: ขอบในจาง -> แกนกลางสว่างจ้า -> ขอบนอกสีสดฟุ้ง
    const positions = new Float32Array(vertsPerRing * 3 * 3);
    const colors = new Float32Array(vertsPerRing * 3 * 3);
    const indices = [];

    const cCore = new THREE.Color(coreHex || '#e7f8ff');
    const cEdge = new THREE.Color(edgeHex || '#38bdf8');
    const midR = innerR + (outerR - innerR) * 0.62;

    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const theta = -arcRad * 0.5 + u * arcRad;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const tipFade = Math.pow(Math.sin(Math.PI * u), 0.65);

      const radii = [innerR, midR, outerR];
      const yOff = [0.02, 0.06, -0.02];
      for (let r = 0; r < 3; r++) {
        const vi = i * 3 + r;
        positions[vi * 3] = sinT * radii[r];
        positions[vi * 3 + 1] = yOff[r];
        positions[vi * 3 + 2] = cosT * radii[r];

        const col = r === 1 ? cCore : cEdge;
        const mult = r === 1 ? (1.0 * tipFade) : (r === 0 ? 0.16 * tipFade : 0.68 * tipFade);
        colors[vi * 3] = col.r * mult;
        colors[vi * 3 + 1] = col.g * mult;
        colors[vi * 3 + 2] = col.b * mult;
      }
    }

    for (let i = 0; i < segs; i++) {
      const a0 = i * 3;
      const b0 = (i + 1) * 3;
      indices.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
      indices.push(a0 + 1, b0 + 1, a0 + 2, b0 + 1, b0 + 2, a0 + 2);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);
    return geo;
  }

  // สร้างโมเดลนักเรียน 3D สัดส่วนสมจริงสไตล์ RAN Online (สูง 1.80m, ไร้กล่อง Minecraft!)
  function createStudentRig(THREE, assets, opts) {
    const rootGroup = new THREE.Group();
    const scale = opts.scale || 1.0;
    rootGroup.scale.set(scale, scale, scale);

    const proceduralGroup = new THREE.Group();
    rootGroup.add(proceduralGroup);

    const bodyPivot = new THREE.Group();
    proceduralGroup.add(bodyPivot);

    const skinMat = new THREE.MeshStandardMaterial({
      color: opts.skinColor || 0xf0c29e,
      roughness: 0.62,
      metalness: 0.04
    });
    const torsoMat = new THREE.MeshStandardMaterial({
      map: opts.outfitTex || assets.outfitStd,
      roughness: 0.62,
      metalness: 0.08
    });
    const sleeveMat = new THREE.MeshStandardMaterial({
      color: opts.sleeveColor || 0xeef2f7,
      roughness: 0.65
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: opts.pantsColor || 0x161c28,
      roughness: 0.78
    });
    const shoeMat = new THREE.MeshStandardMaterial({
      color: 0x0b0f17,
      roughness: 0.55,
      metalness: 0.15
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: opts.hairColor || 0x151a24,
      roughness: 0.48,
      metalness: 0.12
    });
    const faceMat = new THREE.MeshStandardMaterial({
      map: opts.faceTex || assets.faceHero,
      roughness: 0.58
    });

    // 1) ลำตัวทรงอนาโตมี่ด้วย LatheGeometry 12 segments (ไหล่กว้าง 0.43 -> เอวสอบ -> สะโพก)
    const torsoProfile = [
      new THREE.Vector2(0.01, 0.90),
      new THREE.Vector2(0.165, 0.93),
      new THREE.Vector2(0.145, 1.08),
      new THREE.Vector2(0.195, 1.32),
      new THREE.Vector2(0.215, 1.44),
      new THREE.Vector2(0.085, 1.48),
      new THREE.Vector2(0.01, 1.49)
    ];
    const torsoGeo = new THREE.LatheGeometry(torsoProfile, 12);
    const torso = new THREE.Mesh(torsoGeo, torsoMat);
    torso.scale.set(1.0, 1.0, 0.68); // อกแบนธรรมชาติไม่กลมเหมือนถัง
    torso.rotation.y = -Math.PI * 0.5; // จัด u=0.5 (ปกเสื้อ+เนกไท) หันไปทาง +Z
    torso.castShadow = true;
    bodyPivot.add(torso);

    // ชายเสื้อโค้ตคลุมสะโพกสำหรับรุ่นพี่เกเร
    if (opts.openCoat) {
      const coatGeo = new THREE.CylinderGeometry(0.17, 0.23, 0.38, 12, 1, true, 0.35, Math.PI * 1.78);
      const coat = new THREE.Mesh(coatGeo, new THREE.MeshStandardMaterial({
        color: 0x191a2e,
        roughness: 0.72,
        side: THREE.DoubleSide
      }));
      coat.position.set(0, 0.86, 0);
      coat.rotation.y = Math.PI;
      coat.castShadow = true;
      bodyPivot.add(coat);
    }

    // 2) คอ + ศีรษะรูปไข่ + ใบหน้าอนิเมะ + ทรงผมช่อแหลมสไตล์ RAN Online
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.062, 0.12, 10), skinMat);
    neck.position.set(0, 1.50, 0);
    bodyPivot.add(neck);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.66, 0.01);
    bodyPivot.add(headGroup);

    const headSphere = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), faceMat);
    headSphere.scale.set(0.128, 0.146, 0.132);
    headSphere.rotation.y = -Math.PI * 0.5; // จัดหน้าตาที่ u=0.5 หันด้าน +Z
    headSphere.castShadow = true;
    headGroup.add(headSphere);

    // ครอบผมด้านบน-หลัง
    const hairCap = new THREE.Mesh(
      new THREE.SphereGeometry(1.07, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
      hairMat
    );
    hairCap.scale.set(0.132, 0.148, 0.138);
    hairCap.position.set(0, 0.015, -0.01);
    hairCap.rotation.x = -0.22;
    hairCap.castShadow = true;
    headGroup.add(hairCap);

    // ช่อผมหน้าม้าและปลายผมแหลม 6 ช่อ
    const spikeGeo = new THREE.ConeGeometry(0.042, 0.145, 5);
    const spikes = [
      { x: -0.075, y: 0.07, z: 0.11, rx: 0.55, rz: 0.35 },
      { x: -0.02, y: 0.08, z: 0.125, rx: 0.65, rz: 0.08 },
      { x: 0.045, y: 0.075, z: 0.12, rx: 0.60, rz: -0.22 },
      { x: 0.095, y: 0.05, z: 0.08, rx: 0.45, rz: -0.5 },
      { x: -0.06, y: 0.02, z: -0.12, rx: -0.6, rz: 0.25 },
      { x: 0.06, y: 0.02, z: -0.12, rx: -0.6, rz: -0.25 }
    ];
    for (let i = 0; i < spikes.length; i++) {
      const sp = spikes[i];
      const m = new THREE.Mesh(spikeGeo, hairMat);
      m.position.set(sp.x, sp.y, sp.z);
      m.rotation.set(sp.rx, 0, sp.rz);
      headGroup.add(m);
    }

    if (opts.headbandColor) {
      const bandMat = new THREE.MeshStandardMaterial({
        color: opts.headbandColor,
        emissive: opts.headbandColor,
        emissiveIntensity: 0.45,
        roughness: 0.4
      });
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.136, 0.018, 8, 18), bandMat);
      band.rotation.x = Math.PI / 2;
      band.position.set(0, 0.055, 0);
      headGroup.add(band);
      // ชายผ้าคาดหัวสะบัดด้านหลัง
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.24, 4), bandMat);
      tail.position.set(0.03, 0.01, -0.18);
      tail.rotation.x = -1.15;
      headGroup.add(tail);
    }

    // 3) ขาซ้าย-ขวาแบบ CapsuleGeometry ข้อต่อ สะโพก → เข่า → รองเท้า
    function buildLeg(sideX) {
      const hipPivot = new THREE.Group();
      hipPivot.position.set(sideX, 0.92, 0);

      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.28, 3, 8), pantsMat);
      thigh.position.set(0, -0.21, 0);
      thigh.castShadow = true;
      hipPivot.add(thigh);

      const kneePivot = new THREE.Group();
      kneePivot.position.set(0, -0.43, 0);
      hipPivot.add(kneePivot);

      const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.30, 3, 8), pantsMat);
      shin.position.set(0, -0.21, 0);
      shin.castShadow = true;
      kneePivot.add(shin);

      const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.13, 3, 8), shoeMat);
      shoe.rotation.x = Math.PI / 2;
      shoe.position.set(0, -0.44, 0.045);
      kneePivot.add(shoe);

      bodyPivot.add(hipPivot);
      return { hip: hipPivot, knee: kneePivot };
    }
    const leftLeg = buildLeg(-0.105);
    const rightLeg = buildLeg(0.105);

    // 4) แขนซ้าย-ขวาแบบ CapsuleGeometry ข้อต่อ ไหล่ → ศอก → มือ (มี hand_l / hand_r socket)
    function buildArm(sideX) {
      const shoulderPivot = new THREE.Group();
      shoulderPivot.position.set(sideX, 1.40, 0);

      const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.18, 3, 8), sleeveMat);
      upperArm.position.set(0, -0.14, 0);
      upperArm.castShadow = true;
      shoulderPivot.add(upperArm);

      const elbowPivot = new THREE.Group();
      elbowPivot.position.set(0, -0.28, 0);
      shoulderPivot.add(elbowPivot);

      const foreArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.18, 3, 8), skinMat);
      foreArm.position.set(0, -0.13, 0);
      foreArm.castShadow = true;
      elbowPivot.add(foreArm);

      const handSocket = new THREE.Group();
      handSocket.position.set(0, -0.27, 0.02);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), skinMat);
      handSocket.add(hand);
      elbowPivot.add(handSocket);

      bodyPivot.add(shoulderPivot);
      return { shoulder: shoulderPivot, elbow: elbowPivot, hand: handSocket };
    }
    const leftArm = buildArm(-0.245);
    const rightArm = buildArm(0.245);

    // เงาสัมผัส + วงแหวนใต้เท้า
    const contactShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.46, 18),
      new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.45, depthWrite: false })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.02;
    rootGroup.add(contactShadow);

    const footRing = new THREE.Mesh(
      new THREE.RingGeometry(0.44, 0.52, 24),
      new THREE.MeshBasicMaterial({
        color: opts.ringColor || 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.52,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    footRing.rotation.x = -Math.PI / 2;
    footRing.position.y = 0.028;
    rootGroup.add(footRing);

    return {
      root: rootGroup,
      proceduralGroup: proceduralGroup,
      externalVisual: null,
      mixer: null,
      bodyPivot: bodyPivot,
      headGroup: headGroup,
      torsoMat: torsoMat,
      sleeveMat: sleeveMat,
      leftLeg: leftLeg,
      rightLeg: rightLeg,
      leftArm: leftArm,
      rightArm: rightArm,
      hand_l: leftArm.hand,
      hand_r: rightArm.hand,
      footRing: footRing,
      flashMaterials: [torsoMat, sleeveMat, skinMat]
    };
  }

  // Hook เตรียมรองรับโมเดลคนจริง .glb ในอนาคต (ทางเลือก B — y=0, หัน +Z, ค้นหา hand_r/hand_l อัตโนมัติ)
  function attachVisual(THREE, rig, asset) {
    if (!rig || !asset || !asset.scene) return false;
    if (rig.externalVisual && rig.externalVisual.parent) {
      rig.externalVisual.parent.remove(rig.externalVisual);
    }
    rig.proceduralGroup.visible = false;
    rig.externalVisual = asset.scene;
    rig.root.add(asset.scene);

    const foundR = asset.scene.getObjectByName('hand_r');
    const foundL = asset.scene.getObjectByName('hand_l');
    if (foundR) rig.hand_r = foundR;
    if (foundL) rig.hand_l = foundL;

    if (Array.isArray(asset.animations) && asset.animations.length > 0 && THREE.AnimationMixer) {
      rig.mixer = new THREE.AnimationMixer(asset.scene);
      rig.mixer.clipAction(asset.animations[0]).play();
    }
    return true;
  }

  // สร้างอาวุธ 3 สายทรงสมจริง (ดาบโค้ง RAN, หอกใบหอก, สนับมือหุ้มเกราะ) + ออร่าเรืองแสง
  function attachPlayerWeapons(THREE, rig) {
    const bladeMetalMat = new THREE.MeshStandardMaterial({
      color: 0xdbe5f2,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.45,
      metalness: 0.82,
      roughness: 0.22
    });
    const auraShellMat = new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const hiltMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.38 });
    const guardMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, metalness: 0.85, roughness: 0.28 });

    // 1) สนับมือหุ้มเกราะทั้งสองมือ (Fist)
    function makeGauntlet() {
      const g = new THREE.Group();
      const shell = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.14, 3, 8), hiltMat);
      shell.position.set(0, 0.04, 0.01);
      const knuckle = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.11, 3, 8), bladeMetalMat);
      knuckle.rotation.z = Math.PI / 2;
      knuckle.position.set(0, -0.02, 0.055);
      const glowBand = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.016, 6, 14), auraShellMat);
      glowBand.rotation.x = Math.PI / 2;
      glowBand.position.set(0, 0.03, 0);
      g.add(shell, knuckle, glowBand);
      return g;
    }
    const fistRight = makeGauntlet();
    const fistLeft = makeGauntlet();
    rig.hand_r.add(fistRight);
    rig.hand_l.add(fistLeft);

    // 2) ดาบโค้งใหญ่สไตล์ RAN Online (ExtrudeGeometry ยาว 1.42 โก่ง 0.12)
    const swordGroup = new THREE.Group();
    swordGroup.rotation.x = Math.PI * 0.46;
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.028, 0.30, 8), hiltMat);
    grip.position.set(0, -0.04, 0);
    const guard = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.085, 0.036, 8), guardMat);
    guard.scale.set(1.3, 1, 0.55);
    guard.position.set(0, 0.12, 0);

    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-0.045, 0);
    bladeShape.quadraticCurveTo(-0.08, 0.72, -0.02, 1.32);
    bladeShape.lineTo(0.12, 1.42);
    bladeShape.quadraticCurveTo(0.05, 0.72, 0.045, 0);
    bladeShape.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.028,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2
    });
    bladeGeo.center();
    const swordBlade = new THREE.Mesh(bladeGeo, bladeMetalMat);
    swordBlade.position.set(0, 0.84, 0);
    swordBlade.castShadow = true;

    const swordAura = new THREE.Mesh(bladeGeo, auraShellMat);
    swordAura.position.copy(swordBlade.position);
    swordAura.scale.set(1.22, 1.03, 1.75);

    const swordTipAnchor = new THREE.Object3D();
    swordTipAnchor.position.set(0.04, 1.45, 0);
    swordGroup.add(grip, guard, swordBlade, swordAura, swordTipAnchor);
    rig.hand_r.add(swordGroup);

    // 3) หอกสายฟ้าโรงเรียน (ด้าม 8 ด้าน 2.35m + ปลายใบหอก Extrude)
    const spearGroup = new THREE.Group();
    spearGroup.rotation.x = Math.PI * 0.50;
    const spearShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.030, 2.15, 8), hiltMat);
    spearShaft.position.set(0, 0.72, 0);
    const spearCollar = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.015, 6, 12), guardMat);
    spearCollar.rotation.x = Math.PI / 2;
    spearCollar.position.set(0, 1.78, 0);

    const tipShape = new THREE.Shape();
    tipShape.moveTo(0, 0);
    tipShape.lineTo(-0.085, 0.14);
    tipShape.lineTo(0, 0.56);
    tipShape.lineTo(0.085, 0.14);
    tipShape.closePath();
    const tipGeo = new THREE.ExtrudeGeometry(tipShape, { depth: 0.024, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1 });
    tipGeo.center();
    const spearTip = new THREE.Mesh(tipGeo, bladeMetalMat);
    spearTip.position.set(0, 2.06, 0);
    const spearAura = new THREE.Mesh(tipGeo, auraShellMat);
    spearAura.position.copy(spearTip.position);
    spearAura.scale.set(1.28, 1.06, 1.85);

    const spearTipAnchor = new THREE.Object3D();
    spearTipAnchor.position.set(0, 2.24, 0);
    spearGroup.add(spearShaft, spearCollar, spearTip, spearAura, spearTipAnchor);
    rig.hand_r.add(spearGroup);

    // แสงเรืองจากอาวุธเมื่อตีบวก +4 ขึ้นไป
    const weaponLight = new THREE.PointLight(0x7dd3fc, 0, 6.0);
    weaponLight.position.set(0.35, 1.15, 0.65);
    rig.root.add(weaponLight);

    rig.weapons = {
      fistRight: fistRight,
      fistLeft: fistLeft,
      sword: swordGroup,
      spear: spearGroup,
      swordTipAnchor: swordTipAnchor,
      spearTipAnchor: spearTipAnchor,
      bladeMetalMat: bladeMetalMat,
      auraShellMat: auraShellMat,
      weaponLight: weaponLight
    };
  }

  // สร้างหุ่นไม้ฝึก (Wood Doll) ทรงกลึงสมจริงแบบ RAN Online
  function createWoodDollRig(THREE) {
    const g = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x6e4726, roughness: 0.88 });
    const wrapMat = new THREE.MeshStandardMaterial({ color: 0xb6955f, roughness: 0.94 });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x5c6472, roughness: 0.92 });
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0x3b2614, roughness: 0.95 });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.66, 0.16, 14), stoneMat);
    base.position.y = 0.08;
    base.receiveShadow = true;
    g.add(base);

    const bodyPivot = new THREE.Group();
    bodyPivot.position.y = 0.16;
    g.add(bodyPivot);

    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.13, 1.74, 10), woodMat);
    post.position.y = 0.87;
    post.castShadow = true;
    bodyPivot.add(post);

    const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.20, 0.68, 12), wrapMat);
    straw.position.y = 1.08;
    straw.castShadow = true;
    bodyPivot.add(straw);

    for (const ry of [0.84, 1.08, 1.32]) {
      const rope = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.02, 6, 14), ropeMat);
      rope.rotation.x = Math.PI / 2;
      rope.position.y = ry;
      bodyPivot.add(rope);
    }

    const crossBar = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.96, 3, 8), woodMat);
    crossBar.rotation.z = Math.PI / 2;
    crossBar.position.y = 1.24;
    crossBar.castShadow = true;
    bodyPivot.add(crossBar);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 8), wrapMat);
    head.scale.set(0.95, 1.1, 0.95);
    head.position.y = 1.72;
    head.castShadow = true;
    bodyPivot.add(head);

    return { root: g, bodyPivot: bodyPivot, isDummy: true, flashMaterials: [woodMat, wrapMat] };
  }

  // เก้าอี้เหล็กพับทรงสมจริงสำหรับรุ่นพี่เกเรเฝ้าห้อง 2/1
  function createFoldingChairProp(THREE) {
    const g = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.78, roughness: 0.28 });
    const seatMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 });
    const frameL = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.82, 6), steelMat);
    frameL.position.set(-0.22, 0.34, 0);
    const frameR = frameL.clone();
    frameR.position.set(0.22, 0.34, 0);
    const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.46, 6), steelMat);
    topBar.rotation.z = Math.PI / 2;
    topBar.position.set(0, 0.74, 0);
    const backRest = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.24, 0.03), seatMat);
    backRest.position.set(0, 0.60, 0);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.36, 0.035), seatMat);
    seat.position.set(0, 0.24, 0.03);
    g.add(frameL, frameR, topBar, backRest, seat);
    g.rotation.x = Math.PI * 0.44;
    return g;
  }

  // สร้างประตูวาร์ปเรืองแสงสไตล์ Urban Sci-Fi / RAN
  function createDoorPortalMesh(THREE, rect, colorHex) {
    const g = new THREE.Group();
    const cx = (rect.minX + rect.maxX) * 0.5;
    const cz = (rect.minZ + rect.maxZ) * 0.5;
    const w = Math.max(1.8, rect.maxX - rect.minX);
    const d = Math.max(1.2, rect.maxZ - rect.minZ);
    g.position.set(cx, 0, cz);

    const pad = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false
      })
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.y = 0.035;
    g.add(pad);

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: colorHex,
      emissiveIntensity: 0.72,
      metalness: 0.7,
      roughness: 0.3
    });
    const pillarGeo = new THREE.CylinderGeometry(0.08, 0.10, 2.75, 8);
    const leftP = new THREE.Mesh(pillarGeo, frameMat);
    leftP.position.set(-w * 0.45, 1.375, -d * 0.35);
    const rightP = new THREE.Mesh(pillarGeo, frameMat);
    rightP.position.set(w * 0.45, 1.375, -d * 0.35);
    const topP = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.16, 0.18), frameMat);
    topP.position.set(0, 2.72, -d * 0.35);
    g.add(leftP, rightP, topP);

    return g;
  }

  // ตัวช่วย Dispose ทรัพยากร GPU อย่างปลอดภัย (ไม่แตะ shared assets และกัน dispose ซ้ำ — Codex P0)
  function disposeObject3D(rootObj, sharedSet) {
    if (!rootObj) return;
    const disposedGeo = new Set();
    const disposedMat = new Set();
    const disposedTex = new Set();
    rootObj.traverse(function (child) {
      // คืน instanceMatrix GPU buffer ของ InstancedMesh ใน Three.js r147 (Codex P0)
      if (child.isInstancedMesh && typeof child.dispose === 'function' && !sharedSet.has(child)) {
        child.dispose();
      }
      if (child.geometry && !sharedSet.has(child.geometry) && !disposedGeo.has(child.geometry)) {
        disposedGeo.add(child.geometry);
        child.geometry.dispose();
      }
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i];
          if (!m || sharedSet.has(m) || disposedMat.has(m)) continue;
          disposedMat.add(m);
          for (const key of ['map', 'bumpMap', 'emissiveMap', 'alphaMap']) {
            if (m[key] && !sharedSet.has(m[key]) && !disposedTex.has(m[key])) {
              disposedTex.add(m[key]);
              m[key].dispose();
            }
          }
          m.dispose();
        }
      }
    });
  }

  // โรงงานสร้างตัวเรนเดอร์ 3D หลัก
  function createRenderer(containerEl, labelsEl) {
    const THREE = root.THREE;
    if (!THREE) throw new Error('ไม่พบไลบรารี Three.js');

    // เปิดใช้ ColorManagement สมัยใหม่ของ r147 + ACESFilmicToneMapping (สเปก Codex)
    if (THREE.ColorManagement) {
      THREE.ColorManagement.legacyMode = false;
    }

    const isMobileHint = ('ontouchstart' in window && navigator.maxTouchPoints > 0) || window.innerWidth <= 900;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, containerEl.clientWidth / Math.max(1, containerEl.clientHeight), 0.2, 160);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobileHint ? 1.25 : 1.75));
    renderer.setSize(containerEl.clientWidth, containerEl.clientHeight);
    renderer.shadowMap.enabled = !isMobileHint;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.info.autoReset = false;

    containerEl.innerHTML = '';
    containerEl.appendChild(renderer.domElement);

    // ทรัพยากรแชร์ระดับ Renderer (เก็บใน sharedAssets เพื่อไม่ถูก dispose ตอนสลับโซน)
    const sharedAssets = new Set();
    function keep(asset) {
      if (asset) sharedAssets.add(asset);
      return asset;
    }

    const grassSurf = buildGrittySurfacePair(THREE, { seed: 101, baseHex: '#303d33', altHex: '#463f33', pattern: 'grass', contrast: 20, repeatX: 12, repeatY: 10 });
    const stoneSurf = buildGrittySurfacePair(THREE, { seed: 202, baseHex: '#565c6a', altHex: '#454b57', pattern: 'stone', contrast: 18, repeatX: 16, repeatY: 2 });
    const roadSurf = buildGrittySurfacePair(THREE, { seed: 303, baseHex: '#2a303b', altHex: '#1f242e', pattern: 'asphalt', contrast: 16, repeatX: 10, repeatY: 3 });
    const woodSurf = buildGrittySurfacePair(THREE, { seed: 404, baseHex: '#624a3b', altHex: '#4f3a2d', pattern: 'wood', contrast: 20, repeatX: 6, repeatY: 4 });
    const hallSurf = buildGrittySurfacePair(THREE, { seed: 505, baseHex: '#485263', altHex: '#3c4555', pattern: 'terrazzo', contrast: 16, repeatX: 8, repeatY: 4 });

    const assets = {
      grassMap: keep(grassSurf.map), grassBump: keep(grassSurf.bump),
      stoneMap: keep(stoneSurf.map), stoneBump: keep(stoneSurf.bump),
      roadMap: keep(roadSurf.map), roadBump: keep(roadSurf.bump),
      woodMap: keep(woodSurf.map), woodBump: keep(woodSurf.bump),
      hallMap: keep(hallSurf.map), hallBump: keep(hallSurf.bump),
      skyTex: keep(createDuskSkyTexture(THREE)),
      particleTex: keep(createGlowParticleTexture(THREE)),
      faceHero: keep(createFaceTexture(THREE, 'hero')),
      faceBully: keep(createFaceTexture(THREE, 'bully')),
      outfitStd: keep(createOutfitTexture(THREE, '#e8edf5', '#1d4ed8', 'std')),
      outfitShop: keep(createOutfitTexture(THREE, '#334155', '#f59e0b', 'shop')),
      outfitKendo: keep(createOutfitTexture(THREE, '#1e1b4b', '#ef4444', 'kendo')),
      outfitBully: keep(createOutfitTexture(THREE, '#1c1d2e', '#dc2626', 'shop')),
      outfitPunk: keep(createOutfitTexture(THREE, '#2e3545', '#ea580c', 'std')),
      blackboardTex: keep(createSignTexture(THREE, 'ห้องเรียน 2/1 — ศึกโรงเรียน 3D', 'หลบแถบแดง [Space] · สลับหมัด/ดาบ/หอก [3/4/5]', '#153425', '#5a3a1e', '#f1f5f9')),
      sign21Tex: keep(createSignTexture(THREE, 'ห้อง 2/1', '', '#0c1322', '#38bdf8', '#facc15')),
      signPartyTex: keep(createSignTexture(THREE, 'จุดนัดปาร์ตี้', '', '#1b163b', '#facc15', '#fef08a'))
    };

    // Dusk Sky Dome (Sphere r=90 ติดตามกล้องเฉพาะฉากนอกอาคาร)
    const skyGeo = keep(new THREE.SphereGeometry(90, 24, 12));
    const skyMat = keep(new THREE.MeshBasicMaterial({
      map: assets.skyTex,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false
    }));
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    scene.add(skyDome);

    // ระบบแสงค่ำสไตล์ RAN Online (ลด Hemisphere แบนๆ เพิ่มคอนทราสต์แสงจันทร์/ไฟถนน)
    const hemiLight = new THREE.HemisphereLight(0x88a8dc, 0x1a202c, 0.36);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xa9c4ff, 0.92);
    keyLight.position.set(-11, 14, 9);
    keyLight.castShadow = !isMobileHint;
    keyLight.shadow.mapSize.width = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 55;
    keyLight.shadow.camera.left = -15;
    keyLight.shadow.camera.right = 15;
    keyLight.shadow.camera.top = 15;
    keyLight.shadow.camera.bottom = -15;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    // แสง Rim-Light อุ่นตัดขอบตัวละครให้เด่นตัดกับพื้นหยาบเข้ม
    const rimLight = new THREE.DirectionalLight(0xffb878, 0.42);
    rimLight.position.set(12, 9, -12);
    scene.add(rimLight);

    const zoneGroup = new THREE.Group();
    const entitiesGroup = new THREE.Group();
    const vfxGroup = new THREE.Group();
    scene.add(zoneGroup, entitiesGroup, vfxGroup);

    // ตัวละครผู้เล่น 3D สัดส่วนสมจริง
    const playerRig = createStudentRig(THREE, assets, {
      outfitTex: assets.outfitStd,
      sleeveColor: 0xe8edf5,
      pantsColor: 0x121826,
      hairColor: 0x141824,
      faceTex: assets.faceHero,
      ringColor: 0x38bdf8
    });
    attachPlayerWeapons(THREE, playerRig);
    entitiesGroup.add(playerRig.root);

    // ระบบอนุภาครวม (Pooled Points Batch <= 96 particles — 1 Draw Call เดียวสำหรับออร่าอาวุธ + ประกายฟาด!)
    const MAX_PARTICLES = 96;
    const pPositions = new Float32Array(MAX_PARTICLES * 3);
    const pColors = new Float32Array(MAX_PARTICLES * 3);
    const particlePool = [];
    for (let i = 0; i < MAX_PARTICLES; i++) {
      particlePool.push({ active: false, x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, age: 0, maxAge: 0.4, r: 1, g: 1, b: 1 });
      pPositions[i * 3 + 1] = -99;
    }
    const particleGeo = keep(new THREE.BufferGeometry());
    particleGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    particleGeo.setAttribute('color', new THREE.BufferAttribute(pColors, 3));
    const particleMat = keep(new THREE.PointsMaterial({
      size: 0.34,
      map: assets.particleTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true
    }));
    const particlePoints = new THREE.Points(particleGeo, particleMat);
    particlePoints.frustumCulled = false;
    vfxGroup.add(particlePoints);

    function emitParticle(x, y, z, vx, vy, vz, colorHex, maxAge) {
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const pt = particlePool[i];
        if (!pt.active) {
          const c = new THREE.Color(colorHex || '#7dd3fc');
          pt.active = true;
          pt.x = x; pt.y = y; pt.z = z;
          pt.vx = vx; pt.vy = vy; pt.vz = vz;
          pt.age = 0; pt.maxAge = maxAge || 0.42;
          pt.r = c.r; pt.g = c.g; pt.b = c.b;
          return;
        }
      }
    }

    const enemyMeshes = Object.create(null);
    const enemyLabels = Object.create(null);
    const doorLabels = [];
    const activeVfx = [];
    const pendingDamagePops = [];
    const tmpTipPos = new THREE.Vector3();
    let auraEmitAccum = 0;
    let particleSeed = 0x9e3779b9;
    function fastRand() {
      particleSeed = (Math.imul(particleSeed, 1664525) + 1013904223) >>> 0;
      return particleSeed / 4294967296;
    }

    // สถานะกล้อง Orbit 360° + Post-Collision Look-Ahead + Screen Shake
    const camState = {
      yaw: 0,
      pitch: 0.64,
      distance: 11.4,
      targetX: 0,
      targetZ: 4,
      leadX: 0,
      leadZ: 0,
      prevPlayerX: 0,
      prevPlayerZ: 4,
      hasPrevPlayer: false,
      lastVelX: 0,
      lastVelZ: 0,
      reverseDelayTimer: 0,
      shakeStrength: 0,
      shakeTimer: 0,
      shakeDuration: 0.12
    };

    let currentZoneId = null;

    function clearVfxList() {
      for (let i = activeVfx.length - 1; i >= 0; i--) {
        const fx = activeVfx[i];
        vfxGroup.remove(fx.mesh);
        disposeObject3D(fx.mesh, sharedAssets);
      }
      activeVfx.length = 0;
      for (let i = 0; i < MAX_PARTICLES; i++) {
        particlePool[i].active = false;
        pPositions[i * 3 + 1] = -99;
      }
      particleGeo.attributes.position.needsUpdate = true;
    }

    // สร้างฉาก 3D โทนค่ำสมจริงสไตล์ RAN Online
    function buildZoneScene(zoneId) {
      currentZoneId = zoneId;
      disposeObject3D(zoneGroup, sharedAssets);
      while (zoneGroup.children.length > 0) zoneGroup.remove(zoneGroup.children[0]);
      clearVfxList();

      for (let i = 0; i < doorLabels.length; i++) {
        if (doorLabels[i].el && doorLabels[i].el.parentNode) {
          doorLabels[i].el.parentNode.removeChild(doorLabels[i].el);
        }
      }
      doorLabels.length = 0;

      const zone = MAPS.getZone(zoneId);
      const b = zone.bounds;
      const useBump = !isMobileHint;

      if (zone.theme === 'outdoor') {
        skyDome.visible = true;
        scene.background = new THREE.Color(0x1b2538);
        scene.fog = new THREE.FogExp2(0x3a455c, 0.020);
        hemiLight.intensity = 0.36;
        keyLight.intensity = 0.92;
        keyLight.color.set('#a9c4ff');
        rimLight.intensity = 0.45;

        // สนามหญ้าหยาบ + Bump
        const grassMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(zone.width + 20, zone.depth + 20),
          new THREE.MeshStandardMaterial({
            map: assets.grassMap,
            bumpMap: useBump ? assets.grassBump : null,
            bumpScale: 0.032,
            roughness: 0.96,
            metalness: 0.02
          })
        );
        grassMesh.rotation.x = -Math.PI / 2;
        grassMesh.receiveShadow = true;
        zoneGroup.add(grassMesh);

        // ทางเดินหินขอบสนาม
        const walkMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(zone.width + 6, 2.5),
          new THREE.MeshStandardMaterial({
            map: assets.stoneMap,
            bumpMap: useBump ? assets.stoneBump : null,
            bumpScale: 0.03,
            roughness: 0.91
          })
        );
        walkMesh.rotation.x = -Math.PI / 2;
        walkMesh.position.set(0, 0.018, 5.1);
        walkMesh.receiveShadow = true;
        zoneGroup.add(walkMesh);

        // ถนนยางมะตอย + ทางม้าลายสไตล์ RAN
        const road = new THREE.Mesh(
          new THREE.PlaneGeometry(zone.width + 20, 6.8),
          new THREE.MeshStandardMaterial({
            map: assets.roadMap,
            bumpMap: useBump ? assets.roadBump : null,
            bumpScale: 0.028,
            roughness: 0.95
          })
        );
        road.rotation.x = -Math.PI / 2;
        road.position.set(0, 0.014, 9.4);
        road.receiveShadow = true;
        zoneGroup.add(road);

        const stripeMat = new THREE.MeshStandardMaterial({ color: 0xbec7d4, roughness: 0.88 });
        for (let sx = -2.6; sx <= 5.6; sx += 1.35) {
          const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 3.8), stripeMat);
          stripe.rotation.x = -Math.PI / 2;
          stripe.position.set(sx, 0.026, 9.1);
          zoneGroup.add(stripe);
        }

        // อาคารเรียนค่ำพร้อมหน้าต่างส่องแสงอุ่น + กันสาด
        const buildingMat = new THREE.MeshStandardMaterial({ color: 0x323b4a, roughness: 0.86 });
        const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e2532, roughness: 0.78 });
        const schoolBuilding = new THREE.Mesh(new THREE.BoxGeometry(34, 8.0, 3.6), buildingMat);
        schoolBuilding.position.set(0, 4.0, b.minZ - 1.7);
        schoolBuilding.castShadow = true;
        schoolBuilding.receiveShadow = true;
        zoneGroup.add(schoolBuilding);

        const ledge = new THREE.Mesh(new THREE.BoxGeometry(34.4, 0.35, 4.0), trimMat);
        ledge.position.set(0, 4.0, b.minZ - 1.6);
        zoneGroup.add(ledge);

        const winWarmMat = new THREE.MeshStandardMaterial({
          color: 0xd8a36c,
          emissive: 0xc98c50,
          emissiveIntensity: 0.55,
          roughness: 0.25
        });
        const winCoolMat = new THREE.MeshStandardMaterial({
          color: 0x5c7c9e,
          emissive: 0x2d4b6e,
          emissiveIntensity: 0.32,
          roughness: 0.25
        });
        for (let wx = -13; wx <= 9; wx += 3.1) {
          const w1 = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.35, 0.14), (Math.abs(wx) % 2 < 1) ? winWarmMat : winCoolMat);
          w1.position.set(wx, 2.35, b.minZ + 0.12);
          const w2 = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.35, 0.14), winWarmMat);
          w2.position.set(wx, 5.4, b.minZ + 0.12);
          zoneGroup.add(w1, w2);
        }

        // เสาไฟถนนอุ่นๆ 2 ต้นสร้างบรรยากาศ Urban Dusk
        const poleMat = new THREE.MeshStandardMaterial({ color: 0x1e2430, metalness: 0.7, roughness: 0.35 });
        const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd699 });
        for (const lx of [-3.5, 8.2]) {
          const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 4.8, 8), poleMat);
          pole.position.set(lx, 2.4, 5.9);
          const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), lampGlowMat);
          bulb.position.set(lx, 4.9, 5.9);
          zoneGroup.add(pole, bulb);
        }
        const streetLight = new THREE.PointLight(0xffb46b, 1.15, 18);
        streetLight.position.set(2.4, 4.8, 6.2);
        zoneGroup.add(streetLight);

        // รถบัสโรงเรียนทรงละเอียด (กระจก, ไฟหน้า, กันชน, แอร์หลังคา)
        const busGroup = new THREE.Group();
        const busBody = new THREE.Mesh(
          new THREE.BoxGeometry(8.2, 2.45, 3.0),
          new THREE.MeshStandardMaterial({ color: 0xd0d7e2, roughness: 0.42, metalness: 0.18 })
        );
        busBody.position.set(-8.4, 1.62, 8.95);
        busBody.castShadow = true;
        const busStripe = new THREE.Mesh(
          new THREE.BoxGeometry(8.24, 0.42, 3.04),
          new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.5 })
        );
        busStripe.position.set(-8.4, 1.15, 8.95);
        const busWindow = new THREE.Mesh(
          new THREE.BoxGeometry(7.2, 0.85, 3.05),
          new THREE.MeshStandardMaterial({ color: 0x0b1220, metalness: 0.75, roughness: 0.15 })
        );
        busWindow.position.set(-8.4, 2.12, 8.95);
        const acUnit = new THREE.Mesh(
          new THREE.BoxGeometry(2.6, 0.28, 1.6),
          new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.5 })
        );
        acUnit.position.set(-8.4, 2.98, 8.95);
        const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
        const hl1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.26, 0.42), headLightMat);
        hl1.position.set(-4.28, 1.05, 8.05);
        const hl2 = hl1.clone();
        hl2.position.set(-4.28, 1.05, 9.85);
        busGroup.add(busBody, busStripe, busWindow, acUnit, hl1, hl2);

        const wheelGeo = new THREE.CylinderGeometry(0.48, 0.48, 3.12, 14);
        const wheelMat = new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.9 });
        for (const wx of [-10.9, -5.9]) {
          const w = new THREE.Mesh(wheelGeo, wheelMat);
          w.rotation.x = Math.PI / 2;
          w.position.set(wx, 0.48, 8.95);
          busGroup.add(w);
        }
        zoneGroup.add(busGroup);

        // เสาหินประตูโรงเรียน + ต้นไม้ทรงพุ่ม
        const pillar = new THREE.Mesh(
          new THREE.BoxGeometry(2.1, 4.7, 2.1),
          new THREE.MeshStandardMaterial({ map: assets.stoneMap, roughness: 0.9 })
        );
        pillar.position.set(7.7, 2.35, -9.7);
        pillar.castShadow = true;
        zoneGroup.add(pillar);

        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x452d1a, roughness: 0.92 });
        const leafMat = new THREE.MeshStandardMaterial({ color: 0x1d4226, roughness: 0.88 });
        const treeCoords = [[-11.8, -8.6], [-13.8, -2.5], [13.6, -2.0], [13.5, 4.0]];
        for (const tc of treeCoords) {
          const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.30, 2.3, 8), trunkMat);
          tr.position.set(tc[0], 1.15, tc[1]);
          tr.castShadow = true;
          const lf1 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, 1), leafMat);
          lf1.position.set(tc[0], 2.75, tc[1]);
          lf1.scale.set(1.0, 0.85, 1.0);
          lf1.castShadow = true;
          zoneGroup.add(tr, lf1);
        }
      } else if (zone.theme === 'classroom') {
        skyDome.visible = false;
        scene.background = new THREE.Color(0x0c111b);
        scene.fog = new THREE.FogExp2(0x121826, 0.015);
        hemiLight.intensity = 0.44;
        keyLight.intensity = 0.62;
        keyLight.color.set('#d8c7b2');
        rimLight.intensity = 0.35;

        // พื้นไม้โอ๊คเข้มห้องเรียน 2/1 (22×14)
        const floor = new THREE.Mesh(
          new THREE.PlaneGeometry(zone.width, zone.depth),
          new THREE.MeshStandardMaterial({
            map: assets.woodMap,
            bumpMap: useBump ? assets.woodBump : null,
            bumpScale: 0.025,
            roughness: 0.79
          })
        );
        floor.rotation.x = -Math.PI / 2;
        floor.receiveShadow = true;
        zoneGroup.add(floor);

        const wallMat = new THREE.MeshStandardMaterial({ color: 0x6f665c, roughness: 0.88 });
        const dadoMat = new THREE.MeshStandardMaterial({ color: 0x3d332a, roughness: 0.82 });

        const backWall = new THREE.Mesh(new THREE.BoxGeometry(zone.width + 0.6, 4.4, 0.35), wallMat);
        backWall.position.set(0, 2.2, b.minZ - 0.18);
        backWall.receiveShadow = true;
        const backDado = new THREE.Mesh(new THREE.BoxGeometry(zone.width + 0.5, 1.15, 0.39), dadoMat);
        backDado.position.set(0, 0.58, b.minZ - 0.16);
        const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.4, zone.depth), wallMat);
        leftWall.position.set(b.minX - 0.18, 2.2, 0);
        const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.4, zone.depth), wallMat);
        rightWall.position.set(b.maxX + 0.18, 2.2, 0);
        zoneGroup.add(backWall, backDado, leftWall, rightWall);

        // หน้าต่างอุ่นด้านผนังขวา
        const winMat = new THREE.MeshStandardMaterial({ color: 0xc99063, emissive: 0xc99063, emissiveIntensity: 0.42 });
        for (const wz of [-3.6, 0.0, 3.6]) {
          const wPane = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.8, 2.2), winMat);
          wPane.position.set(b.maxX - 0.02, 2.4, wz);
          zoneGroup.add(wPane);
        }

        // ผนังหน้า Cutaway ขอบเตี้ยโปร่งแสง
        const cutawayFront = new THREE.Mesh(
          new THREE.BoxGeometry(zone.width + 0.6, 0.38, 0.22),
          new THREE.MeshStandardMaterial({ color: 0x475569, transparent: true, opacity: 0.28 })
        );
        cutawayFront.position.set(0, 0.19, b.maxZ + 0.11);
        zoneGroup.add(cutawayFront);

        // กระดานดำและป้ายห้อง 2/1
        const board = new THREE.Mesh(new THREE.PlaneGeometry(7.0, 2.15), new THREE.MeshBasicMaterial({ map: assets.blackboardTex }));
        board.position.set(-1.5, 2.4, b.minZ + 0.04);
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.76), new THREE.MeshBasicMaterial({ map: assets.sign21Tex }));
        sign.position.set(8.8, 3.25, b.minZ + 0.05);
        zoneGroup.add(board, sign);

        // โต๊ะครู + 2 เกาะโต๊ะนักเรียนแบบแยกขาโต๊ะและเก้าอี้ (InstancedMesh ประหยัด draw calls!)
        const deskTopMat = new THREE.MeshStandardMaterial({ map: assets.woodMap, roughness: 0.72 });
        const legMetalMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.35 });

        const tDesk = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.94, 3.1), dadoMat);
        tDesk.position.set(-9.85, 0.47, 0);
        tDesk.castShadow = true;
        zoneGroup.add(tDesk);

        const deskTopGeo = new THREE.BoxGeometry(1.42, 0.08, 0.78);
        const deskUnderGeo = new THREE.BoxGeometry(1.26, 0.18, 0.62);
        const deskLegGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.76, 6);
        const topInst = new THREE.InstancedMesh(deskTopGeo, deskTopMat, 12);
        const underInst = new THREE.InstancedMesh(deskUnderGeo, legMetalMat, 12);
        const legInst = new THREE.InstancedMesh(deskLegGeo, legMetalMat, 48);
        topInst.castShadow = true;
        topInst.receiveShadow = true;

        const dummy = new THREE.Object3D();
        let dIdx = 0;
        let lIdx = 0;
        for (const iz of [-3.25, 3.25]) {
          for (let col = 0; col < 3; col++) {
            for (let row = 0; row < 2; row++) {
              const dx = -4.6 + col * 2.0;
              const dz = iz - 0.55 + row * 1.1;
              dummy.position.set(dx, 0.80, dz);
              dummy.updateMatrix();
              topInst.setMatrixAt(dIdx, dummy.matrix);
              dummy.position.set(dx, 0.66, dz);
              dummy.updateMatrix();
              underInst.setMatrixAt(dIdx, dummy.matrix);
              dIdx += 1;

              for (const lx of [-0.58, 0.58]) {
                for (const lz of [-0.28, 0.28]) {
                  dummy.position.set(dx + lx, 0.38, dz + lz);
                  dummy.updateMatrix();
                  legInst.setMatrixAt(lIdx++, dummy.matrix);
                }
              }
            }
          }
        }
        zoneGroup.add(topInst, underInst, legInst);
      } else {
        // โถงชั้นสอง (24×12 + เวิ้งม้านั่งนัดปาร์ตี้ด้านหลัง โทน Slate Terrazzo เข้มคม)
        skyDome.visible = false;
        scene.background = new THREE.Color(0x0b101b);
        scene.fog = new THREE.FogExp2(0x111827, 0.014);
        hemiLight.intensity = 0.44;
        keyLight.intensity = 0.65;
        keyLight.color.set('#b8ccf0');
        rimLight.intensity = 0.38;

        const floor = new THREE.Mesh(
          new THREE.PlaneGeometry(zone.width, zone.depth),
          new THREE.MeshStandardMaterial({
            map: assets.hallMap,
            bumpMap: useBump ? assets.hallBump : null,
            bumpScale: 0.022,
            roughness: 0.86
          })
        );
        floor.rotation.x = -Math.PI / 2;
        floor.receiveShadow = true;
        zoneGroup.add(floor);

        // พื้นเวิ้งม้านั่งนัดปาร์ตี้ด้านหลัง
        const alcoveFloor = new THREE.Mesh(
          new THREE.PlaneGeometry(6.6, 2.6),
          new THREE.MeshStandardMaterial({ color: 0x242e42, roughness: 0.78 })
        );
        alcoveFloor.rotation.x = -Math.PI / 2;
        alcoveFloor.position.set(0.5, 0.015, -4.5);
        zoneGroup.add(alcoveFloor);

        const wallMat = new THREE.MeshStandardMaterial({ color: 0x566275, roughness: 0.85 });
        const dadoMat = new THREE.MeshStandardMaterial({ color: 0x2c3648, roughness: 0.8 });
        const backWall = new THREE.Mesh(new THREE.BoxGeometry(zone.width + 0.6, 4.4, 0.35), wallMat);
        backWall.position.set(0, 2.2, b.minZ - 0.18);
        const backDado = new THREE.Mesh(new THREE.BoxGeometry(zone.width + 0.5, 1.2, 0.39), dadoMat);
        backDado.position.set(0, 0.6, b.minZ - 0.16);
        const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.4, zone.depth), wallMat);
        leftWall.position.set(b.minX - 0.18, 2.2, 0);
        const rightWall = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.4, zone.depth), wallMat);
        rightWall.position.set(b.maxX + 0.18, 2.2, 0);
        zoneGroup.add(backWall, backDado, leftWall, rightWall);

        // ผนังหน้า Cutaway ขอบเตี้ย
        const cutawayFront = new THREE.Mesh(
          new THREE.BoxGeometry(zone.width + 0.6, 0.38, 0.22),
          new THREE.MeshStandardMaterial({ color: 0x475569, transparent: true, opacity: 0.28 })
        );
        cutawayFront.position.set(0, 0.19, b.maxZ + 0.11);
        zoneGroup.add(cutawayFront);

        // ป้ายห้อง 2/1 + ป้ายจุดนัดปาร์ตี้ + แสงโคมอุ่นตรงจุดนัดปาร์ตี้
        const signRoom = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.76), new THREE.MeshBasicMaterial({ map: assets.sign21Tex }));
        signRoom.position.set(-8.3, 3.25, b.minZ + 0.05);
        const signParty = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.82), new THREE.MeshBasicMaterial({ map: assets.signPartyTex }));
        signParty.position.set(0.5, 2.95, b.minZ + 0.05);
        const partyLight = new THREE.PointLight(0xfbbf24, 0.9, 10);
        partyLight.position.set(0.5, 2.6, -4.3);
        zoneGroup.add(signRoom, signParty, partyLight);

        // ม้านั่งนัดปาร์ตี้ 2 ตัว (มีขาเหล็ก + แผ่นไม้) + ตู้ล็อกเกอร์เหล็ก
        const benchWood = new THREE.MeshStandardMaterial({ map: assets.woodMap, roughness: 0.72 });
        const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.35 });
        for (const bx of [-1.05, 2.15]) {
          const seat = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.10, 0.72), benchWood);
          seat.position.set(bx, 0.46, -5.22);
          seat.castShadow = true;
          const back = new THREE.Mesh(new THREE.BoxGeometry(2.18, 0.34, 0.08), benchWood);
          back.position.set(bx, 0.72, -5.54);
          const leg1 = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.44, 0.64), steelMat);
          leg1.position.set(bx - 0.85, 0.22, -5.22);
          const leg2 = leg1.clone();
          leg2.position.set(bx + 0.85, 0.22, -5.22);
          zoneGroup.add(seat, back, leg1, leg2);
        }

        const locker = new THREE.Mesh(
          new THREE.BoxGeometry(3.0, 2.08, 0.88),
          new THREE.MeshStandardMaterial({ color: 0x264470, roughness: 0.42, metalness: 0.45 })
        );
        locker.position.set(7.05, 1.04, -5.42);
        locker.castShadow = true;
        zoneGroup.add(locker);
      }

      // ประตูเรืองแสงและป้ายชื่อทุกบานในโซน
      for (let i = 0; i < zone.doors.length; i++) {
        const door = zone.doors[i];
        const colorHex = door.targetZone ? 0x38bdf8 : 0xf59e0b;
        const portal = createDoorPortalMesh(THREE, door.triggerRect, colorHex);
        zoneGroup.add(portal);

        const el = document.createElement('div');
        el.className = 'world-label';
        el.innerHTML = '<div class="world-label-name door">' + door.label + '</div>';
        labelsEl.appendChild(el);
        doorLabels.push({
          el: el,
          x: (door.triggerRect.minX + door.triggerRect.maxX) * 0.5,
          y: 3.0,
          z: (door.triggerRect.minZ + door.triggerRect.maxZ) * 0.5
        });
      }
    }

    // สร้างและซิงก์ศัตรูในโซนปัจจุบัน พร้อม Dispose ศัตรูเก่าอย่างสะอาด (Codex P0)
    function syncEnemies(state, dt) {
      const aliveIds = Object.create(null);

      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        aliveIds[e.id] = true;

        let entry = enemyMeshes[e.id];
        if (!entry) {
          let rig;
          if (e.type === 'wood_doll') {
            rig = createWoodDollRig(THREE);
          } else if (e.type === 'senior_bully') {
            rig = createStudentRig(THREE, assets, {
              scale: 1.18,
              outfitTex: assets.outfitBully,
              sleeveColor: 0x1c1d2e,
              pantsColor: 0x0f121a,
              hairColor: 0x3b0c0c,
              faceTex: assets.faceBully,
              headbandColor: 0xef4444,
              openCoat: true,
              ringColor: 0xef4444
            });
            rig.hand_r.add(createFoldingChairProp(THREE));
          } else {
            rig = createStudentRig(THREE, assets, {
              scale: 0.98,
              outfitTex: assets.outfitPunk,
              sleeveColor: 0x2e3545,
              pantsColor: 0x131924,
              hairColor: 0x6b3518,
              faceTex: assets.faceBully,
              ringColor: 0xf97316
            });
            const bat = new THREE.Mesh(
              new THREE.CylinderGeometry(0.042, 0.022, 0.92, 8),
              new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.65 })
            );
            bat.rotation.x = Math.PI * 0.44;
            bat.position.set(0, 0.36, 0.08);
            rig.hand_r.add(bat);
          }

          // แถบเตือนแดงบนพื้น (เส้นตรง Charge ความกว้างเท่า hitbox 100% + วงกลม Spin)
          const teleGroup = new THREE.Group();
          teleGroup.visible = false;

          const lineBase = new THREE.Mesh(
            new THREE.PlaneGeometry(1, 1),
            new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false })
          );
          lineBase.rotation.x = -Math.PI / 2;
          const lineFill = new THREE.Mesh(
            new THREE.PlaneGeometry(1, 1),
            new THREE.MeshBasicMaterial({ color: 0xff9f43, transparent: true, opacity: 0.62, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
          );
          lineFill.rotation.x = -Math.PI / 2;
          lineFill.position.y = 0.01;
          teleGroup.add(lineBase, lineFill);

          const circleOuter = new THREE.Mesh(
            new THREE.RingGeometry(0.90, 1.0, 32),
            new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.92, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
          );
          circleOuter.rotation.x = -Math.PI / 2;
          const circleInner = new THREE.Mesh(
            new THREE.CircleGeometry(1.0, 32),
            new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false })
          );
          circleInner.rotation.x = -Math.PI / 2;
          circleInner.position.y = 0.01;
          teleGroup.add(circleOuter, circleInner);

          entitiesGroup.add(rig.root);
          vfxGroup.add(teleGroup);

          const el = document.createElement('div');
          el.className = 'world-label';
          el.innerHTML =
            '<div class="world-label-name' + (e.type === 'senior_bully' ? ' elite' : '') + '">' + e.name + '</div>' +
            '<div class="world-hp-bar"><div class="world-hp-fill"></div></div>' +
            '<div class="world-state-tag"></div>';
          labelsEl.appendChild(el);
          enemyLabels[e.id] = el;

          entry = {
            rig: rig,
            teleGroup: teleGroup,
            lineBase: lineBase,
            lineFill: lineFill,
            circleOuter: circleOuter,
            circleInner: circleInner
          };
          enemyMeshes[e.id] = entry;
        }

        const rig = entry.rig;
        const lbl = enemyLabels[e.id];
        rig.root.visible = e.alive;
        if (!e.alive) {
          entry.teleGroup.visible = false;
          if (lbl) lbl.style.display = 'none';
          continue;
        }

        rig.root.position.set(e.x, 0, e.z);
        rig.root.rotation.y = e.facing;

        // Hit-Flash 80ms สว่างวาบเมื่อโดนตี (Codex)
        const flashOn = e.hitFlashTimer > 0.10;
        if (rig.flashMaterials) {
          for (let fm = 0; fm < rig.flashMaterials.length; fm++) {
            const m = rig.flashMaterials[fm];
            if (m.emissive) {
              m.emissive.setHex(flashOn ? 0xff7744 : 0x000000);
              m.emissiveIntensity = flashOn ? 0.85 : 0;
            }
          }
        }

        // แอนิเมชันข้อต่อจริง (ไหล่-ศอก สะโพก-เข่า)
        if (rig.isDummy) {
          rig.bodyPivot.rotation.z = e.hitFlashTimer > 0 ? Math.sin(state.time * 58) * 0.22 : 0;
        } else {
          if (rig.mixer) rig.mixer.update(dt);
          const moving = e.aiState === 'chase' || e.aiState === 'charge';
          const cycle = state.time * (e.aiState === 'charge' ? 18 : 11);
          const legSwing = moving ? Math.sin(cycle) * 0.58 : 0;
          rig.leftLeg.hip.rotation.x = legSwing;
          rig.rightLeg.hip.rotation.x = -legSwing;
          rig.leftLeg.knee.rotation.x = moving ? Math.max(0, -Math.sin(cycle) * 0.65) : 0.06;
          rig.rightLeg.knee.rotation.x = moving ? Math.max(0, Math.sin(cycle) * 0.65) : 0.06;

          if (e.aiState === 'telegraph_charge' || e.aiState === 'telegraph_spin') {
            rig.bodyPivot.rotation.x = -0.14;
            rig.rightArm.shoulder.rotation.x = -2.15;
            rig.rightArm.elbow.rotation.x = -0.45;
            rig.leftArm.shoulder.rotation.x = -0.85;
          } else if (e.aiState === 'recovery' || e.aiState === 'stunned') {
            rig.bodyPivot.rotation.x = 0.28;
            rig.rightArm.shoulder.rotation.x = 0.25;
            rig.rightArm.elbow.rotation.x = -0.2;
          } else {
            rig.bodyPivot.rotation.x = moving ? 0.12 : 0;
            rig.rightArm.shoulder.rotation.x = -legSwing * 0.65 - 0.18;
            rig.rightArm.elbow.rotation.x = -0.45;
            rig.leftArm.shoulder.rotation.x = legSwing * 0.65 - 0.12;
            rig.leftArm.elbow.rotation.x = -0.35;
          }
          rig.bodyPivot.position.y = e.hitFlashTimer > 0 ? 0.06 : (moving ? Math.abs(Math.sin(cycle)) * 0.05 : 0);
        }

        // อัปเดตแถบเตือนแดงบนพื้น
        if (e.telegraphKind === 'line') {
          const progress = e.aiDuration > 0 ? Math.min(1, 1 - e.aiTimer / e.aiDuration) : 1;
          const len = e.telegraphRange;
          const wid = e.telegraphWidth;
          const fx = Math.sin(e.telegraphFacing);
          const fz = Math.cos(e.telegraphFacing);
          entry.teleGroup.visible = true;
          entry.teleGroup.position.set(e.telegraphOriginX + fx * len * 0.5, 0.05, e.telegraphOriginZ + fz * len * 0.5);
          entry.teleGroup.rotation.y = e.telegraphFacing;

          entry.lineBase.visible = true;
          entry.lineFill.visible = true;
          entry.circleOuter.visible = false;
          entry.circleInner.visible = false;

          entry.lineBase.scale.set(wid, len, 1);
          entry.lineFill.scale.set(wid * 0.94, Math.max(0.06, len * progress), 1);
          entry.lineFill.position.z = -len * 0.5 + (len * progress) * 0.5;
        } else if (e.telegraphKind === 'circle') {
          const progress = e.aiDuration > 0 ? Math.min(1, 1 - e.aiTimer / e.aiDuration) : 1;
          const r = e.telegraphRange;
          entry.teleGroup.visible = true;
          entry.teleGroup.position.set(e.telegraphOriginX, 0.05, e.telegraphOriginZ);
          entry.teleGroup.rotation.y = 0;

          entry.lineBase.visible = false;
          entry.lineFill.visible = false;
          entry.circleOuter.visible = true;
          entry.circleInner.visible = true;

          entry.circleOuter.scale.set(r, r, 1);
          entry.circleInner.scale.set(Math.max(0.15, r * progress), Math.max(0.15, r * progress), 1);
        } else {
          entry.teleGroup.visible = false;
        }

        if (lbl) {
          const pos = projectToScreen(e.x, e.type === 'senior_bully' ? 2.48 : 2.12, e.z);
          if (pos.visible) {
            lbl.style.display = 'block';
            lbl.style.left = pos.x + 'px';
            lbl.style.top = pos.y + 'px';
            const fill = lbl.querySelector('.world-hp-fill');
            if (fill) fill.style.width = Math.max(0, Math.min(100, (e.hp / e.maxHp) * 100)) + '%';
            const tag = lbl.querySelector('.world-state-tag');
            if (tag) {
              if (e.aiState === 'telegraph_charge') tag.textContent = '⚠ กำลังพุ่งชน!';
              else if (e.aiState === 'telegraph_spin') tag.textContent = '⚠ เหวี่ยงเก้าอี้รอบตัว!';
              else if (e.aiState === 'recovery') tag.textContent = '★ เหนื่อยค้าง ตีสวนเลย!';
              else if (e.aiState === 'stunned') tag.textContent = '⚡ ติดสตัน!';
              else tag.textContent = '';
            }
          } else {
            lbl.style.display = 'none';
          }
        }
      }

      // ลบและ Dispose ศัตรูของโซนเดิมอย่างสมบูรณ์ (Codex P0)
      for (const id in enemyMeshes) {
        if (!aliveIds[id]) {
          entitiesGroup.remove(enemyMeshes[id].rig.root);
          vfxGroup.remove(enemyMeshes[id].teleGroup);
          disposeObject3D(enemyMeshes[id].rig.root, sharedAssets);
          disposeObject3D(enemyMeshes[id].teleGroup, sharedAssets);
          delete enemyMeshes[id];
          if (enemyLabels[id] && enemyLabels[id].parentNode) {
            enemyLabels[id].parentNode.removeChild(enemyLabels[id]);
          }
          delete enemyLabels[id];
        }
      }
    }

    // สร้าง VFX 3D หลายชั้นแบบ AdditiveBlending (ตรงกับรูปทรง hit shape จริง 100%!)
    function spawnVfx(evt) {
      const kind = evt.kind;
      const edgeColor = evt.color || '#469cff';

      if (kind === 'hit_spark') {
        const count = evt.isCrit ? 16 : 9;
        for (let i = 0; i < count; i++) {
          const ang = fastRand() * Math.PI * 2;
          const spd = 2.0 + fastRand() * (evt.isCrit ? 5.2 : 3.4);
          emitParticle(
            evt.x, 1.05 + (fastRand() - 0.5) * 0.4, evt.z,
            Math.cos(ang) * spd, 1.8 + fastRand() * 3.0, Math.sin(ang) * spd,
            evt.isCrit ? '#fde047' : edgeColor,
            0.28 + fastRand() * 0.16
          );
        }
        return;
      }

      if (kind === 'basic_sword' || kind === 'sword_wave') {
        const isWave = kind === 'sword_wave';
        const range = evt.range || (isWave ? 4.5 : 2.95);
        const arcRad = ((evt.arcDeg || 145) * Math.PI) / 180;
        const g = new THREE.Group();
        const ribbonGeo = createSlashRibbonGeometry(
          THREE,
          range * (isWave ? 0.42 : 0.48),
          range,
          arcRad,
          24,
          '#e7f8ff',
          isWave ? '#469cff' : edgeColor
        );
        const mat = new THREE.MeshBasicMaterial({
          vertexColors: true,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.96,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const m1 = new THREE.Mesh(ribbonGeo, mat);
        m1.rotation.z = isWave ? 0.12 : (evt.isFinisher ? -0.22 : 0.18);
        g.add(m1);

        if (isWave) {
          const m2 = new THREE.Mesh(ribbonGeo, mat.clone());
          m2.scale.set(0.84, 1, 0.84);
          m2.position.y = 0.18;
          m2.rotation.z = -0.14;
          g.add(m2);
        }
        g.position.set(evt.x, 1.02, evt.z);
        g.rotation.y = evt.facing;
        vfxGroup.add(g);
        activeVfx.push({
          mesh: g,
          age: 0,
          maxAge: isWave ? 0.34 : 0.22,
          kind: 'slash',
          vx: Math.sin(evt.facing) * (isWave ? 5.5 : 1.0),
          vz: Math.cos(evt.facing) * (isWave ? 5.5 : 1.0)
        });
        return;
      }

      if (kind === 'basic_fist' || kind === 'fist_dash' || kind === 'fist_flurry') {
        // หมัด E (fist_flurry) ใช้กรวย 150° ให้ตรงกับ hit shape จริง (Codex P1)
        const isFlurry = kind === 'fist_flurry';
        const range = evt.range || (isFlurry ? 2.65 : 2.25);
        const arcRad = ((evt.arcDeg || (isFlurry ? 150 : 115)) * Math.PI) / 180;
        const g = new THREE.Group();
        const ribbonGeo = createSlashRibbonGeometry(
          THREE,
          range * 0.32,
          range,
          arcRad,
          20,
          '#fff7d6',
          isFlurry ? '#ff4965' : '#f59e0b'
        );
        const mat = new THREE.MeshBasicMaterial({
          vertexColors: true,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const r1 = new THREE.Mesh(ribbonGeo, mat);
        g.add(r1);
        if (isFlurry) {
          const r2 = new THREE.Mesh(ribbonGeo, mat.clone());
          r2.position.y = 0.28;
          r2.rotation.z = 0.22;
          const r3 = new THREE.Mesh(ribbonGeo, mat.clone());
          r3.position.y = -0.22;
          r3.rotation.z = -0.22;
          g.add(r2, r3);
        }
        g.position.set(evt.x, 1.04, evt.z);
        g.rotation.y = evt.facing;
        vfxGroup.add(g);
        activeVfx.push({
          mesh: g,
          age: 0,
          maxAge: isFlurry ? 0.32 : 0.20,
          kind: 'slash',
          vx: Math.sin(evt.facing) * 2.2,
          vz: Math.cos(evt.facing) * 2.2
        });
        for (let i = 0; i < (isFlurry ? 14 : 6); i++) {
          const a = evt.facing + (fastRand() - 0.5) * arcRad;
          const s = 3.2 + fastRand() * 4.5;
          emitParticle(evt.x, 1.05, evt.z, Math.sin(a) * s, 0.8 + fastRand() * 1.8, Math.cos(a) * s, isFlurry ? '#ff5733' : '#fbbf24', 0.30);
        }
        return;
      }

      if (kind === 'sword_spin' || kind === 'spear_ring' || kind === 'enemy_spin') {
        const ringR = evt.radius || 3.6;
        const g = new THREE.Group();
        const isRed = kind === 'sword_spin' || kind === 'enemy_spin';
        const ribbonGeo = createSlashRibbonGeometry(
          THREE,
          ringR * 0.45,
          ringR,
          Math.PI * 1.98,
          28,
          '#fff5e0',
          isRed ? '#ff4965' : '#a855f7'
        );
        const mat = new THREE.MeshBasicMaterial({
          vertexColors: true,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.96,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        });
        const m1 = new THREE.Mesh(ribbonGeo, mat);
        m1.position.y = 0.95;
        const groundRing = new THREE.Mesh(
          new THREE.RingGeometry(ringR * 0.72, ringR, 32),
          new THREE.MeshBasicMaterial({
            color: isRed ? 0xff4965 : 0xc084fc,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.78,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          })
        );
        groundRing.rotation.x = -Math.PI / 2;
        groundRing.position.y = 0.035;
        g.add(m1, groundRing);
        g.position.set(evt.x, 0, evt.z);
        vfxGroup.add(g);
        activeVfx.push({ mesh: g, age: 0, maxAge: 0.34, kind: 'spin' });
        return;
      }

      if (kind === 'basic_spear' || kind === 'spear_pierce') {
        const isBig = kind === 'spear_pierce';
        const len = evt.range || (isBig ? 5.5 : 3.6);
        const g = new THREE.Group();
        const core = new THREE.Mesh(
          new THREE.ConeGeometry(isBig ? 0.34 : 0.16, len, 8, 1, true),
          new THREE.MeshBasicMaterial({
            color: 0xe7f8ff,
            transparent: true,
            opacity: 0.95,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            depthWrite: false
          })
        );
        core.rotation.x = Math.PI / 2;
        core.position.set(0, 1.06, len * 0.5);
        const outer = new THREE.Mesh(
          new THREE.ConeGeometry(isBig ? 0.62 : 0.30, len * 1.02, 8, 1, true),
          new THREE.MeshBasicMaterial({
            color: isBig ? 0xc084fc : new THREE.Color(edgeColor),
            transparent: true,
            opacity: 0.62,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
            depthWrite: false
          })
        );
        outer.rotation.x = Math.PI / 2;
        outer.position.set(0, 1.06, len * 0.5);
        g.add(core, outer);
        g.position.set(evt.x, 0, evt.z);
        g.rotation.y = evt.facing;
        vfxGroup.add(g);
        activeVfx.push({ mesh: g, age: 0, maxAge: isBig ? 0.30 : 0.20, kind: 'fade' });
        return;
      }

      if (kind === 'level_up' || kind === 'upgrade_success') {
        const pillar = new THREE.Mesh(
          new THREE.CylinderGeometry(1.1, 1.35, 5.4, 20, 1, true),
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(edgeColor),
            transparent: true,
            opacity: 0.72,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          })
        );
        pillar.position.set(evt.x, 2.7, evt.z);
        vfxGroup.add(pillar);
        activeVfx.push({ mesh: pillar, age: 0, maxAge: 0.85, kind: 'pillar' });
        return;
      }

      // วงกระแทกพื้น (Dodge / Enemy KO / Spawn)
      const shock = new THREE.Mesh(
        new THREE.RingGeometry(0.35, 0.95, 24),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(edgeColor),
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.82,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      shock.rotation.x = -Math.PI / 2;
      shock.position.set(evt.x, 0.04, evt.z);
      vfxGroup.add(shock);
      activeVfx.push({ mesh: shock, age: 0, maxAge: 0.28, kind: 'expand' });
    }

    function updateVfx(dt) {
      for (let i = activeVfx.length - 1; i >= 0; i--) {
        const fx = activeVfx[i];
        fx.age += dt;
        const t = fx.age / fx.maxAge;
        if (t >= 1) {
          vfxGroup.remove(fx.mesh);
          disposeObject3D(fx.mesh, sharedAssets);
          activeVfx.splice(i, 1);
          continue;
        }
        const fade = (1 - t) * (1 - t);
        if (fx.kind === 'slash') {
          fx.mesh.position.x += fx.vx * dt;
          fx.mesh.position.z += fx.vz * dt;
          fx.mesh.scale.setScalar(0.95 + t * 0.25);
        } else if (fx.kind === 'spin') {
          fx.mesh.rotation.y += dt * 16;
          fx.mesh.scale.setScalar(0.75 + t * 0.35);
        } else if (fx.kind === 'expand') {
          fx.mesh.scale.setScalar(0.6 + t * 1.4);
        } else if (fx.kind === 'pillar') {
          fx.mesh.rotation.y += dt * 4.5;
          fx.mesh.scale.set(1 + t * 0.35, 1, 1 + t * 0.35);
        }
        fx.mesh.traverse(function (ch) {
          if (ch.material && typeof ch.material.opacity === 'number') {
            ch.material.opacity = fade * 0.95;
          }
        });
      }

      // อัปเดตอนุภาคออร่าอาวุธและประกายกระทบใน Points Batch เดียว
      let anyDirty = false;
      for (let i = 0; i < MAX_PARTICLES; i++) {
        const pt = particlePool[i];
        if (!pt.active) continue;
        anyDirty = true;
        pt.age += dt;
        if (pt.age >= pt.maxAge) {
          pt.active = false;
          pPositions[i * 3 + 1] = -99;
          continue;
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.z += pt.vz * dt;
        pt.vy -= 3.2 * dt;
        const life = 1 - pt.age / pt.maxAge;
        pPositions[i * 3] = pt.x;
        pPositions[i * 3 + 1] = pt.y;
        pPositions[i * 3 + 2] = pt.z;
        pColors[i * 3] = pt.r * life;
        pColors[i * 3 + 1] = pt.g * life;
        pColors[i * 3 + 2] = pt.b * life;
      }
      if (anyDirty) {
        particleGeo.attributes.position.needsUpdate = true;
        particleGeo.attributes.color.needsUpdate = true;
      }
    }

    // ฉายพิกัดโลก 3D → 2D (เช็ก NDC -1 <= z <= 1 ตามสเปก Codex P1)
    const projVec = new THREE.Vector3();
    function projectToScreen(x, y, z) {
      projVec.set(x, y, z);
      projVec.project(camera);
      const w = containerEl.clientWidth;
      const h = containerEl.clientHeight;
      return {
        visible: projVec.z >= -1 && projVec.z <= 1 && projVec.x >= -1.12 && projVec.x <= 1.12 && projVec.y >= -1.12 && projVec.y <= 1.12,
        x: (projVec.x * 0.5 + 0.5) * w,
        y: (-projVec.y * 0.5 + 0.5) * h
      };
    }

    // คิวตัวเลขดาเมจเพื่อฉายด้วยกล้องเฟรมเดียวกับฉากจริง (Codex P1)
    function spawnDamagePop(evt) {
      pendingDamagePops.push(evt);
    }

    function flushDamagePops() {
      while (pendingDamagePops.length > 0) {
        const evt = pendingDamagePops.shift();
        const pos = projectToScreen(evt.x, 1.92, evt.z);
        if (!pos.visible) continue;
        const el = document.createElement('div');
        let cls = 'dmg-pop';
        if (evt.isCrit) cls += ' crit';
        else if (evt.isPlayer) cls += ' player-hit';
        else if (evt.isHeal) cls += ' heal';
        else if (evt.isMp) cls += ' mp';
        else if (evt.isDodge) cls += ' dodge';

        el.className = cls;
        el.style.left = pos.x + 'px';
        el.style.top = pos.y + 'px';
        if (evt.isDodge) el.textContent = 'DODGE!';
        else if (evt.isHeal || evt.isMp) el.textContent = '+' + evt.amount + ' ' + (evt.label || '');
        else el.textContent = (evt.isPlayer ? '-' : '') + evt.amount.toLocaleString() + (evt.label ? ' ' + evt.label : '');

        labelsEl.appendChild(el);
        setTimeout(function () {
          if (el.parentNode) el.parentNode.removeChild(el);
        }, 860);
      }
    }

    function addScreenShake(strength, duration) {
      if (strength >= camState.shakeStrength || camState.shakeTimer <= 0) {
        camState.shakeStrength = Math.min(0.14, strength || 0.04);
        camState.shakeDuration = duration || 0.12;
        camState.shakeTimer = camState.shakeDuration;
      }
    }

    // เรนเดอร์เฟรมหลัก 3D
    function render(state, dt, isTouchMode) {
      if (currentZoneId !== state.zoneId) {
        buildZoneScene(state.zoneId);
        camState.hasPrevPlayer = false;
      }

      const p = state.player;
      playerRig.root.visible = p.alive;
      playerRig.root.position.set(p.x, 0, p.z);
      playerRig.root.rotation.y = p.facing;

      // สลับ Texture ชุดนักเรียน/เสื้อช็อป/เกราะอก
      const outfitTex = p.armorId === 'kendo_elite'
        ? assets.outfitKendo
        : (p.armorId === 'jacket_shop' ? assets.outfitShop : assets.outfitStd);
      if (playerRig.torsoMat.map !== outfitTex) {
        playerRig.torsoMat.map = outfitTex;
        playerRig.torsoMat.needsUpdate = true;
      }
      const armorDef = CONFIG.ARMORS[p.armorId] || CONFIG.ARMORS.uniform_std;
      playerRig.sleeveMat.color.set(armorDef.shirtColor);

      // แสดงอาวุธที่ถือ + สีออร่าเรืองแสง +0..+9
      const upLv = p.upgrades[p.weaponId] || 0;
      const aura = CONFIG.getUpgradeAura(upLv);
      const wObj = playerRig.weapons;
      wObj.fistRight.visible = p.weaponId === 'fist';
      wObj.fistLeft.visible = p.weaponId === 'fist';
      wObj.sword.visible = p.weaponId === 'sword';
      wObj.spear.visible = p.weaponId === 'spear';

      const pulse = 0.85 + Math.sin(state.time * 7.5) * 0.15;
      wObj.bladeMetalMat.emissive.set(aura.color);
      wObj.bladeMetalMat.emissiveIntensity = aura.intensity > 0 ? (0.45 + aura.intensity * 0.55) * pulse : 0.08;
      wObj.auraShellMat.color.set(aura.color);
      wObj.auraShellMat.opacity = upLv > 0 ? Math.min(0.62, (0.18 + upLv * 0.05) * pulse) : 0.0;
      wObj.weaponLight.color.set(aura.color);
      wObj.weaponLight.intensity = upLv >= 4 ? (0.75 + (upLv - 3) * 0.30) * pulse : 0;

      // ปล่อยประกายออร่าอาวุธลอยขึ้นต่อเนื่อง (+1..+3 น้อย, +4..+6 กลาง, +7..+9 แน่นแบบ RAN!)
      if (p.alive && upLv >= 1) {
        const rate = upLv >= 7 ? 24 : (upLv >= 4 ? 14 : 7);
        auraEmitAccum += dt * rate;
        if (auraEmitAccum >= 1) {
          auraEmitAccum -= 1;
          const anchor = p.weaponId === 'sword' ? wObj.swordTipAnchor : (p.weaponId === 'spear' ? wObj.spearTipAnchor : playerRig.hand_r);
          anchor.getWorldPosition(tmpTipPos);
          emitParticle(
            tmpTipPos.x + (fastRand() - 0.5) * 0.25,
            tmpTipPos.y + (fastRand() - 0.5) * 0.25,
            tmpTipPos.z + (fastRand() - 0.5) * 0.25,
            (fastRand() - 0.5) * 0.6,
            1.2 + fastRand() * 1.1,
            (fastRand() - 0.5) * 0.6,
            aura.color,
            0.38 + fastRand() * 0.22
          );
        }
      }

      // แอนิเมชันข้อต่อสมจริง (ไหล่-ศอก / สะโพก-เข่า / ท่าฟันแยกตามชนิดสกิล)
      if (playerRig.mixer) playerRig.mixer.update(dt);
      const postVelX = camState.hasPrevPlayer && dt > 0.0001 ? (p.x - camState.prevPlayerX) / dt : 0;
      const postVelZ = camState.hasPrevPlayer && dt > 0.0001 ? (p.z - camState.prevPlayerZ) / dt : 0;
      camState.prevPlayerX = p.x;
      camState.prevPlayerZ = p.z;
      camState.hasPrevPlayer = true;
      const realSpeed = Math.hypot(postVelX, postVelZ);

      if (p.dodgeTimer > 0) {
        playerRig.bodyPivot.rotation.x = (1 - p.dodgeTimer / CONFIG.DODGE_DURATION) * Math.PI * 2;
        playerRig.bodyPivot.position.y = 0.14;
      } else {
        const runCycle = state.time * 13.5;
        const moving = realSpeed > 0.35;
        const swing = moving ? Math.sin(runCycle) * 0.62 : 0;
        playerRig.bodyPivot.rotation.x = moving ? 0.14 : 0;
        playerRig.bodyPivot.position.y = moving ? Math.abs(Math.sin(runCycle)) * 0.06 : Math.sin(state.time * 2.4) * 0.012;

        playerRig.leftLeg.hip.rotation.x = swing;
        playerRig.rightLeg.hip.rotation.x = -swing;
        playerRig.leftLeg.knee.rotation.x = moving ? Math.max(0, -Math.sin(runCycle) * 0.72) : 0.05;
        playerRig.rightLeg.knee.rotation.x = moving ? Math.max(0, Math.sin(runCycle) * 0.72) : 0.05;

        if (p.attackAnimTimer > 0) {
          const prog = 1 - Math.min(1, p.attackAnimTimer / 0.34);
          if (p.attackAnimKind === 'sword_spin' || p.attackAnimKind === 'spear_ring') {
            playerRig.bodyPivot.rotation.y = prog * Math.PI * 2;
            playerRig.rightArm.shoulder.rotation.x = -1.45;
            playerRig.rightArm.shoulder.rotation.z = -0.85;
          } else if (p.weaponId === 'spear') {
            playerRig.bodyPivot.rotation.y = -0.25 + prog * 0.45;
            playerRig.rightArm.shoulder.rotation.x = -1.65;
            playerRig.rightArm.elbow.rotation.x = -0.15;
            playerRig.leftArm.shoulder.rotation.x = -1.1;
          } else if (p.weaponId === 'fist') {
            const alt = p.comboStep % 2 === 0;
            playerRig.bodyPivot.rotation.y = (alt ? 1 : -1) * (0.35 - prog * 0.7);
            playerRig.rightArm.shoulder.rotation.x = alt ? (-1.8 + prog * 0.5) : -0.6;
            playerRig.leftArm.shoulder.rotation.x = !alt ? (-1.8 + prog * 0.5) : -0.6;
          } else {
            // ดาบฟันกวาดเฉียงกว้าง
            playerRig.bodyPivot.rotation.y = -0.7 + prog * 1.45;
            playerRig.rightArm.shoulder.rotation.x = -2.2 + prog * 2.6;
            playerRig.rightArm.shoulder.rotation.z = -0.45 + prog * 0.85;
            playerRig.rightArm.elbow.rotation.x = -0.25;
            playerRig.leftArm.shoulder.rotation.x = -0.5;
          }
        } else {
          playerRig.bodyPivot.rotation.y = 0;
          playerRig.rightArm.shoulder.rotation.z = -0.08;
          playerRig.rightArm.shoulder.rotation.x = -swing * 0.65 - 0.16;
          playerRig.rightArm.elbow.rotation.x = -0.42;
          playerRig.leftArm.shoulder.rotation.x = swing * 0.65 - 0.12;
          playerRig.leftArm.elbow.rotation.x = -0.35;
        }
      }

      // กล้อง 3D Orbit + Post-Collision Velocity Look-Ahead (หยุดไหลเมื่อดันกำแพง — Codex P1)
      const maxLead = isTouchMode ? 1.4 : 2.05;
      let desiredLeadX = 0;
      let desiredLeadZ = 0;
      if (realSpeed > 0.45) {
        const nx = postVelX / realSpeed;
        const nz = postVelZ / realSpeed;
        const dot = nx * camState.lastVelX + nz * camState.lastVelZ;
        if (dot < -0.25 && Math.hypot(camState.lastVelX, camState.lastVelZ) > 0.5) {
          camState.reverseDelayTimer = 0.12;
        }
        camState.lastVelX = nx;
        camState.lastVelZ = nz;
        if (camState.reverseDelayTimer <= 0) {
          desiredLeadX = nx * maxLead;
          desiredLeadZ = nz * maxLead;
        }
      }
      if (camState.reverseDelayTimer > 0) {
        camState.reverseDelayTimer = Math.max(0, camState.reverseDelayTimer - dt);
      }

      const damp = 1 - Math.exp(-4.5 * Math.min(dt, 0.05));
      camState.leadX += (desiredLeadX - camState.leadX) * damp;
      camState.leadZ += (desiredLeadZ - camState.leadZ) * damp;

      const focusX = p.x + camState.leadX;
      const focusZ = p.z + camState.leadZ;
      camState.targetX += (focusX - camState.targetX) * Math.min(1, damp * 2.3);
      camState.targetZ += (focusZ - camState.targetZ) * Math.min(1, damp * 2.3);

      // จำกัดระยะกล้องในอาคารตามจุดชนแรกของแนวกล้องกับผนังทึบทั้ง 3 ด้าน (ซ้าย/ขวา/หลัง — Codex P1)
      let effDist = camState.distance;
      const zone = MAPS.getZone(state.zoneId);
      if (zone.theme !== 'outdoor') {
        const margin = 0.65;
        const cosP = Math.cos(camState.pitch);
        const dirX = Math.sin(camState.yaw) * cosP;
        const dirZ = Math.cos(camState.yaw) * cosP;
        let maxD = effDist;

        if (dirZ < -1e-4) {
          const dBack = ((zone.bounds.minZ + margin) - camState.targetZ) / dirZ;
          if (dBack > 0) maxD = Math.min(maxD, dBack);
        }
        if (dirX < -1e-4) {
          const dLeft = ((zone.bounds.minX + margin) - camState.targetX) / dirX;
          if (dLeft > 0) maxD = Math.min(maxD, dLeft);
        } else if (dirX > 1e-4) {
          const dRight = ((zone.bounds.maxX - margin) - camState.targetX) / dirX;
          if (dRight > 0) maxD = Math.min(maxD, dRight);
        }
        effDist = Math.max(3.6, Math.min(effDist, maxD));
      }

      const horizDist = Math.cos(camState.pitch) * effDist;
      let camY = Math.sin(camState.pitch) * effDist + 1.15;
      let camX = camState.targetX + Math.sin(camState.yaw) * horizDist;
      let camZ = camState.targetZ + Math.cos(camState.yaw) * horizDist;

      // Camera Screen Shake หลังคำนวณ Orbit (ไม่กระทบ yaw เดิน — Codex)
      if (camState.shakeTimer > 0) {
        camState.shakeTimer = Math.max(0, camState.shakeTimer - dt);
        const env = Math.pow(camState.shakeTimer / Math.max(0.01, camState.shakeDuration), 2);
        const amp = camState.shakeStrength * env;
        camX += Math.sin(state.time * 75) * amp;
        camY += Math.cos(state.time * 63) * amp * 0.7;
        camZ += Math.sin(state.time * 89) * amp;
      }

      camera.position.set(camX, camY, camZ);
      camera.lookAt(camState.targetX, 1.12, camState.targetZ);
      camera.updateMatrixWorld(true); // อัปเดต Matrix ก่อน Project ป้ายและดาเมจ (Codex P1)

      if (skyDome.visible) {
        skyDome.position.set(camX, 0, camZ);
      }

      for (let i = 0; i < doorLabels.length; i++) {
        const d = doorLabels[i];
        const sc = projectToScreen(d.x, d.y, d.z);
        if (sc.visible) {
          d.el.style.display = 'block';
          d.el.style.left = sc.x + 'px';
          d.el.style.top = sc.y + 'px';
        } else {
          d.el.style.display = 'none';
        }
      }

      syncEnemies(state, dt);
      updateVfx(dt);
      flushDamagePops();

      renderer.info.reset();
      renderer.render(scene, camera);
    }

    function preAimCamera(x, z, yaw) {
      camState.targetX = x;
      camState.targetZ = z;
      camState.prevPlayerX = x;
      camState.prevPlayerZ = z;
      camState.hasPrevPlayer = true;
      camState.leadX = 0;
      camState.leadZ = 0;
      if (typeof yaw === 'number') {
        camState.yaw = yaw;
      }
    }

    function orbit(deltaYaw, deltaPitch) {
      camState.yaw -= deltaYaw;
      camState.pitch = Math.max(0.36, Math.min(1.16, camState.pitch + deltaPitch));
    }

    function zoom(delta) {
      camState.distance = Math.max(7.0, Math.min(18.0, camState.distance + delta));
    }

    function resetCamera() {
      camState.yaw = currentZoneId === 'training_yard' ? 0 : -0.16;
      camState.pitch = 0.64;
      camState.distance = 11.4;
    }

    function resize() {
      const w = containerEl.clientWidth || window.innerWidth;
      const h = Math.max(1, containerEl.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }

    function dispose() {
      clearVfxList();
      disposeObject3D(zoneGroup, sharedAssets);
      disposeObject3D(entitiesGroup, sharedAssets);
      sharedAssets.forEach(function (a) {
        if (a && typeof a.dispose === 'function') a.dispose();
      });
      sharedAssets.clear();
      renderer.dispose();
    }

    return {
      render: render,
      spawnVfx: spawnVfx,
      spawnDamagePop: spawnDamagePop,
      addScreenShake: addScreenShake,
      attachVisual: function (asset) { return attachVisual(THREE, playerRig, asset); },
      preAimCamera: preAimCamera,
      orbit: orbit,
      zoom: zoom,
      resetCamera: resetCamera,
      getCameraYaw: function () { return camState.yaw; },
      getMemoryStats: function () {
        return {
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles
        };
      },
      resize: resize,
      dispose: dispose,
      canvas: renderer.domElement
    };
  }

  root.SchoolClashRpgRenderer = Object.freeze({
    createRenderer: createRenderer
  });
})(typeof window !== 'undefined' ? window : globalThis);
