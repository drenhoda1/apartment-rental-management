import { RentalError } from '../core/domain.js';

export class HttpRentalGateway {
  async call(action, request) {
    let envelope;
    try {
      const response = await fetch('/api/' + action, { method:'POST',
        headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(request) });
      envelope = await response.json();
    } catch { throw new RentalError('NETWORK_ERROR', 'The server could not be reached. Refresh to check the latest saved state.'); }
    if (!envelope.ok) throw new RentalError(envelope.code, envelope.message || 'This request could not be completed.');
    return envelope.data;
  }
  workspace(r) { return this.call('workspace', r); }
  search(r) { return this.call('search', r); }
  listReservations(r) { return this.call('listReservations', r); }
  reserve(r) { return this.call('reserve', r); }
  cancel(r) { return this.call('cancel', r); }
  saveListing(r) { return this.call('saveListing', r); }
  deactivateListing(r) { return this.call('deactivateListing', r); }
  addBlock(r) { return this.call('addBlock', r); }
  removeBlock(r) { return this.call('removeBlock', r); }
  setSaved(r) { return this.call('setSaved', r); }
}

export class GoogleMapsAdapter {
  constructor(publicKey = '') { this.publicKey = publicKey; }
  describe(apartment) {
    const point = [apartment.latitude, apartment.longitude].join(',');
    const search = new URL('https://www.google.com/maps/search/');
    search.search = new URLSearchParams({ api:'1', query:point });
    const directions = new URL('https://www.google.com/maps/dir/');
    directions.search = new URLSearchParams({ api:'1', destination:point });
    let embed = null;
    if (this.publicKey) {
      const url = new URL('https://www.google.com/maps/embed/v1/view');
      url.search = new URLSearchParams({ key:this.publicKey, center:point, zoom:'15', maptype:'roadmap' });
      embed = url.href;
    }
    return { search:search.href, directions:directions.href, embed, point };
  }
}

export class ChangeFeed {
  #listeners = new Set();
  subscribe(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
  async publish(event) {
    return Promise.allSettled([...this.#listeners].map(listener => Promise.resolve().then(() => listener(event))));
  }
}
