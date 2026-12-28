'use strict';

const http = require('node:http');
const { once } = require('node:events');
const { startShop, matches } = require('./shop.cjs');
const { openStorage } = require('./storage.cjs');
const { Returns, Problem, check, uuid } = require('./returns.cjs');

async function read(req) {
  check(/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] || ''),
    415, 'EXPECTED_JSON');
  const parts = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    check(length <= 4096, 413, 'TOO_LARGE');
    parts.push(chunk);
  }
  try {
    return JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(Buffer.concat(parts)));
  } catch {
    throw new Problem(400, 'INVALID_JSON');
  }
}

async function route(returns, method, path, body) {
  if (method === 'GET' && path === '/health') return { ready: true, platform: 'vendure' };
  if (method === 'GET' && path === '/orders') return (await returns.shop.fetch()).map(row => row.order);
  if (method === 'POST' && path === '/refunds') return returns.submit(body);
  const close = /^\/refunds\/([\da-f-]{36})\/close$/i.exec(path);
  if (method === 'POST' && close && uuid.test(close[1])) return returns.submit(body, close[1]);
  const refund = /^\/refunds\/([\da-f-]{36})$/i.exec(path);
  if (method === 'GET' && refund && uuid.test(refund[1])) return returns.lookup(refund[1]);

  const match = /^\/orders\/([a-zA-Z0-9_-]{1,64})(\/tracking|\/scan)?$/.exec(path);
  if (match) {
    const { order } = await returns.find(match[1]);
    if (method === 'GET' && !match[2]) return order;
    if (method === 'GET' && match[2] === '/tracking') return returns.tracking(order);
    if (method === 'POST' && match[2] === '/scan') return returns.scan(order, body);
  }
  throw new Problem(404, 'NOT_FOUND');
}

function restServer(returns, token) {
  // Keep database writes, snapshots and reads in order. Even two simultaneous
  // requests for different operations cannot refund one payment twice.
  let tail = Promise.resolve();
  let queued = 0;
  const server = http.createServer({ requestTimeout: 10000, headersTimeout: 5000 }, async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Connection', 'close');
    try {
      check(!req.headers.origin && matches(req.headers.authorization, 'Bearer ' + token),
        401, 'UNAUTHORIZED');
      const body = req.method === 'POST' ? await read(req) : undefined;
      check(queued < 32, 503, 'BUSY');
      queued++;
      const current = tail.then(() => {
        check(!returns.storage.failed, 503, 'STORAGE_ERROR');
        return route(returns, req.method, req.url, body);
      });
      tail = current.catch(() => {}).finally(() => { queued--; });
      res.end(JSON.stringify(await current));
    } catch (e) {
      res.statusCode = e instanceof Problem ? e.status : 503;
      res.end(JSON.stringify({ error: e instanceof Problem ? e.message : 'SHOP_UNAVAILABLE' }));
    }
  });
  return { server, drain: () => tail };
}

async function main() {
  const port = Number(process.env.AFTERCARE_STORE_PORT);
  const internal = Number(process.env.AFTERCARE_VENDURE_PORT);
  const token = process.env.AFTERCARE_STORE_TOKEN;
  if (![port, internal].every(n => Number.isInteger(n) && n >= 1024 && n <= 65535) ||
      port === internal || !/^[A-Za-z0-9_-]{32,240}$/.test(token)) {
    throw new Error('Invalid store configuration');
  }
  const storage = openStorage(process.env.AFTERCARE_STORE_HOME);
  const shop = await startShop(internal, storage);
  const returns = new Returns(storage, shop);
  await returns.verify();
  const { server, drain } = restServer(returns, token);
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  console.log('Vendure sandbox ready.');

  let closing = false;
  async function stop() {
    if (closing) return;
    closing = true;
    await new Promise(resolve => server.close(resolve));
    await drain();
    await shop.close();
    storage.close();
    process.exit(0);
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  process.stdin.once('end', stop);
  process.stdin.resume();
}

main().catch(() => {
  console.error('Cannot start Vendure. Check ports, the store directory and its three data files.');
  process.exit(1);
});
