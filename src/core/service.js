import { Apartment, Reservation, DateRange, requireRule, whole, shortText, todayInKosovo, AMENITIES } from './domain.js';
import { sortStrategies } from './sorting.js';

function findById(records, id, label) {
  const item = records.find(record => record.id === id);
  requireRule(item, 'NOT_FOUND', label + ' could not be found.');
  return item;
}
function actor(state, actorId, role) {
  const user = findById(state.users, actorId, 'Demo profile');
  requireRule(!role || user.role === role, 'FORBIDDEN', 'Switch to a ' + role?.toLowerCase() + ' profile for this action.');
  return user;
}
function ownedListing(state, request) {
  const manager = actor(state, request.actorId, 'MANAGER');
  const apartment = findById(state.apartments, request.apartmentId, 'Apartment');
  requireRule(apartment.managerId === manager.id, 'FORBIDDEN', 'This apartment belongs to another manager.');
  return apartment;
}
function freeFor(state, apartmentId, stay) {
  return !state.reservations.some(r => r.apartmentId === apartmentId && new Reservation(r).blocks(stay)) &&
    !state.blocks.some(b => b.apartmentId === apartmentId && new DateRange(b.checkIn, b.checkOut).overlaps(stay));
}

export class RentalService {
  constructor(storage, { today = todayInKosovo, makeId = () => globalThis.crypto.randomUUID() } = {}) {
    this.storage = storage;
    this.today = today;
    this.makeId = makeId;
  }

  workspace({ actorId }) {
    const state = this.storage.read();
    const profile = actor(state, actorId);
    const owned = state.apartments.filter(a => a.managerId === profile.id);
    const saved = state.saved.filter(s => s.guestId === profile.id).map(s => s.apartmentId);
    return { profile, profiles: state.users, today: this.today(), owned,
      saved: state.apartments.filter(a => saved.includes(a.id)),
      blocks: state.blocks.filter(b => owned.some(a => a.id === b.apartmentId)),
      cities: [...new Set(state.apartments.filter(a => a.active).map(a => a.city))].sort() };
  }

  search(criteria) {
    const state = this.storage.read();
    const stay = DateRange.upcoming(criteria, this.today());
    const count = whole(criteria.guestCount, 1, 20, 'Choose 1–20 guests.');
    const { city = '', amenity = '', maxRateCents = null, sort = 'title' } = criteria;
    requireRule(typeof city === 'string' && (!amenity || AMENITIES.includes(amenity)) &&
      Object.hasOwn(sortStrategies, sort), 'INVALID_INPUT', 'Choose a valid city, amenity and sort order.');
    if (maxRateCents !== null) whole(maxRateCents, 1, 1_000_000, 'Enter a positive nightly budget up to €10,000.');
    return state.apartments.map(row => new Apartment(row)).filter(a =>
      a.active && (!city || a.city.toLowerCase() === city.trim().toLowerCase()) && a.canAccommodate(count) &&
      (!amenity || a.amenities.includes(amenity)) && (maxRateCents === null || a.nightlyRateCents <= maxRateCents) &&
      freeFor(state, a.id, stay)
    ).map(a => ({ ...a, nights: stay.nights(), totalCents: a.quote(stay) })).sort(sortStrategies[sort]);
  }

  reserve(request) {
    return this.storage.update(state => {
      const guest = actor(state, request.actorId, 'GUEST');
      const apartment = new Apartment(findById(state.apartments, request.apartmentId, 'Apartment'));
      const stay = DateRange.upcoming(request, this.today());
      const count = whole(request.guestCount, 1, 20, 'Choose 1–20 guests.');
      requireRule(apartment.active && freeFor(state, apartment.id, stay), 'UNAVAILABLE',
        'These dates are no longer available. Search again to see other stays.');
      requireRule(apartment.canAccommodate(count), 'INVALID_INPUT', 'This apartment cannot fit the guest count.');
      requireRule(apartment.nightlyRateCents === request.expectedNightlyRateCents, 'PRICE_CHANGED',
        'The nightly price has changed. Search again to review the new total.');
      const reservation = new Reservation({ id: this.makeId(), apartmentId: apartment.id, guestId: guest.id,
        guestCount: count, ...stay, nightlyRateCents: apartment.nightlyRateCents,
        totalCents: apartment.quote(stay), status: 'CONFIRMED' });
      state.reservations.push(reservation);
      return reservation;
    });
  }

