// โมดูลตัวละคร 3D Phase 2 ของ "คืนคลื่นซ้อน":
// 1. สลับชิ้นส่วนชุด 3D จริงแบบเรียลไทม์ + แสดงอาวุธ 3D ครบ 4 สาย (กระบองพับคู่ / เครื่องยิงหมุดแม่เหล็ก / โล่ล้อเหล็ก / ส้อมเสียงยาว)
// 2. ขับแอนิเมชันสมจริงครบ 14 ท่าโจมตี + Footstep-Sync + ออร่าป้องกัน/ป้อมเคลื่อนที่/โล่คลื่น + ป้ายชื่อเพื่อน Co-op
// 3. ศัตรู Phase 1 + ศัตรูท่าเรือ Phase 2 (เงากะลาสีท่าเรือ + มินิบอสเงาคนคุมเครนท่าเรือ)

import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getItemDef, getWeaponKindFromItem } from '../nf/data/items';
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

export function worldAngleToYaw(angleRad: number): number {
  return Math.atan2(Math.cos(angleRad), Math.sin(angleRad));
}

function makeWeaponHolder(isLeft: boolean): THREE.Group {
  const holder = new THREE.Group();
  holder.position.set(isLeft ? -0.00031 : 0.00031, 0.00072, -0.0002);
  holder.quaternion.set(0.024, 0, isLeft ? -0.685 : 0.685, 0.728).normalize();
  return holder;
}

function markOwnMesh(mesh: THREE.Mesh): THREE.Mesh {
  mesh.userData.ownGeo = true;
  mesh.castShadow = true;
  return mesh;
}

// 1. กระบองพับคู่ (ติดทั้ง HandR และ HandL)
function createFoldingBatonMesh(tier: number, glowHex: number, isLeft: boolean): THREE.Group {
  const holder = makeWeaponHolder(isLeft);
  if (isLeft) holder.rotateZ(0.28);

  const handle = markOwnMesh(new THREE.Mesh(
    new THREE.CylinderGeometry(0.00022, 0.00024, 0.0022, 8),
    new THREE.MeshStandardMaterial({ color: 0x181c24, roughness: 0.85, metalness: 0.2 })
  ));
  handle.position.y = 0.0004;
  holder.add(handle);

  const shaft = markOwnMesh(new THREE.Mesh(
    new THREE.CylinderGeometry(0.00018, 0.00021, 0.0046, 8),
    new THREE.MeshStandardMaterial({
      color: tier >= 2 ? 0xe2e8f0 : tier >= 1 ? 0x94a3b8 : 0x64748b,
      metalness: 0.82,
      roughness: 0.25,
      emissive: new THREE.Color(glowHex),
      emissiveIntensity: tier >= 2 ? 0.55 : tier >= 1 ? 0.3 : 0.08
    })
  ));
  shaft.position.y = 0.0036;
  holder.add(shaft);

  const tip = markOwnMesh(new THREE.Mesh(
    new THREE.CylinderGeometry(0.00024, 0.0002, 0.0014, 8),
    new THREE.MeshStandardMaterial({
      color: glowHex,
      emissive: new THREE.Color(glowHex),
      emissiveIntensity: tier >= 2 ? 1.3 : tier >= 1 ? 0.9 : 0.45,
      roughness: 0.2,
      metalness: 0.5
    })
  ));
  tip.position.y = 0.0061;
  holder.add(tip);

  if (tier >= 1) {
    const aura = markOwnMesh(new THREE.Mesh(
      new THREE.CylinderGeometry(0.00038, 0.00028, 0.0052, 8),
      new THREE.MeshBasicMaterial({
        color: glowHex,
        transparent: true,
        opacity: tier >= 2 ? 0.46 : 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    ));
    aura.position.y = 0.0044;
    holder.add(aura);
  }
  return holder;
}

// 2. เครื่องยิงหมุดแม่เหล็ก (รางแม่เหล็กคู่ + คอยล์เรืองแสงสีฟ้า)
function createRailgunMesh(glowHex: number): THREE.Group {
  const holder = makeWeaponHolder(false);
  const body = markOwnMesh(new THREE.Mesh(
    new THREE.BoxGeometry(0.0008, 0.0042, 0.0011),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.75, roughness: 0.3 })
  ));
  body.position.set(0, 0.0022, 0.0002);
  holder.add(body);

  // รางเหล็กคู่ด้านหน้า + แกนแม่เหล็กสีฟ้า
  const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.2 });
  for (const ox of [-0.00032, 0.00032]) {
    const rail = markOwnMesh(new THREE.Mesh(new THREE.BoxGeometry(0.00018, 0.0068, 0.00045), railMat));
    rail.position.set(ox, 0.0064, 0.0002);
    holder.add(rail);
  }

  const core = markOwnMesh(new THREE.Mesh(
    new THREE.CylinderGeometry(0.00016, 0.00016, 0.0064, 8),
    new THREE.MeshStandardMaterial({ color: glowHex, emissive: new THREE.Color(glowHex), emissiveIntensity: 1.5 })
  ));
  core.position.set(0, 0.0062, 0.0002);
  holder.add(core);
  return holder;
}

