import { httpError } from '../errors.mjs';

const MAX_ROWS = 500;
// Bounded so one account cannot turn every sync into a multi-megabyte JSON.parse.
const MAX_MEAL_BYTES = 8 * 1024;
const MAX_ACCOUNT_MEAL_BYTES = 8 * 1024 * 1024;
const MAX_WEIGH_INS = 5000;
const MAX_MEALS = 2000;
const MAX_MEAL_ITEMS = 50;
const TITLE_MAX = 120;
const FUTURE_SKEW_MS = 5 * 60 * 1000;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

function badRequest(message) {
    return httpError(400, message);
}

function isPlainObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readSince(value) {
    if (value === undefined || value === null) return 0;
    if (!Number.isInteger(value) || value < 0) throw badRequest('since must be a whole number of zero or more.');
    return value;
}

function readRows(changes, key, label) {
    const rows = changes[key];
    if (rows === undefined || rows === null) return [];
    if (!Array.isArray(rows)) throw badRequest(`${label} must be an array.`);
    if (rows.length > MAX_ROWS) throw badRequest(`Sync at most ${MAX_ROWS} ${label} per request.`);
    return rows;
}

function readUpdatedAt(row, at, serverTime) {
    if (!Number.isInteger(row.updatedAt) || row.updatedAt <= 0) {
        throw badRequest(`${at}.updatedAt must be a positive whole number.`);
    }
    const ceiling = serverTime + FUTURE_SKEW_MS;
    return row.updatedAt > ceiling ? ceiling : row.updatedAt;
}

function readDeleted(row, at) {
    if (typeof row.deleted !== 'boolean') throw badRequest(`${at}.deleted must be true or false.`);
    return row.deleted;
}

function readWeighIn(row, index, serverTime) {
    const at = `weighIns[${index}]`;
    if (!isPlainObject(row)) throw badRequest(`${at} must be an object.`);
    if (typeof row.date !== 'string' || !DATE_PATTERN.test(row.date)) throw badRequest(`${at}.date must look like YYYY-MM-DD.`);
    const deleted = readDeleted(row, at);
    // A delete only needs the key; the stored copy keeps its weight.
    if (row.kg === undefined && deleted) return { date: row.date, kg: null, updatedAt: readUpdatedAt(row, at, serverTime), deleted };
    if (typeof row.kg !== 'number' || !Number.isFinite(row.kg) || row.kg < 20 || row.kg > 500) {
        throw badRequest(`${at}.kg must be a number between 20 and 500.`);
    }
    return { date: row.date, kg: row.kg, updatedAt: readUpdatedAt(row, at, serverTime), deleted };
}

function readMeal(row, index, serverTime) {
    const at = `meals[${index}]`;
    if (!isPlainObject(row)) throw badRequest(`${at} must be an object.`);
    if (typeof row.id !== 'string' || !ID_PATTERN.test(row.id)) throw badRequest(`${at}.id must be 1-80 letters, numbers, dashes or underscores.`);
    const deleted = readDeleted(row, at);
    const updatedAt = readUpdatedAt(row, at, serverTime);
    // A delete only needs the key; the stored copy keeps its date, title and items.
    if (deleted && row.date === undefined && row.title === undefined && row.items === undefined) {
        return { id: row.id, date: null, title: null, items: null, updatedAt, deleted };
    }
    if (typeof row.date !== 'string' || !DATE_PATTERN.test(row.date)) throw badRequest(`${at}.date must look like YYYY-MM-DD.`);
    const title = typeof row.title === 'string' ? row.title.trim() : '';
    if (!title || title.length > TITLE_MAX) throw badRequest(`${at}.title must be 1-${TITLE_MAX} characters.`);
    if (!Array.isArray(row.items)) throw badRequest(`${at}.items must be an array.`);
    if (row.items.length > MAX_MEAL_ITEMS) throw badRequest(`${at}.items must hold at most ${MAX_MEAL_ITEMS} entries.`);
    if (Buffer.byteLength(JSON.stringify(row.items)) > MAX_MEAL_BYTES) throw badRequest('That meal is too large to sync.');
    return { id: row.id, date: row.date, title, items: row.items, updatedAt, deleted };
}

function weighInView(row) {
    return { date: row.date, kg: row.kg, updatedAt: row.updatedAt, deleted: row.deleted };
}

function mealView(row) {
    return { id: row.id, date: row.date, title: row.title, items: row.items, updatedAt: row.updatedAt, deleted: row.deleted };
}

