import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';

export const staticFiles = new Set(['index.html', 'style.css', 'meal-scan.css', 'script.js', 'meal-scan.js', 'account.js', 'theme-boot.js', 'manifest.json']);

const contentTypes = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.woff2': 'font/woff2'
};
const compressible = new Set(['.html', '.css', '.js', '.json']);
const fontFile = /^fonts[\\/][A-Za-z0-9._-]+\.woff2$/;

function sendNotFound(response) {
    response.writeHead(404, { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff' });
    response.end(JSON.stringify({ error: 'Not found.' }));
}

function serveAsset(response, fileName, body, method, acceptsGzip) {
    const type = extname(fileName);
    const headers = {
        'content-type': contentTypes[type],
        'x-content-type-options': 'nosniff',
        'cache-control': fileName.endsWith('.html') ? 'no-cache' : type === '.woff2' ? 'public, max-age=31536000, immutable' : 'public, max-age=300'
    };
    let payload = body;
    if (compressible.has(type) && method !== 'HEAD' && acceptsGzip) {
        payload = gzipSync(body);
        headers['content-encoding'] = 'gzip';
        headers.vary = 'accept-encoding';
    }
    response.writeHead(200, headers);
    response.end(method === 'HEAD' ? undefined : payload);
}

export async function serveStatic({ request, response, root, pathname }) {
    const method = request.method;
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
        const acceptsGzip = String(request.headers['accept-encoding'] || '').includes('gzip');
        serveAsset(response, fileName, body, method, acceptsGzip);
    } catch {
        sendNotFound(response);
    }
    return true;
}
