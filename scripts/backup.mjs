import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const BACKUP_PATTERN = /^fitcalc-\d{8}-\d{6}\.sqlite$/;

function stamp(ms) {
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return (
        `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}` +
        `-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`
    );
}

// SQL text literal: duplicate single quotes.
const quote = (value) => `'${String(value).replaceAll("'", "''")}'`;

function applyRetention(outDir, keep) {
    if (keep <= 0) return;
    const files = readdirSync(outDir)
        .filter((name) => BACKUP_PATTERN.test(name))
        .sort()
        .reverse();
    for (const name of files.slice(keep)) rmSync(join(outDir, name));
}

export async function runBackup({ dbPath, outDir, keep = 7, now = Date.now } = {}) {
    const requested = dbPath || process.env.DB_PATH || 'var/fitcalc.sqlite';
    if (requested === ':memory:') throw new Error('Cannot back up an in-memory database (:memory:).');
    const source = resolve(process.cwd(), requested);

    if (!existsSync(source)) throw new Error(`Database file not found: ${source}`);

    const dir = resolve(process.cwd(), outDir || 'backups');
    mkdirSync(dir, { recursive: true });

    const file = join(dir, `fitcalc-${stamp(now())}.sqlite`);
    if (existsSync(file)) throw new Error(`Backup already exists: ${file}`);

    // Point-in-time file copy: VACUUM INTO is consistent while the app runs, because SQLite locks the source read.
    const db = new DatabaseSync(source);
    try {
        db.exec(`VACUUM INTO ${quote(file)}`);
    } finally {
        db.close();
    }

    const copy = new DatabaseSync(file);
    try {
        const row = copy.prepare('PRAGMA integrity_check').get();
        const result = row ? Object.values(row)[0] : undefined;
        if (result !== 'ok') {
            rmSync(file, { force: true });
            throw new Error(`Backup failed integrity_check: ${result}`);
        }
    } finally {
        copy.close();
    }

    applyRetention(dir, keep);

    return { file, bytes: statSync(file).size };
}

async function main(argv) {
    const options = {};
    for (let i = 0; i < argv.length; i += 1) {
        const flag = argv[i];
        if (flag === '--db') options.dbPath = argv[++i];
        else if (flag === '--out') options.outDir = argv[++i];
        else if (flag === '--keep') {
            options.keep = Number(argv[++i]);
            if (!Number.isInteger(options.keep)) throw new Error('--keep must be an integer.');
        } else throw new Error(`Unknown option: ${flag}`);
    }
    const { file, bytes } = await runBackup(options);
    console.log(`${file} (${bytes} bytes)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    main(process.argv.slice(2)).catch((error) => {
        console.error(`backup failed: ${error.message}`);
        process.exit(1);
    });
}
