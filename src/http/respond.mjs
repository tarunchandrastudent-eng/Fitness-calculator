import { createHash } from 'node:crypto';
import { isIP } from 'node:net';

const cookieName = 'fitcalc_session';

export function applySecurityHeaders(response, config) {
    response.setHeader('content-security-policy', [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self'",
        "img-src 'self' data: blob:",
        "font-src 'self'",
        "connect-src 'self'",
        "media-src 'self' blob:",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'"
    ].join('; '));
    response.setHeader('x-content-type-options', 'nosniff');
    response.setHeader('x-frame-options', 'DENY');
    response.setHeader('referrer-policy', 'strict-origin-when-cross-origin');
    response.setHeader('permissions-policy', 'camera=(self), microphone=(), geolocation=()');
    response.setHeader('cross-origin-opener-policy', 'same-origin');
    response.setHeader('cross-origin-resource-policy', 'same-origin');
    if (config.tlsTerminated) response.setHeader('strict-transport-security', 'max-age=31536000; includeSubDomains');
}

export function sendJson(response, status, body, headers = {}) {
    response.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        ...headers
    });
    response.end(JSON.stringify(body));
}

export function sendError(response, status, message, code, headers = {}) {
    const requestId = headers['x-request-id'] ?? response.getHeader('x-request-id');
    const body = { error: message };
    if (code) body.code = code;
    if (requestId) body.requestId = String(requestId);
    sendJson(response, status, body, requestId ? { 'x-request-id': String(requestId), ...headers } : headers);
}

export async function readJson(request, limit = 64 * 1024) {
    const declared = Number(request.headers['content-length'] || 0);
    if (declared > limit) throw Object.assign(new Error('Request is too large.'), { status: 413 });
    const chunks = [];
    let size = 0;
    for await (const chunk of request) {
        size += chunk.length;
        if (size > limit) throw Object.assign(new Error('Request is too large.'), { status: 413 });
        chunks.push(chunk);
    }
    let parsed;
    try {
        parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
        throw Object.assign(new Error('Send a valid JSON request.'), { status: 400 });
    }
    // Every endpoint expects an object; this keeps `body.field` from throwing a 500.
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw Object.assign(new Error('Send a JSON object.'), { status: 400 });
    }
    return parsed;
}

export function parseCookies(request) {
    const cookies = {};
    for (const part of String(request.headers.cookie || '').split(';')) {
        const index = part.indexOf('=');
        if (index < 1) continue;
        // A malformed percent-escape must not turn into a 500.
        try {
            cookies[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
        } catch {
            continue;
        }
    }
    return cookies;
}

export function setSessionCookie(response, token, config) {
    const parts = [
        `${cookieName}=${encodeURIComponent(token)}`,
        'HttpOnly',
        'Path=/',
        'SameSite=Lax',
        `Max-Age=${config.sessionDays * 86400}`
    ];
    if (config.tlsTerminated) parts.push('Secure');
    response.setHeader('set-cookie', parts.join('; '));
}

export function clearSessionCookie(response, config = {}) {
    const parts = [`${cookieName}=`, 'HttpOnly', 'Path=/', 'SameSite=Lax', 'Max-Age=0'];
    if (config.tlsTerminated) parts.push('Secure');
    response.setHeader('set-cookie', parts.join('; '));
}

export function clientIp(request, config) {
    if (config.trustProxy) {
        // Proxies append the address they saw, so the right-most entry is the
        // real client hop; left-most entries are attacker-controlled. Take the
        // last valid IP and ignore anything that is not an IP.
        const forwarded = String(request.headers['x-forwarded-for'] || '').split(',').map((value) => value.trim()).filter(Boolean);
        for (let index = forwarded.length - 1; index >= 0; index -= 1) {
            const candidate = forwarded[index].replace(/^::ffff:/i, '');
            if (isIP(candidate)) return candidate;
        }
    }
    return request.socket?.remoteAddress || 'unknown';
}

export function ipKey(ip) {
    const value = String(ip || '').replace(/^::ffff:/i, '');
    if (!value.includes(':')) return value;
    return value.split(':').slice(0, 4).join(':');
}

export function hashIp(ip) {
    return createHash('sha256').update(String(ip || '')).digest('hex').slice(0, 12);
}
