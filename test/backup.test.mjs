import { mkdtempSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { openDatabase } from '../src/db/sqlite.mjs';
import { runBackup } from '../scripts/backup.mjs';

const tempDirs = [];

function tempDir() {
    const dir = mkdtempSync(join(tmpdir(), 'fitcalc-backup-'));
    tempDirs.push(dir);
    return dir;
}

function seedDatabase(file) {
    const db = openDatabase(file);
    db.users.create({ id: 'u1', email: 'a@example.com', passwordHash: 'hash', createdAt: 1000 });
    db.state.init('u1');
    const seq = db.state.nextSeq('u1', 1);
    db.weighIns.upsert('u1', { date: '2026-01-01', kg: 80, updatedAt: 1000, deleted: false, serverSeq: seq });
    db.close();
}

function integrityCheck(file) {
    const db = new DatabaseSync(file);
    try {
        const row = db.prepare('PRAGMA integrity_check').get();
        return Object.values(row)[0];
    } finally {
        db.close();
    }
}

after(() => {
    for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

test('backup is a complete, consistent snapshot', async () => {
    const dir = tempDir();
    const dbPath = join(dir, 'fitcalc.sqlite');
    const outDir = join(dir, 'backups');
    seedDatabase(dbPath);

    const { file, bytes } = await runBackup({
        dbPath,
        outDir,
        now: () => Date.parse('2026-01-02T03:04:05Z')
    });

    assert.equal(file, join(outDir, 'fitcalc-20260102-030405.sqlite'));
    assert.ok(bytes > 0);
    assert.equal(integrityCheck(file), 'ok');

    const copy = openDatabase(file);
    try {
        const user = copy.users.findById('u1');
        assert.equal(user.email, 'a@example.com');
        const weighIns = copy.weighIns.list('u1');
        assert.equal(weighIns.length, 1);
        assert.equal(weighIns[0].kg, 80);
    } finally {
        copy.close();
    }
});

test('retention keeps only the newest files', async () => {
    const dir = tempDir();
    const dbPath = join(dir, 'fitcalc.sqlite');
    const outDir = join(dir, 'backups');
    seedDatabase(dbPath);

    const first = await runBackup({ dbPath, outDir, now: () => Date.parse('2026-01-02T03:04:05Z') });
    const second = await runBackup({
        dbPath,
        outDir,
        keep: 1,
        now: () => Date.parse('2026-01-02T04:05:06Z')
    });

    const remaining = readdirSync(outDir).filter((name) => name.endsWith('.sqlite'));
    assert.deepEqual(remaining, ['fitcalc-20260102-040506.sqlite']);
    assert.equal(existsSync(first.file), false);
    assert.equal(existsSync(second.file), true);
});

test('missing database file rejects clearly', async () => {
    const dir = tempDir();
    await assert.rejects(
        runBackup({ dbPath: join(dir, 'missing.sqlite'), outDir: join(dir, 'backups') }),
        /not found/i
    );
});

test(':memory: rejects', async () => {
    await assert.rejects(runBackup({ dbPath: ':memory:' }), /in-memory/);
});
