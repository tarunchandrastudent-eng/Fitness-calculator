import { createServer, request as httpRequest } from 'node:http';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config.mjs';
import { openDatabase } from '../src/db/sqlite.mjs';
import { createApp } from '../src/app.mjs';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const PASSWORD = 'longenough1';
const NEW_PASSWORD = 'longenough2';

const fakeProviders = {
    hasFoodData: true,
    scanMeal: async () => ({ mealName: 'Test meal', note: '', confidence: 'low', items: [], sourceNote: 'test' }),
    searchFoods: async (q) => [{ id: 'katori-test', label: q, source: 'test', nutrients: {} }],
    lookupBarcode: async () => ({
        mealName: 'Test product',
        item: { name: 'Test', amountGrams: 100, rangeLowGrams: 100, rangeHighGrams: 100, confidence: 'medium', candidates: [] }
    })
};

const openApps = new Set();
let emailSeq = 0;
const nextEmail = (prefix) => `${prefix}${++emailSeq}@example.com`;

async function startApp(env = {}, now = undefined) {
    const config = loadConfig({
        DB_PATH: ':memory:',
        MAX_DAILY_SCANS: '100',
        GEMINI_API_KEY: 'test-key',
        FDC_API_KEY: 'test-key',
        ...env
    }, projectRoot);
    const db = openDatabase(config.dbPath);
    const handler = createApp({ config, db, providers: fakeProviders, now, log: { info() {}, error() {} } });
    const server = createServer(handler);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;

    let jar = '';

    async function request(path, { method = 'GET', body, headers = {}, cookie } = {}) {
        const finalHeaders = {};
        for (const [name, value] of Object.entries(headers)) {
            if (value !== undefined) finalHeaders[name] = value;
        }
        if (method !== 'GET' && method !== 'HEAD') {
            if (!Object.hasOwn(headers, 'origin')) finalHeaders.origin = 'http://127.0.0.1:4173';
            if (!Object.hasOwn(headers, 'content-type')) finalHeaders['content-type'] = 'application/json';
        }
        const sendCookie = cookie === undefined ? jar : cookie;
        if (sendCookie) finalHeaders.cookie = sendCookie;

        const response = await fetch(base + path, {
            method,
            headers: finalHeaders,
            body: body === undefined ? undefined : JSON.stringify(body)
        });

        const setCookies = response.headers.getSetCookie?.() ?? [];
        for (const raw of setCookies) {
            const pair = raw.split(';')[0];
            const equals = pair.indexOf('=');
            if (equals < 0) continue;
            if (pair.slice(0, equals).trim() !== 'fitcalc_session') continue;
            const value = pair.slice(equals + 1).trim();
            jar = value ? `fitcalc_session=${value}` : '';
        }

        const text = await response.text();
        let json = null;
        try {
            json = text ? JSON.parse(text) : null;
        } catch {
            json = null;
        }
        return { status: response.status, headers: response.headers, json, text };
    }

    const app = { config, db, server, base, request, jar: () => jar, closed: false };
    openApps.add(app);
    return app;
}

// Sends the path exactly as written, so traversal attempts are not normalised by fetch.
function rawRequest(app, path, method = 'GET') {
    const url = new URL(app.base);
    return new Promise((resolve, reject) => {
        const req = httpRequest({ hostname: url.hostname, port: url.port, path, method }, (res) => {
            const chunks = [];
            res.on('data', (chunk) => chunks.push(chunk));
            res.on('end', () => {
                const text = Buffer.concat(chunks).toString('utf8');
                let json = null;
                try {
                    json = text ? JSON.parse(text) : null;
                } catch {
                    json = null;
                }
                resolve({ status: res.statusCode, headers: res.headers, json, text });
            });
        });
        req.on('error', reject);
        req.end();
    });
}

async function closeApp(app) {
    if (app.closed) return;
    app.closed = true;
    openApps.delete(app);
    await new Promise((resolve) => {
        app.server.close(resolve);
        app.server.closeAllConnections();
    });
    app.db.close();
}

async function withApp(t, env = {}, now = undefined) {
    const app = await startApp(env, now);
    t.after(() => closeApp(app));
    return app;
}

async function register(app, email, password = PASSWORD) {
    return app.request('/api/auth/register', { method: 'POST', body: { email, password } });
}

