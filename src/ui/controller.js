import { addDays } from '../core/domain.js';
import { ChangeFeed } from './integrations.js';

export class RentalController {
  constructor(service, renderer, maps, actorId) {
    this.service = service;
    this.renderer = renderer;
    this.maps = maps;
    this.actorId = actorId;
    this.model = { view:'explore', criteria:null, results:[], trips:[], workspace:null };
    this.changes = new ChangeFeed();
    this.changes.subscribe(event => this.renderer.announce(event.message));
    this.changes.subscribe(() => this.refresh());
    this.busy = false;
  }

  async refresh() {
    const params = { actorId:this.actorId };
    const w = await this.service.workspace(params);
    const model = this.model;
    if (!model.criteria) model.criteria = { checkIn:addDays(w.today,1), checkOut:addDays(w.today,3),
      guestCount:2, city:'', amenity:'', maxRateCents:null, sort:'title' };
    // Midnight or a later return to an open tab can make old search dates stale.
    if (model.criteria.checkIn < w.today) {
      model.criteria.checkIn = addDays(w.today,1);
      model.criteria.checkOut = addDays(w.today,3);
    }
    if (w.profile.role === 'MANAGER' && !['manage','trips'].includes(model.view)) model.view = 'manage';
    if (w.profile.role === 'GUEST' && model.view === 'manage') model.view = 'explore';
    const [trips,results] = await Promise.all([this.service.listReservations(params),
      w.profile.role === 'GUEST' ? this.service.search(model.criteria) : []]);
    Object.assign(model, { workspace:w, trips, results });
    this.renderer.render(model);
  }

  async act(action) {
    if (this.busy) return;
    this.busy = true;
    document.body.setAttribute('aria-busy','true');
    this.renderer.clearErrors();
    try { await action(); }
    catch (error) { this.renderer.error(error.message); }
    finally {
      this.busy = false;
      document.body.removeAttribute('aria-busy');
    }
  }

  async commit(action, request, message, nextView) {
    try { await this.service[action]({ actorId:this.actorId, ...request }); }
    catch (error) {
      if (action === 'reserve' && ['UNAVAILABLE','PRICE_CHANGED'].includes(error.code)) {
        this.renderer.close();
        await this.refresh();
      }
      throw error;
    }
    this.renderer.close();
    if (nextView) this.model.view = nextView;
    const outcomes = await this.changes.publish({ action, message });
    if (outcomes.some(result => result.status === 'rejected')) {
      this.renderer.error('Your change was saved. Refresh the page to reload the view.');
    }
  }

  async changeActor(id) {
    const previous = this.actorId;
    const previousView = this.model.view;
    this.actorId = id;
    this.model.view = 'explore';
    try { await this.refresh(); }
    catch (error) {
      this.actorId = previous;
      this.model.view = previousView;
      document.querySelector('#actor').value = previous;
      throw error;
    }
    try { sessionStorage.setItem('banese.profile',id); } catch { /* The active tab can still switch profiles. */ }
    this.renderer.announce('');
  }

  async click(target) {
    const nav = target.closest('[data-view]');
    if (nav) {
      this.model.view = nav.dataset.view;
      await this.refresh();
      this.renderer.announce('');
      this.renderer.content.focus({ preventScroll:true });
      return;
    }
    const control = target.closest('[data-action]');
    if (!control) return;
    const { action, id } = control.dataset;
    const m = this.model;
    const w = m.workspace;
    const a = [...m.results,...w.saved,...w.owned].find(row => row.id === id);
    const block = w.blocks.find(row => row.id === id);
    switch (action) {
      case 'close': this.renderer.close(); break;
      case 'detail': this.renderer.detail(a,m,this.maps.describe(a)); break;
      case 'reserve':
        await this.commit('reserve',{ apartmentId:id, checkIn:m.criteria.checkIn, checkOut:m.criteria.checkOut,
          guestCount:m.criteria.guestCount, expectedNightlyRateCents:a.nightlyRateCents },'Reservation confirmed.','trips'); break;
      case 'save': {
        const saved = !w.saved.some(row => row.id===id);
        await this.commit('setSaved',{ apartmentId:id,saved },saved?'Stay added to your shortlist.':'Stay removed from your shortlist.');
        break;
      }
      case 'ask-cancel': this.renderer.confirm('Cancel this stay?','The booking stays in your history and the dates become available again.','cancel',id,'Cancel reservation'); break;
      case 'cancel': await this.commit('cancel',{ reservationId:id },'Reservation cancelled.'); break;
      case 'new': this.renderer.listingForm(); break;
      case 'edit': this.renderer.listingForm(a); break;
      case 'block-form': this.renderer.blockForm(a,m); break;
      case 'ask-deactivate': this.renderer.confirm('Deactivate '+a.title+'?','Guests will no longer find it in search. Existing reservations will be kept.','deactivate',id,'Deactivate listing'); break;
      case 'deactivate': await this.commit('deactivateListing',{ apartmentId:id },'Listing deactivated.'); break;
      case 'ask-release': this.renderer.confirm('Release these dates?',block.reason+' will be removed from the availability calendar.','release',id,'Release block'); break;
      case 'release': await this.commit('removeBlock',{ apartmentId:block.apartmentId,blockId:id },'Maintenance dates released.'); break;
    }
  }

  async submit(form) {
    const fields = new FormData(form);
    const data = Object.fromEntries(fields);
    if (form.id === 'search-form') {
      const previous = this.model.criteria;
      this.model.criteria = { city:data.city, checkIn:data.checkIn, checkOut:data.checkOut, guestCount:Number(data.guestCount),
        amenity:data.amenity, sort:data.sort, maxRateCents:data.budget ? Math.round(Number(data.budget)*100) : null };
      try { await this.refresh(); }
      catch (error) { this.model.criteria = previous; throw error; }
      this.renderer.announce(this.model.results.length + ' matching apartments.');
      document.querySelector('.section-head')?.scrollIntoView({ block:'nearest' });
    } else if (form.id === 'block-form') {
      await this.commit('addBlock',{ ...data, apartmentId:form.dataset.id },'Maintenance dates blocked.');
    } else if (form.id === 'listing-form') {
      await this.commit('saveListing',{ ...data, apartmentId:form.dataset.id || undefined,
        capacity:Number(data.capacity), nightlyRateCents:Math.round(Number(data.rate)*100),
        latitude:Number(data.latitude), longitude:Number(data.longitude), amenities:fields.getAll('amenities') },'Listing saved.');
    }
  }

  bind() {
    document.addEventListener('click', evt => {
      if (evt.target.closest('[data-action],[data-view]')) this.act(() => this.click(evt.target));
    });
    document.addEventListener('submit', evt => {
      evt.preventDefault();
      this.act(() => this.submit(evt.target));
    });
    document.querySelector('#actor').addEventListener('change', evt => this.act(() => this.changeActor(evt.target.value)));
    document.addEventListener('change', evt => {
      if (evt.target.name !== 'checkIn' || !evt.target.value) return;
      const out = evt.target.form?.elements.checkOut;
      if (out) {
        out.min = addDays(evt.target.value,1);
        if (out.value <= evt.target.value) out.value = out.min;
      }
    });
  }
}
