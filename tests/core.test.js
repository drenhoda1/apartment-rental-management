import test from 'node:test';
import assert from 'node:assert/strict';
import { DateRange, Reservation, todayInKosovo } from '../src/core/domain.js';
import { MemoryRentalFactory, LocalRentalFactory } from '../src/core/factory.js';
import { InMemoryStorageHandler } from '../src/core/storage.js';
import { RentalService } from '../src/core/service.js';
import { LoggingRentalServiceDecorator, operations } from '../src/core/logging.js';
import { GoogleMapsAdapter, ChangeFeed, HttpRentalGateway } from '../src/ui/integrations.js';

const options = { today:()=>'2026-11-29' };
const fresh = () => new MemoryRentalFactory().createService(options);
const ask = { actorId:'lira', apartmentId:'atrium', checkIn:'2026-12-10', checkOut:'2026-12-13', guestCount:2, expectedNightlyRateCents:6800 };
const manager = { actorId:'arta', apartmentId:'atrium' };
const block = { ...manager, checkIn:ask.checkIn, checkOut:ask.checkOut, reason:'Window repair' };
const code = name => error => error.code === name;
const owned = s => s.workspace({actorId:'arta'}).owned.find(a=>a.id==='atrium');
const find = (s,changes={}) => s.search({ ...ask, ...changes }).find(a=>a.id==='atrium');

