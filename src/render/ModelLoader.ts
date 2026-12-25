// ตัวโหลดโมเดล 3D GLB (CC0 Quaternius) + แมปแอนิเมชัน 3D แท้ 22 ท่าเข้ากระดูก 21 ข้อแบบไร้รอยต่อ
// รองรับการติดอาวุธ 3D เรืองแสงสไตล์ RAN Online (+9) บนกระดูกมือขวา/ซ้าย และปรับชุดนักเรียนอัตโนมัติ

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export type ModelRole = 'hero' | 'brawler' | 'striker' | 'bruiser' | 'boss';

export type AnimKey =
  | 'idle_sword'
  | 'idle'
  | 'run'
  | 'walk'
  | 'slash'
  | 'punch_r'
  | 'punch_l'
  | 'kick_r'
  | 'kick_l'
  | 'roll'
  | 'hit'
  | 'death'
  | 'cast';

export interface LoadedCharacterBundle {
  models: Record<ModelRole, THREE.Group>;
  weapons: {
    katana: THREE.Group;
    club: THREE.Group;
    dagger: THREE.Group;
    greatsword: THREE.Group;
  };
  sourceClips: Record<AnimKey, THREE.AnimationClip>;
  srcStandY: number;
  remappedCache: Map<number, Record<AnimKey, THREE.AnimationClip>>;
}

const RAW_ANIM_MAP: Record<AnimKey, string[]> = {
  idle_sword: ['Idle_Sword', 'Idle_Neutral'],
  idle: ['Idle_Neutral', 'Idle_Sword'],
  run: ['Run', 'Walk'],
  walk: ['Walk', 'Run'],
  slash: ['Sword_Slash'],
  punch_r: ['Punch_Right'],
  punch_l: ['Punch_Left'],
  kick_r: ['Kick_Right'],
  kick_l: ['Kick_Left'],
  roll: ['Roll'],
  hit: ['HitRecieve', 'HitRecieve_2'],
  death: ['Death'],
  cast: ['Interact', 'Wave', 'Punch_Right']
};

// ใช้ชื่อกระดูกแบบ sanitized (Three.js GLTFLoader ลบจุด '.' ออก เช่น UpperArm.L -> UpperArmL)
// และข้าม FootL/FootR เนื่องจากไฟล์แอนิเมชันผูก Foot เป็น IK ใต้ Root ขณะที่โมเดลตัวละครผูกใต้ LowerLeg
const CORE_BONES = new Set([
  'Hips',
  'Abdomen',
  'Torso',
  'Chest',
  'Neck',
  'Head',
  'ShoulderL',
  'UpperArmL',
  'LowerArmL',
  'HandL',
  'ShoulderR',
  'UpperArmR',
  'LowerArmR',
  'HandR',
  'UpperLegL',
  'LowerLegL',
  'UpperLegR',
  'LowerLegR'
]);

function findClip(clips: readonly THREE.AnimationClip[], suffixes: readonly string[]): THREE.AnimationClip {
  for (const s of suffixes) {
    const exact = clips.find((c) => c.name === s || c.name.endsWith(`|${s}`));
    if (exact) return exact;
  }
  return clips[0];
}

// หาความสูงยืนปกติของกระดูก Body จากคลิป Idle_Neutral เฟรมแรก
function extractStandingBodyY(idleClip: THREE.AnimationClip): number {
  for (const track of idleClip.tracks) {
    if (track.name === 'Body.position' && track.values.length >= 2) {
      return track.values[1];
    }
  }
  return 0.00629;
}

// รีแมป AnimationClip จากโครงกระดูก Quaternius (Body -> Hips) ให้เล่นบน Suit/Punk/Casual/Swat/Adventurer ได้ 100%
function remapClipForTarget(clip: THREE.AnimationClip, targetHipsRestY: number, srcStandY: number): THREE.AnimationClip {
  const newTracks: THREE.KeyframeTrack[] = [];
  const hipsScale = srcStandY > 0.0001 ? targetHipsRestY / srcStandY : 1.45;

  for (const track of clip.tracks) {
    const dotIdx = track.name.lastIndexOf('.');
    if (dotIdx <= 0) continue;
    const rawBone = track.name.slice(0, dotIdx);
    const prop = track.name.slice(dotIdx + 1);

    // ข้าม .scale เพื่อกันข้อต่อยืดหดผิดส่วน
    if (prop === 'scale') continue;

    // ตัดจุด '.' ออกให้ตรงกับชื่อ Node ที่ GLTFLoader สร้างขึ้น และแมป Body -> Hips
    const normalized = rawBone.replace(/\./g, '');
    const boneName = normalized === 'Body' ? 'Hips' : normalized;
    if (!CORE_BONES.has(boneName)) continue;

    if (prop === 'quaternion') {
      const cloned = track.clone();
      cloned.name = `${boneName}.quaternion`;
      newTracks.push(cloned);
    } else if (prop === 'position' && normalized === 'Body') {
      // เก็บเฉพาะจังหวะเด้ง/ย่อ/ล้มตามแกน Y ของสะโพกตามสัดส่วนความสูงจริง และตรึง X/Z ให้อยู่กับ Hitbox เกม
      const srcVals = track.values;
      const outVals = new Float32Array(srcVals.length);
      for (let i = 0; i < srcVals.length; i += 3) {
        outVals[i] = 0;
        outVals[i + 1] = Math.max(0.0008, targetHipsRestY + (srcVals[i + 1] - srcStandY) * hipsScale);
        outVals[i + 2] = 0;
      }
      newTracks.push(new THREE.VectorKeyframeTrack('Hips.position', Array.from(track.times), Array.from(outVals)));
    }
  }

  return new THREE.AnimationClip(clip.name, clip.duration, newTracks);
}

