export const operations = Object.freeze([
  'workspace','search','listReservations','reserve','cancel','saveListing','deactivateListing','addBlock','removeBlock','setSaved'
]);

// RentalOperations is a structural JavaScript contract. Reads simply pass through.
export class LoggingRentalServiceDecorator {
  constructor(inner, sink = entry => console.info('[rental]', entry)) { this.inner = inner; this.sink = sink; }

  write(entry) { try { this.sink(entry); } catch { /* Diagnostics cannot change a booking outcome. */ } }
  mutation(action, request) {
    let result;
    try { result = this.inner[action](request); }
    catch (error) {
      this.write({ action, outcome: error.code || 'ERROR', id: request.reservationId || request.apartmentId || null });
      throw error;
    }
    this.write({ action, outcome: 'OK', id: result.id });
    return result;
  }
  workspace(r) { return this.inner.workspace(r); }
  search(r) { return this.inner.search(r); }
  listReservations(r) { return this.inner.listReservations(r); }
  reserve(r) { return this.mutation('reserve', r); }
  cancel(r) { return this.mutation('cancel', r); }
  saveListing(r) { return this.mutation('saveListing', r); }
  deactivateListing(r) { return this.mutation('deactivateListing', r); }
  addBlock(r) { return this.mutation('addBlock', r); }
  removeBlock(r) { return this.mutation('removeBlock', r); }
  setSaved(r) { return this.mutation('setSaved', r); }
}
