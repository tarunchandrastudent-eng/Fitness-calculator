import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { httpError } from '../errors.mjs';

const scrypt = promisify(scryptCallback);

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMAIL_MAX = 254;
const PASSWORD_MIN = 10;
const PASSWORD_MAX = 200;
const SALT_BYTES = 16;
const KEY_BYTES = 64;
const SCRYPT_N = 131072;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const MIN_SCRYPT_N = 16384;
const MAX_SCRYPT_N = 131072;
const MS_PER_DAY = 86400000;
const DUMMY_PASSWORD = 'fitcalc-dummy-password-for-timing';

export function validateEmail(email) {
    const value = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!value || value.length > EMAIL_MAX || !EMAIL_PATTERN.test(value)) {
        throw httpError(400, 'Enter a valid email address.');
    }
    return value;
}

export function validatePassword(password) {
    if (typeof password !== 'string' || password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
        throw httpError(400, 'Use at least 10 characters for your password.');
    }
    return password;
}

// OpenSSL's default 32 MiB maxmem cap rejects high N, so size the limit from N.
function scryptOptions(N) {
    return { N, r: SCRYPT_R, p: SCRYPT_P, maxmem: 128 * SCRYPT_R * (N + SCRYPT_P + 2) + 1024 };
}

// Returns null for anything a request could not have produced, so hashing never follows attacker-chosen parameters.
function parseStoredHash(stored) {
    if (typeof stored !== 'string') return null;
    const parts = stored.split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return null;
    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);
    if (!Number.isInteger(N) || N < MIN_SCRYPT_N || N > MAX_SCRYPT_N || (N & (N - 1)) !== 0) return null;
    if (r !== SCRYPT_R || p !== SCRYPT_P) return null;
    const salt = Buffer.from(parts[4], 'base64');
    const key = Buffer.from(parts[5], 'base64');
    if (salt.length !== SALT_BYTES || key.length !== KEY_BYTES) return null;
    return { N, salt, key };
}

export async function hashPassword(password) {
    const salt = randomBytes(SALT_BYTES);
    const key = await scrypt(password, salt, KEY_BYTES, scryptOptions(SCRYPT_N));
    return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password, stored) {
    if (typeof password !== 'string') return false;
    const parsed = parseStoredHash(stored);
    if (!parsed) return false;
    let key;
    try {
        key = await scrypt(password, parsed.salt, KEY_BYTES, scryptOptions(parsed.N));
    } catch {
        return false;
    }
    return timingSafeEqual(key, parsed.key);
}

// Verification accepts older work factors, so only N has to match the current cost.
function usesOldParameters(stored) {
    const parsed = parseStoredHash(stored);
    return parsed !== null && parsed.N !== SCRYPT_N;
}

function tokenHashOf(token) {
    if (typeof token !== 'string' || !token) return null;
    return createHash('sha256').update(token).digest('hex');
}

function isUniqueViolation(error) {
    return /unique/i.test(String(error?.message)) || /unique/i.test(String(error?.code));
}

