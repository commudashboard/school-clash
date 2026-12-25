// โมดูลตัวละคร 3D ของ "คืนคลื่นซ้อน":
// 1. สลับชิ้นส่วนชุด 3D จริงแบบเรียลไทม์ (เสื้อ *_Body, กางเกง *_Legs, รองเท้า *_Feet, ทรงผม *_Head, กระเป๋า Backpack, กระบองพับคู่ 2 มือ)
// 2. ขับแอนิเมชันสมจริง: Footstep-Synced (ไม่ไถลพื้น) + ถ่ายน้ำหนักเท้า-สะโพก-ไหล่ + ซิงก์ช่วง Windup/Active/Recovery ตรงตาม weapons.ts
// 3. หุ่นซ้อม, เงาคนส่งของ, เงาช่างเชื่อม (ถือแผ่นเหล็กหน้า), เงาคนประกาศ, ลำโพงมุมสนาม และบอสนายสถานีหน้าปัดนาฬิกา 22:17

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getItemDef } from '../nf/data/items';
import type {
  AppearanceConfig,
  EnemyArchetype,
  EnemyState,
  EquipmentLoadout,
  ModelPartSource,
  PlayerState
} from '../nf/types';

export type NfAnimKey =
  | 'idle_combat'
  | 'idle'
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
  templates: Record<ModelPartSource, THREE.Group>;
  clips: Record<NfAnimKey, THREE.AnimationClip>;
  srcStandY: number;
  remappedCache: Map<number, Record<NfAnimKey, THREE.AnimationClip>>;
}

const RAW_ANIM_MAP: Record<NfAnimKey, string[]> = {
  idle_combat: ['Idle_Sword', 'Idle_Neutral'],
  idle: ['Idle_Neutral', 'Idle_Sword'],
  walk: ['Walk', 'Run'],
  run: ['Run', 'Walk'],
  slash: ['Sword_Slash'],
  punch_l: ['Punch_Left'],
  punch_r: ['Punch_Right'],
  kick_r: ['Kick_Right'],
  roll: ['Roll'],
  hit: ['HitRecieve', 'HitRecieve_2'],
  death: ['Death'],
  cast: ['Interact', 'Wave', 'Punch_Right']
};

// กระดูกหลัก 18 ข้อแบบ sanitized (ไม่รวม FootL/FootR เพราะใน anims_humanoid เป็น IK ใต้ Root)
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

const PART_PREFIX: Record<ModelPartSource, string> = {
  suit: 'Suit',
  casual: 'Casual',
  punk: 'Punk',
  swat: 'Swat',
  adventurer: 'Adventurer'
};

function findClip(clips: readonly THREE.AnimationClip[], suffixes: readonly string[]): THREE.AnimationClip {
  for (const s of suffixes) {
    const exact = clips.find((c) => c.name === s || c.name.endsWith(`|${s}`));
    if (exact) return exact;
  }
  return clips[0];
}

function extractStandingBodyY(idleClip: THREE.AnimationClip): number {
  for (const track of idleClip.tracks) {
    if (track.name === 'Body.position' && track.values.length >= 2) {
      return track.values[1];
    }
  }
  return 0.00629;
}

