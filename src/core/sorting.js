// A Strategy can be a function. Each comparator accepts the same pair of apartment records.
const byTitle = (a, b) => a.title.localeCompare(b.title, 'en') || a.id.localeCompare(b.id);
export const sortStrategies = Object.freeze({
  title: byTitle,
  price: (a, b) => a.nightlyRateCents - b.nightlyRateCents || byTitle(a, b),
  fit: (a, b) => a.capacity - b.capacity || byTitle(a, b)
});
