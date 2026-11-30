import { RentalError } from './domain.js';
import { initialSnapshot } from './seed.js';

export function storageFailure() {
  return new RentalError('STORAGE_ERROR', 'Storage could not complete the operation. Refresh and try again.');
}

function storageIO(operation) {
  try { return operation(); }
  catch { throw storageFailure(); }
}

export class StorageHandler {
  read() {
    const state = storageIO(() => this.load());
    if (state === null) return initialSnapshot();
    if (state?.version !== 1 || !['users','apartments','reservations','blocks','saved'].every(k => Array.isArray(state[k]))) {
      throw new RentalError('STORAGE_ERROR', 'The saved rental data has an unsupported format.');
    }
    return state;
  }

  update(change) {
    // load() always returns detached data. A rejected change or failed save is never published.
    const candidate = this.read();
    const result = change(candidate);
    storageIO(() => this.save(candidate));
    return result;
  }
}

export class InMemoryStorageHandler extends StorageHandler {
  #snapshot = null;
  load() { return structuredClone(this.#snapshot); }
  save(snapshot) { this.#snapshot = structuredClone(snapshot); }
}

export class LocalStorageHandler extends StorageHandler {
  constructor(browserStorage) { super(); this.browserStorage = browserStorage; }
  load() {
    const text = this.browserStorage.getItem('banese.rentals.v1');
    return text === null ? null : JSON.parse(text);
  }
  save(snapshot) { this.browserStorage.setItem('banese.rentals.v1', JSON.stringify(snapshot)); }
}
