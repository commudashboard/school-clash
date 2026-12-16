'use strict';

// ทดสอบกับรูปแบบเซฟที่เกมสร้างจริง โดยจำลอง storage และบัญชีแยกจากระบบจริง

const { test } = require('node:test');
const assert = require('node:assert/strict');
const logic = require('../../js/rpg/rpg-logic.js');
const save = require('../../js/rpg/rpg-save.js');
const cloud = require('../../js/rpg/rpg-cloud.js');

function character(level = 1) {
  const snapshot = logic.extractSaveSnapshot(logic.createInitialState({ playerName: 'นักเรียน' }));
  return save.sanitizeSave({ ...snapshot, level });
}

function setup() {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };
  const statuses = [];
  const db = {
    record: null, uid: 'user-a', writes: 0,
    active: () => true,
    read: async () => db.record,
    write: async next => {
      assert.equal(next.revision, (db.record?.revision || 0) + 1);
      db.record = structuredClone(next);
      db.writes++;
    }
  };
  const open = () => cloud.createSync(storage, async () => db, code => statuses.push(code));
  return { db, storage, open, statuses };
}

test('v1 remains local until requested, unchanged saves do not upload twice', async () => {
  const { db, storage, open } = setup();
  save.save(character(9), storage);
  const tab = open();
  tab.save(character(10));
  assert.equal(db.writes, 0);
  await tab.sync();
  assert.deepEqual(db.record.character, save.load(storage));
  await open().sync();
  assert.equal(db.writes, 1);
});

test('concurrent local tab cannot overwrite a newer save or cloud revision', async () => {
  const { db, storage, open, statuses } = setup();
  const a = open();
  const b = open();
  a.save(character(12));
  await a.sync();
  assert.equal(b.save(character(2)), false);
  await b.sync();
  assert.equal(statuses.at(-1), 'stale');
  assert.equal(save.load(storage).level, 12);
  assert.equal(db.writes, 1);
});

test('a cloud revision that changes during confirmation needs a fresh decision', async () => {
  const { db, storage, open, statuses } = setup();
  const tab = open();
  tab.save(character(10));
  db.record = { character: character(8), revision: 4 };
  await tab.sync();
  assert.equal(statuses.at(-1), 'conflict');
  db.record = { character: character(9), revision: 5 };
  await tab.sync('local');
  assert.equal(statuses.at(-1), 'conflict');
  assert.equal(db.writes, 0);
  await tab.sync('cloud');
  assert.equal(statuses.at(-1), 'restored');
  assert.equal(tab.save(character(10)), false);
  assert.equal(save.load(storage).level, 9);
});

test('explicit local choice advances the cloud revision', async () => {
  const { db, open } = setup();
  const tab = open();
  tab.save(character(12));
  db.record = { character: character(9), revision: 5 };
  await tab.sync();
  await tab.sync('local');
  assert.equal(db.record.character.level, 12);
  assert.equal(db.record.revision, 6);
});

test('failed confirmation can be retried without silently accepting a conflict', async () => {
  const { db, open, statuses } = setup();
  const tab = open();
  tab.save(character(3));
  db.record = { character: character(7), revision: 2 };
  await tab.sync();
  const read = db.read;
  db.read = async () => { throw new Error('offline'); };
  await tab.sync('local');
  assert.equal(statuses.at(-1), 'offline');
  db.read = read;
  await tab.sync();
  assert.equal(statuses.at(-1), 'conflict');
  assert.equal(db.writes, 0);
});

test('a missing local character cannot reset an existing backup on startup', async () => {
  const { db, storage, open, statuses } = setup();
  const tab = open();
  tab.save(character(14));
  await tab.sync();
  storage.setItem(save.STORAGE_KEY, 'null');
  const next = open();
  await next.sync();
  next.save(character());
  await open().sync();
  assert.equal(statuses.at(-1), 'conflict');
  assert.equal(db.record.character.level, 14);
});

test('loss of network retains local progress, then retry uploads latest once', async () => {
  const { db, storage, open, statuses } = setup();
  const tab = open();
  const write = db.write;
  db.write = async () => { throw new Error('offline'); };
  tab.save(character(2));
  await tab.sync();
  assert.equal(statuses.at(-1), 'offline');
  tab.save(character(3));
  assert.equal(save.load(storage).level, 3);
  db.write = write;
  await Promise.all([tab.sync(), tab.sync()]);
  assert.equal(db.record.character.level, 3);
  assert.equal(db.writes, 1);
});

test('a different anonymous UID cannot inherit a bound save', async () => {
  const { db, open, statuses } = setup();
  const tab = open();
  tab.save(character(6));
  await tab.sync();
  db.uid = 'user-b';
  db.record = null;
  await open().sync();
  assert.equal(statuses.at(-1), 'account');
  assert.equal(db.record, null);
});

test('auth changing while cloud data loads cancels the write', async () => {
  const { db, open, statuses } = setup();
  const tab = open();
  tab.save(character());
  db.read = async () => {
    db.active = () => false;
    return null;
  };
  await tab.sync();
  assert.equal(db.writes, 0);
  assert.equal(statuses.at(-1), 'account');
});

test('a newer format or damaged snapshot is never restored or overwritten', async () => {
  const { db, open, statuses, storage } = setup();
  const tab = open();
  tab.save(character(2));
  for (const changes of [{ level: 45 }, { version: 2 }, { stats: {} }, { zoneId: 'unknown' },
    { upgrades: { fist: 0, sword: 12, spear: 0 } }, { gold: NaN }, { extra: true }]) {
    db.record = { character: { ...character(4), ...changes }, revision: 7 };
    await tab.sync();
    assert.equal(statuses.at(-1), 'invalid');
    assert.equal(save.load(storage).level, 2);
  }
  assert.equal(db.writes, 0);
});
