export class RentalError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'RentalError';
    this.code = code;
  }
}

export function requireRule(condition, code, message) {
  if (!condition) throw new RentalError(code, message);
}

const dayMs = 86_400_000;

function utcMidnight(iso) {
  requireRule(typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso),
    'INVALID_INPUT', 'Enter a date in year-month-day format.');
  const time = Date.parse(iso + 'T00:00:00Z');
  requireRule(Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === iso,
    'INVALID_INPUT', 'One of the dates does not exist.');
  return time;
}

export function todayInKosovo(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Belgrade', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(now);
  const part = type => parts.find(item => item.type === type).value;
  return [part('year'), part('month'), part('day')].join('-');
}

export function addDays(iso, count) {
  return new Date(utcMidnight(iso) + count * dayMs).toISOString().slice(0, 10);
}

export class DateRange {
  constructor(checkIn, checkOut) {
    const start = utcMidnight(checkIn);
    const end = utcMidnight(checkOut);
    requireRule(end > start, 'INVALID_INPUT', 'Checkout must be after check-in.');
    this.checkIn = checkIn;
    this.checkOut = checkOut;
    Object.freeze(this);
  }

  static upcoming(request, today) {
    const stay = new DateRange(request.checkIn, request.checkOut);
    requireRule(stay.checkIn >= today, 'INVALID_INPUT', 'Check-in cannot be in the past.');
    return stay;
  }

  nights() { return (utcMidnight(this.checkOut) - utcMidnight(this.checkIn)) / dayMs; }
  overlaps(other) { return this.checkIn < other.checkOut && other.checkIn < this.checkOut; }
}

export const AMENITIES = Object.freeze(['Wi-Fi', 'Kitchen', 'Balcony', 'Parking', 'Workspace', 'Air conditioning']);

export function whole(value, min, max, message) {
  requireRule(Number.isSafeInteger(value) && value >= min && value <= max, 'INVALID_INPUT', message);
  return value;
}

export function shortText(value, max, label) {
  requireRule(typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max,
    'INVALID_INPUT', label + ' must contain 1 to ' + max + ' characters.');
  return value.trim();
}

function coordinate(value, max, label) {
  requireRule(typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= max,
    'INVALID_INPUT', 'Enter a valid ' + label + '.');
  return value;
}

export class Apartment {
  constructor(record) { Object.assign(this, record); }

  static details(data) {
    const amenities = data.amenities;
    requireRule(Array.isArray(amenities) && amenities.every(item => AMENITIES.includes(item)),
      'INVALID_INPUT', 'Choose amenities from the list.');
    return {
      title: shortText(data.title, 80, 'Title'), city: shortText(data.city, 60, 'City'),
      area: shortText(data.area, 90, 'Neighbourhood'), description: shortText(data.description, 450, 'Description'),
      capacity: whole(data.capacity, 1, 20, 'Capacity must be 1–20 guests.'),
      nightlyRateCents: whole(data.nightlyRateCents, 1, 1_000_000, 'Nightly price must be €0.01–€10,000.'),
      latitude: coordinate(data.latitude, 90, 'latitude'), longitude: coordinate(data.longitude, 180, 'longitude'),
      amenities: [...new Set(amenities)]
    };
  }

  canAccommodate(count) { return count >= 1 && count <= this.capacity; }
  quote(stay) { return this.nightlyRateCents * stay.nights(); }
}

export class Reservation {
  constructor(record) { Object.assign(this, record); }
  blocks(stay) {
    return this.status === 'CONFIRMED' && new DateRange(this.checkIn, this.checkOut).overlaps(stay);
  }
  canCancel(today) { return this.status === 'CONFIRMED' && today < this.checkIn; }
  cancel(today) {
    requireRule(this.canCancel(today), 'INVALID_STATE', 'Only confirmed stays before check-in can be cancelled.');
    this.status = 'CANCELLED';
    return this;
  }
}
