// A small API in its own process. Version "v1" matches openapi.json; "v2" has one real breaking change
// in each of three places. Every request is printed as one JSON line so the test reads what arrived.
import { log } from 'node:console';
import { createServer } from 'node:http';
import { argv } from 'node:process';

const version = argv[2] === 'v2' ? 'v2' : 'v1';

const server = createServer((request, response) => {
  log(JSON.stringify({ method: request.method, url: request.url, headers: request.headers }));
  const send = (status, body, type = 'application/json') => {
    response
      .writeHead(status, { 'content-type': type })
      .end(typeof body === 'string' ? body : JSON.stringify(body));
  };
  if (request.method !== 'GET' && request.method !== 'HEAD') return send(204, '');
  if (request.url === '/health') return send(version === 'v1' ? 200 : 503, { status: 'ok' });
  if (request.url === '/users/7') {
    // v2 renames `name` to `fullName` and turns `id` into a string.
    return send(200, version === 'v1' ? { id: 7, name: 'Ada' } : { id: '7', fullName: 'Ada' });
  }
  return send(404, { error: 'not found' });
});

server.listen(0, '127.0.0.1', () => {
  log(JSON.stringify({ listening: server.address().port }));
});
