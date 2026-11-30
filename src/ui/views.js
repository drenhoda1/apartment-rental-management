import { AMENITIES, DateRange, addDays } from '../core/domain.js';

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
const e = escapeHtml;
const currency = new Intl.NumberFormat('en-IE', { style:'currency', currency:'EUR', minimumFractionDigits:0, maximumFractionDigits:2 });
const fractionalCurrency = new Intl.NumberFormat('en-IE', { style:'currency', currency:'EUR' });
export const money = cents => (cents % 100 === 0 ? currency : fractionalCurrency).format(cents / 100);
const dateFormat = new Intl.DateTimeFormat('en-GB', { day:'numeric', month:'short', year:'numeric', timeZone:'UTC' });
export const dayText = value => dateFormat.format(new Date(value + 'T00:00:00Z'));
const selected = (a,b) => a === b ? ' selected' : '';
const options = (values,current) => values.map(v => `<option${selected(v,current)}>${e(v)}</option>`).join('');
const knownPhotos = new Set(['1571460','1643383','271816','276724','1454806','1080721']);
const photo = a => knownPhotos.has(a.photo)
  ? `<img src="/assets/${a.photo}.jpg" alt="" loading="lazy">`
  : '<div class="no-photo">Photo unavailable</div>';
const tag = value => `<span class="tag">${e(value)}</span>`;
const dateInput = (name,label,value,min) => `<label>${label}<input name="${name}" type="date" value="${e(value)}" min="${e(min)}" required></label>`;
const button = (action,id,label,css='secondary') => `<button class="${css}" data-action="${action}" data-id="${e(id)}">${label}</button>`;
const empty = (title,text) => `<section class="empty"><h2>${e(title)}</h2><p>${e(text)}</p></section>`;
const pageTitle = (title,detail='') => `<header class="page-title"><h1>${e(title)}</h1>${detail ? '<p>'+e(detail)+'</p>' : ''}</header>`;
const panelHead = title => `<div class="dialog-head"><h2 id="dialog-title">${e(title)}</h2><button type="button" class="close" aria-label="Close dialog" data-action="close">×</button></div>`;

function card(a, model) {
  const isSaved = model.workspace.saved.some(item => item.id === a.id);
  return `<article class="card"><div class="card-photo">${photo(a)}
    <button class="heart" data-action="save" data-id="${e(a.id)}" aria-label="${isSaved?'Remove':'Save'} ${e(a.title)}${isSaved?' from saved stays':''}" aria-pressed="${isSaved}">${isSaved?'♥':'♡'}</button></div>
    <div class="card-copy"><p class="place">${e(a.city)} <span> / </span> ${e(a.area)}</p><h3>${e(a.title)}</h3>
    <p class="muted">Up to ${a.capacity} guests · ${e(a.amenities.slice(0,2).join(' · ') || 'Entire apartment')}</p>
    <div class="card-bottom"><span><b>${money(a.nightlyRateCents)}</b> / night</span>
    ${a.active ? button('detail',a.id,'View stay →','link') : tag('Inactive')}</div></div></article>`;
}

function searchForm(model) {
  const c = model.criteria;
  const w = model.workspace;
  const budget = c.maxRateCents === null ? '' : c.maxRateCents / 100;
  return `<form id="search-form" class="searchbox"><div class="search-primary">
    <label>Destination<select name="city"><option value="">All cities</option>${options([...new Set([...w.cities,...(c.city?[c.city]:[])])],c.city)}</select></label>
    ${dateInput('checkIn','Check-in',c.checkIn,w.today)}${dateInput('checkOut','Checkout',c.checkOut,addDays(c.checkIn,1))}
    <label>Guests<input type="number" name="guestCount" min="1" max="20" value="${c.guestCount}" required></label>
    <button class="primary" type="submit">Search stays <span>↗</span></button></div>
    <div class="search-secondary"><label>Amenity<select name="amenity"><option value="">Any amenity</option>${options(AMENITIES,c.amenity)}</select></label>
    <label>Max € / night<input type="number" name="budget" placeholder="Any price" value="${budget}" min="0.01" max="10000" step="0.01"></label>
    <label>Sort by<select name="sort"><option value="title"${selected(c.sort,'title')}>Apartment name</option><option value="price"${selected(c.sort,'price')}>Lowest price</option><option value="fit"${selected(c.sort,'fit')}>Smallest fit</option></select></label></div>
  </form>`;
}

function explore(model) {
  return `<section class="hero"><div><h1>Find a place<br>in <em>Kosovo.</em></h1>
    <p>Entire apartments in Prishtina, Prizren and Peja.</p></div></section>
    <div class="content-wrap explore-content">${searchForm(model)}
    <section><div class="section-head"><h2>Available apartments</h2><span>${model.results.length} ${model.results.length===1?'stay':'stays'}</span></div>
    ${model.results.length ? '<div class="grid">'+model.results.map(a => card(a,model)).join('')+'</div>' :
      empty('No stays match this search','Try other dates, a higher nightly budget or a different city.')}</section></div>`;
}