after(async () => {
    for (const app of [...openApps]) await closeApp(app);
});

test('GET / serves HTML with hardening headers and a CSP without unsafe-eval', async (t) => {
    const app = await withApp(t);
    const res = await app.request('/');

    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /^text\/html/);
    assert.match(res.text, /<html/i);

    const csp = res.headers.get('content-security-policy');
    assert.ok(csp, 'expected a content-security-policy header');
    assert.ok(csp.includes("default-src 'self'"), `CSP missing default-src: ${csp}`);
    assert.ok(csp.includes("frame-ancestors 'none'"), `CSP missing frame-ancestors: ${csp}`);
    assert.ok(!csp.includes("'unsafe-eval'"), `CSP allows unsafe-eval: ${csp}`);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
});

test('GET /api/health and /api/ready report configuration and database state', async (t) => {
    const app = await withApp(t);

    const health = await app.request('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.ok, true);
    assert.equal(health.json.geminiConfigured, true);
    assert.equal(health.json.nutritionConfigured, true);
    assert.equal(health.json.fdcConfigured, true);
    assert.equal(health.json.model, app.config.geminiModel);

    const ready = await app.request('/api/ready');
    assert.equal(ready.status, 200);
    assert.equal(ready.json.database, true);
    assert.equal(ready.json.ok, true);
});

test('static serving rejects traversal and unknown files, and HEAD has no body', async (t) => {
    const app = await withApp(t);

    for (const path of ['/../.env', '/..%2f.env', '/secret.txt']) {
        const res = await rawRequest(app, path);
        assert.equal(res.status, 404, `${path} should be 404`);
        assert.match(String(res.headers['content-type']), /application\/json/, `${path} should be JSON`);
        assert.equal(res.json?.error, 'Not found.', `${path} should not leak content`);
        assert.ok(!res.text.includes('GEMINI_API_KEY'), `${path} leaked .env contents`);
        assert.ok(!res.text.includes('DB_PATH'), `${path} leaked .env contents`);
    }

    const head = await app.request('/', { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.text, '');
});

test('mutating requests require an allowed Origin and a JSON content type', async (t) => {
    const app = await withApp(t);

    const noOrigin = await app.request('/api/meal-scan', {
        method: 'POST',
        headers: { origin: undefined },
        body: { image: 'abc' }
    });
    assert.equal(noOrigin.status, 403);

    const evilOrigin = await app.request('/api/meal-scan', {
        method: 'POST',
        headers: { origin: 'http://evil.example' },
        body: { image: 'abc' }
    });
    assert.equal(evilOrigin.status, 403);

    const plainText = await app.request('/api/meal-scan', {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: { image: 'abc' }
    });
    assert.equal(plainText.status, 415);
});

test('meal scan returns the provider payload and rate limits the sixth request per minute', async (t) => {
    const app = await withApp(t);

    const first = await app.request('/api/meal-scan', { method: 'POST', body: { image: 'abc', notes: 'lunch' } });
    assert.equal(first.status, 200);
    assert.deepEqual(first.json, {
        mealName: 'Test meal',
        note: '',
        confidence: 'low',
        items: [],
        sourceNote: 'test'
    });

    for (let i = 0; i < 4; i += 1) {
        const res = await app.request('/api/meal-scan', { method: 'POST', body: { image: 'abc' } });
        assert.equal(res.status, 200, `scan ${i + 2} should be allowed`);
    }

    const sixth = await app.request('/api/meal-scan', { method: 'POST', body: { image: 'abc' } });
    assert.equal(sixth.status, 429);
    assert.ok(Number(sixth.headers.get('retry-after')) > 0, 'expected a retry-after header');
});

test('daily scan cap rejects the second scan when MAX_DAILY_SCANS is 1', async (t) => {
    const app = await withApp(t, { MAX_DAILY_SCANS: '1' });

    const first = await app.request('/api/meal-scan', { method: 'POST', body: { image: 'abc' } });
    assert.equal(first.status, 200);

    const second = await app.request('/api/meal-scan', { method: 'POST', body: { image: 'abc' } });
    assert.equal(second.status, 429);
    assert.ok(Number(second.headers.get('retry-after')) > 0);
});

test('food search validates the query and barcode lookup returns the provider payload', async (t) => {
    const app = await withApp(t);

    const tooShort = await app.request('/api/food-search?q=a');
    assert.equal(tooShort.status, 400);

    const search = await app.request('/api/food-search?q=dosa');
    assert.equal(search.status, 200);
    assert.deepEqual(search.json.candidates, [
        { id: 'katori-test', label: 'dosa', source: 'test', nutrients: {} }
    ]);

    const lookup = await app.request('/api/product-lookup', { method: 'POST', body: { barcode: 'abc' } });
    assert.equal(lookup.status, 200);
    assert.deepEqual(lookup.json, {
        mealName: 'Test product',
        item: { name: 'Test', amountGrams: 100, rangeLowGrams: 100, rangeHighGrams: 100, confidence: 'medium', candidates: [] }
    });
});

test('auth register, session, duplicate, login and logout flow', async (t) => {
    const app = await withApp(t);
    const email = nextEmail('auth');

    const registered = await register(app, email);
    assert.equal(registered.status, 201);
    assert.equal(registered.json.user.email, email);

    const setCookie = registered.headers.getSetCookie().join('; ');
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);

    const me = await app.request('/api/auth/me');
    assert.equal(me.status, 200);
    assert.equal(me.json.user.email, email);

    const duplicate = await register(app, email);
    assert.equal(duplicate.status, 409);

    const wrongPassword = await app.request('/api/auth/login', {
        method: 'POST',
        body: { email, password: 'nottheright1' }
    });
    assert.equal(wrongPassword.status, 401);
    assert.equal(wrongPassword.json.error, 'Email or password is incorrect.');

    const login = await app.request('/api/auth/login', { method: 'POST', body: { email, password: PASSWORD } });
    assert.equal(login.status, 200);
    assert.equal(login.json.user.email, email);

    const logout = await app.request('/api/auth/logout', { method: 'POST' });
    assert.equal(logout.status, 200);

    const afterLogout = await app.request('/api/auth/me');
    assert.equal(afterLogout.status, 200);
    assert.equal(afterLogout.json.user, null);
});

test('password change rejects a wrong current password, rotates the session, and accepts the new password', async (t) => {
    const app = await withApp(t);
    const email = nextEmail('password');

    const registered = await register(app, email);
    assert.equal(registered.status, 201);
    const oldCookie = app.jar();
    assert.ok(oldCookie, 'expected a session cookie after register');

    const wrong = await app.request('/api/auth/password', {
        method: 'POST',
        body: { currentPassword: 'nottheright1', newPassword: NEW_PASSWORD }
    });
    assert.equal(wrong.status, 401);

    const changed = await app.request('/api/auth/password', {
        method: 'POST',
        body: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD }
    });
    assert.equal(changed.status, 200);
    const newCookie = app.jar();
    assert.ok(newCookie, 'expected a fresh session cookie after the change');
    assert.notEqual(newCookie, oldCookie);

    const stale = await app.request('/api/auth/me', { cookie: oldCookie });
    assert.equal(stale.json.user, null);

    const login = await app.request('/api/auth/login', { method: 'POST', body: { email, password: NEW_PASSWORD } });
    assert.equal(login.status, 200);
});

