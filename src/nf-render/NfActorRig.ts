// โมดูลตัวละคร 3D โฉมใหม่ของ "คืนคลื่นซ้อน" (Smooth High-Poly Humanoid Models — Zero Boxy Characters!)
// 1. ใช้โมเดล 3D คนจริงทรงมนมาตรฐาน Mixamo / ReadyPlayerMe แยกชิ้นส่วน ผม/หน้า/เสื้อ/กางเกง/รองเท้าจริง (เปลี่ยนชุด 3D เรียลไทม์)
// 2. ขับแอนิเมชัน mocap จริง (Idle, Walk, Run, SwordRun, Slash, CrouchSlash, Kick, JumpHit, Roll) + อาวุธ 3D 4 สายขนาดสมจริงเป็นเมตร
// 3. NPC (พี่บัว / ลุงเมฆ / ฝน) และศัตรู/บอสทั้งหมดใช้โมเดลคนจริง/ชุดยุทธวิธีทรงมน ไม่มีโมเดลกล่องเหลือเลย!

import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getItemDef, getWeaponKindFromItem } from '../nf/data/items';
import { strikePose } from './strikePose';
import type {
  AppearanceConfig,
  EnemyArchetype,
  EnemyState,
  EquipmentLoadout,
  ModelPartSource,
  PlayerState,
  WeaponKind
} from '../nf/types';

export type NfAnimKey =
  | 'idle_combat'
  | 'idle'
  | 'idle_f'
  | 'walk'
  | 'run'
  | 'slash'
  | 'punch_l'
  | 'punch_r'
  | 'kick_r'
  | 'roll'
  | 'hit'
  | 'death'
  | 'cast';

export interface NfModelBundle {
  heroMale: THREE.Group;
  heroFemale: THREE.Group;
  heroStreet: THREE.Group;
  npcMale: THREE.Group;
  npcFemale: THREE.Group;
  enemyTactical: THREE.Group;
  tacticalNativeClips: {
    idle: THREE.AnimationClip;
    walk: THREE.AnimationClip;
    run: THREE.AnimationClip;
  };
  rawClips: Record<NfAnimKey, THREE.AnimationClip>;
  remappedCache: Map<string, Record<NfAnimKey, THREE.AnimationClip>>;
}

const MIXAMO_CORE_BONES = new Set([
  'Hips',
  'Spine',
  'Spine1',
  'Spine2',
  'Neck',
  'Head',
  'LeftShoulder',
  'LeftArm',
  'LeftForeArm',
  'LeftHand',
  'RightShoulder',
  'RightArm',
  'RightForeArm',
  'RightHand',
  'LeftUpLeg',
  'LeftLeg',
  'LeftFoot',
  'LeftToeBase',
  'RightUpLeg',
  'RightLeg',
  'RightFoot',
  'RightToeBase'
]);

function normalizeBoneName(raw: string): string {
  return raw.replace(/^mixamorig[0-9]*:?/i, '').replace(/\./g, '');
}

function remapClipForSkeleton(
  clip: THREE.AnimationClip,
  bonePrefix: string,
  targetHipsRestY: number,
  includeHipsPosition: boolean
): THREE.AnimationClip {
  const newTracks: THREE.KeyframeTrack[] = [];

  for (const track of clip.tracks) {
    const dotIdx = track.name.lastIndexOf('.');
    if (dotIdx <= 0) continue;
    const rawBone = track.name.slice(0, dotIdx);
    const prop = track.name.slice(dotIdx + 1);
    if (prop === 'scale') continue;

    const clean = normalizeBoneName(rawBone);
    if (!MIXAMO_CORE_BONES.has(clean)) continue;
    const targetBone = `${bonePrefix}${clean}`;

    if (prop === 'quaternion') {
      const cloned = track.clone();
      cloned.name = `${targetBone}.quaternion`;
      newTracks.push(cloned);
    } else if (prop === 'position' && clean === 'Hips' && includeHipsPosition) {
      const srcVals = track.values;
      if (srcVals.length < 3) continue;
      const srcStartY = srcVals[1];
      // ปรับหน่วยอัตโนมัติระหว่าง FBX (เซนติเมตร ~100) กับ ReadyPlayerMe GLB (เมตร ~1.0)
      let unitScale = 1.0;
      if (Math.abs(srcStartY) > 10 && targetHipsRestY < 10) unitScale = 0.01;
      else if (Math.abs(srcStartY) < 10 && targetHipsRestY > 10) unitScale = 100.0;

      const outVals = new Float32Array(srcVals.length);
      for (let i = 0; i < srcVals.length; i += 3) {
        outVals[i] = 0;
        outVals[i + 1] = Math.max(0.2, targetHipsRestY + (srcVals[i + 1] - srcStartY) * unitScale);
        outVals[i + 2] = 0;
      }
      newTracks.push(
        new THREE.VectorKeyframeTrack(`${targetBone}.position`, Array.from(track.times), Array.from(outVals))
      );
    }
  }

  return new THREE.AnimationClip(clip.name, clip.duration, newTracks);
}

function getRemappedClips(
  bundle: NfModelBundle,
  bonePrefix: string,
  hipsRestY: number,
  includeHipsPosition = true
): Record<NfAnimKey, THREE.AnimationClip> {
  const key = `${bonePrefix}|${Math.round(hipsRestY * 1000)}|${includeHipsPosition ? 1 : 0}`;
  let cached = bundle.remappedCache.get(key);
  if (!cached) {
    cached = {} as Record<NfAnimKey, THREE.AnimationClip>;
    (Object.keys(bundle.rawClips) as NfAnimKey[]).forEach((k) => {
      cached![k] = remapClipForSkeleton(bundle.rawClips[k], bonePrefix, hipsRestY, includeHipsPosition);
    });
    bundle.remappedCache.set(key, cached);
  }
  return cached;
}

export function worldAngleToYaw(angleRad: number): number {
  return Math.atan2(Math.cos(angleRad), Math.sin(angleRad));
}

function markOwnMesh(mesh: THREE.Mesh): THREE.Mesh {
  mesh.userData.ownGeo = true;
  mesh.castShadow = true;
  return mesh;
}

function disposeGroupDeep(g: THREE.Group | null): void {
  if (!g) return;
  g.parent?.remove(g);
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      if (o.userData.ownGeo) o.geometry.dispose();
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      ms.forEach((m) => m.dispose());
    }
  });
}

function findMixamoBone(root: THREE.Object3D, baseName: string): THREE.Object3D | null {
  return (
    root.getObjectByName(baseName) ??
    root.getObjectByName(`mixamorig${baseName}`) ??
    root.getObjectByName(`mixamorig:${baseName}`) ??
    null
  );
}

// ===== อาวุธ 3D ขนาดสมจริงในหน่วยเมตร (ติดกระดูก RightHand / LeftHand ของคนจริง) =====
function makeHandWeaponHolder(isLeft: boolean): THREE.Group {
  const holder = new THREE.Group();
  holder.position.set(isLeft ? -0.025 : 0.025, 0.085, 0.02);
  // หมุนให้แกนอาวุธ (+Y) พุ่งไปด้านหน้าเฉียงออกนอกลำตัวทั้งมือซ้ายและมือขวา ไม่พาดทับหน้าท้องหรือขา!
  if (isLeft) {
    holder.rotation.set(0.35, 0.55, -Math.PI * 0.34);
  } else {
    holder.rotation.set(-0.15, 0, -Math.PI * 0.44);
  }
  return holder;
}

// 1. กระบองพับคู่ (ความยาว ~0.68m เรืองแสงตามระดับ +1/+2)
function createFoldingBatonMesh(tier: number, glowHex: number, isLeft: boolean): THREE.Group {
  const holder = makeHandWeaponHolder(isLeft);
  if (isLeft) holder.rotateZ(0.22);

  const handle = markOwnMesh(
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.022, 0.2, 10),
      new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.85, metalness: 0.2 })
    )
  );
  handle.position.y = 0.04;
  holder.add(handle);

  const guardRing = markOwnMesh(
    new THREE.Mesh(
      new THREE.TorusGeometry(0.032, 0.008, 8, 14),
      new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.8, roughness: 0.3 })
    )
  );
  guardRing.rotation.x = Math.PI * 0.5;
  guardRing.position.y = 0.14;
  holder.add(guardRing);

  const shaft = markOwnMesh(
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.017, 0.02, 0.42, 10),
      new THREE.MeshStandardMaterial({
        color: tier >= 2 ? 0xe2e8f0 : tier >= 1 ? 0x94a3b8 : 0x64748b,
        metalness: 0.85,
        roughness: 0.22,
        emissive: new THREE.Color(glowHex),
        emissiveIntensity: tier >= 2 ? 0.6 : tier >= 1 ? 0.35 : 0.12
      })
    )
  );
  shaft.position.y = 0.35;
  holder.add(shaft);

  const tip = markOwnMesh(
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.018, 0.13, 10),
      new THREE.MeshStandardMaterial({
        color: glowHex,
        emissive: new THREE.Color(glowHex),
        emissiveIntensity: tier >= 2 ? 1.4 : tier >= 1 ? 0.95 : 0.55,
        roughness: 0.2,
        metalness: 0.5
      })
    )
  );
  tip.position.y = 0.6;
  holder.add(tip);

  if (tier >= 1) {
    const aura = markOwnMesh(
      new THREE.Mesh(
        new THREE.CylinderGeometry(0.034, 0.026, 0.48, 10),
        new THREE.MeshBasicMaterial({
          color: glowHex,
          transparent: true,
          opacity: tier >= 2 ? 0.45 : 0.28,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      )
    );
    aura.position.y = 0.42;
    holder.add(aura);
  }
  return holder;
}

// 2. เครื่องยิงหมุดแม่เหล็ก (รางแม่เหล็กคู่ + คอยล์เรืองแสงสีฟ้า ยาว ~0.92m)
function createRailgunMesh(glowHex: number): THREE.Group {
  const holder = makeHandWeaponHolder(false);
  const body = markOwnMesh(
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.056, 0.38, 12),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.78, roughness: 0.28 })
    )
  );
  body.position.set(0, 0.2, 0.02);
  holder.add(body);

  const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.88, roughness: 0.18 });
  for (const ox of [-0.034, 0.034]) {
    const rail = markOwnMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.016, 0.66, 8), railMat));
    rail.position.set(ox, 0.6, 0.02);
    holder.add(rail);
  }

  const core = markOwnMesh(
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 0.62, 10),
      new THREE.MeshStandardMaterial({ color: glowHex, emissive: new THREE.Color(glowHex), emissiveIntensity: 1.6 })
    )
  );
  core.position.set(0, 0.58, 0.02);
  holder.add(core);

  for (const ry of [0.38, 0.56, 0.74]) {
    const coil = markOwnMesh(
      new THREE.Mesh(
        new THREE.TorusGeometry(0.042, 0.008, 8, 16),
        new THREE.MeshStandardMaterial({ color: glowHex, emissive: new THREE.Color(glowHex), emissiveIntensity: 1.1 })
      )
    );
    coil.rotation.x = Math.PI * 0.5;
    coil.position.set(0, ry, 0.02);
    holder.add(coil);
  }
  return holder;
}

