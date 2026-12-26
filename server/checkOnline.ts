import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { WebSocket } from 'ws';
import type { Plaza } from '../src/nf/community';
import type { WorldState } from '../src/nf/types';
import { PARTY_LIMIT, RoomReader } from '../src/nf/snapshots';

// Independent local server with disposable accounts. No existing game data is loaded.
const dir = await mkdtemp(join(tmpdir(), 'nf-2v2-'));
const probe = createServer();
probe.listen(0, '127.0.0.1');
await once(probe, 'listening');
const addr = probe.address();
assert(addr && typeof addr === 'object');
const port = addr.port;
await new Promise<void>(resolve => probe.close(() => resolve()));
const endpoint = 'ws://127.0.0.1:' + port;
function launch() {
  const child = spawn(process.execPath, ['--import', 'tsx', 'server/nfServer.ts'], {
    env: {...process.env, PORT: String(port), NF_DATA_DIR: dir, NF_TEST:'1'},
    stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true
  });
  child.stdout.on('data', () => {});
  return child;
}
async function stop() {
  if (server.exitCode !== null || server.signalCode !== null) return;
  const done = once(server, 'exit');
  server.kill();
  await done;
}
let server = launch();

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
async function until(check: () => boolean, label: string, timeout = 8000) {
  const end = Date.now() + timeout;
  while (!check()) {
    if (Date.now() > end) throw new Error('Timeout: ' + label);
    await wait(40);
  }
}
class Client {
  ws = new WebSocket(endpoint, {origin: 'http://127.0.0.1:5173'});
  board?: Plaza;
  world?: WorldState;
  code = '';
  id = '';
  error = '';
  authenticated = false;
  savedName = '';
  reader = new RoomReader();
  changes = 0;
  deltaBytes = 0;
  fullBytes = 0;
  constructor() {
    this.ws.on('message', buf => {
      const msg = JSON.parse(buf.toString());
      if (msg.type === 'plaza') this.board = msg.data;
      if (msg.type === 'snapshot') {
        this.world = this.reader.decode(msg.state,!!msg.delta) as WorldState;
        if (msg.delta) {
          this.changes++;
          this.deltaBytes += Buffer.byteLength(buf.toString());
          this.fullBytes += Buffer.byteLength(JSON.stringify({...msg,state:this.world}));
        }
      }
      if (msg.type === 'error') this.error = msg.message;
      if (msg.type === 'authenticated') {
        this.authenticated = true;
        this.savedName = msg.character?.name ?? '';
      }
      if (msg.type === 'joined') {
        this.code = msg.roomCode;
        this.id = msg.playerId;
      }
    });
  }
  send(type: string, data = {}) { this.ws.send(JSON.stringify({type,...data})); }
  async open() { await once(this.ws, 'open'); return this; }
}