test('sync pushes and pulls rows, keeps the newer copy, accepts tombstones, and isolates users', async (t) => {
    const app = await withApp(t);
    const emailA = nextEmail('sync-a');
    assert.equal((await register(app, emailA)).status, 201);

    const first = await app.request('/api/sync', {
        method: 'POST',
        body: {
            since: 0,
            changes: {
                weighIns: [{ date: '2026-12-01', kg: 70, updatedAt: 1000, deleted: false }],
                meals: [{
                    id: 'meal-1',
                    date: '2026-12-01',
                    title: 'Lunch',
                    items: [{ name: 'Dal' }],
                    updatedAt: 1000,
                    deleted: false
                }]
            }
        }
    });
    assert.equal(first.status, 200);
    assert.ok(first.json.cursor > 0, 'expected a positive cursor');
    assert.deepEqual(first.json.changes.weighIns, [
        { date: '2026-12-01', kg: 70, updatedAt: 1000, deleted: false }
    ]);
    assert.deepEqual(first.json.changes.meals, [
        { id: 'meal-1', date: '2026-12-01', title: 'Lunch', items: [{ name: 'Dal' }], updatedAt: 1000, deleted: false }
    ]);

    const cursor = first.json.cursor;

    const idle = await app.request('/api/sync', { method: 'POST', body: { since: cursor, changes: {} } });
    assert.equal(idle.status, 200);
    assert.deepEqual(idle.json.changes, { weighIns: [], meals: [] });

    const older = await app.request('/api/sync', {
        method: 'POST',
        body: {
            since: cursor,
            changes: { weighIns: [{ date: '2026-12-01', kg: 99, updatedAt: 900, deleted: false }] }
        }
    });
    assert.equal(older.status, 200);
    assert.deepEqual(older.json.changes.weighIns, []);

    const pull = await app.request('/api/sync', { method: 'POST', body: { since: 0, changes: {} } });
    assert.equal(pull.status, 200);
    assert.deepEqual(pull.json.changes.weighIns, [
        { date: '2026-12-01', kg: 70, updatedAt: 1000, deleted: false }
    ]);

    const tombstone = await app.request('/api/sync', {
        method: 'POST',
        body: {
            since: cursor,
            changes: { weighIns: [{ date: '2026-12-01', kg: 70, updatedAt: 2000, deleted: true }] }
        }
    });
    assert.equal(tombstone.status, 200);
    assert.deepEqual(tombstone.json.changes.weighIns, [
        { date: '2026-12-01', kg: 70, updatedAt: 2000, deleted: true }
    ]);
    assert.ok(tombstone.json.cursor > cursor);

    const emailB = nextEmail('sync-b');
    assert.equal((await register(app, emailB)).status, 201);
    const otherUser = await app.request('/api/sync', { method: 'POST', body: { since: 0, changes: {} } });
    assert.equal(otherUser.status, 200);
    assert.deepEqual(otherUser.json.changes, { weighIns: [], meals: [] });
});