// 3. โล่ล้อเหล็ก (ล้อเหล็กซี่ลวดติดแขนซ้ายขนาดสมจริง 0.44m)
function createWheelShieldMesh(glowHex: number): THREE.Group {
  const holder = new THREE.Group();
  holder.position.set(-0.07, 0.06, 0.05);
  holder.rotation.set(0.2, -0.3, 0.15);

  const rim = markOwnMesh(
    new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.046, 12, 24),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.3 })
    )
  );
  rim.rotation.y = Math.PI * 0.5;
  holder.add(rim);

  const hub = markOwnMesh(
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.27, 0.27, 0.036, 20),
      new THREE.MeshStandardMaterial({
        color: 0x475569,
        metalness: 0.78,
        roughness: 0.32,
        emissive: new THREE.Color(glowHex),
        emissiveIntensity: 0.32
      })
    )
  );
  hub.rotation.z = Math.PI * 0.5;
  holder.add(hub);

  const ringGlow = markOwnMesh(
    new THREE.Mesh(
      new THREE.TorusGeometry(0.18, 0.016, 8, 20),
      new THREE.MeshBasicMaterial({ color: glowHex, transparent: true, opacity: 0.88 })
    )
  );
  ringGlow.rotation.y = Math.PI * 0.5;
  ringGlow.position.x = -0.024;
  holder.add(ringGlow);

  return holder;
}

// 4. ส้อมเสียงยาว (ก้านโลหะยาว ~1.45m ปลายสองง่ามเรืองแสงสีเขียวมรกต-ฟ้า)
function createTuningForkMesh(glowHex: number): THREE.Group {
  const holder = makeHandWeaponHolder(false);
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    metalness: 0.9,
    roughness: 0.18,
    emissive: new THREE.Color(glowHex),
    emissiveIntensity: 0.45
  });

  const stem = markOwnMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.85, 10), metalMat));
  stem.position.y = 0.26;
  holder.add(stem);

  const bridge = markOwnMesh(new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.018, 8, 16, Math.PI), metalMat));
  bridge.rotation.z = Math.PI;
  bridge.position.y = 0.76;
  holder.add(bridge);

  const prongMat = new THREE.MeshStandardMaterial({
    color: glowHex,
    emissive: new THREE.Color(glowHex),
    emissiveIntensity: 1.4,
    metalness: 0.72,
    roughness: 0.18
  });
  for (const px of [-0.088, 0.088]) {
    const prong = markOwnMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.019, 0.54, 10), prongMat));
    prong.position.set(px, 1.03, 0);
    holder.add(prong);
  }
  return holder;
}

// เป้วิทยุสนาม 3D ทรงมนละเอียด (ติดกระดูก Spine2 — ไม่มีรูปทรงกล่องทื่อๆ!)
function createSculptedRadioPack(primary: string, secondary: string, isCoilPack: boolean): THREE.Group {
  const g = new THREE.Group();
  g.position.set(0, 0.08, -0.17);

  const bodyMat = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.52, metalness: 0.32 });
  const trimMat = new THREE.MeshStandardMaterial({
    color: secondary,
    emissive: new THREE.Color(secondary),
    emissiveIntensity: 0.65,
    roughness: 0.3,
    metalness: 0.55
  });

  // กระบอกวิทยุคู่โค้งมน
  for (const ox of [-0.085, 0.085]) {
    const pod = markOwnMesh(new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.18, 8, 12), bodyMat));
    pod.position.set(ox, 0, 0);
    g.add(pod);
  }

  // จานคลื่นตรงกลาง
  const dial = markOwnMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.06, 16), trimMat));
  dial.rotation.x = Math.PI * 0.5;
  dial.position.set(0, 0.02, -0.05);
  g.add(dial);

  // เสาวิทยุสนามเรียวสูง
  const antenna = markOwnMesh(
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.01, 0.44, 8),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.25 })
    )
  );
  antenna.position.set(0.11, 0.28, -0.02);
  antenna.rotation.z = -0.14;
  g.add(antenna);

  const tip = markOwnMesh(
    new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 10, 8),
      new THREE.MeshStandardMaterial({ color: secondary, emissive: new THREE.Color(secondary), emissiveIntensity: 1.4 })
    )
  );
  tip.position.set(0.14, 0.49, -0.02);
  g.add(tip);

  if (isCoilPack) {
    const coilRing = markOwnMesh(
      new THREE.Mesh(
        new THREE.TorusGeometry(0.15, 0.016, 10, 22),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 1.2 })
      )
    );
    coilRing.position.set(0, 0.04, -0.08);
    g.add(coilRing);
  }
  return g;
}

// เกราะไหล่/ตราสื่อสารโค้งมนสำหรับชุด Rare/Epic (Top ที่มี armor/coat)
function createTacticalShoulderTrim(accentHex: string, primaryHex: string): {
  chestBadge: THREE.Group;
  padL: THREE.Group;
  padR: THREE.Group;
} {
  const padMat = new THREE.MeshStandardMaterial({ color: primaryHex, roughness: 0.4, metalness: 0.58 });
  const glowMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 0.9,
    roughness: 0.25,
    metalness: 0.5
  });

  const makePad = (side: -1 | 1) => {
    const pg = new THREE.Group();
    const dome = markOwnMesh(
      new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), padMat)
    );
    dome.position.set(side * 0.02, 0.03, 0);
    dome.rotation.z = -side * 0.55;
    pg.add(dome);

    const stripe = markOwnMesh(new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.011, 8, 16, Math.PI), glowMat));
    stripe.position.set(side * 0.025, 0.04, 0);
    stripe.rotation.z = -side * 0.55;
    pg.add(stripe);
    return pg;
  };

  const chestBadge = new THREE.Group();
  chestBadge.position.set(0, 0.1, 0.145);
  const emblem = markOwnMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.02, 14), glowMat));
  emblem.rotation.x = Math.PI * 0.5;
  chestBadge.add(emblem);

  return { chestBadge, padL: makePad(1), padR: makePad(-1) };
}

// กระบังหน้า/หูฟังวิทยุโค้งมนสำหรับสไตล์ 'adventurer'
function createRadioVisorAccessory(accentHex: string): THREE.Group {
  const g = new THREE.Group();
  g.position.set(0, 0.06, 0.015);
  const band = markOwnMesh(
    new THREE.Mesh(
      new THREE.TorusGeometry(0.115, 0.013, 8, 20, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 })
    )
  );
  band.position.y = 0.06;
  g.add(band);

  const visor = markOwnMesh(
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.108, 0.108, 0.044, 18, 1, true, -Math.PI * 0.32, Math.PI * 0.64),
      new THREE.MeshStandardMaterial({
        color: accentHex,
        emissive: new THREE.Color(accentHex),
        emissiveIntensity: 0.85,
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide
      })
    )
  );
  visor.position.set(0, 0.025, 0.015);
  g.add(visor);
  return g;
}

// ผสมสีเนื้อผ้าเข้ากับเท็กซ์เจอร์เดิมอย่างละมุน (ไม่มืดทึบ รักษาจีบผ้าและสีหน้าสมจริง)
function tintSmoothMaterial(
  srcMat: THREE.Material,
  targetHex: string | undefined,
  blendWeight: number,
  preserveTextureLift = 0.32
): THREE.Material {
  const mat = srcMat.clone();
  if (mat instanceof THREE.MeshStandardMaterial && targetHex) {
    const tint = new THREE.Color(targetHex);
    const white = new THREE.Color(0xffffff);
    // ผสมสีเป้าหมายกับสีขาวเล็กน้อยเพื่อคูณกับ Diffuse Map ของ ReadyPlayerMe แล้วยังคงลายผ้าคมชัด
    const lifted = tint.clone().lerp(white, preserveTextureLift);
    mat.color.lerp(lifted, blendWeight);
    mat.roughness = Math.min(0.82, Math.max(0.32, mat.roughness));
    mat.metalness = Math.min(0.32, mat.metalness);
  }
  return mat;
}

