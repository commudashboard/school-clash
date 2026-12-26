import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { Accounts } from './accounts';

describe('local game accounts', () => {
  it('binds a normalized username to one private profile', async () => {
    const accounts = new Accounts(':memory:');
    const pass = randomUUID();
    try {
      const first = await accounts.authenticate('register', 'Radio_1', pass);
      expect(first).toHaveProperty('account.username','radio_1');
      expect(first).toHaveProperty('account.key', expect.stringMatching(/^acct:/));
      const other = await accounts.authenticate('register', 'RADIO_1', randomUUID());
      expect(other).toHaveProperty('error');
      expect(await accounts.authenticate('login', 'Radio_1', randomUUID())).toHaveProperty('error');
      expect(await accounts.authenticate('login', 'radio_1', pass)).toEqual(first);
    } finally {
      accounts.close();
    }
  }, 20000);

  it('handles simultaneous registrations atomically', async () => {
    const accounts = new Accounts(':memory:');
    try {
      const results = await Promise.all([1,2].map(() => accounts.authenticate('register','listener',randomUUID())));
      expect(results.filter(r => 'account' in r)).toHaveLength(1);
    } finally {
      accounts.close();
    }
  }, 20000);

  it('validates input before storing account data', async () => {
    const accounts = new Accounts(':memory:');
    try {
      for(const [name, pass] of [['abc','1234'], ['abc',' '.repeat(20)], ['aaa','x'.repeat(129)], ['a?',randomUUID()]]) {
        expect(await accounts.authenticate('register',name,pass)).toHaveProperty('error');
      }
    } finally {
      accounts.close();
    }
  });
});
