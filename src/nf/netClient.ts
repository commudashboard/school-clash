// ตัวเชื่อมต่อ WebSocket ฝั่ง Client ไปยัง Authoritative Co-op Server (ws://127.0.0.1:8787)
// ใช้ sessionStorage แยกโปรไฟล์ต่อแท็บ (ทดสอบ 2 จอในเบราว์เซอร์เดียวไม่ชนกัน) และกัน stale socket race condition

import type { AppearanceConfig, WorldCommand, WorldEvent, WorldState } from './types';

export interface NetStatus {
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
    private readonly onStatusChange: (status: NetStatus) => void
  ) {}

  public connect(
    mode: 'createRoom' | 'joinRoom',
    opts: { url?: string; roomCode?: string; name: string; appearance: AppearanceConfig; weaponId: string }
  ): void {
    this.disconnect();
    const url = opts.url || 'ws://127.0.0.1:8787';
    let profileKey = `p_${Math.random().toString(36).slice(2, 10)}`;
    try {
      const savedKey = sessionStorage.getItem('nf_tab_profile_id');
      if (savedKey) profileKey = savedKey;
      else sessionStorage.setItem('nf_tab_profile_id', profileKey);
    } catch {
      // ignore storage errors
    }

    const ws = new WebSocket(url);
    this.ws = ws;

    ws.addEventListener('open', () => {
      if (this.ws !== ws) return;
      ws.send(
        JSON.stringify({
          type: mode,
          roomCode: opts.roomCode,
          name: opts.name,
          profileKey,
          appearance: opts.appearance,
          weaponId: opts.weaponId
        })
      );
    });

    ws.addEventListener('message', (ev) => {
      if (this.ws !== ws) return;
      try {
        const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        if (msg.type === 'joined') {
          this.status = {
            connected: true,
            roomCode: String(msg.roomCode),
            playerId: String(msg.playerId),
            error: null
          };
          this.onStatusChange({ ...this.status });
        } else if (msg.type === 'error') {
          this.status = {
            connected: false,
            roomCode: null,
            playerId: null,
            error: String(msg.message || 'เชื่อมต่อไม่สำเร็จ')
          };
          this.onStatusChange({ ...this.status });
          ws.close();
        } else if (msg.type === 'snapshot' && this.status.playerId) {
          this.onSnapshot(
            msg.state as Partial<WorldState>,
            (msg.events as WorldEvent[]) ?? [],
            this.status.playerId
          );
        }
      } catch {
        // ignore malformed packets
      }
    });

    ws.addEventListener('error', () => {
      if (this.ws !== ws) return;
      this.status = {
        connected: false,
        roomCode: null,
        playerId: null,
        error: 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ (เปิดเซิร์ฟเวอร์ด้วยคำสั่ง npm run server)'
      };
      this.onStatusChange({ ...this.status });
    });

    ws.addEventListener('close', () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.wasMoving = false;
      this.status = { connected: false, roomCode: null, playerId: null, error: this.status.error };
      this.onStatusChange({ ...this.status });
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

  public disconnect(): void {
    const wasConnected = this.status.connected;
    if (this.ws) {
      const old = this.ws;
      this.ws = null;
      old.close();
    }
    this.wasMoving = false;
    this.status = { connected: false, roomCode: null, playerId: null, error: null };
    if (wasConnected) {
      this.onStatusChange({ ...this.status });
    }
  }
}
