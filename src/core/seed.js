export const profiles = Object.freeze([
  { id: 'lira', name: 'Lira Krasniqi', role: 'GUEST' },
  { id: 'ben', name: 'Ben Gashi', role: 'GUEST' },
  { id: 'arta', name: 'Arta Dema', role: 'MANAGER' },
  { id: 'leon', name: 'Leon Kola', role: 'MANAGER' }
]);

// Fictional listings. Pins identify an approximate neighbourhood for the class demo.
const catalogue = [
  ['atrium', 'Atrium Loft', 'Prishtina', 'City Centre', 2, 6800, 42.6612, 21.1621, 'arta', '1571460', ['Wi-Fi','Kitchen','Workspace'], 'An open living room, a deep reading sofa and a quiet desk for a city stay.'],
  ['terrace', 'Terrace House', 'Prizren', 'Shadërvan', 4, 8900, 42.2098, 20.7407, 'leon', '1643383', ['Wi-Fi','Kitchen','Balcony'], 'An airy family apartment with space to share a meal after a walk by the river.'],
  ['birch', 'Birch Studio', 'Peja', 'Karagaç', 2, 4600, 42.6515, 20.2913, 'arta', '271816', ['Wi-Fi','Kitchen','Parking'], 'A compact studio with a bright lounge near the edge of town.'],
  ['garden', 'Garden Residence', 'Prishtina', 'Arbëria', 5, 10400, 42.6666, 21.1464, 'arta', '276724', ['Wi-Fi','Parking','Balcony','Kitchen'], 'A generous sitting room and balcony for a longer stay with friends.'],
  ['stone', 'Stonebridge Flat', 'Prizren', 'Old Town', 3, 5700, 42.2107, 20.7382, 'leon', '1454806', ['Wi-Fi','Workspace','Air conditioning'], 'A central base with a separate workspace and a short walk to the old town.'],
  ['ridge', 'Ridge Apartment', 'Peja', 'City Centre', 4, 7400, 42.6604, 20.2899, 'leon', '1080721', ['Kitchen','Parking','Air conditioning'], 'A light-filled apartment with a full kitchen and space for four guests.']
];

export function initialSnapshot() {
  return { version: 1, users: structuredClone(profiles), apartments: catalogue.map(
    ([id,title,city,area,capacity,nightlyRateCents,latitude,longitude,managerId,photo,amenities,description]) =>
      ({ id,title,city,area,capacity,nightlyRateCents,latitude,longitude,managerId,photo,
        amenities: [...amenities],description,active: true })
  ), reservations: [], blocks: [], saved: [] };
}
