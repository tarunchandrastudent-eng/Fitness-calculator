import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const SCHEMA_VERSION = 1;
// Longer than the cache read TTLs (24h / 7d), so only unused rows are pruned.
const PRUNE_MS = { barcode: 30 * 24 * 60 * 60 * 1000, search: 7 * 24 * 60 * 60 * 1000 };

const SCHEMA_TABLES = `
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS weigh_ins (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    kg REAL NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    server_seq INTEGER NOT NULL,
    PRIMARY KEY (user_id, date)
);
CREATE TABLE IF NOT EXISTS meals (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    date TEXT NOT NULL,
    title TEXT NOT NULL,
    payload TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0,
    server_seq INTEGER NOT NULL,
    PRIMARY KEY (user_id, id)
);
CREATE TABLE IF NOT EXISTS user_state (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    seq INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS barcode_cache (
    code TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    fetched_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS search_cache (
    query_key TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    fetched_at INTEGER NOT NULL
);
`;

const SCHEMA_INDEXES = `
CREATE INDEX IF NOT EXISTS weigh_ins_user_seq ON weigh_ins(user_id, server_seq);
CREATE INDEX IF NOT EXISTS meals_user_seq ON meals(user_id, server_seq);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expires ON sessions(expires_at);
`;

// Fixed table/column names, so no caller value is ever interpolated into SQL.
const CACHE_TABLES = {
    barcode: { table: 'barcode_cache', keyColumn: 'code' },
    search: { table: 'search_cache', keyColumn: 'query_key' }
};

function toUser(row) {
    if (!row) return undefined;
    return {
        id: row.id,
        email: row.email,
        passwordHash: row.password_hash,
        createdAt: row.created_at
    };
}

function toWeighIn(row) {
    return {
        date: row.date,
        kg: row.kg,
        updatedAt: row.updated_at,
        deleted: row.deleted === 1
    };
}

function toChangedWeighIn(row) {
    return { ...toWeighIn(row), serverSeq: row.server_seq };
}

function toMeal(row) {
    return {
        id: row.id,
        date: row.date,
        title: row.title,
        items: JSON.parse(row.payload),
        updatedAt: row.updated_at,
        deleted: row.deleted === 1
    };
}

function toChangedMeal(row) {
    return { ...toMeal(row), serverSeq: row.server_seq };
}