// ===== ตัวละครผู้เล่น 3D ทรงมนสมจริง (เปลี่ยนชุด 3D + อาวุธ 4 สาย + Co-op 2–8 คน!) =====
export class ModularHeroRig {
  public readonly root = new THREE.Group();
  public readonly bodyPivot = new THREE.Group();

  private modelRoot: THREE.Object3D | null = null;
  private partHost: THREE.Object3D | null = null;
  private bonesByName = new Map<string, THREE.Bone>();
  private mixer: THREE.AnimationMixer | null = null;
  private actions: Partial<Record<NfAnimKey, THREE.AnimationAction>> = {};
  private handR: THREE.Object3D | null = null;
  private handL: THREE.Object3D | null = null;
  private spine2: THREE.Object3D | null = null;
  private headBone: THREE.Object3D | null = null;
  private armL: THREE.Object3D | null = null;
  private armR: THREE.Object3D | null = null;

  private activeGender: 'male' | 'female' | null = null;
  private swappedMeshes: THREE.Object3D[] = [];
  private weaponGroupR: THREE.Group | null = null;
  private weaponGroupL: THREE.Group | null = null;
  private weaponLight: THREE.PointLight | null = null;
  private backPackGroup: THREE.Group | null = null;
  private visorGroup: THREE.Group | null = null;
  private armorAttachments: THREE.Group[] = [];
  private materialSnapshot: Array<{ mat: THREE.MeshStandardMaterial; emissive: THREE.Color; intensity: number }> = [];

  private readonly shieldSphere: THREE.Mesh;
  private readonly bastionWall: THREE.Mesh;
  private nameSprite: THREE.Sprite | null = null;
  private lastNameLabel = '';

  private currentAnim: NfAnimKey = 'idle_combat';
  private lastLoadoutSig = '';
  private lastAttackId = '';
  private hasSyncedPos = false;
  private currentYaw = 0;
  private strikeTime = 0;
  private previousPhaseTime = -1;

  constructor(private readonly bundle: NfModelBundle, showNameTag = false) {
    this.root.add(this.bodyPivot);

    this.shieldSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 18, 14),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.22,
        wireframe: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.shieldSphere.position.y = 1.05;
    this.shieldSphere.visible = false;
    this.root.add(this.shieldSphere);