export function createAuth({ db, config, now = Date.now }) {
    const sessionMs = config.sessionDays * MS_PER_DAY;
    let dummyHash = null;

    function newSession(userId) {
        const token = randomBytes(32).toString('base64url');
        const createdAt = now();
        // Sign-in is rare, so clear dead sessions here instead of running a timer.
        db.sessions.deleteExpired(createdAt);
        db.sessions.create({ tokenHash: tokenHashOf(token), userId, createdAt, expiresAt: createdAt + sessionMs });
        return token;
    }

    // Returns the live session, dropping it when it has expired.
    function liveSession(token) {
        const tokenHash = tokenHashOf(token);
        if (!tokenHash) return null;
        const session = db.sessions.find(tokenHash);
        if (!session) return null;
        if (session.expiresAt <= now()) {
            db.sessions.delete(tokenHash);
            return null;
        }
        return { ...session, tokenHash };
    }

    function accountOf(userId) {
        const user = db.users.findById(userId);
        return user ? { email: user.email, createdAt: user.createdAt } : null;
    }

    async function register({ email, password } = {}) {
        const cleanEmail = validateEmail(email);
        const cleanPassword = validatePassword(password);
        if (db.users.findByEmail(cleanEmail)) throw httpError(409, 'An account with that email already exists.');
        const id = randomUUID();
        const createdAt = now();
        const passwordHash = await hashPassword(cleanPassword);
        try {
            db.users.create({ id, email: cleanEmail, passwordHash, createdAt });
        } catch (error) {
            if (isUniqueViolation(error)) throw httpError(409, 'An account with that email already exists.');
            throw error;
        }
        db.state.init(id);
        return { user: { email: cleanEmail, createdAt }, token: newSession(id) };
    }

    async function login({ email, password } = {}) {
        const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
        const user = cleanEmail ? db.users.findByEmail(cleanEmail) : undefined;
        if (!user) {
            // Burn the same scrypt cost so a missing account is not faster than a wrong password.
            dummyHash ??= await hashPassword(DUMMY_PASSWORD);
            await verifyPassword(typeof password === 'string' ? password : '', dummyHash);
            throw httpError(401, 'Email or password is incorrect.');
        }
        const ok = await verifyPassword(typeof password === 'string' ? password : '', user.passwordHash);
        if (!ok) throw httpError(401, 'Email or password is incorrect.');
        if (usesOldParameters(user.passwordHash)) {
            try {
                db.users.updatePassword(user.id, await hashPassword(password));
            } catch {
                // Online upgrade only: a failed rewrite must not fail the login.
            }
        }
        return { user: { email: user.email, createdAt: user.createdAt }, token: newSession(user.id) };
    }

    function me(token) {
        const session = liveSession(token);
        return session ? accountOf(session.userId) : null;
    }

    function userIdFromToken(token) {
        const session = liveSession(token);
        return session ? session.userId : null;
    }

    function logout(token) {
        const tokenHash = tokenHashOf(token);
        if (tokenHash) db.sessions.delete(tokenHash);
    }

    async function changePassword(token, { currentPassword, newPassword } = {}) {
        const session = liveSession(token);
        const user = session ? db.users.findById(session.userId) : undefined;
        if (!user) throw httpError(401, 'Sign in again to change your password.');
        const ok = await verifyPassword(typeof currentPassword === 'string' ? currentPassword : '', user.passwordHash);
        if (!ok) throw httpError(401, 'That password is incorrect.');
        const cleanPassword = validatePassword(newPassword);
        db.users.updatePassword(user.id, await hashPassword(cleanPassword));
        db.sessions.deleteForUser(user.id);
        return { token: newSession(user.id) };
    }

    async function deleteAccount(token, { password } = {}) {
        const session = liveSession(token);
        const user = session ? db.users.findById(session.userId) : undefined;
        if (!user) throw httpError(401, 'Sign in again to delete your account.');
        const ok = await verifyPassword(typeof password === 'string' ? password : '', user.passwordHash);
        if (!ok) throw httpError(401, 'That password is incorrect.');
        db.sessions.deleteForUser(user.id);
        db.users.delete(user.id);
        return true;
    }

    function exportData(userId) {
        const account = accountOf(userId);
        if (!account) throw httpError(404, 'Account not found.');
        return { account, weighIns: db.weighIns.list(userId), meals: db.meals.list(userId) };
    }

    // The API exposes only a short hash of the stored token hash, never the token itself.
    function listSessions(token) {
        const session = liveSession(token);
        if (!session) throw httpError(401, 'Sign in to see your sessions.', 'UNAUTHENTICATED');
        return db.sessions.listForUser(session.userId, now()).map((row) => ({
            id: createHash('sha256').update(row.tokenHash).digest('hex').slice(0, 12),
            createdAt: row.createdAt,
            expiresAt: row.expiresAt,
            current: row.tokenHash === session.tokenHash
        }));
    }

    function revokeOtherSessions(token) {
        const session = liveSession(token);
        if (!session) throw httpError(401, 'Sign in again to manage your sessions.', 'UNAUTHENTICATED');
        return { revoked: db.sessions.deleteOthers(session.userId, session.tokenHash) };
    }

    return { register, login, me, logout, changePassword, deleteAccount, exportData, userIdFromToken, listSessions, revokeOtherSessions };
}
