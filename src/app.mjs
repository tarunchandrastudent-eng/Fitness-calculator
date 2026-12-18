import { randomUUID } from 'node:crypto';
import { applySecurityHeaders, sendJson, sendError, readJson, parseCookies, setSessionCookie, clearSessionCookie, clientIp, ipKey, hashIp } from './http/respond.mjs';
import { serveStatic } from './http/static.mjs';
import { createLimiter, createDailyCap } from './http/rate-limit.mjs';
import { createAuth } from './services/auth.mjs';
import { createSync } from './services/sync.mjs';
import { httpError } from './errors.mjs';

const routeMethods = {
    '/api/health': 'GET',
    '/api/ready': 'GET',
    '/api/meal-scan': 'POST',
    '/api/food-search': 'GET',
    '/api/product-lookup': 'POST',
    '/api/auth/register': 'POST',
    '/api/auth/login': 'POST',
    '/api/auth/logout': 'POST',
    '/api/auth/me': 'GET',
    '/api/auth/password': 'POST',
    '/api/auth/account/delete': 'POST',
    '/api/account/export': 'GET',
    '/api/account/sessions': 'GET',
    '/api/account/sessions/revoke-others': 'POST',
    '/api/sync': 'POST'
};

export function createApp({ config, db, providers, now = Date.now, log = console }) {
    const auth = createAuth({ db, config, now });
    const sync = createSync({ db, now });

    const scanLimiter = createLimiter({ limit: 5, windowMs: 60_000, now });
    const searchLimiter = createLimiter({ limit: 30, windowMs: 60_000, now });
    const barcodeLimiter = createLimiter({ limit: 20, windowMs: 60_000, now });
    // Per-IP ceiling stays generous enough for a shared office/home address; the
    // per-email limit below is what actually blocks password guessing.
    const authLimiter = createLimiter({ limit: 30, windowMs: 15 * 60_000, now });
    const loginEmailLimiter = createLimiter({ limit: 5, windowMs: 15 * 60_000, now });
    const syncLimiter = createLimiter({ limit: 60, windowMs: 60_000, now });
    const scanIpDaily = createLimiter({ limit: 20, windowMs: 24 * 60 * 60_000, now });
    const exportLimiter = createLimiter({ limit: 10, windowMs: 60_000, now });
    const dailyScans = createDailyCap({ limit: config.maxDailyScans, now });

    function tooMany(response, retryAfter, message = 'Too many requests. Try again in a moment.') {
        sendError(response, 429, message, 'RATE_LIMITED', { 'retry-after': String(Math.max(1, retryAfter)) });
    }

    // Structured security audit line: no emails, passwords, tokens, request bodies or clear-text IPs.
    function securityEvent(event, { requestId, ipHash, ...extra } = {}) {
        if (!log) return;
        const line = JSON.stringify({
            time: new Date().toISOString(),
            level: 'warn',
            event,
            requestId,
            ip: ipHash,
            ...extra
        });
        if (typeof log.warn === 'function') log.warn(line);
        else if (typeof log.info === 'function') log.info(line);
    }

    function guard(limiter, key, response, context, event) {
        const result = limiter.take(key);
        if (!result.allowed) {
            if (event) securityEvent(event, context);
            tooMany(response, result.retryAfter);
            return false;
        }
        return true;
    }

    function checkOrigin(request, context) {
        const origin = String(request.headers.origin || '');
        if (!origin || !config.allowedOrigins.includes(origin)) {
            securityEvent('http.origin_rejected', context);
            throw httpError(403, 'This request must come from the FitCalc page.', 'ORIGIN_NOT_ALLOWED');
        }
    }

    function checkJson(request, context) {
        if (!/^application\/json\b/i.test(String(request.headers['content-type'] || ''))) {
            securityEvent('http.content_type_rejected', context);
            throw httpError(415, 'Send this request as JSON.', 'UNSUPPORTED_MEDIA_TYPE');
        }
    }

    return async function handle(request, response) {
        const started = now();
        const requestId = randomUUID();
        const ip = clientIp(request, config);
        const ipHash = hashIp(ip);
        const key = ipKey(ip);
        let userId = null;
        let errorCode;
        let pathname = '/';

        applySecurityHeaders(response, config);
        response.setHeader('x-request-id', requestId);
        response.on('finish', () => {
            if (!log || typeof log.info !== 'function') return;
            log.info(JSON.stringify({
                time: new Date().toISOString(),
                requestId,
                method: request.method,
                path: pathname,
                status: response.statusCode,
                ms: now() - started,
                ip: ipHash,
                signedIn: Boolean(userId),
                code: errorCode
            }));
        });

        try {
            const url = new URL(request.url, 'http://localhost');
            pathname = url.pathname;
            const method = request.method;
            const context = { requestId, ipHash, path: pathname };

            if (method !== 'GET' && method !== 'HEAD') {
                checkOrigin(request, context);
                checkJson(request, context);
            }

            const token = parseCookies(request).fitcalc_session || '';
            const session = token ? auth.me(token) : null;
            userId = session ? auth.userIdFromToken(token) : null;

            if (routeMethods[pathname] && routeMethods[pathname] !== method) {
                throw httpError(405, 'Method not allowed.');
            }

            if (pathname === '/api/health' && method === 'GET') {
                return sendJson(response, 200, {
                    ok: true,
                    geminiConfigured: Boolean(config.geminiKey),
                    nutritionConfigured: Boolean(providers.hasFoodData),
                    fdcConfigured: Boolean(config.fdcKey),
                    model: config.geminiModel
                });
            }

            if (pathname === '/api/ready' && method === 'GET') {
                const database = db.ping();
                return sendJson(response, database ? 200 : 503, {
                    ok: database,
                    database,
                    geminiConfigured: Boolean(config.geminiKey),
                    fdcConfigured: Boolean(config.fdcKey)
                });
            }

            if (pathname === '/api/meal-scan' && method === 'POST') {
                if (!guard(scanLimiter, key, response, context, 'rate_limit.meal_scan')) return;
                const body = await readJson(request, 3 * 1024 * 1024);
                // Charge the paid scan quotas only for a request that reaches the
                // provider; invalid payloads refund the slots in the catch below.
                if (!guard(scanIpDaily, key, response, context, 'rate_limit.meal_scan_ip')) return;
                const cap = dailyScans.take();
                if (!cap.allowed) {
                    scanIpDaily.refund(key);
                    securityEvent('rate_limit.meal_scan_daily', context);
                    return tooMany(response, cap.retryAfter, 'Photo scanning has reached today\'s limit. Barcode lookup and your food log still work.');
                }
                let result;
                try {
                    result = await providers.scanMeal({
                        image: typeof body.image === 'string' ? body.image : '',
                        notes: typeof body.notes === 'string' ? body.notes : ''
                    });
                } catch (error) {
                    dailyScans.refund();
                    scanIpDaily.refund(key);
                    throw error;
                }
                return sendJson(response, 200, result);
            }

            if (pathname === '/api/food-search' && method === 'GET') {
                if (!guard(searchLimiter, key, response, context, 'rate_limit.food_search')) return;
                const query = String(url.searchParams.get('q') || '').trim();
                if (query.length < 2 || query.length > 60) throw httpError(400, 'Search needs 2–60 characters.');
                const candidates = await providers.searchFoods(query);
                return sendJson(response, 200, { candidates });
            }

            if (pathname === '/api/product-lookup' && method === 'POST') {
                if (!guard(barcodeLimiter, key, response, context, 'rate_limit.product_lookup')) return;
                const body = await readJson(request, 8 * 1024);
                return sendJson(response, 200, await providers.lookupBarcode(body.barcode));
            }

            if (pathname === '/api/auth/register' && method === 'POST') {
                if (!guard(authLimiter, key, response, context, 'rate_limit.auth')) return;
                const body = await readJson(request, 8 * 1024);
                const result = await auth.register({ email: body.email, password: body.password });
                setSessionCookie(response, result.token, config);
                return sendJson(response, 201, { user: result.user });
            }

            if (pathname === '/api/auth/login' && method === 'POST') {
                if (!guard(authLimiter, key, response, context, 'auth.login_locked')) return;
                const body = await readJson(request, 8 * 1024);
                const email = String(body.email || '').trim().toLowerCase().slice(0, 254);
                // Keyed by email and IP so one attacker cannot lock a victim out from elsewhere.
                const loginKey = `${email}|${key}`;
                if (!guard(loginEmailLimiter, loginKey, response, context, 'auth.login_locked')) return;
                let result;
                try {
                    result = await auth.login({ email, password: body.password });
                } catch (error) {
                    if (error.status === 401) securityEvent('auth.login_failed', context);
                    throw error;
                }
                loginEmailLimiter.reset(loginKey);
                setSessionCookie(response, result.token, config);
                return sendJson(response, 200, { user: result.user });
            }

            if (pathname === '/api/auth/logout' && method === 'POST') {
                auth.logout(token);
                clearSessionCookie(response, config);
                return sendJson(response, 200, { ok: true });
            }

            if (pathname === '/api/auth/me' && method === 'GET') {
                return sendJson(response, 200, { user: session ? { email: session.email, createdAt: session.createdAt } : null });
            }

            if (pathname === '/api/auth/password' && method === 'POST') {
                if (!userId) throw httpError(401, 'Sign in again to change your password.', 'UNAUTHENTICATED');
                if (!guard(authLimiter, key, response, context, 'rate_limit.auth')) return;
                const body = await readJson(request, 8 * 1024);
                const result = await auth.changePassword(token, { currentPassword: body.currentPassword, newPassword: body.newPassword });
                securityEvent('auth.password_changed', context);
                setSessionCookie(response, result.token, config);
                return sendJson(response, 200, { ok: true });
            }

            if (pathname === '/api/auth/account/delete' && method === 'POST') {
                if (!userId) throw httpError(401, 'Sign in again to delete your account.', 'UNAUTHENTICATED');
                if (!guard(authLimiter, key, response, context, 'rate_limit.auth')) return;
                const body = await readJson(request, 8 * 1024);
                await auth.deleteAccount(token, { password: body.password });
                securityEvent('account.deleted', context);
                clearSessionCookie(response, config);
                return sendJson(response, 200, { ok: true });
            }

            if (pathname === '/api/account/export' && method === 'GET') {
                if (!userId) throw httpError(401, 'Sign in to download your cloud copy.', 'UNAUTHENTICATED');
                if (!guard(exportLimiter, userId, response, context, 'rate_limit.export')) return;
                const data = auth.exportData(userId);
                return sendJson(response, 200, {
                    app: 'fitcalc',
                    version: 1,
                    exportedAt: new Date(now()).toISOString(),
                    ...data
                });
            }

            if (pathname === '/api/account/sessions' && method === 'GET') {
                if (!userId) throw httpError(401, 'Sign in to see your sessions.', 'UNAUTHENTICATED');
                return sendJson(response, 200, { sessions: auth.listSessions(token) });
            }

            if (pathname === '/api/account/sessions/revoke-others' && method === 'POST') {
                if (!userId) throw httpError(401, 'Sign in again to manage your sessions.', 'UNAUTHENTICATED');
                return sendJson(response, 200, auth.revokeOtherSessions(token));
            }

            if (pathname === '/api/sync' && method === 'POST') {
                if (!userId) throw httpError(401, 'Sign in to sync.', 'UNAUTHENTICATED');
                if (!guard(syncLimiter, userId, response, context, 'rate_limit.sync')) return;
                const body = await readJson(request, 256 * 1024);
                return sendJson(response, 200, sync.sync(userId, body));
            }

            if (pathname.startsWith('/api/')) throw httpError(404, 'Not found.');
            if (method !== 'GET' && method !== 'HEAD') throw httpError(405, 'Method not allowed.');

            await serveStatic({ request, response, root: config.root, pathname });
        } catch (error) {
            const status = Number(error.status) || 500;
            errorCode = error.code;
            if (status >= 500 && log && typeof log.error === 'function') {
                log.error(`Request failed (id ${requestId}) (${status}${error.code ? ` ${error.code}` : ''}): ${error.message}`);
            }
            if (!response.headersSent) {
                const message = status >= 500 && !error.code ? 'The request could not be completed.' : error.message;
                sendError(response, status, message, error.code, { 'x-request-id': requestId });
            } else {
                response.end();
            }
        }
    };
}