test('deletes can be sent with just the key, and keep the stored copy', async (t) => {
    const app = await withApp(t);
    assert.equal((await register(app, nextEmail('sync-tombstone'))).status, 201);

    const seed = await app.request('/api/sync', {
        method: 'POST',
        body: {
            since: 0,
            changes: {
                weighIns: [{ date: '2026-12-02', kg: 68.4, updatedAt: 1000, deleted: false }],
                meals: [{ id: 'meal-9', date: '2026-12-02', title: 'Dinner', items: [{ name: 'Rice' }], updatedAt: 1000, deleted: false }]
            }
        }
    });
    assert.equal(seed.status, 200);
    const cursor = seed.json.cursor;

    // The browser sends deletes without the record body.
    const deleted = await app.request('/api/sync', {
        method: 'POST',
        body: {
            since: cursor,
            changes: {
                weighIns: [{ date: '2026-12-02', updatedAt: 2000, deleted: true }],
                meals: [{ id: 'meal-9', updatedAt: 2000, deleted: true }]
            }
        }
    });
    assert.equal(deleted.status, 200);
    assert.deepEqual(deleted.json.changes.weighIns, [
        { date: '2026-12-02', kg: 68.4, updatedAt: 2000, deleted: true }
    ]);
    assert.deepEqual(deleted.json.changes.meals, [
        { id: 'meal-9', date: '2026-12-02', title: 'Dinner', items: [{ name: 'Rice' }], updatedAt: 2000, deleted: true }
    ]);

    // A delete for a row the server never stored is accepted and echoed back once.
    const unknown = await app.request('/api/sync', {
        method: 'POST',
        body: { since: deleted.json.cursor, changes: { weighIns: [{ date: '2026-11-01', updatedAt: 3000, deleted: true }] } }
    });
    assert.equal(unknown.status, 200);
    assert.equal(unknown.json.changes.weighIns.length, 1);
    assert.equal(unknown.json.changes.weighIns[0].deleted, true);

    // A live row still needs a valid weight.
    const bad = await app.request('/api/sync', {
        method: 'POST',
        body: { since: 0, changes: { weighIns: [{ date: '2026-12-03', updatedAt: 4000, deleted: false }] } }
    });
    assert.equal(bad.status, 400);
});

