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
        console.error('Unhandled request failure:', error);
        try {
            if (!response.headersSent) {
                response.writeHead(500, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
            }
            response.end(JSON.stringify({ error: 'The request could not be completed.' }));
        } catch {
            response.destroy();
        }
    });
});

// Bound slow clients: headers and bodies must arrive quickly, and keep-alive is short.
server.headersTimeout = 10_000;
server.requestTimeout = 30_000;
server.keepAliveTimeout = 5_000;

server.listen(config.port, config.host, () => {
    console.log(`FitCalc is ready at http://${config.host}:${config.port}`);
});

let closing = false;
function shutdown(signal) {
    if (closing) return;
    closing = true;
    console.log(`Received ${signal}. Closing the server.`);
    server.close(() => {
        try { db.close(); } finally { process.exit(0); }
    });
    server.closeIdleConnections?.();
    setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
