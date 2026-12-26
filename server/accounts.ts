import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { createRequire } from 'node:module';
import type { DatabaseSync } from 'node:sqlite';

// Vitest 2's resolver predates the built-in node:sqlite module.
const { DatabaseSync: Sqlite } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

type Identity = { username: string; key: string };
type Result = { account: Identity } | { error: string };

const loginError = 'ชื่อบัญชีหรือรหัสผ่านไม่ถูกต้อง';
const busy = 'มีคำขอเข้าระบบมากเกินไป โปรดลองใหม่ในอีกสักครู่';

function derive(password: string, salt: Uint8Array) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 },
      (err, hash) => err ? reject(err) : resolve(hash));
  });
}

// All game clients connect via loopback. Enforce a shared work limit as well
// as a per-login retry budget, including across socket reconnects.
export class Accounts {
  private readonly db: DatabaseSync;
  private pending = 0;
  private readonly recent = new Map<string, number[]>();
  private requests: number[] = [];

  constructor(path: string) {
    this.db = new Sqlite(path);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
    this.db.exec(`CREATE TABLE IF NOT EXISTS accounts (
      username TEXT PRIMARY KEY, profile TEXT UNIQUE NOT NULL,
      salt BLOB NOT NULL, verifier BLOB NOT NULL
    )`);
  }

  close() { this.db.close(); }

  async authenticate(mode: 'register' | 'login', rawName: unknown, secret: unknown): Promise<Result> {
    const username = typeof rawName === 'string' ? rawName.trim().toLowerCase() : '';
    if (!/^[a-z0-9_]{3,24}$/.test(username)) {
      return { error: 'ใช้ชื่อบัญชีภาษาอังกฤษ ตัวเลข หรือ _ จำนวน 3–24 ตัว' };
    }
    if (typeof secret !== 'string' || secret.length < 12 || secret.length > 128 || !secret.trim()) {
      return { error: 'กรุณาใช้รหัสผ่าน 12–128 ตัวอักษร' };
    }
    const now = Date.now();
    this.requests = this.requests.filter(t => t > now - 60000);
    if (this.pending >= 4 || this.requests.length >= 32) return { error: busy };
    for (const [name, times] of this.recent) {
      if (times[times.length - 1] <= now - 60000) this.recent.delete(name);
    }
    const attempts = (this.recent.get(username) ?? []).filter(t => t > now - 60000);
    if (attempts.length >= 6) return { error: busy };
    this.pending++;
    try {
      const row = this.db.prepare('SELECT profile, salt, verifier FROM accounts WHERE username = ?')
        .get(username) as {profile: string; salt: Uint8Array; verifier: Uint8Array} | undefined;
      const salt = row?.salt ?? randomBytes(16);
      const verifier = await derive(secret, salt);
      let key: string;
      if (mode === 'register') {
        key = 'acct:' + randomUUID();
        const result = this.db.prepare('INSERT OR IGNORE INTO accounts VALUES (?, ?, ?, ?)')
          .run(username, key, salt, verifier);
        if (!result.changes) {
          this.requests.push(now);
          this.recent.set(username, [...attempts, now]);
          return { error: 'สมัครไม่ได้ ชื่อนี้อาจถูกใช้แล้ว ลองเข้าสู่ระบบหรือเปลี่ยนชื่อ' };
        }
      } else {
        if (!row || !timingSafeEqual(row.verifier, verifier)) {
          this.requests.push(now);
          this.recent.set(username, [...attempts, now]);
          return { error: loginError };
        }
        key = row.profile;
      }
      this.recent.delete(username);
      return {account: {username, key}};
    } finally {
      this.pending--;
    }
  }
}
