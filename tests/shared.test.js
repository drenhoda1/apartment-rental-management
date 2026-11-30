import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { SqliteRentalFactory } from '../server/sqlite.js';
import { createRentalServer } from '../server/http.js';

const ask = {actorId:'lira',apartmentId:'atrium',checkIn:'2026-12-10',checkOut:'2026-12-13',guestCount:2,expectedNightlyRateCents:6800};
const opts = {today:()=> '2026-11-29'};
function dbFile(t) {
  const dir=mkdtempSync(join(tmpdir(),'banese-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));return join(dir,'test.sqlite');
}

test('SQLite persists bookings after closing and reopening the database', t => {
  const factory=new SqliteRentalFactory(dbFile(t));const first=factory.createService(opts);
  const r=first.reserve(ask);first.storage.close();const second=factory.createService(opts);
  try { assert.equal(second.listReservations(ask)[0].id,r.id); } finally { second.storage.close(); }
});
test('rollback after a failing SQL write preserves confirmed status and unlocks the DB', t => {
  const service=new SqliteRentalFactory(dbFile(t)).createService(opts);const s=service.storage;
  try {
    const r=service.reserve(ask);
    s.db.exec("CREATE TRIGGER fail_write BEFORE UPDATE ON rental_snapshot BEGIN SELECT RAISE(ABORT, 'test failure'); END");
    assert.throws(()=>service.cancel({...ask,reservationId:r.id}),error=>error.code==='STORAGE_ERROR');
    assert.equal(service.listReservations(ask)[0].status,'CONFIRMED');
    s.db.exec('DROP TRIGGER fail_write');assert.equal(service.cancel({...ask,reservationId:r.id}).status,'CANCELLED');
  } finally { s.close(); }
});
test('two independent SQLite connections racing for the last apartment confirm exactly one stay', {timeout:18000}, async t => {
  const file=dbFile(t);const factory=new SqliteRentalFactory(file);
  const reader=factory.createService(opts);
  const gate=new SharedArrayBuffer(4);
  const workers=['lira','ben'].map(actorId=>new Worker(new URL('./fixtures/race-worker.js',import.meta.url),{
    workerData:{file,gate,request:{...ask,actorId}}
  }));
  try {
    await Promise.all(workers.map(w=>once(w,'message')));
    const results=Promise.all(workers.map(w=>once(w,'message')));
    Atomics.store(new Int32Array(gate),0,1);Atomics.notify(new Int32Array(gate),0);
    assert.deepEqual((await results).flat().sort(),['CONFIRMED','UNAVAILABLE']);
    assert.equal(reader.listReservations({actorId:'arta'}).length,1);
  } finally { await Promise.all(workers.map(w=>w.terminate()));reader.storage.close(); }
});
test('HTTP exposes the UI contract, a public map setting, role checks and a 409 conflict', async t => {
  const service=new SqliteRentalFactory(dbFile(t)).createService(opts);
  const server=createRentalServer(service,'browser-test-key');
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const base='http://127.0.0.1:'+server.address().port;
  const post=(action,data)=>fetch(base+'/api/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  try {
    assert.equal((await (await fetch(base+'/api/config')).json()).mapsKey,'browser-test-key');
    assert.equal((await fetch(base)).status,200);
    assert.equal((await post('reserve',ask)).status,200);
    const conflict=await post('reserve',{...ask,actorId:'ben'});assert.equal(conflict.status,409);
    assert.equal((await conflict.json()).code,'UNAVAILABLE');
    assert.equal((await post('deactivateListing',ask)).status,403);
    assert.equal((await post('constructor',{})).status,404);
    assert.equal((await fetch(base+'/.env')).status,404);
    assert.equal((await fetch(base+'/src/ui/views.js')).status,200);
  } finally { await new Promise(resolve=>server.close(resolve));service.storage.close(); }
});