// ปรับสีวัสดุให้ตัวละครดูเป็นนักเรียนสายบู๊สไตล์ RAN Online ชัดเจนและรับแสงเงา 3D สวยงาม
function styleCharacterMaterials(root: THREE.Object3D, role: ModelRole): void {
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    obj.frustumCulled = false;

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const clonedMats = mats.map((m) => {
      const mat = m.clone();
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.roughness = Math.min(0.75, Math.max(0.35, mat.roughness));
        mat.metalness = Math.min(0.25, mat.metalness);

        if (role === 'hero') {
          // พระเอกเสือ: เสื้อเชิ้ตขาวสไตล์เด็ก RAN + เนกไทแดงเพลิง + สูทน้ำเงินเข้มสถาบัน
          if (mat.name === 'White') mat.color.set('#f8fafc');
          if (mat.name === 'Tie') mat.color.set('#f43f5e');
          if (mat.name === 'Suit') mat.color.set('#283a61');
          if (mat.name === 'Black') mat.color.set('#1e2433');
          if (mat.name === 'Hair') mat.color.set('#1d1826');
          if (mat.name === 'Skin') mat.color.set('#f6cfb0');
        } else if (role === 'brawler') {
          if (mat.name === 'Red' || mat.name === 'Red_Dark') mat.color.set('#c084fc');
        } else if (role === 'striker') {
          if (/purple|lightblue|blue|shirt|main/i.test(mat.name)) mat.color.set('#0ea5e9');
        } else if (role === 'bruiser') {
          if (/swat|armor|vest|main|black/i.test(mat.name)) mat.color.set(mat.name === 'Swat' ? '#5c3c24' : '#2a1d14');
        } else if (role === 'boss') {
          // บอสพี่สิงห์เหล็ก: เกราะดำตัดแดงเพลิง-ทองดุดัน
          if (/brown|green|blue|shirt|vest/i.test(mat.name)) mat.color.set('#3b1022');
          if (/gold|yellow|belt/i.test(mat.name)) mat.color.set('#facc15');
        }
      }
      return mat;
    });

    obj.material = Array.isArray(obj.material) ? clonedMats : clonedMats[0];
  });
}

