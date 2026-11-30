import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { operations } from '../src/core/logging.js';
import { RentalError } from '../src/core/domain.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const types = { '.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript', '.jpg':'image/jpeg', '.woff2':'font/woff2', '.ico':'image/x-icon' };
const status = { INVALID_INPUT:400, FORBIDDEN:403, NOT_FOUND:404, UNAVAILABLE:409,
  INVALID_STATE:409, PRICE_CHANGED:409, CONFLICT:409, STORAGE_ERROR:503 };

function json(response, code, content) {
  response.writeHead(code, { 'Content-Type':'application/json', 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff' });
  response.end(JSON.stringify(content));
}

async function body(request) {
  let length = 0;
  const chunks = [];
  for await (const chunk of request) {
    length += chunk.length;
    if (length > 16_384) throw new RentalError('INVALID_INPUT', 'This request is too large.');
    chunks.push(chunk);
  }
  try {
    const object = JSON.parse(Buffer.concat(chunks).toString());
    if (object && typeof object === 'object' && !Array.isArray(object)) return object;
  } catch { /* Invalid input is reported using the normal API error envelope. */ }
  throw new RentalError('INVALID_INPUT', 'Send a JSON object.');
}

async function asset(pathname, response, method) {
  const isSource = pathname.startsWith('/src/core/') || pathname.startsWith('/src/ui/');
  const base = resolve(root, isSource ? 'src' : 'public');
  const relative = (isSource ? pathname.slice('/src/'.length) : pathname.slice(1)) || 'index.html';
  const path = resolve(base, relative);
  const mime = types[extname(path)];
  if (!path.startsWith(base + sep) || !mime) return json(response, 404, { ok:false });
  try {
    const data = await readFile(path);
    response.writeHead(200, { 'Content-Type':mime, 'X-Content-Type-Options':'nosniff' });
    response.end(method === 'HEAD' ? undefined : data);
  } catch { json(response, 404, { ok:false }); }
}

export function createRentalServer(service, publicMapKey = '') {
  return createServer(async (request,response) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      if (request.method === 'GET' && url.pathname === '/api/config') {
        return json(response, 200, { mapsKey: publicMapKey });
      }
      if (url.pathname.startsWith('/api/')) {
        const action = url.pathname.slice('/api/'.length);
        if (!operations.includes(action)) return json(response, 404, { ok:false, code:'NOT_FOUND' });
        if (request.method !== 'POST') return json(response, 405, { ok:false, code:'INVALID_INPUT' });
        const origin = request.headers.origin;
        if (origin && new URL(origin).host !== request.headers.host) throw new RentalError('FORBIDDEN', 'Use the app on this host.');
        if (request.headers['content-type']?.split(';')[0] !== 'application/json') throw new RentalError('INVALID_INPUT', 'Use JSON.');
        const data = service[action](await body(request));
        return json(response, 200, { ok:true, data });
      }
      if (!['GET','HEAD'].includes(request.method)) return json(response, 405, { ok:false });
      return await asset(url.pathname, response, request.method);
    } catch (error) {
      const known = error instanceof RentalError;
      json(response, known ? status[error.code] || 400 : 500, { ok:false, code:known ? error.code : 'SERVER_ERROR',
        message:known ? error.message : 'The server could not finish this request.' });
    }
  });
}