test('sync validation rejects negative cursors, bad rows, oversized batches and oversized meals', async (t) => {
    const app = await withApp(t);
    assert.equal((await register(app, nextEmail('sync-invalid'))).status, 201);

    const cases = [
        { name: 'negative since', body: { since: -1, changes: {} } },
        {
            name: 'kg zero',
            body: { since: 0, changes: { weighIns: [{ date: '2026-12-01', kg: 0, updatedAt: 1000, deleted: false }] } }
        },
        {
            name: 'bad date',
            body: { since: 0, changes: { weighIns: [{ date: '2026/12/01', kg: 70, updatedAt: 1000, deleted: false }] } }
        },
        {
            name: 'too many weigh-ins',
            body: {
                since: 0,
                changes: {
                    weighIns: Array.from({ length: 501 }, () => ({
                        date: '2026-12-01', kg: 70, updatedAt: 1000, deleted: false
                    }))
                }
            }
        },
        {
            name: 'oversized meal items',
            body: {
                since: 0,
                changes: {
                    meals: [{
                        id: 'meal-big',
                        date: '2026-12-01',
                        title: 'Big meal',
                        items: Array.from({ length: 20 }, () => ({ name: 'x'.repeat(2000) })),
                        updatedAt: 1000,
                        deleted: false
                    }]
                }
            }
        }
    ];

    for (const { name, body } of cases) {
        const res = await app.request('/api/sync', { method: 'POST', body });
        assert.equal(res.status, 400, `${name} should be rejected`);
        assert.equal(typeof res.json.error, 'string', `${name} should return a JSON error`);
    }
});

test('account export includes the account and synced rows and requires a session', async (t) => {
    const app = await withApp(t);
    const email = nextEmail('export');
    assert.equal((await register(app, email)).status, 201);
    assert.equal((await app.request('/api/sync', {
        method: 'POST',
        body: {
            since: 0,
            changes: {
                weighIns: [{ date: '2026-12-02', kg: 71, updatedAt: 1100, deleted: false }],
                meals: [{ id: 'meal-2', date: '2026-12-02', title: 'Dinner', items: [{ name: 'Rice' }], updatedAt: 1100, deleted: false }]
            }
        }
    })).status, 200);

    const exported = await app.request('/api/account/export');
    assert.equal(exported.status, 200);
    assert.equal(exported.json.account.email, email);
    assert.equal(exported.json.weighIns.length, 1);
    assert.equal(exported.json.weighIns[0].kg, 71);
    assert.equal(exported.json.meals.length, 1);
    assert.equal(exported.json.meals[0].id, 'meal-2');

    const anonymous = await app.request('/api/account/export', { cookie: '' });
    assert.equal(anonymous.status, 401);
});

test('account deletion clears the session, blocks the old password and rejects the old cookie', async (t) => {
    const app = await withApp(t);
    const email = nextEmail('delete');
    assert.equal((await register(app, email)).status, 201);
    const oldCookie = app.jar();

    const deleted = await app.request('/api/auth/account/delete', {
        method: 'POST',
        body: { password: PASSWORD }
    });
    assert.equal(deleted.status, 200);
    assert.match(deleted.headers.get('set-cookie'), /Max-Age=0/);

    const me = await app.request('/api/auth/me');
    assert.equal(me.json.user, null);

    const login = await app.request('/api/auth/login', { method: 'POST', body: { email, password: PASSWORD } });
    assert.equal(login.status, 401);

    const exported = await app.request('/api/account/export', { cookie: oldCookie });
    assert.equal(exported.status, 401);
});

test('sync requires a session', async (t) => {
    const app = await withApp(t);
    const res = await app.request('/api/sync', { method: 'POST', body: { since: 0, changes: {} } });
    assert.equal(res.status, 401);
    assert.equal(typeof res.json.error, 'string');
});

test('X-Forwarded-For is ignored for rate limiting when TRUST_PROXY is false', async (t) => {
    const app = await withApp(t);

    for (let i = 0; i < 5; i += 1) {
        const res = await app.request('/api/meal-scan', {
            method: 'POST',
            headers: { 'x-forwarded-for': `10.0.0.${i + 1}` },
            body: { image: 'abc' }
        });
        assert.equal(res.status, 200, `scan ${i + 1} should be allowed`);
    }

    const sixth = await app.request('/api/meal-scan', {
        method: 'POST',
        headers: { 'x-forwarded-for': '10.0.0.99' },
        body: { image: 'abc' }
    });
    assert.equal(sixth.status, 429);
});