const creds = {username:'radio_qa', password:randomUUID()};
const clients: Client[] = [];
try {
  await once(server.stdout, 'data');
  // Use separate temporary guest rooms to exercise concurrent movement, capacity and resync.
  for (let room=0; room<4; room++) {
    const owner = await new Client().open();
    clients.push(owner);
    owner.send('createRoom',{name:'QA'+room,delta:true});
    await until(()=>!!owner.code,'load room');
    for (let i=1;i<PARTY_LIMIT;i++) {
      const c = await new Client().open();
      clients.push(c);
      c.send('joinRoom',{name:'QA'+room+'_'+i,roomCode:owner.code,delta:true});
    }
  }
  await until(()=>clients.every(c=>c.world?.players.length===PARTY_LIMIT),'8 players in each of 4 rooms',15000);
  const overflow = await new Client().open();
  overflow.send('joinRoom',{roomCode:clients[0].code,name:'overflow',delta:true});
  try { await until(()=>overflow.error.includes('เต็มแล้ว'),'reject ninth player'); }
  finally { overflow.ws.close(); }
  const startPositions = clients.map(c=>c.world!.players.find(p=>p.id===c.id)!.x);
  for (const c of clients) c.send('cmd',{command:{type:'clickGround',x:-6,z:7}});
  await until(()=>clients.every((c,i)=>c.changes>20 && c.world!.players.find(p=>p.id===c.id)!.x>startPositions[i]+1),'simultaneous movement',15000);
  clients[0].send('cmd',{command:{type:'clickGround',x:98,z:2}});
  await until(()=>clients.slice(0,PARTY_LIMIT).every(c=>c.world?.players[0].path.at(-1)?.x===98),
    'platform destination replicated across party');
  console.log('Platform path confirmed in full party');
  const bytes = clients.reduce((n,c)=>n+c.deltaBytes,0);
  const complete = clients.reduce((n,c)=>n+c.fullBytes,0);
  assert(bytes<complete*.6);
  console.log(clients.length,'players in 4 rooms, incremental frames',Math.round(bytes*100/complete)+'% of full frames');
  for (const c of clients) c.ws.close();
  await until(()=>clients.every(c=>c.ws.readyState===WebSocket.CLOSED),'load test disconnect');
  clients.length = 0;
  for (let i=0;i<4;i++) clients.push(await new Client().open());
  const host = clients[0];
  host.send('register', creds);
  await until(()=> host.authenticated, 'registration');
  host.send('createRoom',{name:'เจ้าบ้าน', accountOnly:true, delta:true});
  await until(()=> !!host.code,'host');
  for (const [i,c] of clients.slice(1).entries()) {
    c.send('joinRoom',{name:'ผู้ทดสอบ'+i,roomCode:host.code});
    await until(()=> c.code===host.code,'join');
  }
  await until(()=> clients.every(c=>c.world?.players.length===4),'4 synchronized clients');
  const start = host.world!.players[0];
  host.send('cmd', {command:{type:'basicAttack', aimAngle:0}});
  await until(()=>host.world?.players[0].attack?.kind === 'basic', 'stationary strike');
  host.send('cmd', {command:{type:'useSkill', slot:3}});
  await until(()=>clients.every(c=>(c.world?.players[0].skill3Cd ?? 0)>0), 'skill during basic attack');
  for (const c of clients) {
    const [attacker, teammate] = c.world!.players;
    assert.equal(attacker.x, start.x);
    assert.equal(attacker.z, start.z);
    assert.equal(teammate.skill3Cd, 0);
  }
  console.log('Stationary strike and skill confirmed on all clients');
  host.send('cmd',{command:{type:'selectTarget',enemyId:'enemy_dummy',autoAttack:true}});
  await until(()=>clients.every(c=>c.world?.players[0].attack?.kind==='basic'), 'approach and attack',10000);
  for (const c of clients) {
    const arrived = c.world!.players[0];
    assert(Math.hypot(arrived.x-start.x,arrived.z-start.z)>10);
    assert.equal(arrived.vx,0);
    assert.equal(arrived.vz,0);
  }
  host.send('cmd',{command:{type:'selectTarget',enemyId:null}});
  console.log('Walk to target and stop to attack confirmed on all clients');
  // เดินไปคุยกับพี่บัวเพื่อทดสอบบันทึกภารกิจออนไลน์ถาวร + ซื้อยาที่ลุงเมฆ + ฝากของเข้าตู้!
  host.send('cmd',{command:{type:'clickGround',x:-5.4,z:2.2}});
  await until(()=>Math.hypot((host.world?.players[0].x ?? 0)+5.4,(host.world?.players[0].z ?? 0)-2.2)<1.8,'reach bua',10000);
  host.send('cmd',{command:{type:'interact'}});
  await until(()=>host.world?.questStage==='practice_trace','quest persisted online',6000);
  host.send('cmd',{command:{type:'clickGround',x:-15.6,z:10.6}});
  await until(()=>Math.hypot((host.world?.players[0].x ?? 0)+15.6,(host.world?.players[0].z ?? 0)-10.6)<1.8,'reach locker',10000);
  host.send('cmd',{command:{type:'storageDeposit',itemId:'potion_hp_sm',qty:1}});
  await until(()=>Boolean(host.world?.players[0].storage?.some(s=>s.itemId==='potion_hp_sm')),'locker deposit online',6000);
  console.log('Online quest progress and storage locker confirmed');
  host.send('community',{action:'club',value:'ชมรมทดสอบ'});
  await until(()=> host.board?.self.club==='ชมรมทดสอบ','club');
  await wait(200);
  for (const c of clients) c.send('community',{action:'ready'});
  await until(()=>clients.every(c=>c.world?.relay?.riders.length===4),'ready');
  for (const c of clients) assert.deepEqual(c.world?.relay?.riders.map(r=>r.team),[0,1,0,1]);
  console.log('4 WebSocket clients in arena');
  await until(()=>host.world?.relay?.countdown===0,'countdown');
  // Walk to a point where the escort radii of the two teammates overlap.
  host.send('cmd',{command:{type:'clickGround',x:37,z:0}});
  await until(()=>clients.every(c=>(c.world?.relay?.distance ?? 0)>25),'escort advances',14000);
  await until(()=>clients.every(c=>c.world?.relay?.attacking===1),'role swap',52000);
  console.log('Round 2 confirmed on all clients');
  await until(()=>clients.every(c=>!!c.board?.result && !c.world?.relay),'match finished',56000);
  for (const c of clients) {
    assert.deepEqual(c.board!.result,host.board!.result);
    assert.equal(c.board!.result!.winner,0);
    assert.equal(c.board!.self.wins,clients.indexOf(c)%2===0 ? 1 : 0);
    assert.equal(c.world!.players.length,4);
  }
  console.log('2v2 results and rewards verified', host.board!.result!.runs);

  for (const c of clients) c.ws.close();
  await until(()=>clients.every(c=>c.ws.readyState===WebSocket.CLOSED),'disconnect');
  await wait(900);
  await stop();
  server = launch();
  await once(server.stdout,'data');
  const returning = await new Client().open();
  clients.push(returning);
  returning.send('login',creds);
  await until(()=>returning.authenticated,'login after restart');
  assert.equal(returning.savedName,'เจ้าบ้าน');
  returning.send('createRoom',{name:'different',accountOnly:true});
  await until(()=>!!returning.world && !!returning.board,'restored profile');
  assert.equal(returning.board!.self.club,'ชมรมทดสอบ');
  assert.equal(returning.board!.self.wins,1);
  assert(returning.world!.players[0].inventory.some(item=>item.itemId==='top_relay_champ'));
  assert.equal(returning.world!.questStage,'practice_trace');
  assert(returning.world!.players[0].storage.some(item=>item.itemId==='potion_hp_sm'));
  console.log('Character, club, win, shirt, quest progress and storage locker restored after restart');
} finally {
  for (const c of clients) c.ws.close();
  await stop();
  for (const name of [
    'test-profiles.json',
    'test-profiles.json.tmp',
    'test-accounts.sqlite',
    'test-accounts.sqlite-journal',
    'test-accounts.sqlite-wal',
    'test-accounts.sqlite-shm'
  ]) {
    await rm(join(dir, name), { force: true, maxRetries: 5, retryDelay: 80 });
  }
  await rmdir(dir);
}