// 3. โล่ล้อเหล็ก (ล้อเหล็กซี่ลวดติดแขนซ้าย HandL + ด้ามกระแทก HandR)
function createWheelShieldMesh(glowHex: number): THREE.Group {
  const holder = makeWeaponHolder(true);
  const rim = markOwnMesh(new THREE.Mesh(
    new THREE.TorusGeometry(0.0042, 0.00065, 8, 20),
    new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.85, roughness: 0.35 })
  ));
  rim.rotation.y = Math.PI * 0.5;
  rim.position.set(-0.0008, 0.0016, 0.0014);
  holder.add(rim);

  const hub = markOwnMesh(new THREE.Mesh(
    new THREE.CylinderGeometry(0.0036, 0.0036, 0.00045, 16),
    new THREE.MeshStandardMaterial({
      color: 0x475569,
      metalness: 0.78,
      roughness: 0.35,
      emissive: new THREE.Color(glowHex),
      emissiveIntensity: 0.35
    })
  ));
  hub.rotation.z = Math.PI * 0.5;
  hub.position.set(-0.0008, 0.0016, 0.0014);
  holder.add(hub);

  const ringGlow = markOwnMesh(new THREE.Mesh(
    new THREE.TorusGeometry(0.0022, 0.00022, 6, 16),
    new THREE.MeshBasicMaterial({ color: glowHex, transparent: true, opacity: 0.8 })
  ));
  ringGlow.rotation.y = Math.PI * 0.5;
  ringGlow.position.set(-0.0011, 0.0016, 0.0014);
  holder.add(ringGlow);

  return holder;
}

// 4. ส้อมเสียงยาว (ก้านโลหะยาว 1.7m ปลายสองง่ามเรืองแสงสีเขียวมรกต-ฟ้า)
function createTuningForkMesh(glowHex: number): THREE.Group {
  const holder = makeWeaponHolder(false);
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    metalness: 0.9,
    roughness: 0.18,
    emissive: new THREE.Color(glowHex),
    emissiveIntensity: 0.45
  });

  const stem = markOwnMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.0002, 0.00024, 0.009, 8), metalMat));
  stem.position.y = 0.0036;
  holder.add(stem);

  const cross = markOwnMesh(new THREE.Mesh(new THREE.BoxGeometry(0.0022, 0.00035, 0.00035), metalMat));
  cross.position.y = 0.0082;
  holder.add(cross);

  const prongMat = new THREE.MeshStandardMaterial({
    color: glowHex,
    emissive: new THREE.Color(glowHex),
    emissiveIntensity: 1.35,
    metalness: 0.7,
    roughness: 0.2
  });
  for (const px of [-0.00095, 0.00095]) {
    const prong = markOwnMesh(new THREE.Mesh(new THREE.CylinderGeometry(0.00018, 0.00022, 0.0062, 8), prongMat));
    prong.position.set(px, 0.0114, 0);
    holder.add(prong);
  }
  return holder;
}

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

