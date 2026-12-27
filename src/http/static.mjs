import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib';

export const staticFiles = new Set(['index.html', 'style.css', 'meal-scan.css', 'experience.css', 'script.js', 'meal-scan.js', 'account.js', 'experience.js', 'theme-boot.js', 'manifest.json', 'robots.txt', 'sitemap.xml', 'icon.svg']);

const contentTypes = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/manifest+json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.xml': 'application/xml; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2'
};
const compressible = new Set(['.html', '.css', '.js', '.json', '.svg', '.xml', '.txt']);
const fontFile = /^fonts[\\/][A-Za-z0-9._-]+\.woff2$/;

// One entry per allowlisted asset; keyed by fileName and validated against stat().
const assetCache = new Map();

function sendNotFound(response) {
    const requestId = response.getHeader('x-request-id');
    const headers = {
        'content-type': 'application/json; charset=utf-8',
        'x-content-type-options': 'nosniff'
    };
    if (requestId) headers['x-request-id'] = String(requestId);
    response.writeHead(404, headers);
    response.end(JSON.stringify(requestId ? { error: 'Not found.', requestId } : { error: 'Not found.' }));
}

function acceptedEncodings(header) {
    const accepted = new Map();
    for (const part of String(header || '').split(',')) {
        const [name, ...params] = part.trim().toLowerCase().split(';');
        if (!name) continue;
        let q = 1;
        for (const param of params) {
            const match = param.trim().match(/^q=([0-9.]+)$/);
            if (match) q = Number(match[1]);
        }
        accepted.set(name, q);
    }
    return accepted;
}

function serveAsset(request, response, fileName, asset) {
    const method = request.method;
    const body = Buffer.isBuffer(asset) ? asset : asset.body;
    const type = extname(fileName);
    const etag = Buffer.isBuffer(asset) ? `"${createHash('sha1').update(body).digest('base64url')}"` : asset.etag;
    const headers = {
        'content-type': contentTypes[type],
        'x-content-type-options': 'nosniff',
        etag,
        'cache-control': fileName.endsWith('.html') ? 'no-cache' : type === '.woff2' ? 'public, max-age=31536000, immutable' : 'public, max-age=300'
    };
    const ifNoneMatch = String(request.headers['if-none-match'] || '').split(',').map((value) => value.trim());
    if (ifNoneMatch.includes(etag)) {
        response.writeHead(304, headers);
        response.end();
        return;
    }
    let payload = body;
    const accepted = acceptedEncodings(request.headers['accept-encoding']);
    if (compressible.has(type) && method !== 'HEAD') {
        if ((accepted.get('br') ?? accepted.get('*') ?? 0) > 0) {
            payload = brotliCompressSync(body, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 } });
            headers['content-encoding'] = 'br';
            headers.vary = 'accept-encoding';
        } else if ((accepted.get('gzip') ?? accepted.get('*') ?? 0) > 0) {
            payload = gzipSync(body);
            headers['content-encoding'] = 'gzip';
            headers.vary = 'accept-encoding';
        }
    }
    headers['content-length'] = payload.length;
    response.writeHead(200, headers);
    if (method === 'HEAD') response.end();
    else response.end(payload);
}
    }
    return accepted;
}

function pickEncoding(request, entry) {
    if (!entry.gzip) return null;
    const accepted = acceptedEncodings(request.headers['accept-encoding']);
    const allows = (name) => {
        const q = accepted.has(name) ? accepted.get(name) : accepted.get('*');
        return typeof q === 'number' && q > 0;
    };
    if (entry.br && allows('br')) return { encoding: 'br', payload: entry.br };
    if (allows('gzip')) return { encoding: 'gzip', payload: entry.gzip };
    return null;
}

function readAsset(filePath, type, mtimeMs, size) {
    const body = readFileSync(filePath);
    const compress = compressible.has(type);
    return {
        mtimeMs,
        size,
        type,
        body,
        etag: `"${createHash('sha256').update(body).digest('base64url')}"`,
        gzip: compress ? gzipSync(body) : null,
        br: compress ? brotliCompressSync(body, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 9 } }) : null
    };
}

function serveAsset(request, response, fileName, entry) {
    const method = request.method;
    const picked = pickEncoding(request, entry);
    const payload = picked ? picked.payload : entry.body;
    const headers = {
        'content-type': contentTypes[entry.type],
        'x-content-type-options': 'nosniff',
        etag: entry.etag,
        vary: 'accept-encoding',
        'cache-control': fileName.endsWith('.html') ? 'no-cache' : entry.type === '.woff2' ? 'public, max-age=31536000, immutable' : 'public, max-age=300'
    };
    if (picked) headers['content-encoding'] = picked.encoding;
    // Revalidate cheaply so a deploy is picked up without re-downloading an unchanged file.
    const ifNoneMatch = String(request.headers['if-none-match'] || '').split(',').map((value) => value.trim());
    if (ifNoneMatch.includes(entry.etag)) {
        response.writeHead(304, headers);
        response.end();
        return;
    }
    headers['content-length'] = String(payload.length);
    response.writeHead(200, headers);
    response.end(method === 'HEAD' ? undefined : payload);
}

export async function serveStatic({ request, response, root, pathname }) {
    let requested;
    try {
        requested = pathname === '/' ? 'index.html' : decodeURIComponent(pathname.slice(1));
    } catch {
        sendNotFound(response);
        return true;
    }
    const fileName = normalize(requested).replace(/^([.][.][/\\])+/, '');
    if (!staticFiles.has(fileName) && !fontFile.test(fileName)) {
        sendNotFound(response);
        return true;
    }
    try {
        // statSync + cached buffers keep static serving off the libuv threadpool,
        // so a burst of scrypt logins cannot stall page and asset requests.
        const filePath = join(root, fileName);
        const info = statSync(filePath);
        if (!info.isFile()) {
            sendNotFound(response);
            return true;
        }
        const cacheKey = `${root}\0${fileName}`;
        let entry = assetCache.get(cacheKey);
        if (!entry || entry.mtimeMs !== info.mtimeMs || entry.size !== info.size) {
            const type = extname(fileName);
            entry = readAsset(filePath, type, info.mtimeMs, info.size);
            assetCache.set(cacheKey, entry);
        }
        serveAsset(request, response, fileName, entry);
    } catch {
        sendNotFound(response);
    }
    return true;
}
