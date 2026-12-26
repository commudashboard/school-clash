import * as T from 'three';
import { cartPosition, escortRadius, switchPoint, teamColors } from '../nf/relay';
import type { WorldState } from '../nf/types';

function ring(radius: number, color: number) {
  const mesh = new T.Mesh(new T.RingGeometry(radius - 0.09, radius, 56),
    new T.MeshBasicMaterial({color, side:T.DoubleSide}));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.065;
  return mesh;
}

function box(group: T.Group, x:number, y:number, z:number, w:number, h:number, d:number, color:number, glow = false) {
  const mesh = new T.Mesh(new T.BoxGeometry(w,h,d), glow ? new T.MeshBasicMaterial({color})
    : new T.MeshStandardMaterial({color, metalness:0.28, roughness:0.48}));
  mesh.position.set(x,y,z);
  mesh.castShadow = !glow;
  group.add(mesh);
  return mesh;
}

function track(curved: boolean) {
  const points = Array.from({length:101},(_,i) => {
    const pos = cartPosition(i, curved);
    return new T.Vector3(pos.x, 0.05, pos.z);
  });
  return new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points), 64, 0.055, 6, false),
    new T.MeshBasicMaterial({color:0x6efad1}));
}

export class RelayTrack {
  readonly root = new T.Group();
  private cart = new T.Group();
  private straight = track(false);
  private curve = track(true);
  private lever = ring(2,0xffc945);
  private perimeter = ring(escortRadius,0x6efad1);
  private feet = Array.from({length:4}, (_,i) => ring(0.69, teamColors[i % 2]));
  private signal = new T.Mesh(new T.SphereGeometry(0.1), new T.MeshBasicMaterial({color:0xffcc47}));

  constructor() {
    this.root.visible = false;
    this.root.add(this.cart, this.straight, this.curve, this.lever, ...this.feet);
    this.lever.position.set(switchPoint.x, 0.08, switchPoint.z);
    box(this.root,41,0.4,-5,0.45,0.8,0.42,0x1b3344);
    box(this.root,41,0.88,-5,0.58,0.14,0.54,0xffcc44,true);
    for (const side of [-1,1]) {
      box(this.root,49,1.15,side*2.4,0.16,2.3,0.16,0x46ffd8,true);
      box(this.root,41,0.05,side*9,19,0.035,0.06,0x5887b5,true);
      box(this.root,41 + side*9.5,0.05,0,0.06,0.035,18,0x5887b5,true);
    }
    box(this.root,49,0.04,0,0.2,0.035,4.8,0x46ffd8,true);
    const car = this.cart;
    car.add(this.perimeter, this.signal);
    box(car,0,0.43,0,1.68,0.44,0.95,0x0f2539);
    box(car,0,0.72,0,1.64,0.24,0.96,0xff8526);
    box(car,0.35,1,0,0.72,0.4,0.82,0x246785);
    box(car,0.35,1.24,0,0.79,0.09,0.92,0xeaf7fc);
    box(car,-0.46,1.06,0,0.56,0.48,0.81,0x102537);
    box(car,-0.46,1.6,0,0.046,0.7,0.046,0xb2cce3);
    this.signal.position.set(-0.46,1.99,0);
    for (const z of [-0.48,0.48]) {
      for (const x of [-0.53,0.53]) {
        const wheel = new T.Mesh(new T.CylinderGeometry(0.225,0.225,0.15,16),new T.MeshStandardMaterial({color:0x0a1016}));
        wheel.rotation.x = Math.PI/2;
        wheel.position.set(x,0.23,z);
        car.add(wheel);
      }
      box(car,0.85,0.59,z*0.65,0.04,0.15,0.19,0xffffcf,true);
      for(let i=0;i<3;i++) box(car,-0.46,0.94+i*0.115,z*0.86,0.4,0.04,0.02,0x70e7f2,true);
    }
  }

  sync(state: WorldState) {
    const m = state.relay;
    this.root.visible = !!m;
    if (!m) return;
    const pos = cartPosition(m.distance, m.detour);
    this.cart.position.set(pos.x,0,pos.z);
    this.straight.visible = !m.detour;
    this.curve.visible = m.detour;
    this.lever.material.color.setHex(m.distance >= 32 || m.switchLock ? 0x566784 : 0xffc945);
    this.signal.scale.setScalar(1 + 0.3*Math.sin(state.time*9));
    this.perimeter.material.color.setHex(m.moving ? 0x5bffc3 : 0xffc83f);
    this.feet.forEach((mesh,i) => {
      const pl = state.players[i];
      mesh.visible = !!pl;
      if (pl) {
        const rider = m.riders.find((r) => r.id === pl.id);
        mesh.material.color.setHex(teamColors[rider ? rider.team : i % 2]);
        mesh.position.set(pl.x,0.105,pl.z);
      }
    });
  }
}