    this.bastionWall = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.05, 1.5, 18, 1, true, -Math.PI * 0.42, Math.PI * 0.84),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.bastionWall.position.set(0, 0.95, 0.2);
    this.bastionWall.visible = false;
    this.bodyPivot.add(this.bastionWall);

    if (showNameTag) {
      this.createNameSprite();
    }
  }

  public setShowNameTag(show: boolean): void {
    if (show && !this.nameSprite) {
      this.createNameSprite();
      this.lastNameLabel = '';
    } else if (!show && this.nameSprite) {
      this.root.remove(this.nameSprite);
      const m = this.nameSprite.material as THREE.SpriteMaterial;
      m.map?.dispose();
      m.dispose();
      this.nameSprite = null;
      this.lastNameLabel = '';
    }
  }

  private createNameSprite(): void {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 56;
    const tex = new THREE.CanvasTexture(c);
    this.nameSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
    this.nameSprite.scale.set(2.2, 0.48, 1);
    this.nameSprite.position.set(0, 2.38, 0);
    this.root.add(this.nameSprite);
  }

  private updateNameSprite(name: string, weaponKind: WeaponKind): void {
    if (!this.nameSprite) return;
    const icon = weaponKind === 'railgun' ? '⚡' : weaponKind === 'shield' ? '🛡️' : weaponKind === 'tuning_fork' ? '🎵' : '⚔️';
    const label = `${icon} ${name}`;
    if (label === this.lastNameLabel) return;
    this.lastNameLabel = label;

    const mat = this.nameSprite.material as THREE.SpriteMaterial;
    const canvas = mat.map?.image as HTMLCanvasElement | undefined;
    if (!canvas) return;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = 'rgba(8, 14, 26, 0.78)';
    ctx.fillRect(14, 8, 228, 38);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 8, 228, 38);
    ctx.font = '700 22px "Kanit", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e0f2fe';
    ctx.fillText(label, 128, 28);
    mat.map!.needsUpdate = true;
  }

  private clearSwappedParts(): void {
    for (const obj of this.swappedMeshes) {
      obj.parent?.remove(obj);
      obj.traverse((o) => {
        if (o instanceof THREE.SkinnedMesh) {
          o.skeleton?.dispose();
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          ms.forEach((m) => m.dispose());
        }
      });
    }
    this.swappedMeshes = [];
    disposeGroupDeep(this.backPackGroup);
    this.backPackGroup = null;
    disposeGroupDeep(this.visorGroup);
    this.visorGroup = null;
    for (const a of this.armorAttachments) disposeGroupDeep(a);
    this.armorAttachments = [];
  }

  private disposeBaseRig(): void {
    this.clearSwappedParts();
    disposeGroupDeep(this.weaponGroupR);
    disposeGroupDeep(this.weaponGroupL);
    this.weaponGroupR = null;
    this.weaponGroupL = null;
    if (this.weaponLight) {
      this.weaponLight.parent?.remove(this.weaponLight);
      this.weaponLight.dispose();
      this.weaponLight = null;
    }
    if (this.mixer && this.modelRoot) {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.modelRoot);
    }
    if (this.modelRoot) {
      this.bodyPivot.remove(this.modelRoot);
      this.modelRoot.traverse((o) => {
        if (o instanceof THREE.SkinnedMesh) {
          o.skeleton?.dispose();
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          ms.forEach((m) => m.dispose());
        }
      });
    }
    this.modelRoot = null;
    this.partHost = null;
    this.mixer = null;
    this.actions = {};
    this.bonesByName.clear();
    this.materialSnapshot = [];
    this.handR = null;
    this.handL = null;
    this.spine2 = null;
    this.headBone = null;
    this.armL = null;
    this.armR = null;
  }

  private ensureBaseSkeleton(gender: 'male' | 'female'): void {
    if (this.activeGender === gender && this.modelRoot) return;
    this.disposeBaseRig();
    this.activeGender = gender;

    const srcTemplate = gender === 'female' ? this.bundle.heroFemale : this.bundle.heroMale;
    this.modelRoot = SkeletonUtils.clone(srcTemplate);
    this.bodyPivot.add(this.modelRoot);

    this.partHost = this.modelRoot;
    this.bonesByName.clear();
    const toRemove: THREE.Object3D[] = [];
    this.modelRoot.traverse((obj) => {
      if (obj instanceof THREE.Bone) this.bonesByName.set(obj.name, obj);
      if (obj instanceof THREE.SkinnedMesh) {
        if (
          obj.name === 'Wolf3D_Outfit_Top' ||
          obj.name === 'Wolf3D_Outfit_Bottom' ||
          obj.name === 'Wolf3D_Outfit_Footwear' ||
          obj.name === 'Wolf3D_Hair' ||
          obj.name === 'Wolf3D_Beard'
        ) {
          toRemove.push(obj);
        } else {
          // โคลน material ของหัว/ตา/ลำตัวแยกเป็นของตัวละครนี้เพื่อไม่ให้แชร์สีกับตัวอื่น
          obj.castShadow = true;
          obj.receiveShadow = true;
          obj.frustumCulled = false;
          obj.material = Array.isArray(obj.material) ? obj.material.map((m) => m.clone()) : obj.material.clone();
        }
      }
    });
    for (const rem of toRemove) rem.parent?.remove(rem);

    const hips = this.bonesByName.get('Hips');
    this.handR = this.bonesByName.get('RightHand') ?? null;
    this.handL = this.bonesByName.get('LeftHand') ?? null;
    this.spine2 = this.bonesByName.get('Spine2') ?? null;
    this.headBone = this.bonesByName.get('Head') ?? null;
    this.armL = this.bonesByName.get('LeftArm') ?? null;
    this.armR = this.bonesByName.get('RightArm') ?? null;

    const remapped = getRemappedClips(this.bundle, '', hips ? hips.position.y : 1.019, true);
    this.mixer = new THREE.AnimationMixer(this.modelRoot);
    this.actions = {};
    (Object.keys(remapped) as NfAnimKey[]).forEach((k) => {
      const act = this.mixer!.clipAction(remapped[k]);
      if (k === 'idle' || k === 'idle_f' || k === 'idle_combat' || k === 'walk' || k === 'run') {
        act.setLoop(THREE.LoopRepeat, Infinity);
      } else {
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = true;
      }
      this.actions[k] = act;
    });
    const initIdle: NfAnimKey = gender === 'female' ? 'idle_f' : 'idle_combat';
    this.currentAnim = initIdle;
    this.actions[initIdle]?.play();
  }

  private attachModularMesh(
    template: THREE.Group,
    matcher: (mesh: THREE.SkinnedMesh) => boolean,
    tintHex: string | undefined,
    blendWeight: number
  ): void {
    if (!this.partHost) return;
    let srcMesh: THREE.SkinnedMesh | null = null;
    template.traverse((o) => {
      if (!srcMesh && o instanceof THREE.SkinnedMesh && matcher(o)) {
        srcMesh = o;
      }
    });
    if (!srcMesh) return;

    const orig = srcMesh as THREE.SkinnedMesh;
    const cloned = orig.clone();
    cloned.castShadow = true;
    cloned.receiveShadow = true;
    cloned.frustumCulled = false;
    cloned.material = Array.isArray(orig.material)
      ? orig.material.map((m) => tintSmoothMaterial(m, tintHex, blendWeight))
      : tintSmoothMaterial(orig.material, tintHex, blendWeight);

    const mappedBones = orig.skeleton.bones.map((b) => this.bonesByName.get(b.name) ?? b);
    const inverses = orig.skeleton.boneInverses.map((m) => m.clone());
    cloned.bind(new THREE.Skeleton(mappedBones, inverses), orig.bindMatrix);

    this.partHost.add(cloned);
    this.swappedMeshes.push(cloned);
  }

  public syncEquipment(appearance: AppearanceConfig, equipment: EquipmentLoadout, forge = 0, armor = 0): void {
    const sig = JSON.stringify({ appearance, equipment, forge, armor });
    if (sig === this.lastLoadoutSig) return;
    this.lastLoadoutSig = sig;

    const gender: 'male' | 'female' = appearance.hairSource === 'casual' ? 'female' : 'male';
    this.ensureBaseSkeleton(gender);
    if (!this.modelRoot) return;

    const safeScale = Number.isFinite(appearance.bodyScale) ? Math.max(0.94, Math.min(1.08, appearance.bodyScale)) : 1.0;
    this.bodyPivot.scale.setScalar(safeScale);

    // ล้างชิ้นส่วนเก่าแล้วประกอบชิ้นส่วน 3D ใหม่ตามอุปกรณ์ที่สวมใส่
    this.clearSwappedParts();

    // ปรับโทนสีผิวอย่างเป็นธรรมชาติ (ยังคงลายใบหน้า คิ้ว จมูก ปาก คมชัด!)
    this.modelRoot.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh)) return;
      if (o.name === 'Wolf3D_Head' || o.name === 'Wolf3D_Body') {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) {
            m.color.set('#ffffff').lerp(new THREE.Color(appearance.skinTone || '#f2c7a5'), 0.24);
          }
        }
      }
    });

    const maleBase = this.bundle.heroMale;
    const streetBase = this.bundle.heroStreet;
    const femaleBase = this.bundle.heroFemale;

    // 1. ทรงผม / หมวก 3D จริง
    if (gender === 'female') {
      this.attachModularMesh(femaleBase, (m) => m.name === 'Wolf3D_Hair', appearance.hairColor, 0.72);
    } else if (appearance.hairSource === 'punk') {
      // สไตล์หมวกสตรีท (จาก hero_street.glb)
      this.attachModularMesh(
        streetBase,
        (m) => {
          const matName = !Array.isArray(m.material) ? m.material.name : '';
          return m.name === 'Mesh' || matName === 'Wolf3D_Headwear';
        },
        appearance.hairColor,
        0.62
      );
    } else {
      this.attachModularMesh(maleBase, (m) => m.name === 'Wolf3D_Hair', appearance.hairColor, 0.78);
      if (appearance.hairSource === 'adventurer' && this.headBone) {
        const topDef = getItemDef(equipment.top);
        this.visorGroup = createRadioVisorAccessory(topDef?.accentColor ?? '#38bdf8');
        this.headBone.add(this.visorGroup);
      }
    }

    // 2. เสื้อ 3D (สลับซิลลูเอตจริงระหว่างเสื้อเชิ้ต/เสื้อช็อป กับ แจ็กเก็ต/เสื้อโค้ตสตรีท + เกราะไหล่โค้งมน!)
    const topDef = getItemDef(equipment.top);
    const useJacketMesh =
      gender === 'male' &&
      (topDef?.partSource === 'punk' || topDef?.partSource === 'swat' || topDef?.partSource === 'adventurer');
    const topTemplate = gender === 'female' ? femaleBase : useJacketMesh ? streetBase : maleBase;
    this.attachModularMesh(topTemplate, (m) => m.name === 'Wolf3D_Outfit_Top', topDef?.primaryColor, 0.85);

    if (
      topDef &&
      (armor > 0 || topDef.rarity === 'rare' || topDef.rarity === 'epic' || topDef.partSource === 'swat') &&
      this.spine2 &&
      this.armL &&
      this.armR
    ) {
      const accent = armor >= 10 ? '#ffd568' : armor >= 5 ? '#a78bfa' : topDef.accentColor;
      const trim = createTacticalShoulderTrim(accent ?? '#f59e0b', topDef.primaryColor ?? '#334155');
      if (armor > 0) {
        const rim = markOwnMesh(new THREE.Mesh(new THREE.TorusGeometry(.048,.006,6,6),
          new THREE.MeshStandardMaterial({color:0xe2e8f0,metalness:.7,roughness:.25})));
        trim.chestBadge.add(rim);
      }
      this.spine2.add(trim.chestBadge);
      this.armL.add(trim.padL);
      this.armR.add(trim.padR);
      this.armorAttachments.push(trim.chestBadge, trim.padL, trim.padR);
    }

    // 3. กางเกง 3D
    const botDef = getItemDef(equipment.bottom);
    const useStreetPants = gender === 'male' && (botDef?.partSource === 'punk' || botDef?.partSource === 'swat' || botDef?.partSource === 'adventurer');
    const botTemplate = gender === 'female' ? femaleBase : useStreetPants ? streetBase : maleBase;
    this.attachModularMesh(botTemplate, (m) => m.name === 'Wolf3D_Outfit_Bottom', botDef?.primaryColor, 0.82);

    // 4. รองเท้า 3D
    const shoeDef = getItemDef(equipment.shoes);
    const useBoots = gender === 'male' && (shoeDef?.partSource === 'swat' || shoeDef?.partSource === 'adventurer');
    const shoeTemplate = gender === 'female' ? femaleBase : useBoots ? streetBase : maleBase;
    this.attachModularMesh(shoeTemplate, (m) => m.name === 'Wolf3D_Outfit_Footwear', shoeDef?.primaryColor, 0.82);

    // 5. เป้วิทยุสนาม 3D ทรงมน (ติดกระดูก Spine2)
    if (equipment.back && this.spine2) {
      const backDef = getItemDef(equipment.back);
      if (backDef?.hasBackpack) {
        this.backPackGroup = createSculptedRadioPack(
          backDef.primaryColor ?? '#334155',
          backDef.secondaryColor ?? '#38bdf8',
          equipment.back === 'back_coil_pack'
        );
        this.spine2.add(this.backPackGroup);
      }
    }

    // 6. สลับอาวุธ 3D ครบ 4 สายขนาดสมจริงเป็นเมตร!
    disposeGroupDeep(this.weaponGroupR);
    disposeGroupDeep(this.weaponGroupL);
    this.weaponGroupR = null;
    this.weaponGroupL = null;
    if (this.weaponLight) {
      this.weaponLight.parent?.remove(this.weaponLight);
      this.weaponLight.dispose();
      this.weaponLight = null;
    }

    const wDef = getItemDef(equipment.weapon);
    const wKind = getWeaponKindFromItem(equipment.weapon);
    const tier = wDef?.weaponTier ?? 0;
    const glow = forge >= 15 ? 0xffb331 : forge >= 10 ? 0xc084fc : forge >= 5 ? 0x22d3ee : wDef?.weaponGlowHex ?? 0xf59e0b;

    if (wKind === 'railgun') {
      if (this.handR) {
        this.weaponGroupR = createRailgunMesh(glow);
        this.handR.add(this.weaponGroupR);
      }
    } else if (wKind === 'shield') {
      if (this.handL) {
        this.weaponGroupL = createWheelShieldMesh(glow);
        this.handL.add(this.weaponGroupL);
      }
      if (this.handR) {
        this.weaponGroupR = createFoldingBatonMesh(tier, glow, false);
        this.handR.add(this.weaponGroupR);
      }
    } else if (wKind === 'tuning_fork') {
      if (this.handR) {
        this.weaponGroupR = createTuningForkMesh(glow);
        this.handR.add(this.weaponGroupR);
      }
    } else {
      if (this.handR) {
        this.weaponGroupR = createFoldingBatonMesh(tier, glow, false);
        this.handR.add(this.weaponGroupR);
      }
      if (this.handL) {
        this.weaponGroupL = createFoldingBatonMesh(tier, glow, true);
        this.handL.add(this.weaponGroupL);
      }
    }

    // Illuminated rank bands on the grip, or concentric arcs on the shield face.
    for (const holder of [this.weaponGroupL,this.weaponGroupR]) {
      if (!holder) continue;
      const shield = wKind === 'shield' && holder === this.weaponGroupL;
      const rail = wKind === 'railgun';
      for (let i=0; i<Math.ceil(forge/5); i++) {
        const ring = markOwnMesh(new THREE.Mesh(
          new THREE.TorusGeometry(shield ? .125+i*.04 : rail ? .057 : .026,.006,6,24),
          new THREE.MeshStandardMaterial({color:glow,emissive:glow,emissiveIntensity:1.2})));
        if (shield) { ring.rotation.y=Math.PI/2; ring.position.x=-.028; }
        else { ring.rotation.x=Math.PI/2; ring.position.set(0,.16+i*.024,rail ? .02 : 0); }
        holder.add(ring);
      }
    }
    const lightHost = this.weaponGroupR ?? this.weaponGroupL;
    if (lightHost && (tier >= 1 || forge >= 5 || wKind !== 'baton')) {
      this.weaponLight = new THREE.PointLight(glow, tier >= 2 || forge >= 10 ? 1.8 : 1.15, 4.4);
      this.weaponLight.position.set(0, 0.45, 0.08);
      lightHost.add(this.weaponLight);
    }

    // เก็บ snapshot วัสดุสำหรับเอฟเฟกต์แฟลชโดนตี / Parry / Guard / Dash
    this.materialSnapshot = [];
    this.modelRoot.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) {
        if (m instanceof THREE.MeshStandardMaterial) {
          this.materialSnapshot.push({ mat: m, emissive: m.emissive.clone(), intensity: m.emissiveIntensity });
        }
      }
    });
  }

  private play(key: NfAnimKey, fade: number, timeScale: number, forceRestart = false): void {
    const next = this.actions[key];
    if (!next) return;
    next.timeScale = timeScale;
    if (this.currentAnim === key && !forceRestart && next.isRunning()) return;
    const prev = this.actions[this.currentAnim];
    next.reset();
    next.enabled = true;
    next.setEffectiveWeight(1);
    if (prev && prev !== next) prev.crossFadeTo(next, fade, false);
    next.play();
    this.currentAnim = key;
  }

  public sync(player: PlayerState, dt: number): void {
    this.syncEquipment(player.appearance, player.equipment, player.training.paths[player.weaponKind].forge, player.training.armor);
    this.updateNameSprite(player.name, player.weaponKind);

    const distToTarget = Math.hypot(player.x - this.root.position.x, player.z - this.root.position.z);
    if (!this.hasSyncedPos || distToTarget > 4.0 || player.attack?.kind === 'basic') {
      this.root.position.set(player.x, 0, player.z);
      this.hasSyncedPos = true;
    } else {
      const alpha = 1 - Math.exp(-24 * dt);
      this.root.position.x += (player.x - this.root.position.x) * alpha;
      this.root.position.z += (player.z - this.root.position.z) * alpha;
    }

    const safeAngle = Number.isFinite(player.facingAngle) ? player.facingAngle : 0;
    const targetYaw = worldAngleToYaw(safeAngle);
    let diff = targetYaw - this.currentYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.currentYaw += diff * (1 - Math.exp(-(player.attack ? 32 : 19) * dt));

    let proceduralTwist = 0;
    let proceduralLeanX = 0;
    let proceduralDropY = 0;

    if (player.dashTimer > 0) {
      this.play('roll', 0.06, 2.0);
      proceduralLeanX = 0.22;
      this.lastAttackId = '';
    } else if (player.attack) {
      const atk = player.attack;
      const keySig = atk.specId;
      const phaseTime = atk.elapsed + (atk.phase==='windup' ? 0 : atk.windup) + (atk.phase==='recovery' ? atk.active : 0);
      const isFresh = keySig !== this.lastAttackId || phaseTime < this.previousPhaseTime;
      this.previousPhaseTime = phaseTime;
      this.lastAttackId = keySig;

      const pWind = atk.phase === 'windup' ? Math.min(1, atk.elapsed / Math.max(0.01, atk.windup)) : 1;
      const pAct = atk.phase === 'active' ? Math.min(1, atk.elapsed / Math.max(0.01, atk.active)) : atk.phase === 'recovery' ? 1 : 0;
      const pRec = atk.phase === 'recovery' ? Math.min(1, atk.elapsed / Math.max(0.01, atk.recovery)) : 0;

      switch (atk.animKey) {
        case 'baton_l':
          this.play('punch_l', 0.05, atk.phase === 'windup' ? 0.9 : 2.1, isFresh);
          proceduralTwist = atk.phase === 'windup' ? 0.3 * pWind : THREE.MathUtils.lerp(0.3, -0.45, pAct) * (1 - pRec * 0.6);
          proceduralLeanX = 0.1 * (1 - pRec);
          break;
        case 'baton_r':
          this.play('punch_r', 0.05, atk.phase === 'windup' ? 0.9 : 2.1, isFresh);
          proceduralTwist = atk.phase === 'windup' ? -0.35 * pWind : THREE.MathUtils.lerp(-0.35, 0.48, pAct) * (1 - pRec * 0.6);
          proceduralLeanX = 0.12 * (1 - pRec);
          break;
        case 'baton_heavy':
          this.play('slash', 0.05, atk.phase === 'windup' ? 0.75 : atk.phase === 'active' ? 2.4 : 1.1, isFresh);
          proceduralDropY = atk.phase === 'windup' ? -0.08 * pWind : -0.08 * (1 - pRec);
          proceduralLeanX = 0.15 * (1 - pRec * 0.8);
          break;
        case 'skill_elbow':
          this.play('kick_r', 0.05, atk.phase === 'windup' ? 1.0 : 2.0, isFresh);
          proceduralLeanX = 0.18 * (1 - pRec);
          break;
        case 'skill_sweep':
          this.play('slash', 0.06, atk.phase === 'windup' ? 0.65 : atk.phase === 'active' ? 2.5 : 0.95, isFresh);
          proceduralDropY = atk.phase === 'windup' ? -0.1 * pWind : -0.1 * (1 - pRec);
          proceduralTwist = atk.phase === 'windup' ? -0.6 * pWind : THREE.MathUtils.lerp(-0.6, 0.9, pAct) * (1 - pRec * 0.65);
          break;
        case 'skill_parry':
        case 'shield_guard':
          this.play('idle_combat', 0.05, 1.0);
          proceduralDropY = -0.08;
          proceduralLeanX = -0.05;
          break;
        case 'skill_spin':
          this.play('slash', 0.05, 2.1, isFresh);
          proceduralTwist = (pAct + pRec * 0.5) * Math.PI * 4;
          break;
        case 'rail_shot':
        case 'rail_pierce':
          this.play('cast', 0.06, atk.phase === 'windup' ? 0.45 : 1.8, isFresh);
          proceduralTwist = -0.35 + (atk.phase === 'active' ? -0.14 * pAct : 0);
          proceduralLeanX = atk.phase === 'active' ? -0.1 * (1 - pRec) : 0.04;
          break;
        case 'shield_bash':
          this.play('punch_l', 0.05, 1.9, isFresh);
          proceduralLeanX = 0.18 * (1 - pRec);
          break;
        case 'shield_slam':
          this.play('slash', 0.06, atk.phase === 'windup' ? 0.7 : 2.1, isFresh);
          proceduralDropY = atk.phase === 'active' ? -0.14 : -0.05 * pWind;
          break;
        case 'fork_pulse':
        case 'fork_cast':
          this.play('cast', 0.06, 1.6, isFresh);
          proceduralLeanX = 0.06 * (1 - pRec);
          break;
      }
      if (atk.kind === 'basic') {
        // Smooth 20 Hz network snapshots without running past a hitstop or the end of the swing.
        const duration = atk.windup + atk.active + atk.recovery;
        if (isFresh) this.strikeTime = phaseTime;
        else if (player.localHitstopTimer <= 0) {
          this.strikeTime = Math.max(phaseTime, Math.min(this.strikeTime+dt, phaseTime+.05, duration));
        }
        const t = this.strikeTime;
        const u = t < atk.windup ? .35*t/atk.windup :
          t < atk.windup+atk.active ? .35+.20*(t-atk.windup)/atk.active :
          .55+.45*(t-atk.windup-atk.active)/Math.max(.001,atk.recovery);
        const pose = strikePose(player.weaponKind, player.comboStep, u);
        proceduralTwist = pose.yaw;
        proceduralLeanX = pose.lean;
        proceduralDropY = -Math.abs(pose.recoil);
        const action = this.actions[this.currentAnim];
        if (action) {
          // Advance crossfades in the mixer, but sample this clip at the gameplay phase.
          action.timeScale = 0;
          action.time = THREE.MathUtils.clamp(u,0,.999) * action.getClip().duration;
        }
      }
    } else {
      this.lastAttackId = '';
      const speed = Math.hypot(player.vx, player.vz);
      if (speed > 2.6) {
        this.play('run', 0.12, Math.max(0.85, speed / 4.2));
        proceduralLeanX = 0.06;
      } else if (speed > 0.25) {
        this.play('walk', 0.14, Math.max(0.75, speed / 2.2));
        proceduralLeanX = 0.03;
      } else {
        this.play(this.activeGender === 'female' ? 'idle_f' : 'idle_combat', 0.18, 0.95);
        if (player.weaponKind === 'railgun') proceduralTwist = -0.25;
      }
    }

    this.bodyPivot.rotation.y = this.currentYaw + proceduralTwist;
    this.bodyPivot.rotation.x = proceduralLeanX;
    this.bodyPivot.position.y = proceduralDropY;

    this.shieldSphere.visible = player.shieldHp > 0;
    if (player.shieldHp > 0) this.shieldSphere.rotation.y += dt * 1.8;
    this.bastionWall.visible = player.bastionTimer > 0;

    for (const snap of this.materialSnapshot) {
      if (player.hurtFlashTimer > 0) {
        snap.mat.emissive.setHex(0xe11d48);
        snap.mat.emissiveIntensity = 0.65;
      } else if (player.parryTimer > 0) {
        snap.mat.emissive.setHex(0xfacc15);
        snap.mat.emissiveIntensity = 0.5;
      } else if (player.guardTimer > 0) {
        snap.mat.emissive.setHex(0xf97316);
        snap.mat.emissiveIntensity = 0.35;
      } else if (player.dashIframeTimer > 0) {
        snap.mat.emissive.setHex(0x38bdf8);
        snap.mat.emissiveIntensity = 0.35;
      } else {
        snap.mat.emissive.copy(snap.emissive);
        snap.mat.emissiveIntensity = snap.intensity;
      }
    }

    const animDt = player.localHitstopTimer > 0 ? 0 : dt;
    this.mixer?.update(animDt);
  }

  public dispose(): void {
    this.disposeBaseRig();
    this.shieldSphere.geometry.dispose();
    (this.shieldSphere.material as THREE.Material).dispose();
    this.bastionWall.geometry.dispose();
    (this.bastionWall.material as THREE.Material).dispose();
    if (this.nameSprite) {
      const m = this.nameSprite.material as THREE.SpriteMaterial;
      m.map?.dispose();
      m.dispose();
    }
  }
}