// สร้างอาวุธ 3D พร้อมออร่าเรืองแสง +9 แบบเกม RAN Online!
// วางแนวแกน +Y ของอาวุธให้ตรงกับกระดูก Weapon ดั้งเดิมของ Quaternius 100%
function createGlowingWeapon(
  template: THREE.Group,
  glowHex: number,
  scaleFactor: number,
  targetMeters: number,
  isLeftHand = false,
  glowWood = false
): THREE.Group {
  const holder = new THREE.Group();
  // ค่าพิกัดและ Quaternion ดั้งเดิมของกระดูก Weapon ใต้ HandR ใน anims_humanoid.glb
  holder.position.set(isLeftHand ? -0.00031 : 0.00031, 0.00072, -0.0002);
  holder.quaternion.set(0.024, 0, isLeftHand ? -0.685 : 0.685, 0.728).normalize();

  const clone = template.clone(true);
  clone.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const styled = mats.map((m) => {
      const mat = m.clone();
      if (mat instanceof THREE.MeshStandardMaterial) {
        const isBlade = /metal|blade|silver|grey|steel|iron/i.test(mat.name) || (glowWood && /wood/i.test(mat.name));
        if (isBlade) {
          mat.emissive = new THREE.Color(glowHex);
          mat.emissiveIntensity = 0.85;
          mat.metalness = glowWood ? 0.42 : 0.78;
          mat.roughness = 0.2;
        }
      }
      return mat;
    });
    obj.material = Array.isArray(obj.material) ? styled : styled[0];
  });

  // HandR อยู่ใน CharacterArmature (scale=100) จึงคูณ 0.01 เพื่อให้สเกลเป็นเมตรจริง
  clone.scale.setScalar(0.01 * scaleFactor);
  holder.add(clone);

  // แถบออร่าเรืองแสง +9 หุ้มตัวใบดาบสไตล์ RAN Online (ยาวขนานแกน +Y ของใบดาบพอดี!)
  const auraLen = targetMeters * 0.01 * 0.78;
  const auraGeo = new THREE.CylinderGeometry(0.00028 * targetMeters, 0.00055 * targetMeters, auraLen, 8);
  const auraMat = new THREE.MeshBasicMaterial({
    color: glowHex,
    transparent: true,
    opacity: 0.46,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const auraMesh = new THREE.Mesh(auraGeo, auraMat);
  auraMesh.userData.ownGeo = true;
  auraMesh.position.set(0, targetMeters * 0.01 * 0.48, 0);
  holder.add(auraMesh);

  return holder;
}

export class AnimatedActor3D {
  public readonly root = new THREE.Group();
  public readonly modelRoot: THREE.Object3D;
  public readonly mixer: THREE.AnimationMixer;
  public readonly actions: Record<AnimKey, THREE.AnimationAction>;
  public weaponLight?: THREE.PointLight;

  private currentKey: AnimKey = 'idle_sword';
  private baseMaterials: Array<{ mat: THREE.MeshStandardMaterial; origEmissive: THREE.Color; origIntensity: number }> = [];

  constructor(
    role: ModelRole,
    bundle: LoadedCharacterBundle,
    worldScale: number
  ) {
    this.modelRoot = SkeletonUtils.clone(bundle.models[role]);
    styleCharacterMaterials(this.modelRoot, role);
    this.modelRoot.scale.setScalar(worldScale);
    this.root.add(this.modelRoot);

    // เก็บวัสดุทั้งหมดไว้ทำ Hit-Flash สีขาว/แดง/ฟ้า
    this.modelRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          this.baseMaterials.push({
            mat: m,
            origEmissive: m.emissive.clone(),
            origIntensity: m.emissiveIntensity
          });
        }
      }
    });

    // หาตำแหน่งพักของกระดูก Hips เพื่อรีแมปแอนิเมชัน 3D 22 ท่า (พร้อมแคชต่อค่า HipsY)
    const hipsBone = this.modelRoot.getObjectByName('Hips');
    const hipsRestY = hipsBone ? hipsBone.position.y : 0.00894;
    const cacheKey = Math.round(hipsRestY * 100000);
    let remappedMap = bundle.remappedCache.get(cacheKey);
    if (!remappedMap) {
      remappedMap = {} as Record<AnimKey, THREE.AnimationClip>;
      (Object.keys(bundle.sourceClips) as AnimKey[]).forEach((k) => {
        remappedMap![k] = remapClipForTarget(bundle.sourceClips[k], hipsRestY, bundle.srcStandY);
      });
      bundle.remappedCache.set(cacheKey, remappedMap);
    }

    this.mixer = new THREE.AnimationMixer(this.modelRoot);
    const actions = {} as Record<AnimKey, THREE.AnimationAction>;
    (Object.keys(remappedMap) as AnimKey[]).forEach((k) => {
      const act = this.mixer.clipAction(remappedMap![k]);
      if (k === 'slash' || k === 'punch_r' || k === 'punch_l' || k === 'kick_r' || k === 'kick_l' || k === 'roll' || k === 'hit' || k === 'death' || k === 'cast') {
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = true;
      } else {
        act.setLoop(THREE.LoopRepeat, Infinity);
      }
      actions[k] = act;
    });
    this.actions = actions;

    // ติดอาวุธ 3D เรืองแสง +9 เข้ากระดูก HandR (และ HandL สำหรับ Striker)
    // หมายเหตุ: Three.js GLTFLoader ลบจุด '.' ออกจากชื่อกระดูก (Hand.R -> HandR)
    const handR = this.modelRoot.getObjectByName('HandR') ?? this.modelRoot.getObjectByName('Hand.R');
    const handL = this.modelRoot.getObjectByName('HandL') ?? this.modelRoot.getObjectByName('Hand.L');
    if (handR) {
      if (role === 'hero') {
        // คาตานะ 3.77m -> ย่อเป็น 1.65m เรืองแสงไฟฟ้า +9
        const w = createGlowingWeapon(bundle.weapons.katana, 0x38bdf8, 0.44, 1.65, false);
        handR.add(w);
        this.weaponLight = new THREE.PointLight(0x38bdf8, 1.8, 5.0);
        this.weaponLight.position.set(0, 0.006, 0.002);
        w.add(this.weaponLight);
      } else if (role === 'bruiser') {
        // ไม้กระบองเหล็ก 2.83m -> ย่อเป็น 1.25m เรืองแสงส้ม +7
        const w = createGlowingWeapon(bundle.weapons.club, 0xf59e0b, 0.44, 1.25, false, true);
        handR.add(w);
      } else if (role === 'striker') {
        // มีดสั้นคู่ 2.61m -> ย่อเป็น 0.95m เรืองแสงฟ้า +7
        const wr = createGlowingWeapon(bundle.weapons.dagger, 0x22d3ee, 0.36, 0.95, false);
        handR.add(wr);
        if (handL) {
          const wl = createGlowingWeapon(bundle.weapons.dagger, 0x22d3ee, 0.36, 0.95, true);
          handL.add(wl);
        }
      } else if (role === 'boss') {
        // ดาบยักษ์ +9 เพลิงแดงของบอสพี่สิงห์เหล็ก (6.44m -> 2.25m × สเกลบอส = ดาบยักษ์สไตล์ RAN Online!)
        const w = createGlowingWeapon(bundle.weapons.greatsword, 0xf43f5e, 0.35, 2.25, false);
        handR.add(w);
        this.weaponLight = new THREE.PointLight(0xf43f5e, 2.6, 7.0);
        this.weaponLight.position.set(0, 0.01, 0.002);
        w.add(this.weaponLight);
      }
    }

    const startAnim: AnimKey = role === 'hero' || role === 'boss' ? 'idle_sword' : 'idle';
    this.currentKey = startAnim;
    this.actions[startAnim].play();
  }

  public play(key: AnimKey, opts: { fade?: number; timeScale?: number; forceRestart?: boolean } = {}): void {
    const fade = opts.fade ?? 0.11;
    const next = this.actions[key];
    if (!next) return;

    if (opts.timeScale !== undefined) next.timeScale = opts.timeScale;

    if (this.currentKey === key && !opts.forceRestart && next.isRunning()) {
      return;
    }

    const prev = this.actions[this.currentKey];
    next.reset();
    next.enabled = true;
    next.setEffectiveWeight(1);
    if (prev && prev !== next) {
      prev.crossFadeTo(next, fade, false);
    }
    next.play();
    this.currentKey = key;
  }

  public setFlash(colorHex: number | null, intensity = 0.7): void {
    for (const entry of this.baseMaterials) {
      if (colorHex !== null) {
        entry.mat.emissive.setHex(colorHex);
        entry.mat.emissiveIntensity = intensity;
      } else {
        entry.mat.emissive.copy(entry.origEmissive);
        entry.mat.emissiveIntensity = entry.origIntensity;
      }
    }
  }

  public update(dt: number): void {
    this.mixer.update(dt);
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.modelRoot);
    this.weaponLight?.dispose();
    const disposedMats = new Set<THREE.Material>();
    this.modelRoot.traverse((obj) => {
      if (obj instanceof THREE.SkinnedMesh && obj.skeleton) {
        obj.skeleton.dispose();
      }
      if (!(obj instanceof THREE.Mesh)) return;
      if (obj.userData.ownGeo) {
        obj.geometry.dispose();
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!disposedMats.has(m)) {
          disposedMats.add(m);
          m.dispose();
        }
      }
    });
  }
}

