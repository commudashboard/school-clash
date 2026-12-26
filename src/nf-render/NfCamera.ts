// กล้องบุคคลที่สาม 40° ของ "คืนคลื่นซ้อน":
// - เห็นแนวหน้า ~14 เมตร, ล้อเมาส์ค้างหมุน 360°, เลื่อนล้อซูม
// - ทำหลังคา/รางรถไฟ/กำแพงที่บังตัวละครให้จางอัตโนมัติ (Occlusion Fading)
// - โหมดซูมโชว์ตัวละคร 3D ตอนเปิดกระเป๋า [I] หรือหน้าสร้างตัวละคร เพื่อดูเสื้อ/กางเกง/รองเท้าเปลี่ยนคาตา

import * as THREE from 'three';

export class NfCameraController {
  public readonly camera: THREE.PerspectiveCamera;
  public yaw = -Math.PI * 0.16; // มองเฉียงตะวันออกเฉียงเหนือ เห็นพระเอก สายสีเหลือง พี่บัว ร้านลุงเมฆ และเสาอากาศแดงชัดทันที!
  public distance = 13.6;
  public readonly pitchDeg = 40;
  public inspectionMode = false;
  public inspectionYawOffset = 0;

  private currentFocus = new THREE.Vector3(-13.5, 1.1, 9.2);
  private currentDist = 13.6;
  private currentYaw = -Math.PI * 0.16;
  private currentPitch = (40 * Math.PI) / 180;

