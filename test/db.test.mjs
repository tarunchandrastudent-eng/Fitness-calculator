import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../src/db/sqlite.mjs';

const dir = mkdtempSync(join(tmpdir(), 'fitcalc-db-'));
const openDbs = new Set();
let fileSeq = 0;

function openAt(filePath = join(dir, `db-${++fileSeq}.sqlite`)) {
    const db = openDatabase(filePath);
    openDbs.add(db);
    return { db, filePath };
}

function seedUser(db, id = 'user-1') {
    db.users.create({ id, email: `${id}@example.com`, passwordHash: 'hash', createdAt: 1000 });
    db.state.init(id);
    return id;
}

after(() => {
    for (const db of openDbs) db.close();
    openDbs.clear();
    rmSync(dir, { recursive: true, force: true });
});

test('openDatabase creates the file and ping() reports true', () => {
    const { db, filePath } = openAt();
    assert.equal(db.ping(), true);
    db.close();
    openDbs.delete(db);

    const raw = new DatabaseSync(filePath);
    assert.equal(raw.prepare('PRAGMA user_version').get().user_version, 1);
    raw.close();
});

test(':memory: database opens and works without WAL', () => {
    const { db } = openAt(':memory:');
    const userId = seedUser(db, 'mem-user');
    assert.equal(db.ping(), true);
    assert.equal(db.users.findById(userId).email, 'mem-user@example.com');
});

test('users, sessions, weigh-ins and meals round-trip with boolean deleted', () => {
    const { db } = openAt();
    const userId = seedUser(db);

    const user = db.users.findById(userId);
    assert.equal(user.passwordHash, 'hash');
    assert.equal(db.users.findByEmail(user.email).id, userId);

    db.sessions.create({ tokenHash: 'tok-1', userId, createdAt: 1000, expiresAt: 9000 });
    assert.deepEqual(db.sessions.find('tok-1'), {
        userId,
        email: 'user-1@example.com',
        expiresAt: 9000
    });

    db.weighIns.upsert(userId, { date: '2026-12-01', kg: 70, updatedAt: 1100, deleted: false, serverSeq: 1 });
    db.weighIns.upsert(userId, { date: '2026-12-02', kg: 71, updatedAt: 1200, deleted: true, serverSeq: 2 });
    const list = db.weighIns.list(userId);
    assert.equal(list.length, 2);
    assert.equal(list[0].deleted, false);
    assert.equal(list[1].deleted, true);
    assert.equal(typeof list[1].deleted, 'boolean');

    db.meals.upsert(userId, {
        id: 'meal-1',
        date: '2026-12-01',
        title: 'Lunch',
        items: [{ name: 'Dal' }],
        updatedAt: 1300,
        deleted: false,
        serverSeq: 3
    });
    db.meals.upsert(userId, {
        id: 'meal-2',
        date: '2026-12-02',
        title: 'Dinner',
        items: [],
        updatedAt: 1400,
        deleted: true,
        serverSeq: 4
    });
    const meals = db.meals.list(userId);
    assert.deepEqual(meals[0].items, [{ name: 'Dal' }]);
    assert.equal(meals[0].deleted, false);
    assert.equal(meals[1].deleted, true);
    assert.equal(typeof meals[1].deleted, 'boolean');
});

test('changedSince returns rows in serverSeq order and respects the limit', () => {
    const { db } = openAt();
    const userId = seedUser(db);

    db.weighIns.upsert(userId, { date: '2026-12-01', kg: 70, updatedAt: 1000, deleted: false, serverSeq: 10 });
    db.weighIns.upsert(userId, { date: '2026-12-02', kg: 71, updatedAt: 1000, deleted: false, serverSeq: 20 });
    db.weighIns.upsert(userId, { date: '2026-12-03', kg: 72, updatedAt: 1000, deleted: false, serverSeq: 30 });
    db.meals.upsert(userId, {
        id: 'meal-1', date: '2026-12-01', title: 'Lunch', items: [], updatedAt: 1000, deleted: false, serverSeq: 15
    });
    db.meals.upsert(userId, {
        id: 'meal-2', date: '2026-12-02', title: 'Dinner', items: [], updatedAt: 1000, deleted: false, serverSeq: 25
    });

    const firstPage = db.weighIns.changedSince(userId, 0, 2);
    assert.deepEqual(firstPage.map((row) => row.serverSeq), [10, 20]);

    const secondPage = db.weighIns.changedSince(userId, 20, 2);
    assert.deepEqual(secondPage.map((row) => row.serverSeq), [30]);

    const meals = db.meals.changedSince(userId, 0, 10);
    assert.deepEqual(meals.map((row) => row.serverSeq), [15, 25]);

    const limitedMeals = db.meals.changedSince(userId, 0, 1);
    assert.deepEqual(limitedMeals.map((row) => row.serverSeq), [15]);
});