// ===== ตัวละคร NPC 3D ทรงมน (พี่บัว / ลุงเมฆ / ฝน) =====
export class NpcActor3D {
  public readonly root = new THREE.Group();
  private readonly modelRoot: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;

  constructor(bundle: NfModelBundle, source: ModelPartSource, colors: { main: string; sub: string; accent: string }) {
    // เลือกโมเดลคนจริงให้ตรงบุคลิก NPC: พี่บัว (casual->heroFemale), ฝน (punk->npcFemale), ลุงเมฆ (suit/adventurer->heroStreet มีหมวก+เคราช่าง!)
    const isFemale = source === 'casual' || source === 'punk';
    const template =
      source === 'casual'
        ? bundle.heroFemale
        : source === 'punk'
          ? bundle.npcFemale
          : bundle.heroStreet;

    this.modelRoot = SkeletonUtils.clone(template);
    this.modelRoot.scale.setScalar(1.02);
    this.modelRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = false;

      const isTop = obj.name === 'Wolf3D_Outfit_Top' || obj.name === 'Wolf3D_Avatar';
      const isBot = obj.name === 'Wolf3D_Outfit_Bottom';
      const tint = isTop ? colors.main : isBot ? colors.sub : undefined;
      const weight = obj.name === 'Wolf3D_Avatar' ? 0.32 : 0.72;
      obj.material = Array.isArray(obj.material)
        ? obj.material.map((m) => tintSmoothMaterial(m, tint, weight))
        : tintSmoothMaterial(obj.material, tint, weight);
    });
    this.root.add(this.modelRoot);

    const hips = this.modelRoot.getObjectByName('Hips');
    const remapped = getRemappedClips(bundle, '', hips ? hips.position.y : isFemale ? 1.037 : 1.019, true);
    this.mixer = new THREE.AnimationMixer(this.modelRoot);
    const idle = this.mixer.clipAction(isFemale ? remapped.idle_f : remapped.idle);
    idle.setLoop(THREE.LoopRepeat, Infinity);
    idle.play();
  }

  public update(dt: number): void {
    this.mixer.update(dt);
  }
}