function remapClip(clip: THREE.AnimationClip, targetHipsRestY: number, srcStandY: number): THREE.AnimationClip {
  const newTracks: THREE.KeyframeTrack[] = [];
  const hipsScale = srcStandY > 0.0001 ? targetHipsRestY / srcStandY : 1.45;

  for (const track of clip.tracks) {
    const dotIdx = track.name.lastIndexOf('.');
    if (dotIdx <= 0) continue;
    const rawBone = track.name.slice(0, dotIdx);
    const prop = track.name.slice(dotIdx + 1);
    if (prop === 'scale') continue;

    const clean = rawBone.replace(/\./g, '');
    const bone = clean === 'Body' ? 'Hips' : clean;
    if (!CORE_BONES.has(bone)) continue;

    if (prop === 'quaternion') {
      const cloned = track.clone();
      cloned.name = `${bone}.quaternion`;
      newTracks.push(cloned);
    } else if (prop === 'position' && clean === 'Body') {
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

function getRemappedClips(bundle: NfModelBundle, hipsRestY: number): Record<NfAnimKey, THREE.AnimationClip> {
  const key = Math.round(hipsRestY * 100000);
  let cached = bundle.remappedCache.get(key);
  if (!cached) {
    cached = {} as Record<NfAnimKey, THREE.AnimationClip>;
    (Object.keys(bundle.clips) as NfAnimKey[]).forEach((k) => {
      cached![k] = remapClip(bundle.clips[k], hipsRestY, bundle.srcStandY);
    });
    bundle.remappedCache.set(key, cached);
  }
  return cached;
}

// แปลงมุมโลก (atan2(dz, dx)) เป็นมุมหมุน Y ของ Three.js ที่โมเดลหันหน้าไปทาง +Z
export function worldAngleToYaw(angleRad: number): number {
  return Math.atan2(Math.cos(angleRad), Math.sin(angleRad));
}

// สร้างกระบองพับเหล็ก 3D (สำหรับติดทั้ง HandR และ HandL) พร้อมแกนเรืองแสงอำพันตามระดับเสริมอาวุธ
function createFoldingBatonMesh(tier: number, glowHex: number, isLeft: boolean): THREE.Group {
  const holder = new THREE.Group();
  // ค่าพิกัดและ Quaternion ดั้งเดิมของกระดูก Weapon ใต้ HandR/HandL ใน anims_humanoid.glb
  holder.position.set(isLeft ? -0.00031 : 0.00031, 0.00072, -0.0002);
  holder.quaternion.set(0.024, 0, isLeft ? -0.685 : 0.685, 0.728).normalize();
  // กระบองซ้ายแนบแขน กระบองขวาคุมหน้าตามสเปก
  if (isLeft) {
    holder.rotateZ(0.28);
  }

  // ขนาดหน่วย local ของ HandR (1 เมตรจริง = 0.01 หน่วย) -> กระบองยาว ~0.68m
  const handleGeo = new THREE.CylinderGeometry(0.00022, 0.00024, 0.0022, 8);
  const handleMat = new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.85, metalness: 0.2 });
  const handle = new THREE.Mesh(handleGeo, handleMat);
  handle.userData.ownGeo = true;
  handle.position.y = 0.0004;
  holder.add(handle);

  // ท่อนยืดเหล็ก 2 ชั้น
  const shaftGeo = new THREE.CylinderGeometry(0.00018, 0.00021, 0.0046, 8);
  const shaftMat = new THREE.MeshStandardMaterial({
    color: tier >= 2 ? 0xe2e8f0 : tier >= 1 ? 0x94a3b8 : 0x64748b,
    metalness: 0.82,
    roughness: 0.25,
    emissive: new THREE.Color(glowHex),
    emissiveIntensity: tier >= 2 ? 0.55 : tier >= 1 ? 0.3 : 0.08
  });
  const shaft = new THREE.Mesh(shaftGeo, shaftMat);
  shaft.userData.ownGeo = true;
  shaft.castShadow = true;
  shaft.position.y = 0.0036;
  holder.add(shaft);

  // ปลอกปลายกระบองเรืองแสงสีอำพันสั้นๆ
  const tipGeo = new THREE.CylinderGeometry(0.00024, 0.0002, 0.0014, 8);
  const tipMat = new THREE.MeshStandardMaterial({
    color: glowHex,
    emissive: new THREE.Color(glowHex),
    emissiveIntensity: tier >= 2 ? 1.3 : tier >= 1 ? 0.9 : 0.45,
    roughness: 0.2,
    metalness: 0.5
  });
  const tip = new THREE.Mesh(tipGeo, tipMat);
  tip.userData.ownGeo = true;
  tip.position.y = 0.0061;
  holder.add(tip);

  if (tier >= 1) {
    const auraGeo = new THREE.CylinderGeometry(0.00038, 0.00028, 0.0052, 8);
    const auraMat = new THREE.MeshBasicMaterial({
      color: glowHex,
      transparent: true,
      opacity: tier >= 2 ? 0.46 : 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const aura = new THREE.Mesh(auraGeo, auraMat);
    aura.userData.ownGeo = true;
    aura.position.y = 0.0044;
    holder.add(aura);
  }

  return holder;
}

// ลบฟังก์ชันช่วยเก่าที่ไม่ใช้แล้ว — ModularHeroRig โคลนทั้ง Node แบบ Multi-Primitive แทน

function tintPartMaterials(
  mesh: THREE.SkinnedMesh,
  kind: 'head' | 'top' | 'bottom' | 'shoes' | 'back',
  colors: { primary?: string; secondary?: string; accent?: string; hair?: string; skin?: string }
): THREE.Material | THREE.Material[] {
  const srcMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const cloned = srcMats.map((m) => {
    const mat = m.clone();
    if (mat instanceof THREE.MeshStandardMaterial) {
      mat.roughness = Math.min(0.8, Math.max(0.35, mat.roughness));
      mat.metalness = Math.min(0.25, mat.metalness);

      if (mat.name === 'Skin' && colors.skin) {
        mat.color.set(colors.skin);
      } else if ((mat.name === 'Hair' || mat.name === 'Eyebrows') && colors.hair) {
        mat.color.set(colors.hair);
      } else if (kind === 'top') {
        if (mat.name === 'Tie' || mat.name === 'Earrings' || mat.name === 'Gold') {
          if (colors.accent) mat.color.set(colors.accent);
        } else if (mat.name === 'White' || mat.name === 'LightBlue' || mat.name === 'LightGreen') {
          if (colors.secondary) mat.color.set(colors.secondary);
        } else if (mat.name !== 'Skin' && mat.name !== 'Eye') {
          if (colors.primary) mat.color.set(colors.primary);
        }
      } else if (kind === 'bottom' || kind === 'shoes') {
        if (mat.name === 'White' || mat.name === 'Grey' || mat.name === 'LightBlue') {
          if (colors.secondary) mat.color.set(colors.secondary);
        } else if (mat.name !== 'Skin') {
          if (colors.primary) mat.color.set(colors.primary);
        }
      } else if (kind === 'back') {
        if (mat.name === 'Gold' || mat.name === 'LightGreen' || mat.name === 'Brown2') {
          if (colors.secondary) mat.color.set(colors.secondary);
        } else {
          if (colors.primary) mat.color.set(colors.primary);
        }
      }
    }
    return mat;
  });
  return Array.isArray(mesh.material) ? cloned : cloned[0];
}

// ===== ตัวละครพระเอกแบบ Modular 3D (เปลี่ยนเสื้อ/กางเกง/รองเท้า/ทรงผม/กระเป๋า/กระบองได้ทันที!) =====
export class ModularHeroRig {
  public readonly root = new THREE.Group();
  public readonly bodyPivot = new THREE.Group();
  public readonly modelRoot: THREE.Object3D;
  private readonly partHost: THREE.Object3D;
  private readonly heroBonesByName = new Map<string, THREE.Bone>();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions: Record<NfAnimKey, THREE.AnimationAction>;
  private readonly handR: THREE.Object3D | null;
  private readonly handL: THREE.Object3D | null;
  private readonly hipsBone: THREE.Object3D | null;
  private readonly torsoBone: THREE.Object3D | null;

  private partSubtrees: THREE.Object3D[] = [];
  private weaponGroupR: THREE.Group | null = null;
  private weaponGroupL: THREE.Group | null = null;
  private weaponLight: THREE.PointLight | null = null;
  private materialSnapshot: Array<{ mat: THREE.MeshStandardMaterial; emissive: THREE.Color; intensity: number }> = [];

  private currentAnim: NfAnimKey = 'idle_combat';
  private lastLoadoutSig = '';
  private lastAttackId = '';
  private currentYaw = 0;

  constructor(private readonly bundle: NfModelBundle) {
    this.modelRoot = SkeletonUtils.clone(bundle.templates.suit);
    this.bodyPivot.add(this.modelRoot);
    this.root.add(this.bodyPivot);

    // หา RootNode ที่เป็น parent เดิมของ Suit_Body/Suit_Legs (และเก็บ Bone ทุกข้อไว้แมปตามชื่อ)
    this.partHost = this.modelRoot.getObjectByName('RootNode') ?? this.modelRoot;
    const toRemove: THREE.Object3D[] = [];
    this.modelRoot.traverse((obj) => {
      if (obj instanceof THREE.Bone) {
        this.heroBonesByName.set(obj.name, obj);
      }
      if (/^(Suit_|Casual_|Punk_|Swat_|Adventurer_|Backpack)/.test(obj.name) && obj.parent === this.partHost) {
        toRemove.push(obj);
      }
    });
    for (const node of toRemove) {
      node.parent?.remove(node);
    }

    this.hipsBone = this.modelRoot.getObjectByName('Hips') ?? null;
    this.torsoBone = this.modelRoot.getObjectByName('Torso') ?? null;
    this.handR = this.modelRoot.getObjectByName('HandR') ?? null;
    this.handL = this.modelRoot.getObjectByName('HandL') ?? null;

    const hipsRestY = this.hipsBone ? this.hipsBone.position.y : 0.00894;
    const remapped = getRemappedClips(bundle, hipsRestY);
    this.mixer = new THREE.AnimationMixer(this.modelRoot);

    const actions = {} as Record<NfAnimKey, THREE.AnimationAction>;
    (Object.keys(remapped) as NfAnimKey[]).forEach((k) => {
      const act = this.mixer.clipAction(remapped[k]);
      if (k === 'idle' || k === 'idle_combat' || k === 'walk' || k === 'run') {
        act.setLoop(THREE.LoopRepeat, Infinity);
      } else {
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = true;
      }
      actions[k] = act;
    });
    this.actions = actions;
    this.actions.idle_combat.play();
  }

  public syncEquipment(appearance: AppearanceConfig, equipment: EquipmentLoadout): void {
    const sig = JSON.stringify({ appearance, equipment });
    if (sig === this.lastLoadoutSig) return;
    this.lastLoadoutSig = sig;

    this.bodyPivot.scale.setScalar(appearance.bodyScale * 1.05);

    // ล้างชิ้นส่วนชุดเก่า (Dispose เฉพาะ Material ที่โคลนและ Skeleton ของชิ้นส่วน ไม่ลบ Geometry กลาง!)
    for (const sub of this.partSubtrees) {
      sub.parent?.remove(sub);
      sub.traverse((o) => {
        if (o instanceof THREE.SkinnedMesh) {
          o.skeleton?.dispose();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((mat) => mat.dispose());
        }
      });
    }
    this.partSubtrees = [];
    this.materialSnapshot = [];

    const attachPart = (
      source: ModelPartSource,
      nodeName: string,
      kind: 'head' | 'top' | 'bottom' | 'shoes' | 'back',
      colors: { primary?: string; secondary?: string; accent?: string; hair?: string; skin?: string }
    ) => {
      const tpl = this.bundle.templates[source];
      const srcNode = tpl.getObjectByName(nodeName);
      if (!srcNode) return;

      // รวบรวม SkinnedMesh ต้นฉบับตามลำดับเพื่ออ่าน Skeleton + BindMatrix ทุก Primitive (1–6 ชิ้น)
      const srcMeshes: THREE.SkinnedMesh[] = [];
      srcNode.traverse((o) => {
        if (o instanceof THREE.SkinnedMesh) srcMeshes.push(o);
      });

      const clonedNode = srcNode.clone(true);
      const clonedMeshes: THREE.SkinnedMesh[] = [];
      clonedNode.traverse((o) => {
        if (o instanceof THREE.SkinnedMesh) clonedMeshes.push(o);
      });

      for (let i = 0; i < clonedMeshes.length; i++) {
        const mesh = clonedMeshes[i];
        const orig = srcMeshes[i];
        if (!orig || !orig.skeleton) continue;

        mesh.material = tintPartMaterials(orig, kind, colors);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;

        // แมปกระดูกทุกข้อตามชื่อเข้ากับ Skeleton จริงของพระเอก 100%
        const mappedBones: THREE.Bone[] = orig.skeleton.bones.map(
          (b) => this.heroBonesByName.get(b.name) ?? b
        );
        const inverses = orig.skeleton.boneInverses.map((m) => m.clone());
        const newSkeleton = new THREE.Skeleton(mappedBones, inverses);
        mesh.bind(newSkeleton, orig.bindMatrix);

        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) {
            this.materialSnapshot.push({ mat: m, emissive: m.emissive.clone(), intensity: m.emissiveIntensity });
          }
        }
      }

      this.partHost.add(clonedNode);
      this.partSubtrees.push(clonedNode);
    };

    // 1. ทรงผม/ศีรษะ
    const headPrefix = PART_PREFIX[appearance.hairSource];
    attachPart(appearance.hairSource, `${headPrefix}_Head`, 'head', {
      hair: appearance.hairColor,
      skin: appearance.skinTone
    });

    // 2. เสื้อ (Top)
    const topDef = getItemDef(equipment.top);
    const topSrc: ModelPartSource = topDef?.partSource ?? 'casual';
    attachPart(topSrc, `${PART_PREFIX[topSrc]}_Body`, 'top', {
      primary: topDef?.primaryColor,
      secondary: topDef?.secondaryColor,
      accent: topDef?.accentColor,
      skin: appearance.skinTone
    });

    // 3. กางเกง (Bottom)
    const botDef = getItemDef(equipment.bottom);
    const botSrc: ModelPartSource = botDef?.partSource ?? 'casual';
    attachPart(botSrc, `${PART_PREFIX[botSrc]}_Legs`, 'bottom', {
      primary: botDef?.primaryColor,
      secondary: botDef?.secondaryColor,
      skin: appearance.skinTone
    });

    // 4. รองเท้า (Shoes)
    const shoeDef = getItemDef(equipment.shoes);
    const shoeSrc: ModelPartSource = shoeDef?.partSource ?? 'casual';
    attachPart(shoeSrc, `${PART_PREFIX[shoeSrc]}_Feet`, 'shoes', {
      primary: shoeDef?.primaryColor,
      secondary: shoeDef?.secondaryColor
    });

    // 5. กระเป๋าหลัง (Back)
    if (equipment.back) {
      const backDef = getItemDef(equipment.back);
      if (backDef?.hasBackpack) {
        attachPart('adventurer', 'Backpack', 'back', {
          primary: backDef.primaryColor,
          secondary: backDef.secondaryColor
        });
      }
    }

    // 6. กระบองพับคู่ 2 มือ (Weapon)
    const disposeWeapon = (g: THREE.Group | null) => {
      if (!g) return;
      g.parent?.remove(g);
      g.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          if (o.userData.ownGeo) o.geometry.dispose();
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          ms.forEach((m) => m.dispose());
        }
      });
    };
    disposeWeapon(this.weaponGroupR);
    disposeWeapon(this.weaponGroupL);
    if (this.weaponLight) {
      this.weaponLight.parent?.remove(this.weaponLight);
      this.weaponLight.dispose();
      this.weaponLight = null;
    }

    const wDef = getItemDef(equipment.weapon);
    const tier = wDef?.weaponTier ?? 0;
    const glow = wDef?.weaponGlowHex ?? 0xf59e0b;

    if (this.handR) {
      this.weaponGroupR = createFoldingBatonMesh(tier, glow, false);
      this.handR.add(this.weaponGroupR);
      if (tier >= 1) {
        this.weaponLight = new THREE.PointLight(glow, tier >= 2 ? 1.7 : 1.0, 4.2);
        this.weaponLight.position.set(0, 0.006, 0.002);
        this.weaponGroupR.add(this.weaponLight);
      }
    }
    if (this.handL) {
      this.weaponGroupL = createFoldingBatonMesh(tier, glow, true);
      this.handL.add(this.weaponGroupL);
    }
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
    this.syncEquipment(player.appearance, player.equipment);
    this.root.position.set(player.x, 0, player.z);

    // หมุนตัวละครอย่างนุ่มนวล (มีบิดสะโพกเพิ่มตามจังหวะออกท่า!)
    const targetYaw = worldAngleToYaw(player.facingAngle);
    let diff = targetYaw - this.currentYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.currentYaw += diff * Math.min(1, dt * 16);

    let proceduralTwist = 0;
    let proceduralLeanX = 0;
    let proceduralDropY = 0;

    // ควบคุมแอนิเมชันสมจริง: Footstep-Sync + แยกจังหวะ Windup / Active / Recovery
    if (player.dashTimer > 0) {
      this.play('roll', 0.05, 2.4);
      proceduralLeanX = 0.25;
      this.lastAttackId = '';
    } else if (player.attack) {
      const atk = player.attack;
      const keySig = `${atk.specId}:${atk.angle.toFixed(2)}`;
      const isFresh = keySig !== this.lastAttackId;
      this.lastAttackId = keySig;

      // คำนวณสัดส่วนความก้าวหน้าในแต่ละช่วงเพื่อถ่ายน้ำหนัก เท้า -> สะโพก -> ไหล่
      const pWind = atk.phase === 'windup' ? Math.min(1, atk.elapsed / Math.max(0.01, atk.windup)) : 1;
      const pAct = atk.phase === 'active' ? Math.min(1, atk.elapsed / Math.max(0.01, atk.active)) : atk.phase === 'recovery' ? 1 : 0;
      const pRec = atk.phase === 'recovery' ? Math.min(1, atk.elapsed / Math.max(0.01, atk.recovery)) : 0;

      if (atk.animKey === 'baton_l') {
        this.play('punch_l', 0.05, atk.phase === 'windup' ? 0.85 : 2.1, isFresh);
        proceduralTwist = atk.phase === 'windup' ? 0.35 * pWind : THREE.MathUtils.lerp(0.35, -0.55, pAct) * (1 - pRec * 0.6);
        proceduralLeanX = 0.14 * (1 - pRec);
      } else if (atk.animKey === 'baton_r') {
        this.play('punch_r', 0.05, atk.phase === 'windup' ? 0.85 : 2.1, isFresh);
        proceduralTwist = atk.phase === 'windup' ? -0.4 * pWind : THREE.MathUtils.lerp(-0.4, 0.58, pAct) * (1 - pRec * 0.6);
        proceduralLeanX = 0.16 * (1 - pRec);
      } else if (atk.animKey === 'baton_heavy') {
        // หมุนสะโพกฟาดสองข้าง: ย่อเข่าบิดตัวเตรียม -> เหวี่ยงสะโพกเต็มวง -> คืนท่าหนักแน่น
        this.play('slash', 0.05, atk.phase === 'windup' ? 0.65 : atk.phase === 'active' ? 2.6 : 1.1, isFresh);
        proceduralDropY = atk.phase === 'windup' ? -0.14 * pWind : -0.14 * (1 - pRec);
        proceduralTwist = atk.phase === 'windup' ? -0.75 * pWind : THREE.MathUtils.lerp(-0.75, 1.05, pAct) * (1 - pRec * 0.7);
        proceduralLeanX = 0.22 * (1 - pRec * 0.8);
      } else if (atk.animKey === 'skill_elbow') {
        // ตัดจังหวะ: ก้าวเข้าศอก 2.5m พุ่งตัวนำ
        this.play('kick_r', 0.05, atk.phase === 'windup' ? 0.9 : 2.2, isFresh);
        proceduralLeanX = 0.32 * (1 - pRec);
        proceduralTwist = 0.42 * (1 - pRec);
      } else {
        // กวาดปากซอย: ตั้งเท้ามั่นคง 0.28 วิ -> กวาดพัดกว้าง 150°–180° -> หน่วงคืนท่า 0.35 วิ
        this.play('slash', 0.06, atk.phase === 'windup' ? 0.52 : atk.phase === 'active' ? 2.9 : 0.85, isFresh);
        proceduralDropY = atk.phase === 'windup' ? -0.18 * pWind : -0.18 * (1 - pRec);
        proceduralTwist = atk.phase === 'windup' ? -0.95 * pWind : THREE.MathUtils.lerp(-0.95, 1.35, pAct) * (1 - pRec * 0.65);
        proceduralLeanX = 0.24 * (1 - pRec * 0.7);
      }
    } else {
      this.lastAttackId = '';
      const speed = Math.hypot(player.vx, player.vz);
      if (speed > 2.6) {
        // Footstep-Sync: ปรับความเร็วคลิปวิ่งตามความเร็วจริงเป๊ะ (ไม่มีการไถลพื้น!)
        this.play('run', 0.11, Math.max(0.75, speed / 3.9));
        proceduralLeanX = 0.1;
      } else if (speed > 0.25) {
        this.play('walk', 0.12, Math.max(0.65, speed / 2.2));
        proceduralLeanX = 0.04;
      } else {
        this.play('idle_combat', 0.16, 0.95);
      }
    }

    this.bodyPivot.rotation.y = this.currentYaw + proceduralTwist;
    this.bodyPivot.rotation.x = proceduralLeanX;
    this.bodyPivot.position.y = proceduralDropY;

    // Hit Flash เมื่อผู้เล่นโดนตี
    for (const snap of this.materialSnapshot) {
      if (player.hurtFlashTimer > 0) {
        snap.mat.emissive.setHex(0xe11d48);
        snap.mat.emissiveIntensity = 0.7;
      } else if (player.dashIframeTimer > 0) {
        snap.mat.emissive.setHex(0x38bdf8);
        snap.mat.emissiveIntensity = 0.4;
      } else {
        snap.mat.emissive.copy(snap.emissive);
        snap.mat.emissiveIntensity = snap.intensity;
      }
    }

    // Local Hitstop 0.05 วิ: แช่ท่าเฉพาะตัวผู้เล่น (โลกยังเดินต่อปกติ!)
    const animDt = player.localHitstopTimer > 0 ? 0 : dt;
    this.mixer.update(animDt);
    // คลายการบิดส่วนบนเล็กน้อยบนกระดูก Torso เพื่อให้ดูถ่ายน้ำหนักสมจริง
    if (this.torsoBone && player.attack && player.attack.phase === 'active') {
      this.torsoBone.rotation.y += 0.12;
    }
  }
}