// ===== ตัวละครผู้เล่นแบบ Modular 3D (ใช้ได้ทั้งตัวเราและเพื่อน Co-op 2–4 คน!) =====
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

  // เอฟเฟกต์ติดตัว: โล่คลื่น + แนวป้อมเคลื่อนที่ + ป้ายชื่อเพื่อน Co-op
  private readonly shieldSphere: THREE.Mesh;
  private readonly bastionWall: THREE.Mesh;
  private nameSprite: THREE.Sprite | null = null;
  private lastNameLabel = '';

  private currentAnim: NfAnimKey = 'idle_combat';
  private lastLoadoutSig = '';
  private lastAttackId = '';
  private hasSyncedPos = false;
  private currentYaw = 0;

  constructor(private readonly bundle: NfModelBundle, showNameTag = false) {
    this.modelRoot = SkeletonUtils.clone(bundle.templates.suit);
    this.bodyPivot.add(this.modelRoot);
    this.root.add(this.bodyPivot);

    this.partHost = this.modelRoot.getObjectByName('RootNode') ?? this.modelRoot;
    const toRemove: THREE.Object3D[] = [];
    this.modelRoot.traverse((obj) => {
      if (obj instanceof THREE.Bone) this.heroBonesByName.set(obj.name, obj);
      if (/^(Suit_|Casual_|Punk_|Swat_|Adventurer_|Backpack)/.test(obj.name) && obj.parent === this.partHost) {
        toRemove.push(obj);
      }
    });
    for (const node of toRemove) node.parent?.remove(node);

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

    // ฟองโล่คลื่น (ส้อมเสียง สกิล 4 / โล่ล้อเหล็ก สกิล 3)
    this.shieldSphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.05, 16, 12),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        transparent: true,
        opacity: 0.22,
        wireframe: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.shieldSphere.position.y = 1.0;
    this.shieldSphere.visible = false;
    this.root.add(this.shieldSphere);

    // แนวกำแพงพลังงานป้อมเคลื่อนที่ (โล่ล้อเหล็ก สกิล 4)
    this.bastionWall = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 1.85, 0.14),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.34,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    this.bastionWall.position.set(0, 0.95, 1.15);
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

  private disposeWeaponGroup(g: THREE.Group | null): void {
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

  public syncEquipment(appearance: AppearanceConfig, equipment: EquipmentLoadout): void {
    const sig = JSON.stringify({ appearance, equipment });
    if (sig === this.lastLoadoutSig) return;
    this.lastLoadoutSig = sig;

    this.bodyPivot.scale.setScalar(appearance.bodyScale * 1.05);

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
      if (!tpl) return;
      const srcNode = tpl.getObjectByName(nodeName);
      if (!srcNode) return;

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

    const safeHairSrc: ModelPartSource = PART_PREFIX[appearance.hairSource] ? appearance.hairSource : 'suit';
    const headPrefix = PART_PREFIX[safeHairSrc];
    attachPart(safeHairSrc, `${headPrefix}_Head`, 'head', {
      hair: appearance.hairColor,
      skin: appearance.skinTone
    });

    const topDef = getItemDef(equipment.top);
    const topSrc: ModelPartSource = topDef?.partSource ?? 'casual';
    attachPart(topSrc, `${PART_PREFIX[topSrc]}_Body`, 'top', {
      primary: topDef?.primaryColor,
      secondary: topDef?.secondaryColor,
      accent: topDef?.accentColor,
      skin: appearance.skinTone
    });

    const botDef = getItemDef(equipment.bottom);
    const botSrc: ModelPartSource = botDef?.partSource ?? 'casual';
    attachPart(botSrc, `${PART_PREFIX[botSrc]}_Legs`, 'bottom', {
      primary: botDef?.primaryColor,
      secondary: botDef?.secondaryColor,
      skin: appearance.skinTone
    });

    const shoeDef = getItemDef(equipment.shoes);
    const shoeSrc: ModelPartSource = shoeDef?.partSource ?? 'casual';
    attachPart(shoeSrc, `${PART_PREFIX[shoeSrc]}_Feet`, 'shoes', {
      primary: shoeDef?.primaryColor,
      secondary: shoeDef?.secondaryColor
    });

    if (equipment.back) {
      const backDef = getItemDef(equipment.back);
      if (backDef?.hasBackpack) {
        attachPart('adventurer', 'Backpack', 'back', {
          primary: backDef.primaryColor,
          secondary: backDef.secondaryColor
        });
      }
    }

    // สลับโมเดลอาวุธ 3D ครบ 4 สาย!
    this.disposeWeaponGroup(this.weaponGroupR);
    this.disposeWeaponGroup(this.weaponGroupL);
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
    const glow = wDef?.weaponGlowHex ?? 0xf59e0b;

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

    const lightHost = this.weaponGroupR ?? this.weaponGroupL;
    if (lightHost && (tier >= 1 || wKind !== 'baton')) {
      this.weaponLight = new THREE.PointLight(glow, tier >= 2 ? 1.8 : 1.15, 4.4);
      this.weaponLight.position.set(0, 0.006, 0.002);
      lightHost.add(this.weaponLight);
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
    this.updateNameSprite(player.name, player.weaponKind);

    const distToTarget = Math.hypot(player.x - this.root.position.x, player.z - this.root.position.z);
    if (!this.hasSyncedPos || distToTarget > 4.0) {
      this.root.position.set(player.x, 0, player.z);
      this.hasSyncedPos = true;
    } else {
      const alpha = Math.min(1, dt * 18);
      this.root.position.x += (player.x - this.root.position.x) * alpha;
      this.root.position.z += (player.z - this.root.position.z) * alpha;
    }

    const safeAngle = Number.isFinite(player.facingAngle) ? player.facingAngle : 0;
    const targetYaw = worldAngleToYaw(safeAngle);
    let diff = targetYaw - this.currentYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.currentYaw += diff * Math.min(1, dt * 16);

    let proceduralTwist = 0;
    let proceduralLeanX = 0;
    let proceduralDropY = 0;

    if (player.dashTimer > 0) {
      this.play('roll', 0.05, 2.4);
      proceduralLeanX = 0.25;
      this.lastAttackId = '';
    } else if (player.attack) {
      const atk = player.attack;
      const keySig = `${atk.specId}:${atk.angle.toFixed(2)}`;
      const isFresh = keySig !== this.lastAttackId;
      this.lastAttackId = keySig;

      const pWind = atk.phase === 'windup' ? Math.min(1, atk.elapsed / Math.max(0.01, atk.windup)) : 1;
      const pAct = atk.phase === 'active' ? Math.min(1, atk.elapsed / Math.max(0.01, atk.active)) : atk.phase === 'recovery' ? 1 : 0;
      const pRec = atk.phase === 'recovery' ? Math.min(1, atk.elapsed / Math.max(0.01, atk.recovery)) : 0;

      switch (atk.animKey) {
        case 'baton_l':
          this.play('punch_l', 0.05, atk.phase === 'windup' ? 0.85 : 2.1, isFresh);
          proceduralTwist = atk.phase === 'windup' ? 0.35 * pWind : THREE.MathUtils.lerp(0.35, -0.55, pAct) * (1 - pRec * 0.6);
          proceduralLeanX = 0.14 * (1 - pRec);
          break;
        case 'baton_r':
          this.play('punch_r', 0.05, atk.phase === 'windup' ? 0.85 : 2.1, isFresh);
          proceduralTwist = atk.phase === 'windup' ? -0.4 * pWind : THREE.MathUtils.lerp(-0.4, 0.58, pAct) * (1 - pRec * 0.6);
          proceduralLeanX = 0.16 * (1 - pRec);
          break;
        case 'baton_heavy':
          this.play('slash', 0.05, atk.phase === 'windup' ? 0.65 : atk.phase === 'active' ? 2.6 : 1.1, isFresh);
          proceduralDropY = atk.phase === 'windup' ? -0.14 * pWind : -0.14 * (1 - pRec);
          proceduralTwist = atk.phase === 'windup' ? -0.75 * pWind : THREE.MathUtils.lerp(-0.75, 1.05, pAct) * (1 - pRec * 0.7);
          proceduralLeanX = 0.22 * (1 - pRec * 0.8);
          break;
        case 'skill_elbow':
          this.play('kick_r', 0.05, atk.phase === 'windup' ? 0.9 : 2.2, isFresh);
          proceduralLeanX = 0.32 * (1 - pRec);
          proceduralTwist = 0.42 * (1 - pRec);
          break;
        case 'skill_sweep':
          this.play('slash', 0.06, atk.phase === 'windup' ? 0.52 : atk.phase === 'active' ? 2.9 : 0.85, isFresh);
          proceduralDropY = atk.phase === 'windup' ? -0.18 * pWind : -0.18 * (1 - pRec);
          proceduralTwist = atk.phase === 'windup' ? -0.95 * pWind : THREE.MathUtils.lerp(-0.95, 1.35, pAct) * (1 - pRec * 0.65);
          proceduralLeanX = 0.24 * (1 - pRec * 0.7);
          break;
        case 'skill_parry':
        case 'shield_guard':
          this.play('idle_combat', 0.05, 1.0);
          proceduralDropY = -0.1;
          proceduralLeanX = -0.06;
          break;
        case 'skill_spin':
          // ปิดวง: หมุน 720° ดึงศัตรูเข้ากลาง!
          this.play('slash', 0.05, 2.2, isFresh);
          proceduralTwist = (pAct + pRec * 0.5) * Math.PI * 4;
          break;
        case 'rail_shot':
        case 'rail_pierce':
          // ยืนหันข้าง ประคองราง แรงถีบส่งถึงไหล่ขวา!
          this.play('punch_r', 0.06, atk.phase === 'windup' ? 0.35 : 1.9, isFresh);
          proceduralTwist = -0.45 + (atk.phase === 'active' ? -0.18 * pAct : 0);
          proceduralLeanX = atk.phase === 'active' ? -0.14 * (1 - pRec) : 0.05;
          break;
        case 'shield_bash':
          this.play('punch_l', 0.05, 1.9, isFresh);
          proceduralLeanX = 0.24 * (1 - pRec);
          proceduralTwist = 0.35 * (1 - pRec);
          break;
        case 'shield_slam':
          this.play('slash', 0.06, atk.phase === 'windup' ? 0.6 : 2.3, isFresh);
          proceduralDropY = atk.phase === 'active' ? -0.22 : -0.08 * pWind;
          proceduralLeanX = 0.26 * (1 - pRec);
          break;
        case 'fork_pulse':
        case 'fork_cast':
          this.play('cast', 0.06, 1.6, isFresh);
          proceduralLeanX = 0.08 * (1 - pRec);
          break;
      }
    } else {
      this.lastAttackId = '';
      const speed = Math.hypot(player.vx, player.vz);
      if (speed > 2.6) {
        this.play('run', 0.11, Math.max(0.75, speed / 3.9));
        proceduralLeanX = 0.1;
      } else if (speed > 0.25) {
        this.play('walk', 0.12, Math.max(0.65, speed / 2.2));
        proceduralLeanX = 0.04;
      } else {
        this.play('idle_combat', 0.16, 0.95);
        // ยืนหันข้างเล็กน้อยเมื่อถือเครื่องยิงหมุดแม่เหล็ก!
        if (player.weaponKind === 'railgun') proceduralTwist = -0.35;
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
        snap.mat.emissiveIntensity = 0.7;
      } else if (player.parryTimer > 0) {
        snap.mat.emissive.setHex(0xfacc15);
        snap.mat.emissiveIntensity = 0.55;
      } else if (player.guardTimer > 0) {
        snap.mat.emissive.setHex(0xf97316);
        snap.mat.emissiveIntensity = 0.4;
      } else if (player.dashIframeTimer > 0) {
        snap.mat.emissive.setHex(0x38bdf8);
        snap.mat.emissiveIntensity = 0.4;
      } else {
        snap.mat.emissive.copy(snap.emissive);
        snap.mat.emissiveIntensity = snap.intensity;
      }
    }

    const animDt = player.localHitstopTimer > 0 ? 0 : dt;
    this.mixer.update(animDt);
    if (this.torsoBone && player.attack && player.attack.phase === 'active') {
      this.torsoBone.rotation.y += 0.12;
    }
  }

  public dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.modelRoot);
    for (const sub of this.partSubtrees) {
      sub.traverse((o) => {
        if (o instanceof THREE.SkinnedMesh) {
          o.skeleton?.dispose();
          const ms = Array.isArray(o.material) ? o.material : [o.material];
          ms.forEach((m) => m.dispose());
        }
      });
    }
    this.disposeWeaponGroup(this.weaponGroupR);
    this.disposeWeaponGroup(this.weaponGroupL);
    this.weaponGroupR = null;
    this.weaponGroupL = null;
    this.weaponLight?.dispose();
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

// ===== ตัวละคร NPC (พี่บัว / ลุงเมฆ / ฝน) =====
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
          else if (mat.name === 'Tie' || mat.name === 'Red' || mat.name === 'Red_Dark') mat.color.set(colors.accent);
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

// ===== ศัตรูทั้งหมด (Phase 1 + ท่าเรือ Phase 2) =====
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
      archetype === 'courier' || archetype === 'pier_smuggler'
        ? 'punk'
        : archetype === 'welder' || archetype === 'pier_crane_boss'
          ? 'swat'
          : archetype === 'announcer'
            ? 'casual'
            : 'adventurer';

    const scale =
      archetype === 'boss_stationmaster'
        ? 1.52
        : archetype === 'pier_crane_boss'
          ? 1.44
          : archetype === 'welder'
            ? 1.15
            : 1.02;

    this.modelRoot = SkeletonUtils.clone(bundle.templates[source]);
    this.modelRoot.scale.setScalar(scale);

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
            mat.color.set(mat.name === 'Gold' ? '#facc15' : '#12151f');
            mat.roughness = 0.35;
            mat.metalness = 0.28;
          } else if (archetype === 'pier_crane_boss') {
            mat.color.set(mat.name === 'Visor' ? '#4ade80' : '#7c2d12');
            if (mat.name === 'Visor') {
              mat.emissive.setHex(0x4ade80);
              mat.emissiveIntensity = 1.1;
            }
          } else if (archetype === 'pier_smuggler') {
            mat.color.set(mat.name === 'Red' || mat.name === 'Red_Dark' ? '#0ea5e9' : '#162130');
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

    const handL = this.modelRoot.getObjectByName('HandL');
    const handR = this.modelRoot.getObjectByName('HandR');
    const head = this.modelRoot.getObjectByName('Head');

    if (archetype === 'welder' && handL) {
      const shield = new THREE.Mesh(
        new THREE.BoxGeometry(0.0072, 0.0095, 0.0009),
        new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.85, roughness: 0.35 })
      );
      shield.position.set(0.001, 0.001, 0.0028);
      handL.add(shield);
    }

    if (archetype === 'pier_crane_boss' && handR) {
      // ตะขอเครนเหล็กขนาดใหญ่ + ไฟเตือนสีส้มบนหมวกนิรภัย
      const hook = new THREE.Mesh(
        new THREE.TorusGeometry(0.0026, 0.0005, 6, 14, Math.PI * 1.4),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xd97706, emissiveIntensity: 0.6, metalness: 0.8 })
      );
      hook.position.set(0, 0.0038, 0.0018);
      handR.add(hook);
    }

    if (archetype === 'announcer' && handR) {
      const mega = new THREE.Mesh(
        new THREE.ConeGeometry(0.0022, 0.0044, 10),
        new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.7 })
      );
      mega.rotation.x = Math.PI * 0.5;
      mega.position.set(0, 0.001, 0.0025);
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
          new THREE.CylinderGeometry(0.0024, 0.0024, 0.0008, 20),
          new THREE.MeshBasicMaterial({ map: dialTex })
        );
        dialMesh.rotation.x = Math.PI * 0.5;
        dialMesh.position.set(0, 0.0018, 0.0018);
        head.add(dialMesh);
      }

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
          new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xf43f5e, emissiveIntensity: 2.0, roughness: 0.15 })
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
    const key = `${Math.ceil(enemy.hp)}:${enemy.shieldBuff}:${enemy.bossPhase}:${enemy.aiPhase === 'recover' ? 1 : 0}:${enemy.tauntTimer > 0 ? 1 : 0}:${enemy.slowTimer > 0 ? 1 : 0}`;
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

    const isBoss = enemy.archetype === 'boss_stationmaster' || enemy.archetype === 'pier_crane_boss';
    ctx.font = `700 ${isBoss ? 22 : 18}px "Kanit", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = isBoss ? '#fca5a5' : '#e2e8f0';
    const tags: string[] = [];
    if (enemy.tauntTimer > 0) tags.push('🛡️ดึงเป้า');
    if (enemy.slowTimer > 0) tags.push('❄️หน่วง');
    if (enemy.weakenTimer > 0) tags.push('🎵ลดพลัง');
    if (isBoss && enemy.aiPhase === 'recover') tags.push('เปิดช่องสวน!');
    const label = tags.length > 0 ? `${enemy.nameTh} · ${tags.join(' ')}` : enemy.nameTh;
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
        this.playAnim(this.archetype === 'boss_stationmaster' || this.archetype === 'pier_crane_boss' ? 'idle_combat' : 'idle', 0.16, 0.9);
      }
      this.mixer.update(dt);
    }

    for (const snap of this.materials) {
      if (enemy.hitFlashTimer > 0) {
        snap.mat.emissive.setHex(0xffffff);
        snap.mat.emissiveIntensity = 0.75;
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