  listReservations({ actorId }) {
    const state = this.storage.read();
    const user = actor(state, actorId);
    return state.reservations.flatMap(record => {
      const apartment = findById(state.apartments, record.apartmentId, 'Apartment');
      const visible = user.role === 'GUEST' ? record.guestId === user.id : apartment.managerId === user.id;
      if (!visible) return [];
      return [{ ...record, apartment, guestName: findById(state.users, record.guestId, 'Guest').name,
        canCancel: user.role === 'GUEST' && new Reservation(record).canCancel(this.today()) }];
    }).sort((a,b) => a.checkIn.localeCompare(b.checkIn) || a.id.localeCompare(b.id));
  }

  cancel(request) {
    return this.storage.update(state => {
      const user = actor(state, request.actorId, 'GUEST');
      const record = findById(state.reservations, request.reservationId, 'Reservation');
      requireRule(record.guestId === user.id, 'FORBIDDEN', 'You can cancel only your own reservation.');
      const changed = new Reservation(record).cancel(this.today());
      Object.assign(record, changed);
      return record;
    });
  }

  saveListing(request) {
    return this.storage.update(state => {
      const manager = actor(state, request.actorId, 'MANAGER');
      const details = Apartment.details(request);
      if (request.apartmentId) {
        const existing = ownedListing(state, request);
        requireRule(!state.reservations.some(r => r.apartmentId === existing.id && r.status === 'CONFIRMED' &&
          r.checkOut > this.today() && r.guestCount > details.capacity), 'CONFLICT',
          'A current or upcoming confirmed stay needs more capacity.');
        Object.assign(existing, details);
        return existing;
      }
      const apartment = { id: this.makeId(), managerId: manager.id, active: true, photo: null, ...details };
      state.apartments.push(apartment);
      return apartment;
    });
  }

  deactivateListing(request) {
    return this.storage.update(state => {
      const apartment = ownedListing(state, request);
      apartment.active = false;
      return apartment;
    });
  }

  addBlock(request) {
    return this.storage.update(state => {
      const apartment = ownedListing(state, request);
      requireRule(apartment.active, 'INVALID_STATE', 'This listing is inactive.');
      const stay = DateRange.upcoming(request, this.today());
      requireRule(freeFor(state, apartment.id, stay), 'CONFLICT', 'This period overlaps a confirmed stay or another block.');
      const block = { id: this.makeId(), apartmentId: apartment.id, ...stay, reason: shortText(request.reason, 100, 'Reason') };
      state.blocks.push(block);
      return block;
    });
  }

  removeBlock(request) {
    return this.storage.update(state => {
      const apartment = ownedListing(state, request);
      const block = findById(state.blocks, request.blockId, 'Maintenance block');
      requireRule(block.apartmentId === apartment.id, 'FORBIDDEN', 'This block belongs to another listing.');
      state.blocks = state.blocks.filter(b => b.id !== block.id);
      return block;
    });
  }

  setSaved(request) {
    return this.storage.update(state => {
      const guest = actor(state, request.actorId, 'GUEST');
      const apartment = findById(state.apartments, request.apartmentId, 'Apartment');
      requireRule(typeof request.saved === 'boolean', 'INVALID_INPUT', 'Choose whether to save the listing.');
      requireRule(apartment.active || !request.saved, 'UNAVAILABLE', 'This listing is inactive.');
      state.saved = state.saved.filter(s => s.guestId !== guest.id || s.apartmentId !== apartment.id);
      if (request.saved) state.saved.push({ guestId: guest.id, apartmentId: apartment.id });
      return { id: apartment.id, saved: request.saved };
    });
  }
}