// ===== ตัวละคร NPC (พี่บัว / ลุงเมฆ) =====
export class NpcActor3D {
  public readonly root = new THREE.Group();
  private readonly modelRoot: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;

  constructor(bundle: NfModelBundle, source: ModelPartSource, colors: { main: string; sub: string; accent: string }) {
    this.modelRoot = SkeletonUtils.clone(bundle.templates[source]);
    this.modelRoot.scale.setScalar(1.04);
    this.modelRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const cloned = mats.map((m) => {
        const mat = m.clone();
        if (mat instanceof THREE.MeshStandardMaterial) {
          if (mat.name === 'Skin') mat.color.set('#f3c9a6');
          else if (mat.name === 'White' || mat.name === 'LightBlue') mat.color.set(colors.sub);
          else if (mat.name === 'Tie') mat.color.set(colors.accent);
          else if (mat.name !== 'Hair' && mat.name !== 'Eye' && mat.name !== 'Eyebrows') mat.color.set(colors.main);
        }
        return mat;
      });
      obj.material = Array.isArray(obj.material) ? cloned : cloned[0];
    });
    this.root.add(this.modelRoot);

    const hips = this.modelRoot.getObjectByName('Hips');
    const remapped = getRemappedClips(bundle, hips ? hips.position.y : 0.00894);
    this.mixer = new THREE.AnimationMixer(this.modelRoot);
    const idle = this.mixer.clipAction(remapped.idle);
    idle.setLoop(THREE.LoopRepeat, Infinity);
    idle.play();
  }

  public update(dt: number): void {
    this.mixer.update(dt);
  }
}