  private readonly raycaster = new THREE.Raycaster();
  private readonly aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.85);
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly rayNdc = new THREE.Vector2();
  private readonly rayHit = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly fadedObjects = new Map<THREE.Mesh, number>();
  private shakeSeed = 424242;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.3, 180);
  }

  public setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  public rotateBy(deltaX: number): void {
    this.yaw -= deltaX * 0.0075;
  }

  public zoomBy(deltaY: number): void {
    this.distance = THREE.MathUtils.clamp(this.distance + deltaY * 0.012, 7.2, 22.0);
  }

  private nextShake(mag: number): number {
    this.shakeSeed = (this.shakeSeed + 0x6d2b79f5) >>> 0;
    const r = ((this.shakeSeed ^ (this.shakeSeed >>> 15)) >>> 0) / 4294967296;
    return (r * 2 - 1) * mag;
  }

  public update(
    targetX: number,
    targetZ: number,
    heroFacingAngle: number,
    shakeMag: number,
    occluders: readonly THREE.Mesh[],
    dt: number
  ): void {
    const smooth = Math.min(1, dt * 8.5);

    if (!this.inspectionMode && this.inspectionYawOffset !== 0) {
      this.inspectionYawOffset = 0;
    }

    const desiredDist = this.inspectionMode ? 4.35 : this.distance;
    const desiredPitch = this.inspectionMode ? (15 * Math.PI) / 180 : (this.pitchDeg * Math.PI) / 180;
    // โหมดเปิดกระเป๋า/สร้างตัวละคร หันกล้องเข้าด้านหน้าตัวละครเฉียง 20° + รองรับหมุนรอบตัวโดยไม่ชน Snapshot เซิร์ฟเวอร์ Co-op
    const desiredYaw = this.inspectionMode
      ? Math.atan2(Math.cos(heroFacingAngle), Math.sin(heroFacingAngle)) + 0.35 + this.inspectionYawOffset
      : this.yaw;

    this.currentDist += (desiredDist - this.currentDist) * smooth;
    this.currentPitch += (desiredPitch - this.currentPitch) * smooth;

    let dy = desiredYaw - this.currentYaw;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    this.currentYaw += dy * smooth;

    // มองนำหน้าเล็กน้อยเพื่อให้เห็นแนวหน้า ~14m ชัดเจน
    const leadX = this.inspectionMode ? 0 : Math.cos(heroFacingAngle) * 1.4;
    const leadZ = this.inspectionMode ? 0 : Math.sin(heroFacingAngle) * 1.4;
    const goalY = this.inspectionMode ? 1.15 : 1.05;

    this.currentFocus.x += (targetX + leadX - this.currentFocus.x) * smooth;
    this.currentFocus.y += (goalY - this.currentFocus.y) * smooth;
    this.currentFocus.z += (targetZ + leadZ - this.currentFocus.z) * smooth;

    const horiz = Math.cos(this.currentPitch) * this.currentDist;
    const vert = Math.sin(this.currentPitch) * this.currentDist;

    const sx = shakeMag > 0.01 ? this.nextShake(shakeMag * 0.25) : 0;
    const sz = shakeMag > 0.01 ? this.nextShake(shakeMag * 0.25) : 0;

    // โหมดสร้างตัวละคร/กระเป๋า ขยับกล้องเยื้องซ้ายนิดเพื่อให้ตัวละครยืนชัดด้านซ้ายคู่กับหน้าต่างขวา
    const sideOffset = this.inspectionMode ? 0.85 : 0;
    const camX = this.currentFocus.x + Math.sin(this.currentYaw) * horiz + sx;
    const camY = this.currentFocus.y + vert;
    const camZ = this.currentFocus.z + Math.cos(this.currentYaw) * horiz + sz;

    this.camera.position.set(camX, camY, camZ);
    this.camera.lookAt(
      this.currentFocus.x + Math.cos(this.currentYaw) * sideOffset,
      this.currentFocus.y,
      this.currentFocus.z - Math.sin(this.currentYaw) * sideOffset
    );
    this.camera.updateMatrixWorld();

    // ทำให้หลังคา รางรถไฟยกระดับ หรือกำแพงที่บังตัวละครจางลงอัตโนมัติ
    this.updateOcclusionFading(targetX, targetZ, occluders, dt);
  }

  private updateOcclusionFading(heroX: number, heroZ: number, occluders: readonly THREE.Mesh[], dt: number): void {
    const heroPos = new THREE.Vector3(heroX, 1.25, heroZ);
    this.tmpDir.copy(heroPos).sub(this.camera.position);
    const dist = this.tmpDir.length();
    if (dist < 0.2) return;
    this.tmpDir.divideScalar(dist);

    this.raycaster.set(this.camera.position, this.tmpDir);
    this.raycaster.far = dist - 0.35;
    const hits = this.raycaster.intersectObjects(occluders as unknown as THREE.Object3D[], false);
    const hitSet = new Set<THREE.Mesh>();
    for (const h of hits) {
      if (h.object instanceof THREE.Mesh) hitSet.add(h.object);
    }

    // ค่อยๆ จางวัตถุที่บัง (0.2) และคืนค่าทึบ (1.0) เมื่อพ้น
    for (const mesh of occluders) {
      const targetOp = hitSet.has(mesh) ? 0.2 : 1.0;
      const cur = this.fadedObjects.get(mesh) ?? 1.0;
      const next = cur + (targetOp - cur) * Math.min(1, dt * 10);
      if (Math.abs(next - cur) > 0.005 || targetOp < 1) {
        this.fadedObjects.set(mesh, next);
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          m.transparent = next < 0.98;
          m.opacity = next;
          m.depthWrite = next >= 0.98;
        }
      }
    }
  }

  // แปลงทิศ WASD บนหน้าจอให้ตรงกับมุมหมุนกล้อง 3D ปัจจุบันเสมอ!
  public screenAxisToWorld(inputRight: number, inputForward: number): { x: number; z: number } {
    if (Math.abs(inputRight) < 0.01 && Math.abs(inputForward) < 0.01) return { x: 0, z: 0 };
    const fwdX = -Math.sin(this.currentYaw);
    const fwdZ = -Math.cos(this.currentYaw);
    const rightX = Math.cos(this.currentYaw);
    const rightZ = -Math.sin(this.currentYaw);
    return {
      x: rightX * inputRight + fwdX * inputForward,
      z: rightZ * inputRight + fwdZ * inputForward
    };
  }

  public clientToWorldPoint(
    canvas: HTMLCanvasElement,
    clientX: number,
    clientY: number,
    useAimHeight = false
  ): { x: number; z: number } | null {
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.rayNdc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(this.rayNdc, this.camera);
    const plane = useAimHeight ? this.aimPlane : this.groundPlane;
    if (this.raycaster.ray.intersectPlane(plane, this.rayHit)) {
      return { x: this.rayHit.x, z: this.rayHit.z };
    }
    return null;
  }
}
