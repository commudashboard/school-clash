import { canOffer, lights, type CommunityAction } from '../nf/community';
import { getItemDef } from '../nf/data/items';
import { getItemQty } from '../nf/progression';
import { cartPosition, switchPoint, teamNames } from '../nf/relay';
import type { WorldState } from '../nf/types';

export function escapeHtml(raw: string): string {
  return raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const esc = escapeHtml;
const tabs = ['ห้อง', 'ลานกลาง', 'ชมรม', 'ตลาด', 'ศึกวิทยุ'];
const button = (action: string, label: string, disabled = false) =>
  `<button type="button" class="nf-mini-btn" data-nf="${esc(action)}" ${disabled ? 'disabled' : ''}>${esc(label)}</button>`;
const row = (text: string, action = '') => `<div class="pl-row"><span>${esc(text)}</span>${action}</div>`;
const form = (placeholder: string, limit: number, label: string) =>
  `<form><input required name="value" maxlength="${limit}" placeholder="${placeholder}"><button class="nf-mini-btn">${label}</button></form>`;

export class PlazaPanel {
  tab = 0;
  mount(panel: HTMLElement, state: WorldState, send: (action: CommunityAction) => void, redraw: () => void) {
    const b = state.plaza;
    if (!b) return;
    const p = state.player;
    const head = panel.querySelector('.nf-panel-head')!;
    const nav = document.createElement('nav');
    nav.className = 'pl-nav';
    tabs.forEach((label, i) => {
      const btn = document.createElement('button');
      btn.textContent = label;
      btn.classList.toggle('active', this.tab === i);
      btn.onclick = () => { this.tab = i; redraw(); };
      nav.append(btn);
    });
    if (!this.tab) {
      head.after(nav);
      return;
    }
    const page = document.createElement('section');
    page.className = 'pl-page';
    panel.replaceChildren(head, nav, page);
    if (this.tab === 1) {
      page.innerHTML = `<h3>ลานวิทยุ · ${b.online.length} คนออนไลน์</h3>
        <div class="pl-scroll">${b.online.map(o => row((o.wins ? '★ ' : '') + o.name, esc(o.club || 'อิสระ'))).join('')}</div>
        <h3>กระจายเสียงไปทุกห้อง</h3>
        <div class="pl-scroll">${b.messages.slice().reverse().map(o => row(o.name + ' · ' + o.body)).join('') || 'ทักทายและนัดเพื่อนเข้าห้องด้วยรหัสห้อง'}</div>
        ${form('ส่งข้อความสาธารณะ', 100, 'ส่ง')}`;
    } else if (this.tab === 2) {
      page.innerHTML = `<h3>${b.self.club ? esc(b.self.club) : 'ตั้งชมรมของคุณ'}</h3>
        ${b.self.club ? button('leaveClub', 'ออกจากชมรม') : form('ชื่อชมรม 2–20 ตัวอักษร', 20, 'สร้าง / เข้าร่วม')}
        <p>ชมรมเปิดรับสมาชิกทุกห้อง ชื่อชมรมจะแสดงข้างชื่อคุณในลานกลาง</p>
        ${b.clubs.map(c => row(c.name + ' · ' + c.count + ' คน', b.self.club ? '' : button('join:' + c.name, 'เข้าร่วม'))).join('')}
        ${b.self.club ? '<h3>สมาชิกออนไลน์</h3>' + b.online.filter(o => o.club === b.self.club).map(o => row(o.name)).join('') : ''}`;
    } else if (this.tab === 3) {
      const stock = p.inventory.filter(i => canOffer(p, i.itemId));
      const money = getItemQty(state, 'scrap_metal');
      page.innerHTML = `<h3>ตลาดเสื้อผ้า · มีเศษโลหะ ${money} ชิ้น</h3>
        <p>ขายได้ครั้งละหนึ่งชิ้น ประกาศจะหายเมื่อสวมของ ออกจากห้อง หรือเข้าแข่งขัน</p>
        ${stock.length ? `<form><select name="item" aria-label="ของที่จะขาย">${stock.map(i =>
          `<option value="${esc(i.itemId)}">${esc(getItemDef(i.itemId)?.nameTh ?? '')}</option>`).join('')}</select>
          <input name="price" type="number" aria-label="ราคา" value="3" required min="1" max="99">
          <button class="nf-mini-btn">${b.listing ? 'แทนที่' : 'ลงขาย'}</button></form>` : 'ยังไม่มีของว่างให้ขาย'}
        <h3>ประกาศจากทุกห้อง</h3>
        ${b.market.map(o => {
          const own = getItemQty(state, o.item) > 0;
          return row((getItemDef(o.item)?.nameTh || '') + ' · ' + o.seller + ' · ' + o.price + ' ชิ้น',
            o.id === b.listing ? button('withdraw', 'ถอน') :
              button('buy:' + o.id, own ? 'มีแล้ว' : 'ซื้อ ' + o.price, own || money < o.price));
        }).join('') || 'ยังไม่มีประกาศ'}`;
    } else {
      const count = state.players.length;
      const result = b.result;
      const ready = b.ready.includes(p.id);
      page.innerHTML = `<h3>ส่งสัญญาณกลับบ้าน · 1v1 / 2v2</h3>
        <p>ผลัดกันคุ้มกันรถ 45 วินาทีต่อรอบ ทีมคุ้มกันต้องมีคนในวงมากกว่าอีกฝ่าย วัดระยะทางก่อน แล้วเทียบเวลาถ้าถึงเส้นชัยทั้งคู่</p>
        <p>ทุกคนใช้ชุดมาตรฐาน กด J ผลักคู่แข่ง · Space หลบ · F ที่สวิตช์สีเหลืองเพื่อเปลี่ยนรางก่อนรถถึง 32% ทีมชนะได้รับดาวและเสื้อทีม</p>
        ${state.players.map((pl, i) => row('ทีม' + teamNames[i%2] + ' · ' + pl.name, b.ready.includes(pl.id) ? '✓ พร้อม' : 'รอ')).join('')}
        ${button('ready', ready ? 'ยกเลิกพร้อม' : count === 2 || count === 4 ? 'พร้อมแข่ง · เริ่มเมื่อทุกคนพร้อม' : 'รอสมาชิกให้ครบ 2 หรือ 4 คน', count !== 2 && count !== 4)}
        <small>เมื่อเริ่มแข่ง ประกาศขายจะปิดและโลก Co-op จะหยุดชั่วคราว</small>
        ${result ? `<h3>ผลล่าสุด · ${result.winner === null ? 'เสมอ' : 'ทีม' + teamNames[result.winner] + ' ชนะ'}</h3>
          ${result.runs.map((run, i) => row('ทีม' + teamNames[i] + ' · ' + run.distance + '% · ' + run.seconds + ' วินาที')).join('')}
          ${result.riders.map(r => row(r.name, Math.floor(r.points) + ' แต้มช่วยทีม')).join('')}` : ''}
        ${b.canChooseLight ? '<h3>เลือกไฟลานวิทยุสัปดาห์นี้</h3>' + lights.map((color, i) =>
          button('light:' + color, ['แดง','ฟ้า','ส้ม','ม่วง','เขียว'][i], b.light === color)).join(' ') : ''}
        <h3>อันดับ · ชนะ / แต้มช่วยทีมสูงสุด</h3>
        ${b.leaders.map((l, i) => row((i+1) + '. ' + l.name, l.wins + ' / ' + l.best)).join('') || 'รอผลการแข่งขันแรก'}`;
    }
    page.querySelector('form')?.addEventListener('submit', ev => {
      ev.preventDefault();
      const f = ev.currentTarget as HTMLFormElement;
      const data = new FormData(f);
      if (this.tab === 3) send({action:'offer', item:String(data.get('item')), price:Number(data.get('price'))});
      else send({action: this.tab === 1 ? 'speak' : 'club', value:String(data.get('value'))});
      if (this.tab === 1) f.reset();
      (document.activeElement as HTMLElement)?.blur();
    });
    page.querySelectorAll<HTMLButtonElement>('[data-nf]').forEach(btn => {
      btn.onclick = () => {
        const [a, value] = btn.dataset.nf!.split(':');
        if (a === 'buy') send({action:'buy', id:Number(value)});
        if (a === 'join') send({action:'club', value});
        if (a === 'light') send({action:'color', value});
        if (a === 'ready' || a === 'leaveClub' || a === 'withdraw') send({action:a});
      };
    });
  }
}

export function renderRace(el: HTMLElement, state: WorldState) {
  const m = state.relay;
  const me = m?.riders.find(r => r.id === state.player.id);
  el.hidden = !m || !me;
  if (!m || !me) return;
  const attacking = m.attacking === me.team;
  const c = cartPosition(m.distance, m.detour);
  const dist = (x: number, z: number) => Math.hypot(state.player.x - x, state.player.z - z).toFixed(1);
  const title = m.countdown > 0 ? 'เริ่มใน ' + Math.ceil(m.countdown) : Math.ceil(m.timer) + ' วิ';
  const html = `<div class="race-box"><b>ทีม${teamNames[me.team]} · ${attacking ? 'คุ้มกันรถ' : 'ขวางรถ'} · รอบ ${m.attacking+1}/2</b>
    <strong>${title}</strong><div class="race-meter"><i style="width:${Math.floor(m.distance)}%"></i></div>
    รถ ${Math.floor(m.distance)}% · ห่าง ${dist(c.x,c.z)} ม. · ${m.moving ? 'กำลังวิ่ง' : 'หยุดอยู่'}
    ${m.runs.length ? ' · รอบแรก ' + m.runs[0].distance + '%' : ''}</div>
    <div class="race-foot">J ผลัก ${me.pulse ? Math.ceil(me.pulse) + ' วิ' : 'พร้อม'}　 Space หลบ　 F สับราง · ${m.detour ? 'ทางอ้อม' : 'ทางตรง'} · ${m.distance >= 32 ? 'ผ่านจุดสับรางแล้ว' : m.switchLock ? 'ล็อก ' + Math.ceil(m.switchLock) + ' วิ' : dist(switchPoint.x,switchPoint.z) + ' ม.'}　 ${Math.floor(me.points)} แต้ม</div>`;
  if (el.dataset.last !== html) { el.innerHTML = html; el.dataset.last = html; }
}