// ===== ศัตรู 3 ชนิด + หุ่นซ้อม + ลำโพงมุมสนาม + บอส "นายสถานีเที่ยวสุดท้าย" =====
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

    // วงเลือกเป้าหมายใต้เท้า (แสดงชัดเมื่อถูกล็อกเป้าด้วยคลิกหรือ Tab)
    const ringGeo = new THREE.RingGeometry(enemy.radius * 0.95, enemy.radius * 1.18, 28);
    ringGeo.rotateX(-Math.PI / 2);
    this.targetRing = new THREE.Mesh(
      ringGeo,
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    this.targetRing.position.y = 0.05;
    this.targetRing.visible = false;
    this.root.add(this.targetRing);

    // ฟองเกราะสีฟ้าเมื่อเงาคนประกาศแจกบัฟเกราะ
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

    // แถบชื่อ + HP เหนือศีรษะ
    const isBoss = enemy.archetype === 'boss_stationmaster';
    this.hpCanvas = document.createElement('canvas');
    this.hpCanvas.width = isBoss ? 360 : 220;
    this.hpCanvas.height = isBoss ? 68 : 48;
    this.hpCtx = this.hpCanvas.getContext('2d')!;
    this.hpTex = new THREE.CanvasTexture(this.hpCanvas);
    const spMat = new THREE.SpriteMaterial({ map: this.hpTex, transparent: true, depthTest: false });
    this.hpSprite = new THREE.Sprite(spMat);
    this.hpSprite.scale.set(isBoss ? 3.2 : 1.9, isBoss ? 0.62 : 0.42, 1);
    this.hpSprite.position.set(0, isBoss ? 3.35 : enemy.archetype === 'boss_speaker' ? 3.2 : 2.35, 0);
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
      new THREE.CylinderGeometry(0.42, 0.5, 0.16, 14),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.5 })
    );
    base.position.y = 0.08;
    base.castShadow = true;
    this.bodyPivot.add(base);

    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.09, 1.55, 10),
      new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.4 })
    );
    pole.position.y = 0.85;
    pole.castShadow = true;
    this.bodyPivot.add(pole);

    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.28, 0.92, 12),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.85 })
    );
    pad.position.y = 1.25;
    pad.castShadow = true;
    this.bodyPivot.add(pad);

    const tapeBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.335, 0.335, 0.14, 12),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xf59e0b, emissiveIntensity: 0.25, roughness: 0.5 })
    );
    tapeBand.position.y = 1.28;
    this.bodyPivot.add(tapeBand);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.22, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 })
    );
    head.position.y = 1.85;
    head.castShadow = true;
    this.bodyPivot.add(head);

    this.registerMeshMaterials(this.bodyPivot);
  }

  private buildBossSpeaker(): void {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.14, 2.5, 10),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.45 })
    );
    pole.position.y = 1.25;
    pole.castShadow = true;
    this.bodyPivot.add(pole);

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.52, 0.58),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5, roughness: 0.4 })
    );
    box.position.y = 2.45;
    box.castShadow = true;
    this.bodyPivot.add(box);

    const horn = new THREE.Mesh(
      new THREE.ConeGeometry(0.34, 0.48, 12, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, emissive: 0xe11d48, emissiveIntensity: 0.35, side: THREE.DoubleSide, metalness: 0.7 })
    );
    horn.rotation.x = Math.PI * 0.5;
    horn.position.set(0, 2.45, 0.42);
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
    const source: ModelPartSource =
      archetype === 'courier'
        ? 'punk'
        : archetype === 'welder'
          ? 'swat'
          : archetype === 'announcer'
            ? 'casual'
            : 'adventurer';

    const scale = archetype === 'boss_stationmaster' ? 1.52 : archetype === 'welder' ? 1.15 : 1.02;
    this.modelRoot = SkeletonUtils.clone(bundle.templates[source]);
    this.modelRoot.scale.setScalar(scale);

    // ปรับสีให้เป็น "เงาค้าง" โทนหม่น-ดำตัดแสงคลื่นวิทยุ อ่านบทบาทได้จากรูปร่างทันที!
    this.modelRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      obj.frustumCulled = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const cloned = mats.map((m) => {
        const mat = m.clone();
        if (mat instanceof THREE.MeshStandardMaterial) {
          if (archetype === 'boss_stationmaster') {
            // เสื้อกันฝนยาวสีดำ-กรมท่าเข้มตัดขอบแดง-ทอง
            mat.color.set(mat.name === 'Gold' ? '#facc15' : '#12151f');
            mat.roughness = 0.35; // ผิวเสื้อกันฝนเปียกสะท้อนไฟสนาม
            mat.metalness = 0.28;
          } else if (archetype === 'welder') {
            mat.color.set(mat.name === 'Visor' ? '#f59e0b' : '#232833');
            if (mat.name === 'Visor') {
              mat.emissive.setHex(0xf59e0b);
              mat.emissiveIntensity = 0.9;
            }
          } else if (archetype === 'courier') {
            mat.color.set(mat.name === 'Red' || mat.name === 'Red_Dark' ? '#f97316' : '#1b202e');
          } else if (archetype === 'announcer') {
            mat.color.set(mat.name === 'Purple' || mat.name === 'LightBlue' ? '#38bdf8' : '#1e2436');
            if (mat.name === 'LightBlue') {
              mat.emissive.setHex(0x38bdf8);
              mat.emissiveIntensity = 0.65;
            }
          }
        }
        return mat;
      });
      obj.material = Array.isArray(obj.material) ? cloned : cloned[0];
    });

    this.bodyPivot.add(this.modelRoot);

    const hips = this.modelRoot.getObjectByName('Hips');
    const remapped = getRemappedClips(bundle, hips ? hips.position.y : 0.00894);
    this.mixer = new THREE.AnimationMixer(this.modelRoot);
    (Object.keys(remapped) as NfAnimKey[]).forEach((k) => {
      const act = this.mixer!.clipAction(remapped[k]);
      if (k === 'idle' || k === 'idle_combat' || k === 'walk' || k === 'run') {
        act.setLoop(THREE.LoopRepeat, Infinity);
      } else {
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = true;
      }
      this.actions[k] = act;
    });
    this.actions.idle?.play();

    // อุปกรณ์ประจำตัวศัตรูแต่ละแบบ (อ่านท่าได้ทันที!)
    const handL = this.modelRoot.getObjectByName('HandL');
    const handR = this.modelRoot.getObjectByName('HandR');
    const head = this.modelRoot.getObjectByName('Head');

    if (archetype === 'welder' && handL) {
      // แผ่นเหล็กกันด้านหน้าชัดเจน
      const shield = new THREE.Mesh(
        new THREE.BoxGeometry(0.0072, 0.0095, 0.0009),
        new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.85, roughness: 0.35 })
      );
      shield.position.set(0.001, 0.001, 0.0028);
      handL.add(shield);
    }

    if (archetype === 'announcer' && handR) {
      // โทรโข่งส่งคลื่นเสริมเกราะ
      const mega = new THREE.Mesh(
        new THREE.ConeGeometry(0.0022, 0.0044, 10),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.7 })
      );
      mega.rotation.x = Math.PI * 0.5;
      mega.position.set(0, 0.001, 0.0025);
      handR.add(mega);
    }

    if (archetype === 'boss_stationmaster') {
      // หน้าปัดนาฬิกา 22:17 แทนใบหน้าบอส!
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
        // เข็มนาฬิกาบอกเวลา 22:17 น.
        dctx.strokeStyle = '#0f172a';
        dctx.lineWidth = 6;
        dctx.beginPath();
        dctx.moveTo(64, 64);
        dctx.lineTo(36, 44); // เข็มสั้น ~10 นาฬิกา
        dctx.moveTo(64, 64);
        dctx.lineTo(106, 76); // เข็มยาว ~17 นาที
        dctx.stroke();

        const dialTex = new THREE.CanvasTexture(dialCanvas);
        const dialMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.0024, 0.0024, 0.0008, 20),
          new THREE.MeshBasicMaterial({ map: dialTex })
        );
        dialMesh.rotation.x = Math.PI * 0.5;
        dialMesh.position.set(0, 0.0018, 0.0018);
        head.add(dialMesh);
      }

      // ตะเกียงสัญญาณไฟแดงในมือขวา!
      if (handR) {
        const lantern = new THREE.Group();
        const capMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8, roughness: 0.3 });
        const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.0014, 0.0005, 8), capMat);
        capTop.position.set(0, 0.0033, 0.0014);
        lantern.add(capTop);
        const capBot = new THREE.Mesh(new THREE.CylinderGeometry(0.0013, 0.0012, 0.0005, 8), capMat);
        capBot.position.set(0, 0.001, 0.0014);
        lantern.add(capBot);

        const cage = new THREE.Mesh(
          new THREE.CylinderGeometry(0.001, 0.001, 0.002, 8),
          new THREE.MeshStandardMaterial({
            color: 0xf43f5e,
            emissive: 0xf43f5e,
            emissiveIntensity: 2.0,
            roughness: 0.15
          })
        );
        cage.position.set(0, 0.0021, 0.0014);
        lantern.add(cage);

        this.lanternLight = new THREE.PointLight(0xf43f5e, 3.0, 8.5);
        this.lanternLight.position.set(0, 0.0022, 0.0025);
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
    const key = `${Math.ceil(enemy.hp)}:${enemy.shieldBuff}:${enemy.bossPhase}:${enemy.aiPhase === 'recover' ? 1 : 0}`;
    if (key === this.lastHpKey) return;
    this.lastHpKey = key;

    const ctx = this.hpCtx;
    const w = this.hpCanvas.width;
    const h = this.hpCanvas.height;
    ctx.clearRect(0, 0, w, h);

    if (enemy.archetype === 'dummy') {
      ctx.font = '700 20px "Kanit", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#facc15';
      ctx.fillText('หุ่นซ้อม [F คืนแต้ม]', w / 2, 32);
      this.hpTex.needsUpdate = true;
      return;
    }

    const isBoss = enemy.archetype === 'boss_stationmaster';
    ctx.font = `700 ${isBoss ? 22 : 18}px "Kanit", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = isBoss ? '#fca5a5' : '#e2e8f0';
    const label = isBoss && enemy.aiPhase === 'recover'
      ? `${enemy.nameTh} · เปิดช่องสวน!`
      : enemy.nameTh;
    ctx.fillText(label, w / 2, isBoss ? 24 : 20);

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
      if (bossInPhase2) {
        const s = 1 + Math.sin(time * 8) * 0.18;
        this.speakerRing.scale.setScalar(s);
      }
    }

    if (this.archetype === 'dummy') {
      // หุ่นซ้อมโยกเล็กน้อยตอนโดนตี
      this.bodyPivot.rotation.z = enemy.hitFlashTimer > 0 ? Math.sin(time * 55) * 0.14 : 0;
    } else if (!enemy.isDestructibleProp) {
      this.bodyPivot.rotation.y = worldAngleToYaw(enemy.facingAngle);
    }

    if (this.mixer) {
      const speed = Math.hypot(enemy.vx, enemy.vz);
      if (enemy.aiPhase === 'stagger') {
        this.playAnim('hit', 0.06, 0.8);
      } else if (enemy.aiPhase === 'windup') {
        if (this.archetype === 'courier') this.playAnim('roll', 0.08, 0.35);
        else if (this.archetype === 'announcer') this.playAnim('cast', 0.08, 0.65);
        else this.playAnim('slash', 0.1, 0.38);
      } else if (enemy.aiPhase === 'attack') {
        this.playAnim('run', 0.05, 2.2);
      } else if (enemy.aiPhase === 'recover') {
        this.playAnim('idle', 0.12, 0.7);
      } else if (speed > 2.2) {
        this.playAnim('run', 0.12, Math.max(0.75, speed / 3.8));
      } else if (speed > 0.2) {
        this.playAnim('walk', 0.12, Math.max(0.65, speed / 2.0));
      } else {
        this.playAnim(this.archetype === 'boss_stationmaster' ? 'idle_combat' : 'idle', 0.16, 0.9);
      }
      this.mixer.update(dt);
    }

    // Hit / Windup Flash
    for (const snap of this.materials) {
      if (enemy.hitFlashTimer > 0) {
        snap.mat.emissive.setHex(0xffffff);
        snap.mat.emissiveIntensity = 0.75;
      } else if (enemy.aiPhase === 'windup') {
        snap.mat.emissive.setHex(this.archetype === 'announcer' ? 0x38bdf8 : 0xf43f5e);
        snap.mat.emissiveIntensity = 0.35;
      } else if (enemy.aiPhase === 'recover' && this.archetype === 'boss_stationmaster') {
        snap.mat.emissive.setHex(0xfacc15);
        snap.mat.emissiveIntensity = 0.28;
      } else {
        snap.mat.emissive.copy(snap.emissive);
        snap.mat.emissiveIntensity = snap.intensity;
      }
    }

    this.redrawHp(enemy);
  }
}

export async function loadNfModelBundle(): Promise<NfModelBundle> {
  const loader = new GLTFLoader();
  const load = (url: string): Promise<GLTF> =>
    new Promise((resolve, reject) => loader.load(url, resolve, undefined, reject));

  const [suit, casual, punk, swat, adventurer, anims] = await Promise.all([
    load('./assets/models/hero_suit.glb'),
    load('./assets/models/enemy_striker.glb'),
    load('./assets/models/enemy_brawler.glb'),
    load('./assets/models/enemy_bruiser.glb'),
    load('./assets/models/enemy_boss.glb'),
    load('./assets/models/anims_humanoid.glb')
  ]);

  const clips = {} as Record<NfAnimKey, THREE.AnimationClip>;
  (Object.keys(RAW_ANIM_MAP) as NfAnimKey[]).forEach((k) => {
    clips[k] = findClip(anims.animations, RAW_ANIM_MAP[k]);
  });

  return {
    templates: {
      suit: suit.scene,
      casual: casual.scene,
      punk: punk.scene,
      swat: swat.scene,
      adventurer: adventurer.scene
    },
    clips,
    srcStandY: extractStandingBodyY(clips.idle),
    remappedCache: new Map()
  };
}
