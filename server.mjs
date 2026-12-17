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
const server = createServer((request, response) => app(request, response));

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
    setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