// ===== ศัตรูและบอส 3D ทรงมนทั้งหมด (ไม่มีกล่องเลย!) =====
export class EnemyActor3D {
  public readonly root = new THREE.Group();
  public readonly bodyPivot = new THREE.Group();
  public readonly archetype: EnemyArchetype;

  private mixer: THREE.AnimationMixer | null = null;
  private actions: Partial<Record<NfAnimKey, THREE.AnimationAction>> = {};
  private currentAnim: NfAnimKey = 'idle';
  private modelRoot: THREE.Object3D | null = null;
  private materials: Array<{ mat: THREE.MeshStandardMaterial; emissive: THREE.Color; intensity: number }> = [];
  private speakerRing: THREE.Mesh | null = null;
  private lanternLight: THREE.PointLight | null = null;
  private shieldBubble: THREE.Mesh;
  private targetRing: THREE.Mesh;
  private hpCanvas: HTMLCanvasElement;
  private hpCtx: CanvasRenderingContext2D;
  private hpTex: THREE.CanvasTexture;
  private hpSprite: THREE.Sprite;
  private lastHpKey = '';

  constructor(bundle: NfModelBundle, enemy: EnemyState) {
    this.archetype = enemy.archetype;
    this.root.add(this.bodyPivot);

    const ringGeo = new THREE.RingGeometry(enemy.radius * 0.95, enemy.radius * 1.18, 28);
    ringGeo.rotateX(-Math.PI / 2);
    this.targetRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    this.targetRing.position.y = 0.05;
    this.targetRing.visible = false;
    this.root.add(this.targetRing);

    this.shieldBubble = new THREE.Mesh(
      new THREE.SphereGeometry(enemy.radius * 1.65, 16, 12),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.25,
        wireframe: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.shieldBubble.position.y = 1.05;
    this.shieldBubble.visible = false;
    this.root.add(this.shieldBubble);

    if (enemy.archetype === 'dummy') {
      this.buildTrainingDummy();
    } else if (enemy.archetype === 'boss_speaker') {
      this.buildBossSpeaker();
    } else {
      this.buildHumanoidEnemy(bundle, enemy.archetype);
    }

    const isBoss = enemy.archetype === 'boss_stationmaster' || enemy.archetype === 'pier_crane_boss';
    const isRareOrElite = enemy.tier === 'rare' || enemy.tier === 'elite';
    this.hpCanvas = document.createElement('canvas');
    this.hpCanvas.width = isBoss || isRareOrElite ? 360 : 240;
    this.hpCanvas.height = isBoss ? 68 : 52;
    this.hpCtx = this.hpCanvas.getContext('2d')!;
    this.hpTex = new THREE.CanvasTexture(this.hpCanvas);
    const spMat = new THREE.SpriteMaterial({ map: this.hpTex, transparent: true, depthTest: false });
    this.hpSprite = new THREE.Sprite(spMat);
    this.hpSprite.scale.set(isBoss ? 3.2 : isRareOrElite ? 2.8 : 2.0, isBoss ? 0.62 : 0.46, 1);
    this.hpSprite.position.set(
      0,
      isBoss ? 3.2 : enemy.archetype === 'boss_speaker' ? 3.2 : enemy.tier === 'rare' ? 2.85 : enemy.tier === 'elite' ? 2.65 : 2.3,
      0
    );
    this.root.add(this.hpSprite);
  }

  private registerMeshMaterials(obj: THREE.Object3D): void {
    obj.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          this.materials.push({ mat: m, emissive: m.emissive.clone(), intensity: m.emissiveIntensity });
        }
      }
    });
  }

  private buildTrainingDummy(): void {
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.5, 0.16, 16),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.5 })
    );
    base.position.y = 0.08;
    base.castShadow = true;
    this.bodyPivot.add(base);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.09, 1.55, 12),
      new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.4 })
    );
    pole.position.y = 0.85;
    pole.castShadow = true;
    this.bodyPivot.add(pole);

    const pad = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.28, 0.58, 10, 16),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.82 })
    );
    pad.position.y = 1.25;
    pad.castShadow = true;
    this.bodyPivot.add(pad);

    const tapeBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.295, 0.295, 0.14, 16),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.28, roughness: 0.5 })
    );
    tapeBand.position.y = 1.28;
    this.bodyPivot.add(tapeBand);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.21, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.82 })
    );
    head.position.y = 1.88;
    head.castShadow = true;
    this.bodyPivot.add(head);

    this.registerMeshMaterials(this.bodyPivot);
  }

  private buildBossSpeaker(): void {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.14, 2.5, 12),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.72, roughness: 0.42 })
    );
    pole.position.y = 1.25;
    pole.castShadow = true;
    this.bodyPivot.add(pole);

    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.32, 0.56, 16),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.55, roughness: 0.38 })
    );
    body.rotation.x = Math.PI * 0.5;
    body.position.y = 2.45;
    body.castShadow = true;
    this.bodyPivot.add(body);

    const horn = new THREE.Mesh(
      new THREE.ConeGeometry(0.36, 0.48, 16, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, emissive: 0xe11d48, emissiveIntensity: 0.4, side: THREE.DoubleSide, metalness: 0.72 })
    );
    horn.rotation.x = Math.PI * 0.5;
    horn.position.set(0, 2.45, 0.44);
    this.bodyPivot.add(horn);

    const ringGeo = new THREE.RingGeometry(0.85, 1.05, 24);
    ringGeo.rotateX(-Math.PI / 2);
    this.speakerRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0xf43f5e, transparent: true, opacity: 0.55, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
    );
    this.speakerRing.position.y = 0.08;
    this.bodyPivot.add(this.speakerRing);

    this.registerMeshMaterials(this.bodyPivot);
  }

  private buildHumanoidEnemy(bundle: NfModelBundle, archetype: EnemyArchetype): void {
    const isElite =
      archetype === 'market_elite_bruiser' ||
      archetype === 'pier_elite_captain' ||
      archetype === 'platform_conductor_elite';
    const isRare = archetype === 'platform_phantom_rare';
    const isTactical =
      archetype === 'welder' ||
      archetype === 'signal_guard' ||
      archetype === 'boss_stationmaster' ||
      archetype === 'pier_crane_boss' ||
      isElite ||
      isRare;
    const isFemaleRpm = archetype === 'announcer';

    const template = isTactical
      ? bundle.enemyTactical
      : isFemaleRpm
        ? bundle.npcFemale
        : bundle.npcMale;

    const scale =
      archetype === 'boss_stationmaster'
        ? 1.42
        : archetype === 'pier_crane_boss'
          ? 1.36
          : isRare
            ? 1.32
            : isElite
              ? 1.22
              : archetype === 'welder'
                ? 1.12
                : 1.02;

    if (isElite || isRare) {
      const auraGeo = new THREE.RingGeometry(0.75, 1.08, 28);
      auraGeo.rotateX(-Math.PI / 2);
      const auraHex = isRare ? 0xc084fc : 0xf59e0b;
      const aura = new THREE.Mesh(
        auraGeo,
        new THREE.MeshBasicMaterial({
          color: auraHex,
          transparent: true,
          opacity: 0.62,
          side: THREE.DoubleSide,
          depthWrite: false
        })
      );
      aura.position.y = 0.06;
      this.root.add(aura);
    }

    this.modelRoot = SkeletonUtils.clone(template);
    this.modelRoot.scale.setScalar(scale);
    // โมเดล Soldier (enemy_tactical.glb) หันหน้าไปทาง -Z จึงหมุน 180° ให้หัน +Z ตรงกับตัวละครอื่นทุกตัว
    if (isTactical) {
      this.modelRoot.rotation.y = Math.PI;
    }

    this.modelRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const cloned = mats.map((m) => {
        const mat = m.clone();
        if (mat instanceof THREE.MeshStandardMaterial) {
          const isVisor = mat.name.toLowerCase().includes('visor');
          if (archetype === 'boss_stationmaster') {
            if (isVisor) {
              mat.color.set('#f43f5e');
              mat.emissive.setHex(0xf43f5e);
              mat.emissiveIntensity = 1.6;
            } else {
              mat.color.set('#382433');
              mat.emissive.setHex(0x4c0519);
              mat.emissiveIntensity = 0.25;
            }
          } else if (archetype === 'pier_crane_boss') {
            if (isVisor) {
              mat.color.set('#4ade80');
              mat.emissive.setHex(0x4ade80);
              mat.emissiveIntensity = 1.5;
            } else {
              mat.color.set('#9a3412');
              mat.emissive.setHex(0x431407);
              mat.emissiveIntensity = 0.2;
            }
          } else if (archetype === 'platform_phantom_rare') {
            mat.color.set(isVisor ? '#38bdf8' : '#3b0764');
            mat.emissive.setHex(isVisor ? 0x38bdf8 : 0x9333ea);
            mat.emissiveIntensity = isVisor ? 2.2 : 0.65;
          } else if (
            archetype === 'market_elite_bruiser' ||
            archetype === 'pier_elite_captain' ||
            archetype === 'platform_conductor_elite'
          ) {
            mat.color.set(isVisor ? '#facc15' : '#451a03');
            mat.emissive.setHex(isVisor ? 0xfacc15 : 0xb45309);
            mat.emissiveIntensity = isVisor ? 2.0 : 0.42;
          } else if (archetype === 'signal_guard') {
            mat.color.set(isVisor ? '#fef08a' : '#534077');
            mat.emissive.setHex(isVisor ? 0xfbbf24 : 0x30164d);
            mat.emissiveIntensity = isVisor ? 1.8 : .32;
          } else if (archetype === 'welder') {
            if (isVisor) {
              mat.color.set('#f59e0b');
              mat.emissive.setHex(0xf59e0b);
              mat.emissiveIntensity = 1.3;
            } else {
              mat.color.set('#475569');
            }
          } else if (archetype === 'pier_smuggler') {
            mat.color.set('#38bdf8').lerp(new THREE.Color('#1e293b'), 0.6);
            mat.emissive.setHex(0x0c4a6e);
            mat.emissiveIntensity = 0.22;
          } else if (archetype === 'courier') {
            mat.color.set('#fb923c').lerp(new THREE.Color('#1e293b'), 0.55);
            mat.emissive.setHex(0x431407);
            mat.emissiveIntensity = 0.18;
          } else if (archetype === 'announcer') {
            mat.color.set('#38bdf8').lerp(new THREE.Color('#1e293b'), 0.5);
            mat.emissive.setHex(0x075985);
            mat.emissiveIntensity = 0.25;
          }
        }
        return mat;
      });
      obj.material = Array.isArray(obj.material) ? cloned : cloned[0];
    });

    this.bodyPivot.add(this.modelRoot);
    this.mixer = new THREE.AnimationMixer(this.modelRoot);

    if (isTactical) {
      // ใช้คลิปเนทีฟของ Soldier สำหรับ Idle/Walk/Run และคลิป Mixamo แบบ Rotation-only (GLTFLoader ตัด ':' เป็น 'mixamorigHips')
      const remapped = getRemappedClips(bundle, 'mixamorig', 106, false);
      const mapClips: Record<NfAnimKey, THREE.AnimationClip> = {
        ...remapped,
        idle: bundle.tacticalNativeClips.idle,
        idle_combat: bundle.tacticalNativeClips.idle,
        walk: bundle.tacticalNativeClips.walk,
        run: bundle.tacticalNativeClips.run
      };
      (Object.keys(mapClips) as NfAnimKey[]).forEach((k) => {
        const act = this.mixer!.clipAction(mapClips[k]);
        if (k === 'idle' || k === 'idle_combat' || k === 'walk' || k === 'run') {
          act.setLoop(THREE.LoopRepeat, Infinity);
        } else {
          act.setLoop(THREE.LoopOnce, 1);
          act.clampWhenFinished = true;
        }
        this.actions[k] = act;
      });
    } else {
      const hips = this.modelRoot.getObjectByName('Hips');
      const remapped = getRemappedClips(bundle, '', hips ? hips.position.y : isFemaleRpm ? 1.037 : 1.019, true);
      (Object.keys(remapped) as NfAnimKey[]).forEach((k) => {
        const act = this.mixer!.clipAction(remapped[k]);
        if (k === 'idle' || k === 'idle_f' || k === 'idle_combat' || k === 'walk' || k === 'run') {
          act.setLoop(THREE.LoopRepeat, Infinity);
        } else {
          act.setLoop(THREE.LoopOnce, 1);
          act.clampWhenFinished = true;
        }
        this.actions[k] = act;
      });
    }
    this.actions.idle?.play();

    // อุปกรณ์ประจำตัวศัตรู (ปรับสเกลตามกระดูก Soldier=cm 100x กับ RPM=meter 1x)
    const handL = findMixamoBone(this.modelRoot, 'LeftHand');
    const handR = findMixamoBone(this.modelRoot, 'RightHand');
    const head = findMixamoBone(this.modelRoot, 'Head');
    const u = isTactical ? 100 : 1;

    if (archetype === 'welder' && handL) {
      const shield = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42 * u, 0.42 * u, 0.05 * u, 16),
        new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.85, roughness: 0.3 })
      );
      shield.rotation.z = Math.PI * 0.5;
      shield.position.set(0.12 * u, 0.08 * u, 0.14 * u);
      handL.add(shield);
    }

    if (archetype === 'pier_crane_boss' && handR) {
      const hook = new THREE.Mesh(
        new THREE.TorusGeometry(0.28 * u, 0.055 * u, 10, 18, Math.PI * 1.4),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.7, metalness: 0.82 })
      );
      hook.position.set(0, 0.34 * u, 0.12 * u);
      handR.add(hook);
    }

    if (archetype === 'announcer' && handR) {
      const mega = new THREE.Mesh(
        new THREE.ConeGeometry(0.18 * u, 0.36 * u, 14),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.85 })
      );
      mega.rotation.x = Math.PI * 0.5;
      mega.position.set(0, 0.08 * u, 0.22 * u);
      handR.add(mega);
    }

    if (archetype === 'boss_stationmaster') {
      if (head) {
        const dialCanvas = document.createElement('canvas');
        dialCanvas.width = 128;
        dialCanvas.height = 128;
        const dctx = dialCanvas.getContext('2d')!;
        dctx.fillStyle = '#fef3c7';
        dctx.beginPath();
        dctx.arc(64, 64, 58, 0, Math.PI * 2);
        dctx.fill();
        dctx.strokeStyle = '#dc2626';
        dctx.lineWidth = 8;
        dctx.stroke();
        dctx.strokeStyle = '#0f172a';
        dctx.lineWidth = 6;
        dctx.beginPath();
        dctx.moveTo(64, 64);
        dctx.lineTo(36, 44);
        dctx.moveTo(64, 64);
        dctx.lineTo(106, 76);
        dctx.stroke();

        const dialTex = new THREE.CanvasTexture(dialCanvas);
        const dialMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.145 * u, 0.145 * u, 0.04 * u, 24),
          new THREE.MeshBasicMaterial({ map: dialTex })
        );
        dialMesh.rotation.x = Math.PI * 0.5;
        dialMesh.position.set(0, 0.1 * u, 0.135 * u);
        head.add(dialMesh);
      }

      if (handR) {
        const lantern = new THREE.Group();
        const capMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.3 });
        const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.1 * u, 0.13 * u, 0.05 * u, 12), capMat);
        capTop.position.set(0, 0.32 * u, 0.12 * u);
        lantern.add(capTop);
        const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * u, 0.1 * u, 0.05 * u, 12), capMat);
        capBot.position.set(0, 0.08 * u, 0.12 * u);
        lantern.add(capBot);

        const cage = new THREE.Mesh(
          new THREE.CylinderGeometry(0.095 * u, 0.095 * u, 0.2 * u, 12),
          new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xf43f5e, emissiveIntensity: 2.0, roughness: 0.15 })
        );
        cage.position.set(0, 0.2 * u, 0.12 * u);
        lantern.add(cage);

        this.lanternLight = new THREE.PointLight(0xf43f5e, 3.0, 8.5);
        this.lanternLight.position.set(0, 0.2 * u, 0.25 * u);
        lantern.add(this.lanternLight);
        handR.add(lantern);
      }
    }

    this.registerMeshMaterials(this.bodyPivot);
  }

  private playAnim(key: NfAnimKey, fade: number, timeScale: number): void {
    const next = this.actions[key];
    if (!next) return;
    next.timeScale = timeScale;
    if (this.currentAnim === key && next.isRunning()) return;
    const prev = this.actions[this.currentAnim];
    next.reset();
    next.enabled = true;
    next.setEffectiveWeight(1);
    if (prev && prev !== next) prev.crossFadeTo(next, fade, false);
    next.play();
    this.currentAnim = key;
  }

  private redrawHp(enemy: EnemyState): void {
    const key = `${Math.ceil(enemy.hp)}/${enemy.maxHp}|${Math.ceil(enemy.shieldBuff)}|${enemy.bossPhase}|${enemy.aiPhase}|${enemy.tauntTimer > 0 ? 1 : 0}|${enemy.slowTimer > 0 ? 1 : 0}|${enemy.weakenTimer > 0 ? 1 : 0}`;
    if (key === this.lastHpKey) return;
    this.lastHpKey = key;

    const ctx = this.hpCtx;
    const w = this.hpCanvas.width;
    const h = this.hpCanvas.height;
    ctx.clearRect(0, 0, w, h);

    if (enemy.archetype === 'dummy') {
      ctx.font = '700 18px "Kanit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde68a';
      ctx.fillText('หุ่นซ้อม [F คืนแต้มฟรี]', w / 2, 26);
      this.hpTex.needsUpdate = true;
      return;
    }

    const isBoss = enemy.archetype === 'boss_stationmaster' || enemy.archetype === 'pier_crane_boss';
    const isRare = enemy.tier === 'rare';
    const isElite = enemy.tier === 'elite';
    ctx.font = `700 ${isBoss || isRare ? 21 : 17}px "Kanit", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = isBoss ? '#fca5a5' : isRare ? '#e879f9' : isElite ? '#fde047' : '#e2e8f0';
    const tags: string[] = [];
    if (enemy.tauntTimer > 0) tags.push('🛡️ดึงเป้า');
    if (enemy.slowTimer > 0) tags.push('❄️หน่วง');
    if (enemy.weakenTimer > 0) tags.push('🎵ลดพลัง');
    if (isBoss && enemy.aiPhase === 'recover') tags.push('เปิดช่องสวน!');
    const lvPrefix = enemy.archetype !== 'boss_speaker' ? `LV.${enemy.level} ` : '';
    const label = tags.length > 0 ? `${lvPrefix}${enemy.nameTh} · ${tags.join(' ')}` : `${lvPrefix}${enemy.nameTh}`;
    ctx.fillText(label, w / 2, isBoss ? 24 : 20, w - 16);

    const barX = 18;
    const barY = isBoss ? 34 : 26;
    const barW = w - 36;
    const barH = isBoss ? 18 : 12;

    ctx.fillStyle = 'rgba(10, 14, 24, 0.85)';
    ctx.fillRect(barX, barY, barW, barH);

    const ratio = Math.max(0, Math.min(1, enemy.hp / Math.max(1, enemy.maxHp)));
    ctx.fillStyle = isBoss ? (enemy.bossPhase === 2 ? '#f59e0b' : '#e11d48') : '#ef4444';
    ctx.fillRect(barX + 2, barY + 2, (barW - 4) * ratio, barH - 4);

    if (enemy.shieldBuff > 0) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.strokeRect(barX, barY, barW, barH);
    }

    this.hpTex.needsUpdate = true;
  }

  public sync(enemy: EnemyState, isTargeted: boolean, bossInPhase2: boolean, time: number, dt: number): void {
    const alive = enemy.aiPhase !== 'dead';
    this.root.visible = alive;
    if (!alive) return;

    this.root.position.set(enemy.x, 0, enemy.z);
    this.targetRing.visible = isTargeted;
    this.shieldBubble.visible = enemy.shieldBuff > 0;
    if (enemy.shieldBuff > 0) this.shieldBubble.rotation.y += dt * 1.6;

    if (this.archetype === 'boss_speaker' && this.speakerRing) {
      this.speakerRing.visible = bossInPhase2;
      if (bossInPhase2) this.speakerRing.scale.setScalar(1 + Math.sin(time * 8) * 0.18);
    }

    if (this.archetype === 'dummy') {
      this.bodyPivot.rotation.z = enemy.hitFlashTimer > 0 ? Math.sin(time * 55) * 0.14 : 0;
    } else if (!enemy.isDestructibleProp) {
      this.bodyPivot.rotation.y = worldAngleToYaw(enemy.facingAngle);
    }

    if (this.mixer) {
      const speed = Math.hypot(enemy.vx, enemy.vz);
      if (enemy.aiPhase === 'stagger') {
        this.playAnim('hit', 0.06, 0.8);
      } else if (enemy.aiPhase === 'windup') {
        if (this.archetype === 'courier') this.playAnim('roll', 0.08, 0.45);
        else if (this.archetype === 'announcer') this.playAnim('cast', 0.08, 0.65);
        else this.playAnim('slash', 0.1, 0.42);
      } else if (enemy.aiPhase === 'attack') {
        this.playAnim('run', 0.05, 2.0);
      } else if (enemy.aiPhase === 'recover') {
        this.playAnim('idle', 0.12, 0.7);
      } else if (speed > 2.2) {
        this.playAnim('run', 0.12, Math.max(0.8, speed / 3.8));
      } else if (speed > 0.2) {
        this.playAnim('walk', 0.12, Math.max(0.7, speed / 2.0));
      } else {
        this.playAnim(this.archetype === 'boss_stationmaster' || this.archetype === 'pier_crane_boss' ? 'idle_combat' : 'idle', 0.16, 0.9);
      }
      this.mixer.update(dt);
    }

    for (const snap of this.materials) {
      if (enemy.hitFlashTimer > 0) {
        snap.mat.emissive.setHex(0xffffff);
        snap.mat.emissiveIntensity = 0.72;
      } else if (enemy.aiPhase === 'windup') {
        snap.mat.emissive.setHex(this.archetype === 'announcer' ? 0x38bdf8 : 0xf43f5e);
        snap.mat.emissiveIntensity = 0.35;
      } else if (enemy.slowTimer > 0) {
        snap.mat.emissive.setHex(0x38bdf8);
        snap.mat.emissiveIntensity = 0.3;
      } else if (enemy.weakenTimer > 0) {
        snap.mat.emissive.setHex(0xa855f7);
        snap.mat.emissiveIntensity = 0.28;
      } else if (enemy.aiPhase === 'recover' && (this.archetype === 'boss_stationmaster' || this.archetype === 'pier_crane_boss')) {
        snap.mat.emissive.setHex(0xfacc15);
        snap.mat.emissiveIntensity = 0.16;
      } else {
        snap.mat.emissive.copy(snap.emissive);
        snap.mat.emissiveIntensity = snap.intensity;
      }
    }

    this.redrawHp(enemy);
  }
}

export async function loadNfModelBundle(): Promise<NfModelBundle> {
  const gltfLoader = new GLTFLoader();
  const fbxLoader = new FBXLoader();

  const loadGlb = (url: string): Promise<GLTF> =>
    new Promise((resolve, reject) => gltfLoader.load(url, resolve, undefined, reject));
  const loadFbx = (url: string): Promise<THREE.Group> =>
    new Promise((resolve, reject) => fbxLoader.load(url, resolve, undefined, reject));

  const [
    heroMaleG,
    heroFemaleG,
    heroStreetG,
    npcMaleG,
    npcFemaleG,
    tacticalG,
    idleG,
    idleFG,
    walkG,
    runG,
    jumpG,
    slashFbx,
    crouchSlashFbx,
    kickFbx,
    jumpHitFbx
  ] = await Promise.all([
    loadGlb('./assets/models/hero_male.glb'),
    loadGlb('./assets/models/hero_female.glb'),
    loadGlb('./assets/models/hero_street.glb'),
    loadGlb('./assets/models/npc_male.glb'),
    loadGlb('./assets/models/npc_female.glb'),
    loadGlb('./assets/models/enemy_tactical.glb'),
    loadGlb('./assets/models/anim_idle.glb'),
    loadGlb('./assets/models/anim_f_idle.glb'),
    loadGlb('./assets/models/anim_walk.glb'),
    loadGlb('./assets/models/anim_run.glb'),
    loadGlb('./assets/models/anim_jump.glb'),
    loadFbx('./assets/models/anim_slash.fbx'),
    loadFbx('./assets/models/anim_crouchslash.fbx'),
    loadFbx('./assets/models/anim_kick.fbx'),
    loadFbx('./assets/models/anim_jumphit.fbx')
  ]);

  const pickClip = (arr: THREE.AnimationClip[], nameHint?: string): THREE.AnimationClip => {
    if (nameHint) {
      const found = arr.find((c) => c.name.toLowerCase().includes(nameHint.toLowerCase()));
      if (found) return found;
    }
    return arr[0];
  };

  const idleClip = pickClip(idleG.animations);
  const idleFClip = pickClip(idleFG.animations);
  const walkClip = pickClip(walkG.animations);
  const runClip = pickClip(runG.animations);
  const jumpClip = pickClip(jumpG.animations);
  const slashClip = pickClip(slashFbx.animations);
  const crouchSlashClip = pickClip(crouchSlashFbx.animations);
  const kickClip = pickClip(kickFbx.animations);
  const jumpHitClip = pickClip(jumpHitFbx.animations);

  const rawClips: Record<NfAnimKey, THREE.AnimationClip> = {
    idle_combat: idleClip,
    idle: idleClip,
    idle_f: idleFClip,
    walk: walkClip,
    run: runClip,
    slash: slashClip,
    punch_l: crouchSlashClip,
    punch_r: slashClip,
    kick_r: kickClip,
    roll: jumpClip,
    hit: jumpHitClip,
    death: crouchSlashClip,
    cast: jumpHitClip
  };

  const tacticalNativeClips = {
    idle: pickClip(tacticalG.animations, 'idle'),
    walk: pickClip(tacticalG.animations, 'walk'),
    run: pickClip(tacticalG.animations, 'run')
  };

  return {
    heroMale: heroMaleG.scene,
    heroFemale: heroFemaleG.scene,
    heroStreet: heroStreetG.scene,
    npcMale: npcMaleG.scene,
    npcFemale: npcFemaleG.scene,
    enemyTactical: tacticalG.scene,
    tacticalNativeClips,
    rawClips,
    remappedCache: new Map()
  };
}
