import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export async function loadEnvFile(root) {
    try {
        const text = await readFile(join(root, '.env'), 'utf8');
        for (const line of text.split(/\r?\n/)) {
            const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
            if (!match || Object.hasOwn(process.env, match[1])) continue;
            process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
        }
    } catch (error) {
        if (error.code !== 'ENOENT') throw error;
    }
}

function readBoolean(value, fallback) {
    if (value === undefined || value === '') return fallback;
    return /^(1|true|yes|on)$/i.test(String(value));
}

function readInteger(value, fallback, name, min, max) {
    if (value === undefined || value === '') return fallback;
    const number = Number(value);
    if (!Number.isInteger(number) || number < min || number > max) {
        throw new Error(`${name} must be a whole number between ${min} and ${max}.`);
    }
    return number;
}

export function loadConfig(env = process.env, root = process.cwd()) {
    const projectRoot = resolve(root);
    const port = readInteger(env.PORT, 4173, 'PORT', 1, 65535);
    const dbPath = String(env.DB_PATH || 'var/fitcalc.sqlite').trim();
    if (!dbPath) throw new Error('DB_PATH cannot be empty.');
    const allowedOrigins = String(env.ALLOWED_ORIGINS || 'http://127.0.0.1:4173,http://localhost:4173')
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);
    // A wildcard would silently reject every browser request, so fail at startup instead.
    if (!allowedOrigins.length) throw new Error('ALLOWED_ORIGINS must list at least one origin.');
    for (const origin of allowedOrigins) {
        if (origin === '*' || !/^https?:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?$/.test(origin)) {
            throw new Error(`ALLOWED_ORIGINS entry "${origin}" must look like https://example.com (no path, no wildcard).`);
        }
    }
    // https origins imply real TLS in front; without TLS_TERMINATED the session
    // cookie would ship without Secure and HSTS would be missing, so fail loudly.
    if (!readBoolean(env.TLS_TERMINATED, false) && allowedOrigins.some((origin) => origin.startsWith('https://'))) {
        throw new Error('ALLOWED_ORIGINS contains an https origin: set TLS_TERMINATED=true once TLS terminates at your proxy.');
    }
    const model = String(env.GEMINI_MODEL || 'gemini-3.8-flash').replace(/[^A-Za-z0-9._-]/g, '') || 'gemini-3.8-flash';
    return Object.freeze({
        root: projectRoot,
        host: env.HOST || '127.0.0.1',
        port,
        dbPath: dbPath === ':memory:' ? dbPath : resolve(projectRoot, dbPath),
        allowedOrigins,
        trustProxy: readBoolean(env.TRUST_PROXY, false),
        tlsTerminated: readBoolean(env.TLS_TERMINATED, false),
        maxDailyScans: readInteger(env.MAX_DAILY_SCANS, 100, 'MAX_DAILY_SCANS', 0, 10000),
        sessionDays: readInteger(env.SESSION_DAYS, 30, 'SESSION_DAYS', 1, 365),
        geminiKey: env.GEMINI_API_KEY || '',
        geminiModel: model,
        fdcKey: env.FDC_API_KEY || '',
        siteContact: env.SITE_CONTACT || 'local development'
    });
}