export async function loadCharacterBundle(): Promise<LoadedCharacterBundle> {
  const loader = new GLTFLoader();
  const load = (url: string): Promise<GLTF> =>
    new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));

  const [
    heroGltf,
    brawlerGltf,
    strikerGltf,
    bruiserGltf,
    bossGltf,
    animsGltf,
    katanaGltf,
    clubGltf,
    daggerGltf,
    greatswordGltf
  ] = await Promise.all([
    load('./assets/models/hero_suit.glb'),
    load('./assets/models/enemy_brawler.glb'),
    load('./assets/models/enemy_striker.glb'),
    load('./assets/models/enemy_bruiser.glb'),
    load('./assets/models/enemy_boss.glb'),
    load('./assets/models/anims_humanoid.glb'),
    load('./assets/models/weapon_katana.glb'),
    load('./assets/models/weapon_club.glb'),
    load('./assets/models/weapon_dagger.glb'),
    load('./assets/models/weapon_greatsword.glb')
  ]);

  const sourceClips = {} as Record<AnimKey, THREE.AnimationClip>;
  (Object.keys(RAW_ANIM_MAP) as AnimKey[]).forEach((key) => {
    sourceClips[key] = findClip(animsGltf.animations, RAW_ANIM_MAP[key]);
  });

  return {
    models: {
      hero: heroGltf.scene,
      brawler: brawlerGltf.scene,
      striker: strikerGltf.scene,
      bruiser: bruiserGltf.scene,
      boss: bossGltf.scene
    },
    weapons: {
      katana: katanaGltf.scene,
      club: clubGltf.scene,
      dagger: daggerGltf.scene,
      greatsword: greatswordGltf.scene
    },
    sourceClips,
    srcStandY: extractStandingBodyY(sourceClips.idle),
    remappedCache: new Map()
  };
}