function reservations(model) {
  const manager = model.workspace.profile.role === 'MANAGER';
  return `<div class="content-wrap">${pageTitle(manager?'Guest reservations':'My trips',
    manager?'Bookings for the apartments you manage.':'Your booking history, dates and agreed prices.')}
    ${model.trips.length ? '<div class="ledger">'+model.trips.map(r =>
      `<article class="ledger-row"><div><p class="place">${e(r.apartment.city)} · ${e(r.apartment.area)}</p><h3>${e(r.apartment.title)}</h3>
      <p>${dayText(r.checkIn)} – ${dayText(r.checkOut)} · ${r.guestCount} guest${r.guestCount===1?'':'s'}${manager?' · '+e(r.guestName):''}</p>
      <p class="ref">Booking ${e(r.id.slice(0,8))} · ${money(r.nightlyRateCents)} / night at booking</p></div>
      <div class="row-actions">${tag(r.status==='CONFIRMED'?'Confirmed':'Cancelled')}<b>${money(r.totalCents)}</b>
      ${r.canCancel?button('ask-cancel',r.id,'Cancel stay','link'):''}</div></article>`).join('')+'</div>' :
      empty('No reservations yet',manager?'Confirmed and cancelled guest bookings will appear here.':'Choose an available apartment in Explore to book your first stay.')}</div>`;
}

function managerView(model) {
  const w = model.workspace;
  const confirmed = model.trips.filter(r => r.status === 'CONFIRMED');
  return `<div class="content-wrap">${pageTitle('Manager workspace',w.profile.name + ' · Listing and availability management')}
    <div class="stats"><div><strong>${w.owned.filter(a=>a.active).length}</strong>Active listings</div><div><strong>${confirmed.length}</strong>Confirmed stays</div>
    <div><strong>${money(confirmed.reduce((n,r)=>n+r.totalCents,0))}</strong>Confirmed booking value</div></div>
    <div class="section-head"><h2>Your apartments</h2>${button('new','','Add listing','primary')}</div>
    <div class="ledger">${w.owned.map(a => `<article class="ledger-row"><div><p class="place">${e(a.city)} / ${e(a.area)}</p><h3>${e(a.title)}</h3>
    <p>${money(a.nightlyRateCents)} / night · Up to ${a.capacity} guests · ${a.active?'Active':'Inactive'}</p></div>
    <div class="row-actions horizontal">${button('edit',a.id,'Edit')}${a.active?button('block-form',a.id,'Block dates')+button('ask-deactivate',a.id,'Deactivate','link'):''}</div></article>`).join('')}</div>
    <div class="section-head"><h2>Maintenance blocks</h2></div>
    ${w.blocks.length ? '<div class="ledger">'+w.blocks.map(b=>`<article class="ledger-row"><div><h3>${e(w.owned.find(a=>a.id===b.apartmentId)?.title)}</h3>
      <p>${dayText(b.checkIn)} – ${dayText(b.checkOut)} · ${e(b.reason)}</p></div>${button('ask-release',b.id,'Release dates')}</article>`).join('')+'</div>' :
      empty('No blocked dates','Use Block dates on a listing to keep guests from booking a maintenance period.')}</div>`;
}

export class RentalRenderer {
  constructor() {
    this.content = document.querySelector('#content');
    this.sheet = document.querySelector('#sheet');
    this.sheet.addEventListener('close', () => {
      if (this.lastFocus?.isConnected) this.lastFocus.focus();
      else this.content.focus({ preventScroll:true });
    });
  }
  announce(message) { document.querySelector('#notice').textContent = message; }
  error(message) {
    const node = this.sheet.open ? this.sheet.querySelector('[role="alert"]') : document.querySelector('#error');
    if (node) node.textContent = message;
  }
  clearErrors() {
    document.querySelector('#error').textContent = '';
    const inner = this.sheet.querySelector('[role="alert"]');
    if (inner) inner.textContent = '';
  }
  render(model) {
    const w = model.workspace;
    const actions = w.profile.role==='MANAGER' ? [['manage','Workspace'],['trips','Reservations']] :
      [['explore','Explore'],['saved','Saved'],['trips','My trips']];
    document.querySelector('#navigation').innerHTML = actions.map(([id,title])=>`<button data-view="${id}"${id===model.view?' aria-current="page"':''}>${title}</button>`).join('');
    const select = document.querySelector('#actor');
    select.innerHTML = w.profiles.map(u=>`<option value="${e(u.id)}"${selected(u.id,w.profile.id)}>${e(u.name)} · ${u.role==='GUEST'?'Guest':'Manager'}</option>`).join('');
    select.disabled = false;
    if (model.view==='explore') this.content.innerHTML = explore(model);
    if (model.view==='manage') this.content.innerHTML = managerView(model);
    if (model.view==='trips') this.content.innerHTML = reservations(model);
    if (model.view==='saved') this.content.innerHTML = `<div class="content-wrap">${pageTitle('Saved stays','Your shortlist of apartments.')}
      ${w.saved.length ? '<div class="grid">'+w.saved.map(a=>card(a,model)).join('')+'</div>' : empty('Your shortlist is empty','Use the heart on any apartment to save it here.')}</div>`;
  }

