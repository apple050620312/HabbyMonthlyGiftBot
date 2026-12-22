const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const db = require('../src/database/db');

const month = new Date().toISOString().slice(0, 7);
let dir;

beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'giftbot-'));
    db.init(path.join(dir, 'test.sqlite'));
});
afterEach(() => {
    db.close();
    fs.rmSync(dir, { recursive: true, force: true });
});

const insertClaim = (date, id = '1') => db.getDb()
    .prepare('INSERT INTO players(discordid, playerid, code, date) VALUES(?, ?, ?, ?)')
    .run(id, id, 'X'.repeat(500), date);

test('addCodes reports how many codes were really added', () => {
    assert.equal(db.addCodes(['A', 'B', 'A'], 'normal', month), 2);
    assert.equal(db.addCodes(['B', 'C'], 'normal', month), 1);
});

test('re-uploading an already claimed code marks it used', () => {
    db.recordClaim('1', '1234', 'A');
    db.addCodes(['A'], 'normal', month);
    assert.equal(db.reserveCode('codes'), null);
});

test('a reserved code is not handed out again until released', () => {
    db.addCodes(['A', 'B'], 'normal', month);
    const first = db.reserveCode('codes');
    const second = db.reserveCode('codes');
    assert.deepEqual([first, second].sort(), ['A', 'B']);
    assert.equal(db.reserveCode('codes'), null);
    db.releaseCode(first);
    assert.equal(db.reserveCode('codes'), first);
    db.releaseCode(first);
    db.releaseCode(second);
});

test('reserveCode ignores codes of other months', () => {
    db.addCodes(['F'], 'normal', '2999-01');
    assert.equal(db.reserveCode('codes'), null);
});

test('completeClaim marks the code used and records the claim', () => {
    db.addCodes(['A'], 'nitro', month);
    db.completeClaim('1', '1234', 'nitro_codes', 'A');
    assert.equal(db.reserveCode('nitro_codes'), null);
    assert.equal(db.getPlayerHistory('1')[0].code, 'A');
});

test('getStats does not delete expired codes, and does not count them', () => {
    db.addCodes(['OLD'], 'normal', '2000-01');
    db.addCodes(['NEW'], 'normal', month);
    assert.deepEqual(db.getStats().codes, [{ active_month: month, count: 1, left: 1 }]);
    assert.equal(db.getDb().prepare('SELECT count(*) AS n FROM codes').get().n, 2);
});

test('purgeExpiredCodes deletes only expired codes', () => {
    db.addCodes(['OLD'], 'normal', '2000-01');
    db.addCodes(['NEW'], 'normal', month);
    db.addCodes(['FUTURE'], 'normal', '2999-01');
    assert.equal(db.purgeExpiredCodes(), 1);
    assert.equal(db.getDb().prepare('SELECT count(*) AS n FROM codes').get().n, 2);
});

test('purgeOldData never deletes claims of the current month', async () => {
    insertClaim(Date.UTC(2020, 0, 15));
    insertClaim(Date.now(), '2');
    await db.purgeOldData(0.000001);
    assert.equal(db.getPlayerHistory('1').length, 0);
    assert.equal(db.getPlayerHistory('2').length, 1);
});

test('purgeOldData stops deleting once the target size is reached', async () => {
    for (let i = 0; i < 2000; i++) insertClaim(Date.UTC(2020, 0, 15), 'old');
    for (let i = 0; i < 100; i++) insertClaim(Date.UTC(2020, 1, 15), 'newer');
    const result = await db.purgeOldData(0.5);
    assert.equal(db.getPlayerHistory('old').length, 0);
    assert.equal(db.getPlayerHistory('newer').length, 100);
    assert.equal(result.deletedMonths.length, 1);
    assert.ok(fs.statSync(path.join(dir, 'test.sqlite')).size <= 500_000);
});

test('createBackup includes data that only exists in the WAL', async () => {
    db.addCodes(['A'], 'normal', month);
    const file = path.join(dir, 'backup.sqlite');
    fs.writeFileSync(file, db.createBackup());
    const copy = new Database(file);
    assert.equal(copy.prepare('SELECT code FROM codes').get().code, 'A');
    copy.close();
});
