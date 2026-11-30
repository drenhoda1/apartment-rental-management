import { parentPort, workerData } from 'node:worker_threads';
import { SqliteRentalFactory } from '../../server/sqlite.js';
const service = new SqliteRentalFactory(workerData.file).createService({ today:()=> '2026-11-29' });
const gate = new Int32Array(workerData.gate);
parentPort.postMessage('ready');
Atomics.wait(gate,0,0,10000);
try {
  service.reserve(workerData.request);
  parentPort.postMessage('CONFIRMED');
} catch (error) { parentPort.postMessage(error.code || error.message); }
finally { service.storage.close(); }
