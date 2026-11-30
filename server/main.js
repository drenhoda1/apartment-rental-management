import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SqliteRentalFactory } from './sqlite.js';
import { LoggingRentalServiceDecorator } from '../src/core/logging.js';
import { createRentalServer } from './http.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const envFile = resolve(root, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);
const file = resolve(root, process.env.RENTAL_DB || 'data/rentals.sqlite');
mkdirSync(dirname(file), { recursive: true });
const base = new SqliteRentalFactory(file).createService();
const service = process.env.RENTAL_LOG === '0' ? base : new LoggingRentalServiceDecorator(base);
const port = Number(process.env.PORT || 3830);
const server = createRentalServer(service, process.env.GOOGLE_MAPS_EMBED_KEY || '');
server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? 'Port ' + port + ' is in use. Stop the other server or set PORT in .env.' : error.message);
  base.storage.close();
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => console.log('Banesë is running at http://localhost:' + server.address().port));
function shutdown() { server.close(() => base.storage.close()); }
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