export function openDatabase(filePath) {
    if (filePath !== ':memory:') mkdirSync(dirname(filePath), { recursive: true });

    const db = new DatabaseSync(filePath);
    db.exec('PRAGMA busy_timeout = 5000');
    db.exec('PRAGMA foreign_keys = ON');
    db.exec('PRAGMA synchronous = NORMAL');
    if (filePath !== ':memory:') {
        db.exec('PRAGMA journal_mode = WAL');
        db.exec('PRAGMA wal_autocheckpoint = 1000');
    }

    const version = db.prepare('PRAGMA user_version').get().user_version;
    if (version > SCHEMA_VERSION) {
        db.close();
        throw new Error('This database was created by a newer FitCalc version.');
    }
    if (version === 0) {
        db.exec('BEGIN IMMEDIATE');
        try {
            db.exec(SCHEMA_TABLES);
            db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
            db.exec('COMMIT');
        } catch (error) {
            db.exec('ROLLBACK');
            db.close();
            throw error;
        }
    }
    // Idempotent, so an older database missing an index is repaired on open.
    db.exec(SCHEMA_INDEXES);

    const stmt = {
        userInsert: db.prepare(
            'INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)'
        ),
        userByEmail: db.prepare(
            'SELECT id, email, password_hash, created_at FROM users WHERE email = ?'
        ),
        userById: db.prepare(
            'SELECT id, email, password_hash, created_at FROM users WHERE id = ?'
        ),
        userUpdatePassword: db.prepare('UPDATE users SET password_hash = ? WHERE id = ?'),
        userDelete: db.prepare('DELETE FROM users WHERE id = ?'),

        sessionInsert: db.prepare(
            'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'
        ),
        sessionFind: db.prepare(
            `SELECT s.user_id AS user_id, u.email AS email, s.expires_at AS expires_at
             FROM sessions s JOIN users u ON u.id = s.user_id
             WHERE s.token_hash = ?`
        ),
        sessionDelete: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
        sessionDeleteForUser: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
        sessionDeleteOthers: db.prepare(
            'DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?'
        ),
        sessionListForUser: db.prepare(
            `SELECT token_hash, created_at, expires_at FROM sessions
             WHERE user_id = ? AND expires_at > ?
             ORDER BY created_at DESC, token_hash ASC LIMIT 50`
        ),
        sessionDeleteExpired: db.prepare('DELETE FROM sessions WHERE expires_at <= ?'),

        weighInList: db.prepare(
            `SELECT date, kg, updated_at, deleted FROM weigh_ins
             WHERE user_id = ? ORDER BY date ASC`
        ),
        weighInChanged: db.prepare(
            `SELECT date, kg, updated_at, deleted, server_seq FROM weigh_ins
             WHERE user_id = ? AND server_seq > ?
             ORDER BY server_seq ASC LIMIT ?`
        ),
        weighInUpsert: db.prepare(
            `INSERT INTO weigh_ins (user_id, date, kg, updated_at, deleted, server_seq)
             VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(user_id, date) DO UPDATE SET
                kg = excluded.kg,
                updated_at = excluded.updated_at,
                deleted = excluded.deleted,
                server_seq = excluded.server_seq`
        ),
        weighInCount: db.prepare('SELECT COUNT(*) AS n FROM weigh_ins WHERE user_id = ?'),

        mealList: db.prepare(
            `SELECT id, date, title, payload, updated_at, deleted FROM meals
             WHERE user_id = ? ORDER BY date ASC, id ASC`
        ),
        mealChanged: db.prepare(
            `SELECT id, date, title, payload, updated_at, deleted, server_seq FROM meals
             WHERE user_id = ? AND server_seq > ?
             ORDER BY server_seq ASC LIMIT ?`
        ),
        mealUpsert: db.prepare(
            `INSERT INTO meals (user_id, id, date, title, payload, updated_at, deleted, server_seq)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(user_id, id) DO UPDATE SET
                date = excluded.date,
                title = excluded.title,
                payload = excluded.payload,
                updated_at = excluded.updated_at,
                deleted = excluded.deleted,
                server_seq = excluded.server_seq`
        ),
        mealCount: db.prepare('SELECT COUNT(*) AS n FROM meals WHERE user_id = ?'),

        stateInit: db.prepare('INSERT OR IGNORE INTO user_state (user_id, seq) VALUES (?, 0)'),
        stateNextSeq: db.prepare(
            'UPDATE user_state SET seq = seq + ? WHERE user_id = ? RETURNING seq'
        ),
        ping: db.prepare('SELECT 1 AS ok')
    };

    const cacheStmts = {};
    let lastCachePrune = Date.now();
    for (const [kind, { table, keyColumn }] of Object.entries(CACHE_TABLES)) {
        cacheStmts[kind] = {
            get: db.prepare(`SELECT payload, fetched_at FROM ${table} WHERE ${keyColumn} = ?`),
            set: db.prepare(
                `INSERT OR REPLACE INTO ${table} (${keyColumn}, payload, fetched_at) VALUES (?, ?, ?)`
            ),
            prune: db.prepare(`DELETE FROM ${table} WHERE fetched_at < ?`)
        };
    }

    // One-time prune at open; no timer, and the cutoffs are longer than the read TTLs.
    for (const [kind, entry] of Object.entries(cacheStmts)) {
        entry.prune.run(Date.now() - PRUNE_MS[kind]);
    }
    // Dead sessions of users who never return would otherwise accumulate forever.
    stmt.sessionDeleteExpired.run(Date.now());

    function cacheStatements(kind) {
        const entry = cacheStmts[kind];
        if (!entry) throw new Error(`Unknown cache kind: ${kind}. Use 'barcode' or 'search'.`);
        return entry;
    }

    const users = {
        create({ id, email, passwordHash, createdAt }) {
            stmt.userInsert.run(id, email, passwordHash, createdAt);
        },
        findByEmail(email) {
            return toUser(stmt.userByEmail.get(email));
        },
        findById(id) {
            return toUser(stmt.userById.get(id));
        },
        updatePassword(id, hash) {
            stmt.userUpdatePassword.run(hash, id);
        },
        delete(id) {
            stmt.userDelete.run(id);
        }
    };

    const sessions = {
        create({ tokenHash, userId, createdAt, expiresAt }) {
            stmt.sessionInsert.run(tokenHash, userId, createdAt, expiresAt);
        },
        find(tokenHash) {
            const row = stmt.sessionFind.get(tokenHash);
            if (!row) return undefined;
            return { userId: row.user_id, email: row.email, expiresAt: row.expires_at };
        },
        delete(tokenHash) {
            stmt.sessionDelete.run(tokenHash);
        },
        deleteForUser(userId) {
            stmt.sessionDeleteForUser.run(userId);
        },
        deleteOthers(userId, keepTokenHash) {
            return stmt.sessionDeleteOthers.run(userId, keepTokenHash).changes;
        },
        listForUser(userId, nowMs) {
            return stmt.sessionListForUser.all(userId, nowMs).map((row) => ({
                tokenHash: row.token_hash,
                createdAt: row.created_at,
                expiresAt: row.expires_at
            }));
        },
        deleteExpired(nowMs) {
            stmt.sessionDeleteExpired.run(nowMs);
        }
    };

    const weighIns = {
        list(userId) {
            return stmt.weighInList.all(userId).map(toWeighIn);
        },
        changedSince(userId, since, limit) {
            return stmt.weighInChanged.all(userId, since, limit).map(toChangedWeighIn);
        },
        upsert(userId, { date, kg, updatedAt, deleted, serverSeq }) {
            stmt.weighInUpsert.run(userId, date, kg, updatedAt, deleted ? 1 : 0, serverSeq);
        },
        count(userId) {
            return stmt.weighInCount.get(userId).n;
        }
    };

    const meals = {
        list(userId) {
            return stmt.mealList.all(userId).map(toMeal);
        },
        changedSince(userId, since, limit) {
            return stmt.mealChanged.all(userId, since, limit).map(toChangedMeal);
        },
        upsert(userId, { id, date, title, items, updatedAt, deleted, serverSeq }) {
            stmt.mealUpsert.run(
                userId,
                id,
                date,
                title,
                JSON.stringify(items),
                updatedAt,
                deleted ? 1 : 0,
                serverSeq
            );
        },
        count(userId) {
            return stmt.mealCount.get(userId).n;
        }
    };

    const state = {
        init(userId) {
            stmt.stateInit.run(userId);
        },
        nextSeq(userId, count) {
            if (count === 0) return 0;
            if (!Number.isInteger(count) || count < 0) {
                throw new Error('count must be a non-negative integer.');
            }
            const row = stmt.stateNextSeq.get(count, userId);
            if (!row) throw new Error(`No user_state row for user ${userId}.`);
            return row.seq;
        }
    };

    const cache = {
        get(kind, key, maxAgeMs) {
            const { get } = cacheStatements(kind);
            const row = get.get(key);
            if (!row) return null;
            if (Date.now() - row.fetched_at > maxAgeMs) return null;
            try {
                return JSON.parse(row.payload);
            } catch {
                return null;
            }
        },
        set(kind, key, value, fetchedAt = Date.now()) {
            const { set } = cacheStatements(kind);
            set.run(key, JSON.stringify(value), fetchedAt);
            // Opportunistic prune keeps provider caches bounded in long-running processes.
            if (fetchedAt - lastCachePrune > 60 * 60 * 1000) {
                lastCachePrune = fetchedAt;
                for (const [cacheKind, entry] of Object.entries(cacheStmts)) {
                    entry.prune.run(fetchedAt - PRUNE_MS[cacheKind]);
                }
            }
        }
    };

    function transaction(fn) {
        db.exec('BEGIN IMMEDIATE');
        try {
            const result = fn();
            db.exec('COMMIT');
            return result;
        } catch (error) {
            db.exec('ROLLBACK');
            throw error;
        }
    }

    function ping() {
        return stmt.ping.get().ok === 1;
    }

    function close() {
        db.close();
    }

    return { users, sessions, weighIns, meals, state, cache, transaction, ping, close };
}