// Keeps only rows newer than the stored copy; a tie leaves the server copy alone.
function acceptNewer(incoming, existing, key) {
    const kept = new Map();
    let fresh = 0;
    for (const row of incoming) {
        const current = kept.get(row[key]) ?? existing.get(row[key]);
        if (current && row.updatedAt <= current.updatedAt) continue;
        if (!current) fresh += 1;
        kept.set(row[key], row);
    }
    return { rows: [...kept.values()], fresh };
}

export function createSync({ db, now = Date.now }) {
    function sync(userId, body) {
        if (!isPlainObject(body)) throw badRequest('Send a sync body with since and changes.');
        const serverTime = now();
        const since = readSince(body.since);
        const changes = body.changes ?? {};
        if (!isPlainObject(changes)) throw badRequest('changes must be an object.');
        const weighIns = readRows(changes, 'weighIns', 'weigh-ins').map((row, index) => readWeighIn(row, index, serverTime));
        const meals = readRows(changes, 'meals', 'meals').map((row, index) => readMeal(row, index, serverTime));

        let cursor = since;
        let hasMore = false;
        const pulled = { weighIns: [], meals: [] };

        db.transaction(() => {
            const storedWeighIns = new Map(db.weighIns.list(userId).map((row) => [row.date, row]));
            const storedMeals = new Map(db.meals.list(userId).map((row) => [row.id, row]));
            const acceptedWeighIns = acceptNewer(weighIns, storedWeighIns, 'date');
            const acceptedMeals = acceptNewer(meals, storedMeals, 'id');
            const today = new Date(serverTime).toISOString().slice(0, 10);
            // Payload-free deletes keep the stored copy; a delete for a row the server never had gets a placeholder.
            const weighInsToWrite = acceptedWeighIns.rows.map((row) => (
                row.kg === null ? { ...row, kg: storedWeighIns.get(row.date)?.kg ?? 0 } : row
            ));
            const mealsToWrite = acceptedMeals.rows.map((row) => {
                if (row.items !== null) return row;
                const current = storedMeals.get(row.id);
                return { ...row, date: current?.date ?? today, title: current?.title ?? 'Deleted meal', items: current?.items ?? [] };
            });

            if (db.weighIns.count(userId) + acceptedWeighIns.fresh > MAX_WEIGH_INS || db.meals.count(userId) + acceptedMeals.fresh > MAX_MEALS) {
                throw httpError(409, 'This account has reached its sync limit. Delete old entries and try again.', 'LIMIT_REACHED');
            }
            // Bound the stored meal payload per account as well as the row count.
            let mealBytes = 0;
            for (const row of storedMeals.values()) mealBytes += Buffer.byteLength(JSON.stringify(row.items || []));
            for (const row of acceptedMeals.rows) {
                if (row.items === null) continue;
                const previous = storedMeals.get(row.id);
                if (previous) mealBytes -= Buffer.byteLength(JSON.stringify(previous.items || []));
                mealBytes += Buffer.byteLength(JSON.stringify(row.items));
            }
            if (mealBytes > MAX_ACCOUNT_MEAL_BYTES) {
                throw httpError(409, 'This account has reached its sync size limit. Delete old meals and try again.', 'LIMIT_REACHED');
            }

            const total = weighInsToWrite.length + mealsToWrite.length;
            if (total > 0) {
                const last = db.state.nextSeq(userId, total);
                let seq = last - total + 1;
                for (const row of weighInsToWrite) db.weighIns.upsert(userId, { ...row, serverSeq: seq++ });
                for (const row of mealsToWrite) db.meals.upsert(userId, { ...row, serverSeq: seq++ });
            }

            const pulledWeighIns = db.weighIns.changedSince(userId, since, MAX_ROWS);
            const pulledMeals = db.meals.changedSince(userId, since, MAX_ROWS);
            const merged = [
                ...pulledWeighIns.map((row) => ({ kind: 'weighIns', row })),
                ...pulledMeals.map((row) => ({ kind: 'meals', row }))
            ].sort((left, right) => left.row.serverSeq - right.row.serverSeq);

            // One shared sequence across both tables, so page the merged list by sequence.
            const page = merged.slice(0, MAX_ROWS);
            for (const { kind, row } of page) pulled[kind].push(kind === 'weighIns' ? weighInView(row) : mealView(row));
            if (page.length > 0) cursor = page[page.length - 1].row.serverSeq;
            hasMore = merged.length > MAX_ROWS || pulledWeighIns.length === MAX_ROWS || pulledMeals.length === MAX_ROWS;
        });

        return { cursor, hasMore, serverTime, changes: pulled };
    }

    return { sync };
}
