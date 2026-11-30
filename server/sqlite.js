import { DatabaseSync } from 'node:sqlite';
import { StorageHandler, storageFailure } from '../src/core/storage.js';
import { RentalFactory } from '../src/core/factory.js';

export class SqliteStorageHandler extends StorageHandler {
  constructor(filename) {
    super();
    this.db = new DatabaseSync(filename);
    this.db.exec('PRAGMA busy_timeout = 5000');
    this.db.exec('CREATE TABLE IF NOT EXISTS rental_snapshot (id INTEGER PRIMARY KEY CHECK (id = 1), payload TEXT NOT NULL)');
    this.select = this.db.prepare('SELECT payload FROM rental_snapshot WHERE id = 1');
    this.upsert = this.db.prepare('INSERT INTO rental_snapshot(id, payload) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload');
  }

  load() {
    const row = this.select.get();
    return row ? JSON.parse(row.payload) : null;
  }
  save(snapshot) { this.upsert.run(JSON.stringify(snapshot)); }

  update(change) {
    try { this.db.exec('BEGIN IMMEDIATE'); }
    catch { throw storageFailure(); }
    try {
      const result = super.update(change);
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK');
      if (error.name === 'RentalError') throw error;
      throw storageFailure();
    }
  }
  close() { this.db.close(); }
}

export class SqliteRentalFactory extends RentalFactory {
  constructor(filename) { super(); this.filename = filename; }
  createStorage() { return new SqliteStorageHandler(this.filename); }
}
