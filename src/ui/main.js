import { profiles } from '../core/seed.js';
import { MemoryRentalFactory, LocalRentalFactory } from '../core/factory.js';
import { LoggingRentalServiceDecorator } from '../core/logging.js';
import { GoogleMapsAdapter, HttpRentalGateway } from './integrations.js';
import { RentalController } from './controller.js';
import { RentalRenderer } from './views.js';

async function start() {
  const params = new URLSearchParams(location.search);
  const mode = params.get('mode');
  let service = new HttpRentalGateway();
  let label = 'Shared SQLite demo';
  if (mode === 'local' || mode === 'memory') {
    const factory = mode === 'local' ? new LocalRentalFactory(window.localStorage) : new MemoryRentalFactory();
    service = new LoggingRentalServiceDecorator(factory.createService());
    label = mode === 'local' ? 'Single-tab local storage' : 'Temporary memory demo';
  }
  document.querySelector('#mode-label').textContent = label;
  let config = {};
  try { config = await (await fetch('/api/config')).json(); } catch { /* Keyless maps links still work. */ }
  let actorId = profiles[0].id;
  try {
    const saved = sessionStorage.getItem('banese.profile');
    if (profiles.some(p => p.id === saved)) actorId = saved;
  } catch { /* Session preference is optional. */ }
  const renderer = new RentalRenderer();
  const controller = new RentalController(service,renderer,new GoogleMapsAdapter(config.mapsKey),actorId);
  await controller.refresh();
  controller.bind();
}
start().catch(error => {
  document.querySelector('#error').textContent = error.message;
  document.querySelector('#content').innerHTML = '<section class="empty"><h1>Unable to load stays</h1><p>Reload to retry the selected store, or open the temporary demo.</p><a class="secondary" href="?mode=memory">Open memory demo</a></section>';
});
