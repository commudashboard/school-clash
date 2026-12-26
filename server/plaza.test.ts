import { describe, it, expect, vi } from 'vitest';
import { createWorldState } from '../src/nf/world';
import { addItemToInventory, getItemQty } from '../src/nf/progression';
import { PlazaHub, rewardWinner, type Peer } from './plaza';

function peer(name:string): Peer {
  const world = createWorldState({name});
  return { world, p:world.player, membership:{club:'',wins:0,best:0}, playing:false, save:vi.fn(), notify:vi.fn() };
}
const item = 'back_radio_pack';
const now = Date.UTC(2026,11,25);
function market() {
  const hub = new PlazaHub();
  const seller = peer('ต้น'), buyer = peer('ฟ้า'), late = peer('ฝน');
  const peers = [seller,buyer,late];
  const run = (p:Peer,data: Record<string,unknown>) => hub.act(p,peers,data,now);
  addItemToInventory(seller.world,item);
  addItemToInventory(buyer.world,'scrap_metal',5);
  addItemToInventory(late.world,'scrap_metal',5);
  run(seller,{action:'offer',item,price:4});
  const buy = {action:'buy',id:hub.myBoard(seller.membership,now).listing,price:0};
  return {seller,buyer,late,run,hub,buy};
}
describe('ลานกลาง', () => {
  it('settles one sale at the listed price even if two players request it', () => {
    const {seller,buyer,late,run,buy} = market();
    run(buyer,buy);
    run(late,buy);
    expect(getItemQty(seller.world,item)).toBe(0);
    expect(getItemQty(seller.world,'scrap_metal')).toBe(4);
    expect(getItemQty(buyer.world,item)).toBe(1);
    expect(getItemQty(buyer.world,'scrap_metal')).toBe(1);
    expect(getItemQty(late.world,'scrap_metal')).toBe(5);
    expect(seller.save).toHaveBeenCalledTimes(1);
    expect(buyer.save).toHaveBeenCalledTimes(1);
  });
  it('rejects a stale offer, a self purchase, insufficient funds and a duplicate item', () => {
    const {seller,buyer,run,buy} = market();
    run(seller,buy);
    seller.p.equipment.back=item;
    run(buyer,buy);
    seller.p.equipment.back=null;
    buyer.p.inventory.find(i=>i.itemId==='scrap_metal')!.qty=2;
    run(buyer,buy);
    addItemToInventory(buyer.world,'scrap_metal',5);
    addItemToInventory(buyer.world,item);
    run(buyer,buy);
    expect(getItemQty(seller.world,item)).toBe(1);
    expect(getItemQty(buyer.world,'scrap_metal')).toBe(7);
  });
  it('counts members across rooms and expires winner lighting after the week', () => {
    const {hub,seller,buyer,run} = market();
    for(const p of [seller,buyer]) run(p,{action:'club',value:'ดาวเหนือ'});
    const board = (time:number) => hub.publicBoard([seller,buyer],[seller,buyer].map(p=>({name:p.p.name,membership:p.membership})),time);
    expect(board(now).clubs[0].count).toBe(2);
    run(buyer,{action:'color',value:'#27dfff'});
    expect(board(now).light).toBe('#ff2244');
    rewardWinner(buyer,now);
    run(buyer,{action:'color',value:'#27dfff'});
    expect(board(now).light).toBe('#27dfff');
    expect(board(now+7*86400000).light).toBe('#ff2244');
    expect(getItemQty(buyer.world,'top_relay_champ')).toBe(1);
  });
});