test('state.nextSeq increments by the requested count', () => {
    const { db } = openAt();
    const userId = seedUser(db);

    assert.equal(db.state.nextSeq(userId, 3), 3);
    assert.equal(db.state.nextSeq(userId, 3), 6);
});

test('sessions.deleteExpired removes expired sessions but keeps live ones', () => {
    const { db } = openAt();
    const userId = seedUser(db);

    db.sessions.create({ tokenHash: 'dead', userId, createdAt: 1000, expiresAt: 1000 });
    db.sessions.create({ tokenHash: 'live', userId, createdAt: 1000, expiresAt: 5000 });

    db.sessions.deleteExpired(2000);

    assert.equal(db.sessions.find('dead'), undefined);
    assert.equal(db.sessions.find('live').userId, userId);
});

test('cache set/get honours maxAgeMs and returns null for an expired row', () => {
    const { db } = openAt();

    db.cache.set('search', 'dosa', { results: ['a'] }, Date.now() - 10_000);
    assert.equal(db.cache.get('search', 'dosa', 5000), null);
    assert.deepEqual(db.cache.get('search', 'dosa', 60_000), { results: ['a'] });

    db.cache.set('barcode', '123', { name: 'Bar' });
    assert.deepEqual(db.cache.get('barcode', '123', 1000), { name: 'Bar' });
    assert.equal(db.cache.get('barcode', 'missing', 1000), null);
});

test('reopening the same file keeps data, skips schema creation and prunes stale cache rows', () => {
    const { db, filePath } = openAt();
    const userId = seedUser(db);
    const day = 24 * 60 * 60 * 1000;
    const now = Date.now();

    db.cache.set('search', 'stale', { v: 1 }, now - 8 * day);
    db.cache.set('search', 'fresh', { v: 2 }, now - 1 * day);
    db.cache.set('barcode', 'stale', { v: 3 }, now - 31 * day);
    db.cache.set('barcode', 'fresh', { v: 4 }, now - 29 * day);
    db.close();
    openDbs.delete(db);

    const reopened = openAt(filePath).db;
    assert.equal(reopened.ping(), true);
    assert.equal(reopened.users.findById(userId).email, 'user-1@example.com');
    assert.equal(reopened.cache.get('search', 'stale', 7 * day), null);
    assert.deepEqual(reopened.cache.get('search', 'fresh', 7 * day), { v: 2 });
    assert.equal(reopened.cache.get('barcode', 'stale', 30 * day), null);
    assert.deepEqual(reopened.cache.get('barcode', 'fresh', 30 * day), { v: 4 });
});

test('a database with user_version 2 makes openDatabase throw', () => {
    const filePath = join(dir, 'newer.sqlite');
    const raw = new DatabaseSync(filePath);
    raw.exec('PRAGMA user_version = 2');
    raw.close();

    assert.throws(() => openDatabase(filePath), /newer FitCalc version/);
});

test('transaction rolls back when fn throws', () => {
    const { db } = openAt();
    const userId = seedUser(db);

    assert.throws(() => db.transaction(() => {
        db.users.create({ id: 'ghost', email: 'ghost@example.com', passwordHash: 'h', createdAt: 1 });
        db.sessions.create({ tokenHash: 'ghost-tok', userId, createdAt: 1, expiresAt: 9999 });
        throw new Error('boom');
    }), /boom/);

    assert.equal(db.users.findById('ghost'), undefined);
    assert.equal(db.sessions.find('ghost-tok'), undefined);
    assert.equal(db.ping(), true);

    const result = db.transaction(() => {
        db.users.create({ id: 'kept', email: 'kept@example.com', passwordHash: 'h', createdAt: 1 });
        return 'ok';
    });
    assert.equal(result, 'ok');
    assert.equal(db.users.findById('kept').id, 'kept');
});
