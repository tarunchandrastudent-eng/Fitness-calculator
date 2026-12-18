import { randomBytes, randomUUID, scrypt as scryptCallback } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.mjs';
import { openDatabase } from '../src/db/sqlite.mjs';
import { createAuth, hashPassword, verifyPassword } from '../src/services/auth.mjs';

const scrypt = promisify(scryptCallback);
const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const config = loadConfig({ DB_PATH: ':memory:' }, projectRoot);
const db = openDatabase(config.dbPath);
const auth = createAuth({ db, config });

const PASSWORD = 'longenough1';
const NEW_PASSWORD = 'longenough2';
let emailSeq = 0;
const nextEmail = (prefix) => `${prefix}${++emailSeq}@example.com`;

async function legacyHash(password, N = 16384, r = 8, p = 1) {
    const salt = randomBytes(16);
    const key = await scrypt(password, salt, 64, { N, r, p });
    return `scrypt$${N}$${r}$${p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

function seedUser(email, passwordHash) {
    const user = { id: randomUUID(), email, passwordHash, createdAt: Date.now() };
    db.users.create(user);
    db.state.init(user.id);
    return user;
}

async function rejectsWith(promise, status, message) {
    await assert.rejects(promise, (error) => {
        assert.equal(error.status, status);
        if (message) assert.equal(error.message, message);
        return true;
    });
}

after(() => {
    db.close();
});

test('register, duplicate register, login, me and logout', async () => {
    const email = nextEmail('basic');

    const registered = await auth.register({ email, password: PASSWORD });
    assert.equal(registered.user.email, email);
    assert.ok(registered.token);

    await rejectsWith(
        auth.register({ email, password: PASSWORD }),
        409,
        'An account with that email already exists.'
    );

    await rejectsWith(
        auth.login({ email, password: 'nottheright1' }),
        401,
        'Email or password is incorrect.'
    );
    await rejectsWith(
        auth.login({ email: nextEmail('missing'), password: PASSWORD }),
        401,
        'Email or password is incorrect.'
    );

    const session = await auth.login({ email, password: PASSWORD });
    assert.equal(session.user.email, email);
    assert.equal(auth.me(session.token).email, email);

    auth.logout(session.token);
    assert.equal(auth.me(session.token), null);
    assert.equal(auth.userIdFromToken(session.token), null);
});

test('new hashes use N=131072 and verify', async () => {
    const started = Date.now();
    const hash = await hashPassword(PASSWORD);
    const elapsed = Date.now() - started;
    console.log(`hashPassword took about ${Math.round(elapsed)} ms`);

    assert.ok(hash.startsWith('scrypt$131072$8$1$'), hash);
    assert.equal(await verifyPassword(PASSWORD, hash), true);
    assert.equal(await verifyPassword('nottheright1', hash), false);

    const malformed = ['', 'garbage', hash.split('$').slice(0, 5).join('$')];
    for (const stored of malformed) {
        assert.equal(await verifyPassword(PASSWORD, stored), false, `expected false for ${stored}`);
    }
});

test('old N=16384 hashes still verify and logins upgrade them in place', async () => {
    const password = 'legacy-password-1';
    const oldHash = await legacyHash(password, 16384);
    assert.ok(oldHash.startsWith('scrypt$16384$8$1$'));

    // Verification parses the stored parameters instead of requiring the current ones.
    assert.equal(await verifyPassword(password, oldHash), true);
    assert.equal(await verifyPassword('nottheright1', oldHash), false);

    const email = nextEmail('legacy');
    seedUser(email, oldHash);

    const session = await auth.login({ email, password });
    assert.equal(session.user.email, email);
    assert.equal(auth.me(session.token).email, email);

    const stored = db.users.findByEmail(email).passwordHash;
    assert.ok(stored.startsWith('scrypt$131072$8$1$'), stored);
    assert.equal(await verifyPassword(password, stored), true);

    const again = await auth.login({ email, password });
    assert.equal(auth.me(again.token).email, email);
});

test('malformed or out-of-bounds stored hashes return false without throwing', async () => {
    const salt = randomBytes(16).toString('base64');
    const key = (await scrypt(PASSWORD, randomBytes(16), 64, { N: 16384, r: 8, p: 1 })).toString('base64');
    const cases = [
        null,
        undefined,
        42,
        '',
        'scrypt$16384$8$1$notbase64$alsonotbase64',
        `scrypt$8192$8$1$${salt}$${key}`,
        `scrypt$262144$8$1$${salt}$${key}`,
        `scrypt$20000$8$1$${salt}$${key}`,
        `scrypt$16384$9$1$${salt}$${key}`,
        `scrypt$16384$8$2$${salt}$${key}`,
        `scrypt$16384$8$1$${salt}$${key}extra`,
        `bcrypt$16384$8$1$${salt}$${key}`,
        `scrypt$16384$8$1$${Buffer.alloc(8).toString('base64')}$${key}`
    ];
    for (const stored of cases) {
        assert.equal(await verifyPassword(PASSWORD, stored), false, `expected false for ${String(stored).slice(0, 24)}`);
    }
});

test('password change invalidates the old session and accepts the new password', async () => {
    const email = nextEmail('change');
    const registered = await auth.register({ email, password: PASSWORD });

    await rejectsWith(
        auth.changePassword(registered.token, { currentPassword: 'nottheright1', newPassword: NEW_PASSWORD }),
        401,
        'That password is incorrect.'
    );

    const changed = await auth.changePassword(registered.token, {
        currentPassword: PASSWORD,
        newPassword: NEW_PASSWORD
    });
    assert.ok(changed.token);
    assert.equal(auth.me(registered.token), null);
    assert.equal(auth.me(changed.token).email, email);

    await rejectsWith(auth.login({ email, password: PASSWORD }), 401, 'Email or password is incorrect.');
    const session = await auth.login({ email, password: NEW_PASSWORD });
    assert.equal(session.user.email, email);
});

test('deleteAccount rejects the wrong password and removes the user with the right one', async () => {
    const email = nextEmail('delete');
    const registered = await auth.register({ email, password: PASSWORD });

    await rejectsWith(
        auth.deleteAccount(registered.token, { password: 'nottheright1' }),
        401,
        'That password is incorrect.'
    );
    assert.equal(db.users.findByEmail(email).email, email);

    assert.equal(await auth.deleteAccount(registered.token, { password: PASSWORD }), true);
    assert.equal(db.users.findByEmail(email), undefined);
    assert.equal(auth.me(registered.token), null);
    await rejectsWith(auth.login({ email, password: PASSWORD }), 401, 'Email or password is incorrect.');
});