test('unknown API routes return 404 JSON and unsupported methods return 405 JSON', async (t) => {
    const app = await withApp(t);

    const unknown = await app.request('/api/unknown');
    assert.equal(unknown.status, 404);
    assert.equal(unknown.json.error, 'Not found.');

    const put = await app.request('/', { method: 'PUT', body: {} });
    assert.equal(put.status, 405);
    assert.equal(typeof put.json.error, 'string');
});

test('GET / sends strict security headers and a fresh request id per response', async (t) => {
    const app = await withApp(t);

    const first = await app.request('/');
    assert.equal(first.status, 200);

    const csp = first.headers.get('content-security-policy') || '';
    for (const directive of ["script-src 'self'", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'none'"]) {
        assert.ok(csp.includes(directive), `CSP missing ${directive}: ${csp}`);
    }
    assert.ok(!csp.includes("'unsafe-eval'"), `CSP allows unsafe-eval: ${csp}`);
    assert.ok(!csp.includes("'unsafe-inline'"), `CSP allows unsafe-inline: ${csp}`);

    assert.equal(first.headers.get('x-frame-options'), 'DENY');
    assert.equal(first.headers.get('cross-origin-resource-policy'), 'same-origin');

    const firstId = first.headers.get('x-request-id');
    assert.ok(firstId, 'expected a non-empty x-request-id');

    const second = await app.request('/');
    const secondId = second.headers.get('x-request-id');
    assert.ok(secondId, 'expected a non-empty x-request-id');
    assert.notEqual(secondId, firstId, 'request ids must not repeat between requests');
});

test('session cookie is HttpOnly, SameSite=Lax, Path=/ and only Secure behind TLS', async (t) => {
    const app = await withApp(t);
    const plain = await register(app, nextEmail('cookie-plain'));
    assert.equal(plain.status, 201);

    const plainCookie = plain.headers.get('set-cookie') || '';
    assert.match(plainCookie, /HttpOnly/);
    assert.match(plainCookie, /SameSite=Lax/);
    assert.match(plainCookie, /Path=\//);
    assert.ok(!/;\s*Secure/i.test(plainCookie), `cookie must not be Secure without TLS: ${plainCookie}`);

    const secureApp = await withApp(t, { TLS_TERMINATED: 'true' });
    const secure = await register(secureApp, nextEmail('cookie-secure'));
    assert.equal(secure.status, 201);
    assert.match(secure.headers.get('set-cookie') || '', /;\s*Secure/i);
});

test('static assets send an ETag and honour If-None-Match with an empty 304', async (t) => {
    const app = await withApp(t);

    const first = await app.request('/');
    assert.equal(first.status, 200);
    const etag = first.headers.get('etag');
    assert.ok(etag, 'expected an etag on /');

    const revalidated = await app.request('/', { headers: { 'if-none-match': etag } });
    assert.equal(revalidated.status, 304);
    assert.equal(revalidated.text, '');

    const css = await app.request('/style.css');
    assert.equal(css.status, 200);
    assert.ok(css.headers.get('etag'), 'expected an etag on /style.css');
});

test('sessions expire once the injected clock passes SESSION_DAYS', async (t) => {
    let clock = 1_700_000_000_000;
    const app = await withApp(t, {}, () => clock);
    const email = nextEmail('expiry');
    assert.equal((await register(app, email)).status, 201);
    const cookie = app.jar();
    assert.ok(cookie, 'expected a session cookie after register');

    const before = await app.request('/api/auth/me', { cookie });
    assert.equal(before.status, 200);
    assert.equal(before.json.user.email, email);

    clock += (app.config.sessionDays + 1) * 86_400_000;

    const after = await app.request('/api/auth/me', { cookie });
    assert.equal(after.status, 200);
    assert.equal(after.json.user, null);

    // The expired row is dropped, so a repeat call stays signed out (no resurrection).
    const again = await app.request('/api/auth/me', { cookie });
    assert.equal(again.status, 200);
    assert.equal(again.json.user, null);
});

test('login is throttled per email and then rejects even the correct password', async (t) => {
    const app = await withApp(t);
    const email = nextEmail('throttle');
    assert.equal((await register(app, email)).status, 201);

    for (let i = 0; i < 5; i += 1) {
        const wrong = await app.request('/api/auth/login', {
            method: 'POST',
            cookie: '',
            body: { email, password: 'nottheright1' }
        });
        assert.equal(wrong.status, 401, `attempt ${i + 1} should be 401`);
    }

    const blocked = await app.request('/api/auth/login', {
        method: 'POST',
        cookie: '',
        body: { email, password: PASSWORD }
    });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0, 'expected a retry-after header');
    assert.equal(blocked.json.code, 'RATE_LIMITED');
});

test('one user cannot read or destroy another user\'s rows', async (t) => {
    const app = await withApp(t);

    const emailA = nextEmail('iso-a');
    assert.equal((await register(app, emailA)).status, 201);
    const cookieA = app.jar();
    assert.ok(cookieA, 'expected A\'s session cookie');

    const synced = await app.request('/api/sync', {
        method: 'POST',
        cookie: cookieA,
        body: { since: 0, changes: { weighIns: [{ date: '2026-12-05', kg: 72, updatedAt: 1000, deleted: false }] } }
    });
    assert.equal(synced.status, 200);

    const emailB = nextEmail('iso-b');
    assert.equal((await register(app, emailB)).status, 201);
    const cookieB = app.jar();
    assert.ok(cookieB, 'expected B\'s session cookie');

    const exportB = await app.request('/api/account/export', { cookie: cookieB });
    assert.equal(exportB.status, 200);
    assert.equal(exportB.json.account.email, emailB);
    assert.deepEqual(exportB.json.weighIns, []);
    assert.deepEqual(exportB.json.meals, []);

    // B's wrong password neither deletes B nor touches A.
    const wrongDelete = await app.request('/api/auth/account/delete', {
        method: 'POST',
        cookie: cookieB,
        body: { password: 'nottheright1' }
    });
    assert.equal(wrongDelete.status, 401);

    const exportA = await app.request('/api/account/export', { cookie: cookieA });
    assert.equal(exportA.status, 200);
    assert.equal(exportA.json.account.email, emailA);
    assert.equal(exportA.json.weighIns.length, 1);
    assert.equal(exportA.json.weighIns[0].kg, 72);

    // Unauthenticated /api/sync is covered by the existing "sync requires a session" test,
    // and unauthenticated /api/account/export by the existing export test; no duplicates here.
});

test('oversized sync and meal-scan bodies are rejected with 413 JSON', async (t) => {
    const app = await withApp(t);
    assert.equal((await register(app, nextEmail('limits'))).status, 201);

    const bigSync = await app.request('/api/sync', {
        method: 'POST',
        body: { since: 0, changes: {}, padding: 'x'.repeat(270 * 1024) }
    });
    assert.equal(bigSync.status, 413);
    assert.equal(typeof bigSync.json?.error, 'string');

    const bigScan = await app.request('/api/meal-scan', {
        method: 'POST',
        body: { image: 'x'.repeat(3 * 1024 * 1024 + 1024) }
    });
    assert.equal(bigScan.status, 413);
    assert.equal(typeof bigScan.json?.error, 'string');
});

test('input validation rejects short passwords, bad emails, long queries and malformed sync bodies', async (t) => {
    const app = await withApp(t);

    const shortPassword = await register(app, nextEmail('short'), '123456789');
    assert.equal(shortPassword.status, 400);
    assert.equal(typeof shortPassword.json.error, 'string');

    const badEmail = await register(app, 'not-an-email');
    assert.equal(badEmail.status, 400);

    const longQuery = await app.request(`/api/food-search?q=${'a'.repeat(61)}`);
    assert.equal(longQuery.status, 400);

    assert.equal((await register(app, nextEmail('validation-sync'))).status, 201);
    const emptyChanges = await app.request('/api/sync', {
        method: 'POST',
        body: { since: 0, changes: [] }
    });
    assert.equal(emptyChanges.status, 400);

    // readJson rejects any non-object body, so neither an array nor null reaches a handler.
    const lookup = await app.request('/api/product-lookup', { method: 'POST', body: [] });
    assert.ok(lookup.status >= 400 && lookup.status < 500, `expected a 4xx, got ${lookup.status}`);
    assert.ok(lookup.json && typeof lookup.json === 'object', 'expected a JSON error body');

    const nullBody = await app.request('/api/product-lookup', { method: 'POST', body: null });
    assert.equal(nullBody.status, 400);
});

test('cross-origin GET is served without any CORS grant', async (t) => {
    const app = await withApp(t);

    const res = await app.request('/api/health', { headers: { origin: 'http://evil.example' } });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    assert.equal(res.headers.get('access-control-allow-credentials'), null);
});
