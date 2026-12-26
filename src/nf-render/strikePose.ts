import type { WeaponKind } from '../nf/types';

// Phase boundaries line up with the game's hit windows, independent of clip duration.
export function strikePose(style: WeaponKind, step: number, t: number) {
  const smooth = (a:number,b:number) => {
    const k = Math.max(0,Math.min(1,(t-a)/(b-a)));
    return k*k*k*(k*(6*k-15)+10);
  };
  const wind = smooth(0,.35)*(1-smooth(.35,.55));
  const contact = smooth(.35,.45)*(1-smooth(.45,.55));
  const follow = smooth(.35,.55)*(1-smooth(.55,1));
  const pulse = smooth(.35,.43)*(1-smooth(.55,1));
  const dir = step === 2 ? -1 : 1;
  const power = step === 3 ? 1.25 : 1;

  switch (style) {
    case 'railgun':
      return { yaw:.16*wind-.12*pulse, lean:.09*wind-(.16*pulse+.05*contact)*power, recoil:-.06*pulse*power };
    case 'shield':
      return { yaw:(-.34*wind+.25*follow+.08*contact)*dir, lean:-.08*wind+(.15*contact+.16*follow)*power, recoil:.08*contact };
    case 'tuning_fork': {
      const ring = pulse*Math.exp(-3.5*(t-.35))*Math.sin((t-.35)*(28+12*step));
      return { yaw:(-.22*wind+.17*follow+.08*ring)*dir, lean:-.11*wind+.13*follow+.06*ring, recoil:.04*ring };
    }
    case 'baton':
      return { yaw:(.32*wind-.46*follow-.09*contact)*dir*power, lean:(.05*wind+.13*follow+.06*contact)*power, recoil:.04*contact*power };
  }
}
