import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';

export const staticFiles = new Set(['index.html', 'style.css', 'meal-scan.css', 'script.js', 'meal-scan.js', 'account.js', 'theme-boot.js', 'manifest.json', 'robots.txt', 'sitemap.xml', 'icon.svg']);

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

function sendNotFound(response) {
    response.writeHead(404, { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff' });
    response.end(JSON.stringify({ error: 'Not found.' }));
}

function serveAsset(request, response, fileName, body) {
    const method = request.method;
    const acceptsGzip = String(request.headers['accept-encoding'] || '').includes('gzip');
    const type = extname(fileName);
    const etag = `"${createHash('sha1').update(body).digest('base64url')}"`;
    const headers = {
        'content-type': contentTypes[type],
        'x-content-type-options': 'nosniff',
        etag,
        'cache-control': fileName.endsWith('.html') ? 'no-cache' : type === '.woff2' ? 'public, max-age=31536000, immutable' : 'public, max-age=300'
    };
    // Revalidate cheaply so a deploy is picked up without re-downloading an unchanged file.
    const ifNoneMatch = String(request.headers['if-none-match'] || '').split(',').map((value) => value.trim());
    if (ifNoneMatch.includes(etag)) {
        response.writeHead(304, headers);
        response.end();
        return;
    }
    let payload = body;
    if (compressible.has(type) && method !== 'HEAD' && acceptsGzip) {
        payload = gzipSync(body);
        headers['content-encoding'] = 'gzip';
        headers.vary = 'accept-encoding';
    }
    response.writeHead(200, headers);
    headers['content-length'] = String(payload.length);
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
        const body = await readFile(join(root, fileName));
        serveAsset(request, response, fileName, body);
    } catch {
        sendNotFound(response);
    }
    return true;
}
