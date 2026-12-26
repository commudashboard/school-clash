import { canOffer, lights, type Listing, type Membership, type Plaza } from '../src/nf/community';
import { addItemToInventory, getItemQty, removeItemFromInventory, checkMarketQuestReady } from '../src/nf/progression';
import type { PlayerState, WorldState } from '../src/nf/types';

export interface Member {
  name: string;
  membership?: Membership;
}
export interface Peer {
  membership: Membership;
  world: WorldState;
  p: PlayerState;
  playing: boolean;
  save: () => void;
  notify: (message: string) => void;
}
const week = (time: number) => Math.floor((time + 3 * 86400000) / 604800000);
const validName = /^[\p{L}\p{M}\p{N} _-]{2,20}$/u;

export function rewardWinner(peer: Peer, now: number) {
  const member = peer.membership;
  member.wins++;
  member.lastWin = now;
  addItemToInventory(peer.world, 'top_relay_champ', 1, peer.p);
}

export class PlazaHub {
  private messages: Plaza['messages'] = [];
  private offers = new Map<Membership, Listing>();
  private next = 1;

  withdraw(member: Membership) { this.offers.delete(member); }
  hasOffer(member: Membership) { return this.offers.has(member); }

  publicBoard(peers: Peer[], profiles: Iterable<Member>, now: number) {
    const counts = new Map<string, number>();
    const leaders: Plaza['leaders'] = [];
    let light = lights[0] as string, latest = 0;
    for (const {name, membership: m} of profiles) {
      if (!m) continue;
      if (m.club) counts.set(m.club, (counts.get(m.club) ?? 0) + 1);
      if (m.wins || m.best) leaders.push({name, wins: m.wins, best: m.best});
      if (m.light && m.lightAt && m.lightAt > latest && week(m.lightAt) === week(now)) {
        latest = m.lightAt;
        light = m.light;
      }
    }
    for (const [member, offer] of this.offers) {
      const seller = peers.find(a => a.membership === member);
      if (!seller || seller.playing || !canOffer(seller.p, offer.item)) this.withdraw(member);
    }
    return {
      messages: this.messages,
      online: peers.map(({p, membership: m}) => ({name: p.name, club: m.club, wins: m.wins})),
      clubs: [...counts]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
        .slice(0, 40),
      leaders: leaders.sort((a, b) => b.wins - a.wins || b.best - a.best).slice(0, 10),
      market: Array.from(this.offers.values()), light
    };
  }

  myBoard(m: Membership, now: number) {
    return { self: m, listing: this.offers.get(m)?.id, canChooseLight: week(m.lastWin ?? 0) === week(now) };
  }

  act(me: Peer, peers: Peer[], data: Record<string, unknown>, now: number): string {
    const {membership: m, p, world} = me;
    const value = typeof data.value === 'string' ? data.value.trim().normalize('NFC') : '';
    switch (data.action) {
      case 'speak':
        if (!value || value.length > 100) return 'ข้อความต้องมี 1–100 ตัวอักษร';
        this.messages.push({name: p.name, body: value});
        if (this.messages.length > 16) this.messages.shift();
        return '';
      case 'club':
        if (m.club || !validName.test(value)) return 'ออกจากชมรมเดิมก่อน และใช้ชื่อ 2–20 ตัวอักษร';
        m.club = value;
        me.save();
        return 'เข้าชมรม ' + value + ' แล้ว';
      case 'leaveClub':
        m.club = '';
        me.save();
        return 'ออกจากชมรมแล้ว';
      case 'color':
        if (week(m.lastWin ?? 0) !== week(now) || !lights.some(c => c === value)) return 'เฉพาะผู้ชนะสัปดาห์นี้';
        m.light = value;
        m.lightAt = now;
        me.save();
        return 'เปลี่ยนไฟลานวิทยุแล้ว';
      case 'offer': {
        const {item, price} = data;
        if (typeof item !== 'string' || !canOffer(p, item) || typeof price !== 'number' ||
            !Number.isInteger(price) || price < 1 || price > 99) return 'ตรวจสอบของที่ไม่ได้สวมและราคา 1–99 เศษโลหะ';
        this.offers.set(m, {id: this.next++, seller: p.name, item, price});
        return 'ลงขายในตลาดแล้ว';
      }
      case 'withdraw':
        this.withdraw(m);
        return 'ถอนประกาศแล้ว';
      case 'buy': {
        const seller = peers.find(a => this.offers.get(a.membership)?.id === data.id);
        const offer = seller && this.offers.get(seller.membership);
        if (!seller || !offer || seller.playing || seller.membership === m ||
            !canOffer(seller.p, offer.item)) return 'ประกาศนี้ซื้อไม่ได้แล้ว';
        if (getItemQty(world, offer.item, p)) return 'มีของชิ้นนี้อยู่แล้ว';
        if (getItemQty(world, 'scrap_metal', p) < offer.price) return 'เศษโลหะไม่พอ';
        // Finish the entire swap in one event loop turn. No client-supplied price or item.
        this.withdraw(seller.membership);
        removeItemFromInventory(world, 'scrap_metal', offer.price, p);
        removeItemFromInventory(seller.world, offer.item, 1, seller.p);
        addItemToInventory(world, offer.item, 1, p);
        addItemToInventory(seller.world, 'scrap_metal', offer.price, seller.p);
        checkMarketQuestReady(seller.world, seller.p);
        me.save();
        seller.save();
        seller.notify('ขายสำเร็จ ได้รับเศษโลหะ ×' + offer.price);
        return 'ซื้อสำเร็จ ตรวจดูในกระเป๋าได้เลย';
      }
      default: return 'ไม่พบคำสั่ง';
    }
  }
}