test('counts calendar nights across DST and accepts a real leap day', () => {
  assert.equal(new DateRange('2026-03-28','2026-03-30').nights(),2);
  assert.equal(new DateRange('2028-02-28','2028-03-01').nights(),2);
  assert.equal(todayInKosovo(new Date('2026-11-29T23:10:00Z')),'2026-11-30');
});
test('invalid, reversed and past dates are rejected', () => {
  for (const [start,end] of [['2026-02-30','2026-03-02'],['2026-12-11','2026-12-11'],['2026-12-12','2026-12-11']]) {
    assert.throws(()=>new DateRange(start,end),code('INVALID_INPUT'));
  }
  assert.throws(()=>fresh().reserve({...ask,checkIn:'2026-11-28'}),code('INVALID_INPUT'));
});
test('checkout boundary permits back-to-back bookings', () => {
  const s=fresh(); s.reserve(ask);
  const second=s.reserve({...ask,actorId:'ben',checkIn:ask.checkOut,checkOut:'2026-12-15'});
  assert.equal(second.totalCents,13600);
});
test('duplicate and partial overlaps reject at reserve time after a successful search', () => {
  const s=fresh(); assert.ok(find(s)); s.reserve(ask);
  assert.throws(()=>s.reserve({...ask,actorId:'ben'}),code('UNAVAILABLE'));
  assert.throws(()=>s.reserve({...ask,checkIn:'2026-12-09',checkOut:'2026-12-11'}),code('UNAVAILABLE'));
  assert.equal(find(s),undefined);
});
test('city, capacity, maximum rate and amenity combine before sorting', () => {
  const s=fresh(); const list=s.search({...ask,city:'  prishtina  ',maxRateCents:7000,amenity:'Workspace',sort:'price'});
  assert.deepEqual(list.map(a=>a.id),['atrium']); assert.equal(list[0].totalCents,20400);
  assert.equal(s.search({...ask,guestCount:19}).length,0);
  assert.throws(()=>s.reserve({...ask,guestCount:3}),code('INVALID_INPUT'));
});
test('three strategies order the same matches and keep a deterministic tie break', () => {
  const s=fresh();const query=sort=>s.search({...ask,sort}).map(a=>a.id);
  assert.equal(query('title')[0],'atrium');assert.equal(query('price')[0],'birch');
  assert.deepEqual(query('fit').slice(0,2),['atrium','birch']);
  assert.deepEqual(query('price').sort(),query('fit').sort());
  assert.throws(()=>query('constructor'),code('INVALID_INPUT'));
});
test('role, owner and existence are checked in the service', () => {
  const s=fresh();
  assert.throws(()=>s.reserve({...ask,actorId:'arta'}),code('FORBIDDEN'));
  assert.throws(()=>s.reserve({...ask,apartmentId:'missing'}),code('NOT_FOUND'));
  assert.throws(()=>s.deactivateListing({...manager,actorId:'leon'}),code('FORBIDDEN'));
  assert.throws(()=>s.deactivateListing({...manager,actorId:'lira'}),code('FORBIDDEN'));
});
test('saved price survives changes; an old unconfirmed quote must be reviewed', () => {
  const s=fresh(); const booking=s.reserve(ask);
  s.saveListing({...owned(s),...manager,nightlyRateCents:8100});
  assert.equal(s.listReservations(ask)[0].totalCents,20400);
  assert.equal(s.listReservations(ask)[0].nightlyRateCents,6800);
  assert.equal(booking.totalCents,20400);
  assert.throws(()=>s.reserve({...ask,checkIn:'2026-12-15',checkOut:'2026-12-16'}),code('PRICE_CHANGED'));
});
test('cancellation checks owner, preserves history and releases dates exactly once', () => {
  const s=fresh(); const r=s.reserve(ask);
  assert.throws(()=>s.cancel({actorId:'ben',reservationId:r.id}),code('FORBIDDEN'));
  s.cancel({actorId:'lira',reservationId:r.id}); assert.ok(find(s));
  assert.equal(s.listReservations(ask)[0].status,'CANCELLED');
  assert.throws(()=>s.cancel({actorId:'lira',reservationId:r.id}),code('INVALID_STATE'));
});
test('same-day arrival can be reserved but cannot be cancelled on check-in', () => {
  const s=fresh();const r=s.reserve({...ask,checkIn:options.today(),checkOut:'2026-11-30'});
  assert.throws(()=>s.cancel({...ask,reservationId:r.id}),code('INVALID_STATE'));
});
test('managers see only their apartments’ reservations; guests see their own', () => {
  const s=fresh();s.reserve(ask);
  assert.equal(s.listReservations({actorId:'arta'}).length,1);
  assert.equal(s.listReservations({actorId:'leon'}).length,0);
  assert.equal(s.listReservations({actorId:'ben'}).length,0);
});
test('closing a listing keeps history and booking-time price', () => {
  const s=fresh();s.reserve(ask);s.deactivateListing(manager);
  assert.equal(s.listReservations(ask)[0].status,'CONFIRMED');
  assert.equal(find(s,{checkIn:'2026-12-15',checkOut:'2026-12-16'}),undefined);
  assert.throws(()=>s.reserve({...ask,checkIn:'2026-12-15',checkOut:'2026-12-16'}),code('UNAVAILABLE'));
});
test('an existing booking protects its promised guest capacity', () => {
  const s=fresh();s.reserve(ask);
  assert.throws(()=>s.saveListing({...owned(s),...manager,capacity:1}),code('CONFLICT'));
});
test('a manager can create and edit a valid listing, including a decimal rate', () => {
  const s=fresh();const created=s.saveListing({...owned(s),actorId:'arta',title:'New studio',nightlyRateCents:4750});
  assert.equal(created.photo,null);
  const found=s.search(ask).find(a=>a.id===created.id);assert.equal(found.totalCents,14250);
  assert.throws(()=>s.saveListing({...owned(s),...manager,latitude:95}),code('INVALID_INPUT'));
  assert.throws(()=>s.saveListing({...owned(s),...manager,capacity:0}),code('INVALID_INPUT'));
});
test('maintenance and confirmed bookings exclude each other in both directions', () => {
  const s=fresh();const b=s.addBlock(block);assert.equal(find(s),undefined);
  assert.throws(()=>s.reserve(ask),code('UNAVAILABLE'));
  assert.throws(()=>s.addBlock(block),code('CONFLICT'));
  assert.throws(()=>s.removeBlock({...manager,actorId:'leon',blockId:b.id}),code('FORBIDDEN'));
  s.removeBlock({...manager,blockId:b.id});assert.ok(find(s));s.reserve(ask);
  assert.throws(()=>s.addBlock(block),code('CONFLICT'));
});
test('adjacent maintenance intervals do not overlap a booking', () => {
  const s=fresh();s.addBlock({...block,checkIn:'2026-12-08',checkOut:ask.checkIn});
  assert.equal(s.reserve(ask).status,'CONFIRMED');
});
test('shortlists are personal, idempotent and removable after deactivation', () => {
  const s=fresh();s.setSaved({...ask,saved:true});s.setSaved({...ask,saved:true});
  assert.equal(s.workspace(ask).saved.length,1);assert.equal(s.workspace({actorId:'ben'}).saved.length,0);
  s.deactivateListing(manager);s.setSaved({...ask,saved:false});assert.equal(s.workspace(ask).saved.length,0);
});
test('a failed save leaves the previously accepted snapshot available', () => {
  class FailingStorage extends InMemoryStorageHandler {
    save(state) { if(this.fail) throw Error('disk unavailable'); super.save(state); }
  }
  const store = new FailingStorage();const s=new RentalService(store,options);const r=s.reserve(ask);
  store.fail=true;assert.throws(()=>s.cancel({...ask,reservationId:r.id}),code('STORAGE_ERROR'));
  assert.equal(s.listReservations(ask)[0].status,'CONFIRMED');assert.equal(find(s),undefined);
});
test('local mode reload reconstructs behavior and rejects corrupt JSON without overwriting it', () => {
  const bag=new Map(); const storage={getItem:k=>bag.get(k)??null,setItem:(k,v)=>bag.set(k,v)};
  const factory=new LocalRentalFactory(storage);
  const first=factory.createService(options); const r=first.reserve(ask);
  const second=factory.createService(options);
  assert.equal(find(second),undefined); second.cancel({...ask,reservationId:r.id});assert.ok(find(first));
  storage.setItem('banese.rentals.v1','broken');
  assert.throws(()=>second.search(ask),code('STORAGE_ERROR'));
  assert.equal(storage.getItem('banese.rentals.v1'),'broken');
});
test('factories create independent memory stores', () => {
  const a=fresh();a.reserve(ask);assert.equal(fresh().listReservations(ask).length,0);
});
test('all ten operations agree across the service, decorator and HTTP gateway', () => {
  for (const operation of operations) for (const proto of [RentalService.prototype,LoggingRentalServiceDecorator.prototype,HttpRentalGateway.prototype]) {
    assert.equal(typeof proto[operation],'function',operation);
  }
});
test('decorator forwards exactly once; log failure changes neither identity nor error', () => {
  for (const operation of operations) {
    let calls=0;const sentinel={id:'x'};const failure=new Error('original');let fail=false;let logs=0;
    const inner={ [operation](){calls++;if(fail) throw failure;return sentinel;} };
    const wrapped=new LoggingRentalServiceDecorator(inner,()=>{logs++;throw Error('sink');});
    assert.strictEqual(wrapped[operation]({}),sentinel);assert.equal(calls,1);
    fail=true;assert.throws(()=>wrapped[operation]({}),e=>e===failure);assert.equal(calls,2);
    assert.equal(logs,['workspace','search','listReservations'].includes(operation)?0:2);
  }
});
test('map adapter gives coordinate URLs with or without an embed key', () => {
  const a=owned(fresh());const plain=new GoogleMapsAdapter().describe(a);
  assert.equal(plain.embed,null);assert.equal(new URL(plain.search).searchParams.get('query'),'42.6612,21.1621');
  assert.equal(new URL(plain.directions).searchParams.get('destination'),plain.point);
  const url=new URL(new GoogleMapsAdapter('test-key').describe(a).embed);
  assert.equal(url.pathname,'/maps/embed/v1/view');assert.equal(url.searchParams.get('key'),'test-key');
  assert.equal(url.searchParams.get('center'),plain.point);
});
test('change feed unsubscribes and isolates a failing observer', async () => {
  const feed=new ChangeFeed();const seen=[];
  const stop=feed.subscribe(e=>seen.push(e));feed.subscribe(()=>{throw Error('observer');});
  const results=await feed.publish('saved');stop();await feed.publish('later');
  assert.deepEqual(seen,['saved']);assert.equal(results[1].status,'rejected');
});
