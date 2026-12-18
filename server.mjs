import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { loadConfig, loadEnvFile } from './src/config.mjs';
import { openDatabase } from './src/db/sqlite.mjs';
import { createProviders } from './src/providers/index.mjs';
import { createApp } from './src/app.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));

await loadEnvFile(root);
const config = loadConfig(process.env, root);
const db = openDatabase(config.dbPath);
const providers = await createProviders({ config, db });
const app = createApp({ config, db, providers });
const server = createServer((request, response) => {
    app(request, response).catch((error) => {
        // A failure outside the app's own try/catch must not crash the process.
        const requestId = response.getHeader('x-request-id');
        console.error(`Unhandled request failure (id ${requestId || 'unknown'}):`, error);
        try {
            if (!response.headersSent) {
                const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
                if (requestId) headers['x-request-id'] = String(requestId);
                response.writeHead(500, headers);
            }
            response.end(JSON.stringify(requestId
                ? { error: 'The request could not be completed.', requestId: String(requestId) }
                : { error: 'The request could not be completed.' }));
        } catch {
            response.destroy();
        }
    });
});

// Bound slow clients: headers and bodies must arrive quickly, and keep-alive is short.
server.headersTimeout = 10_000;
server.requestTimeout = 30_000;
server.keepAliveTimeout = 5_000;
server.maxHeadersCount = 100;

server.listen(config.port, config.host, () => {
    console.log(`FitCalc is ready at http://${config.host}:${config.port}`);
    if (config.tlsTerminated && !config.trustProxy) {
        // Behind a TLS proxy every request appears to come from the proxy, so
        // per-IP limits and lockouts would become one shared bucket.
        console.warn('TLS_TERMINATED=true with TRUST_PROXY=false: all clients share the proxy IP for rate limiting. Set TRUST_PROXY=true if your proxy overwrites or appends X-Forwarded-For.');
    }
});

let closing = false;
function shutdown(signal, exitCode = 0) {
    if (closing) return;
    closing = true;
    console.log(`Received ${signal}. Closing the server.`);
    try {
        server.close(() => {
            try { db.close(); } finally { process.exit(exitCode); }
        });
        server.closeIdleConnections?.();
    } catch (error) {
        console.error(`Error during ${signal} shutdown:`, error);
        try { db.close(); } catch { /* already exiting */ }
        process.exit(1);
    }
    setTimeout(() => process.exit(1), 5000).unref();
}

function fatal(kind, error) {
    const detail = error instanceof Error ? (error.stack || error.message) : String(error);
    console.error(`Fatal ${kind}: ${detail}`);
    shutdown(kind, 1);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('uncaughtException', (error) => fatal('uncaughtException', error));
process.on('unhandledRejection', (reason) => fatal('unhandledRejection', reason));
