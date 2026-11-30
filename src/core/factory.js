import { RentalService } from './service.js';
import { InMemoryStorageHandler, LocalStorageHandler } from './storage.js';

export class RentalFactory {
  createService(options) { return new RentalService(this.createStorage(), options); }
  createStorage() { throw new Error('A rental factory must implement createStorage().'); }
}
export class MemoryRentalFactory extends RentalFactory {
  createStorage() { return new InMemoryStorageHandler(); }
}
export class LocalRentalFactory extends RentalFactory {
  constructor(storage) { super(); this.storage = storage; }
  createStorage() { return new LocalStorageHandler(this.storage); }
}
