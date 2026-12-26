// ตัวเชื่อมต่อ WebSocket ฝั่ง Client ไปยัง Authoritative Co-op Server (ws://127.0.0.1:8787)
// ใช้ sessionStorage แยกโปรไฟล์ต่อแท็บ (ทดสอบ 2 จอในเบราว์เซอร์เดียวไม่ชนกัน) และกัน stale socket race condition

import type { AppearanceConfig, WorldCommand, WorldEvent, WorldState } from './types';
import type { CommunityAction, Plaza } from './community';
import { RoomReader } from './snapshots';

export interface NetStatus {
  busy?: boolean;
  account?: {
    username: string;
    character: { name: string; level: number; wins: number } | null;
  };
  connected: boolean;
  roomCode: string | null;
  playerId: string | null;
  error: string | null;
}

export class NfCoopClient {
  private ws: WebSocket | null = null;
  public status: NetStatus = { connected: false, roomCode: null, playerId: null, error: null };
  private lastMoveSend = 0;
  private wasMoving = false;

  constructor(
    private readonly onSnapshot: (snap: Partial<WorldState>, events: WorldEvent[], myPlayerId: string) => void,
    private readonly onStatusChange: (status: NetStatus) => void,
    private readonly onPlaza: (data: Plaza) => void,
    private readonly onNotice: (message: string) => void
  ) {}


  private timeout?: number;
  private guest?: { slot: string; key: string };

  private update(next: NetStatus) {
    clearTimeout(this.timeout);
    this.status = next;
    this.onStatusChange({...next});
  }

  private reset(error: string | null) {
    const old = this.ws;
    this.ws = null;
    this.guest = undefined;
    this.wasMoving = false;
    old?.close();
    this.update({connected: false, roomCode: null, playerId: null, error});
  }

  public authenticate(type: 'register' | 'login', username: string, password: string) {
    if (this.status.busy || this.status.connected || this.status.account) return;
    this.request({type, username, password});
  }

  public connect(
    type: 'createRoom' | 'joinRoom',
    opts: { roomCode?: string; name: string; appearance: AppearanceConfig; weaponId: string }
  ): void {
    if (this.status.busy || this.status.connected) return;
    if (this.status.account) {
      this.request({type, ...opts, accountOnly: true, delta:true});
      return;
    }
    const slot = 'nf_profile_v3_' + opts.name;
    let key = 'p_' + Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
    try {
      key = sessionStorage.getItem(slot) ?? localStorage.getItem(slot) ?? sessionStorage.getItem('nf_tab_profile_id') ?? key;
    } catch { /* Guest storage is optional. */ }
    this.guest = { slot, key };
    this.request({type, ...opts, profileKey: key, delta:true});
  }

  private request(message: Record<string, unknown>) {
    this.update({...this.status, busy: true, error: null});
    this.timeout = window.setTimeout(() => this.reset('เซิร์ฟเวอร์ไม่ตอบกลับ โปรดลองอีกครั้ง'), 12000);
    if (this.status.account) {
      if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(message));
      else this.reset('การเชื่อมต่อสิ้นสุดแล้ว โปรดเข้าสู่ระบบอีกครั้ง');
      return;
    }
    let ws: WebSocket;
    try {
      const url = new URL(import.meta.env.VITE_NF_WS_URL || 'ws://127.0.0.1:8787');
      if (url.protocol !== 'wss:' && !(url.protocol === 'ws:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))) {
        return this.reset('การเชื่อมต่อนอกเครื่องต้องใช้ WSS');
      }
      ws = new WebSocket(url);
    } catch {
      return this.reset('ตรวจสอบที่อยู่เซิร์ฟเวอร์เกม');
    }
    this.ws = ws;
    ws.addEventListener('open', () => {
      if (this.ws === ws) ws.send(JSON.stringify(message));
      delete message.password;
    }, {once: true});

    const reader = new RoomReader();
    ws.addEventListener('message', (ev) => {
      if (this.ws !== ws) return;
      let msg: Record<string, unknown>;
      try { msg = JSON.parse(String(ev.data)); } catch { return; }
      if (msg.type === 'authenticated') {
        this.update({...this.status, busy: false, account: {
          username: String(msg.username),
          character: msg.character as NonNullable<NetStatus['account']>['character']
        }});
      } else if (msg.type === 'joined') {
        if (this.guest && typeof msg.profileKey === 'string') {
          const { slot } = this.guest;
          try {
            sessionStorage.setItem(slot, msg.profileKey);
            if (!localStorage.getItem(slot)) localStorage.setItem(slot, msg.profileKey);
            sessionStorage.removeItem('nf_tab_profile_id');
          } catch { /* ephemeral guest */ }
        }
        this.update({
          connected: true, account: this.status.account,
          roomCode: String(msg.roomCode), playerId: String(msg.playerId), error: null
        });
      } else if (msg.type === 'plaza' && this.status.connected) {
        this.onPlaza(msg.data as Plaza);
      } else if (msg.type === 'notice') {
        this.onNotice(String(msg.message));
      } else if (msg.type === 'error') {
        const error = String(msg.message || 'เชื่อมต่อไม่สำเร็จ');
        if (this.status.account) this.update({...this.status, busy:false, error});
        else this.reset(error);
      } else if (msg.type === 'snapshot' && this.status.playerId) {
        this.onSnapshot(reader.decode(msg.state as Partial<WorldState>, msg.delta===true), (msg.events as WorldEvent[]) ?? [], this.status.playerId);
      }
    });
    ws.addEventListener('error', () => {
      if (this.ws === ws) this.reset('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบว่าเปิด npm run server แล้ว');
    });
    ws.addEventListener('close', () => {
      if (this.ws === ws) this.reset('การเชื่อมต่อกับเซิร์ฟเวอร์สิ้นสุดแล้ว');
    });
  }

  public sendMove(x: number, z: number, aimAngle: number | undefined, nowMs: number): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.status.connected) return;
    const moving = Math.abs(x) > 0.01 || Math.abs(z) > 0.01;
    const stoppingNow = this.wasMoving && !moving;
    if (!stoppingNow && nowMs - this.lastMoveSend < 32) return;
    this.lastMoveSend = nowMs;
    this.wasMoving = moving;
    this.ws.send(JSON.stringify({ type: 'moveAxis', x, z, aimAngle }));
  }

  public sendStop(): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.status.connected) return;
    this.wasMoving = false;
    this.ws.send(JSON.stringify({ type: 'moveAxis', x: 0, z: 0 }));
  }

  public sendCommand(command: WorldCommand): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || !this.status.connected) return;
    this.ws.send(JSON.stringify({ type: 'cmd', command }));
  }

  public community(cmd: CommunityAction): void {
    if (this.ws?.readyState === WebSocket.OPEN && this.status.connected) {
      this.ws.send(JSON.stringify({type: 'community', ...cmd}));
    }
  }

  public disconnect(): void {
    this.reset(null);
  }
}