  dialog(title, body) {
    if (!this.sheet.open) this.lastFocus = document.activeElement;
    this.sheet.querySelector('#sheet-inner').innerHTML = panelHead(title) + '<p class="dialog-alert" role="alert"></p>' + body;
    if (!this.sheet.open) this.sheet.showModal();
  }
  close() { if (this.sheet.open) this.sheet.close(); }

  detail(a, model, maps) {
    const c = model.criteria;
    const stay = new DateRange(c.checkIn,c.checkOut);
    const nights = stay.nights();
    const available = model.results.some(item => item.id===a.id);
    this.dialog(a.title, `<div class="detail-photo">${photo(a)}</div><p class="place">${e(a.city)} / ${e(a.area)}</p><p>${e(a.description)}</p>
    <div class="tags">${a.amenities.map(tag).join('')}</div><h3>Your stay</h3><p>${dayText(c.checkIn)} – ${dayText(c.checkOut)} · ${c.guestCount} guest${c.guestCount===1?'':'s'}</p>
    <div class="quote"><span>${nights} night${nights===1?'':'s'} × ${money(a.nightlyRateCents)}</span><strong>${money(nights*a.nightlyRateCents)}</strong></div>
    ${available?button('reserve',a.id,'Confirm reservation','primary wide'):'<p>Use Explore to find this apartment for available dates and matching filters.</p>'}
    <h3>Neighbourhood map</h3><p class="muted">Approximate demo location · ${e(maps.point)}</p>
    ${maps.embed?`<iframe class="map" title="Neighbourhood map for ${e(a.title)}" src="${e(maps.embed)}" referrerpolicy="strict-origin-when-cross-origin" loading="lazy" allowfullscreen></iframe>`:''}
    <div class="map-links"><a class="secondary" href="${e(maps.search)}" target="_blank" rel="noopener">Open Google Maps ↗</a>
    <a class="link" href="${e(maps.directions)}" target="_blank" rel="noopener">Directions ↗</a></div>`);
  }

  confirm(title, text, action, id, label) {
    this.dialog(title, `<p>${e(text)}</p><div class="dialog-actions">${button('close','','Go back')}${button(action,id,e(label),'primary')}</div>`);
  }

  blockForm(a,model) {
    this.dialog('Block dates for '+a.title, `<form id="block-form" data-id="${e(a.id)}" class="edit-form">
    ${dateInput('checkIn','First blocked night',model.criteria.checkIn,model.workspace.today)}
    ${dateInput('checkOut','Available again on',model.criteria.checkOut,addDays(model.criteria.checkIn,1))}
    <label class="span">Reason<input name="reason" maxlength="100" required placeholder="e.g. Kitchen repairs"></label>
    <button class="primary span">Save maintenance block</button></form>`);
  }

  listingForm(a={}) {
    const input = (name,label,value='',props='') => `<label>${label}<input name="${name}" value="${e(value)}" ${props} required></label>`;
    this.dialog(a.id?'Edit '+a.title:'Add a listing', `<form id="listing-form" data-id="${e(a.id)}" class="edit-form">
    ${input('title','Listing name',a.title,'maxlength="80"')}${input('city','City',a.city,'maxlength="60"')}
    ${input('area','Neighbourhood',a.area,'maxlength="90"')}${input('capacity','Guest capacity',a.capacity,'type="number" min="1" max="20"')}
    ${input('rate','Nightly price (€)',a.nightlyRateCents ? a.nightlyRateCents/100 : '', 'type="number" min="0.01" max="10000" step="0.01"')}
    <label class="span">Description<textarea name="description" required maxlength="450">${e(a.description)}</textarea></label>
    ${input('latitude','Latitude',a.latitude,'type="number" min="-90" max="90" step="any"')}${input('longitude','Longitude',a.longitude,'type="number" min="-180" max="180" step="any"')}
    <fieldset class="span"><legend>Amenities</legend>${AMENITIES.map(v=>`<label class="check"><input type="checkbox" name="amenities" value="${e(v)}"${a.amenities?.includes(v)?' checked':''}>${e(v)}</label>`).join('')}</fieldset>
    <button class="primary span" type="submit">Save listing</button></form>`);
  }
}
