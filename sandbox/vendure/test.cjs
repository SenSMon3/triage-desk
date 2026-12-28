'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes, randomUUID, createHash } = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const os = require('node:os');

const localhost = '127.0.0.1';

async function ports() {
  const listeners = [net.createServer(), net.createServer()];
  try {
    for (const listener of listeners) {
      listener.listen(0, localhost);
      await once(listener, 'listening');
    }
    return listeners.map(s => s.address().port);
  } finally {
    for (const listener of listeners) listener.close();
  }
}

async function start(home) {
  const [port, internal] = await ports();
  const token = randomBytes(36).toString('base64url');
  const child = spawn(process.execPath, [path.join(__dirname, 'server.cjs')], {
    cwd: home, windowsHide: true,
    env: {
      ...process.env, AFTERCARE_STORE_HOME: home, AFTERCARE_STORE_TOKEN: token,
      AFTERCARE_STORE_PORT: String(port), AFTERCARE_VENDURE_PORT: String(internal),
    },
  });
  const closed = once(child, 'close');
  let logs = '';
  for (const pipe of [child.stdout, child.stderr]) pipe.on('data', chunk => { logs += chunk; });

  async function request(route, body, status = 200, options = {}) {
    const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...options.headers };
    const response = await fetch('http://' + localhost + ':' + (options.port || port) + route, {
      method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15000),
    });
    const text = await response.text();
    assert.equal(response.status, status, route + ' returned ' + response.status);
    assert(!text.includes(token));
    return text ? JSON.parse(text) : null;
  }

  async function stop(crash = false) {
    if (crash) child.kill('SIGKILL');
    else child.stdin.end();
    const [code] = await closed;
    assert(!logs.includes(token));
    assert(!logs.includes(JSON.parse(fs.readFileSync(path.join(home, 'admin.json'))).password));
    if (!crash) assert.equal(code, 0);
  }

  try {
    for (let i = 0; i < 600; i++) {
      if (child.exitCode !== null) throw new Error('Shop stopped during startup');
      if (logs.includes('Vendure sandbox ready.')) return { request, stop, internal };
      await delay(100);
    }
    throw new Error('Shop startup timed out');
  } catch (error) {
    child.kill('SIGKILL');
    throw error;
  }
}

function command(home, args, expected = 0) {
  const result = spawnSync(process.execPath, [path.join(__dirname, args[0]), ...args.slice(1)], {
    cwd: home, windowsHide: true, encoding: 'utf8', timeout: 60000,
    env: { ...process.env, AFTERCARE_STORE_HOME: home },
  });
  assert.equal(result.status, expected, args[0] + ' exit status');
  return expected === 0 ? JSON.parse(result.stdout) : null;
}

const refund = ({ orderId, paymentId, amountMinor, currency }, scenario = 'NORMAL') =>
  ({ operationId: randomUUID(), orderId, paymentId, amountMinor, currency, scenario });
const close = ({ scenario, ...operation }) => ['/refunds/' + operation.operationId + '/close', operation];

const audit = home => command(home, ['audit.cjs']);
const scan = (order, requestId = randomUUID()) => ['/orders/' + order.orderId + '/scan', { requestId }];
const get = order => '/orders/' + order.orderId;
const digest = home => ['shop.sqlite', 'returns.sqlite'].map(file =>
  createHash('sha256').update(fs.readFileSync(path.join(home, file))).digest('hex'));

test('Vendure checkout and returns', { timeout: 200000 }, async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'test-vendure-'));
  let server;
  t.after(async () => {
    if (server) await server.stop(true);
    fs.rmSync(home, { recursive: true, force: true });
  });
  server = await start(home);
  let api = server.request;

  await t.test('both listeners reject the wrong credential', async () => {
    await api('/health', null, 401, { headers: { Authorization: 'Bearer wrong' } });
    await api('/orders', null, 401, { headers: { Origin: 'https://example.com' } });
    await api('/admin-api', { query: '{ me { id } }' }, 403, { port: server.internal });
    await api('/shop-api', { query: '{ activeOrder { id } }' }, 403, { port: server.internal });
    assert.deepEqual(await api('/health'), { ready: true, platform: 'vendure' });
    command(home, ['audit.cjs'], 1);
    command(home, ['order.cjs', 'cup'], 1);
  });

  const orders = await api('/orders');
  const [bag, mug, pack] = orders;
  await t.test('three paid, delivered orders from real customer sessions', async () => {
    assert.deepEqual(orders.map(o => o.item), ['Canvas bag', 'Ceramic cup', 'Daypack']);
    assert.deepEqual(orders.map(o => o.amountMinor), [8400, 3600, 5800]);
    assert.equal(new Set(orders.map(o => o.paymentId)).size, 3);
    for (const order of orders) {
      assert.deepEqual(await api(get(order)), order);
      assert(order.paid && order.delivered && !order.refunded);
      assert.equal(order.outboundNumber, 'OUT-' + order.orderId);
      assert.equal(order.number, 'RT-' + order.orderId);
      assert.equal((await api(get(order) + '/tracking')).state, 'LABEL_CREATED');
    }
    await api('/orders/no-order', null, 404);
    await api('/refunds/' + randomUUID(), null, 404);
    await api('/refunds', refund(bag), 409);
    await api(...close(refund(bag)), 409);
  });

  await t.test('parcel scans are monotonic and order-bound', async () => {
    const id = randomUUID();
    const [a, b] = await Promise.all([api(...scan(bag, id)), api(...scan(bag, id))]);
    assert.deepEqual(a, b);
    assert.equal(a.state, 'IN_TRANSIT');
    await api(...scan(mug, id), 409);
    await api('/refunds', refund(bag), 409);
    assert.equal((await api(...scan(bag))).state, 'DELIVERED');
    assert.equal((await api(...scan(bag, id))).state, 'DELIVERED');
    for (const order of [mug, pack]) {
      await api(...scan(order));
      await api(...scan(order));
    }
  });

  await t.test('mismatched payment, value or currency never reaches the card', async () => {
    for (const change of [{ amountMinor: 8399 }, { currency: 'EUR' }, { paymentId: mug.paymentId }]) {
      await api('/refunds', { ...refund(bag), ...change }, 409);
    }
    await api('/refunds', { ...refund(bag), amountMinor: 8400.5 }, 400);
    await api('/refunds', { ...refund(bag), scenario: 'BAD' }, 400);
    await api('/refunds', { ...refund(bag), injected: true }, 400);
  });

  const lost = refund(bag, 'LOST');
  await t.test('Vendure commits before the lost response and survives a forced stop', async () => {
    await api('/refunds', lost, 504);
    await server.stop(true);
    server = null;
    const before = digest(home);
    const saved = audit(home);
    assert.deepEqual(digest(home), before);
    assert.equal(saved.refunds.length, 1);
    assert.equal(saved.refunds[0].operationId, lost.operationId);
    assert.equal(saved.refunds[0].state, 'SETTLED');
    assert.equal(saved.operations[0].state, 'PENDING');
    server = await start(home);
    api = server.request;
    const result = await api('/refunds/' + lost.operationId);
    assert.equal(result.state, 'SETTLED');
    assert.equal(result.reference, saved.refunds[0].reference);
    assert.match(result.reference, /^RF-[a-f0-9]{32}$/);
    assert(!result.reference.includes(lost.operationId.replaceAll('-', '')));
    assert.deepEqual(await api(get(bag)), { ...bag, refunded: true });
    assert.deepEqual(await api('/refunds', lost), result);
    assert.deepEqual(await api(...close(lost)), result);
    await api(...close({ ...lost, paymentId: mug.paymentId }), 409);
    await api(...close(refund(bag)), 409);
    await api('/refunds', { ...lost, scenario: 'NORMAL' }, 409);
    await api('/refunds', refund(bag), 409);
  });

  const unsent = refund(mug);
  await t.test('closing an unsent operation permanently rejects its late delivery', async () => {
    const [url, fields] = close(unsent);
    await api('/refunds/' + unsent.operationId, null, 404);
    await api(url, fields, 401, { headers: { Authorization: 'Bearer wrong' } });
    await api(url, { ...fields, operationId: randomUUID() }, 400);
    await api(url, { ...fields, scenario: 'NORMAL' }, 400);
    await api('/refunds', { ...unsent, scenario: 'CLOSED' }, 400);
    for (const change of [{ amountMinor: 3599 }, { currency: 'EUR' }, { paymentId: pack.paymentId }]) {
      await api(url, { ...fields, ...change }, 409);
    }
    await api('/refunds/' + unsent.operationId, null, 404);
    const declined = { ...fields, reference: null, state: 'DECLINED' };
    assert.deepEqual(await api(url, fields), declined);
    assert.deepEqual(await api(url, fields), declined);
    assert.deepEqual(await api('/refunds/' + unsent.operationId), declined);
    await api('/refunds', unsent, 409);
    await api(url, { ...fields, orderId: pack.orderId }, 409);
    assert.deepEqual(await api(get(mug)), mug);
  });

  await t.test('a decline leaves a full payment available for one new operation', async () => {
    const decline = refund(mug, 'DECLINE');
    const declined = await api('/refunds', decline);
    assert.deepEqual(await api(...close(decline)), declined);
    assert.equal(declined.state, 'DECLINED');
    assert.equal(declined.reference, null);
    assert.deepEqual(await api(get(mug)), mug);
    const normal = refund(mug);
    const responses = await Promise.all([api('/refunds', normal), api('/refunds', normal)]);
    assert.deepEqual(...responses);
    assert.equal(responses[0].state, 'SETTLED');
    assert.deepEqual(await api('/refunds', decline), declined);
    const first = api('/refunds', refund(pack));
    const second = api('/refunds', refund(pack));
    const races = await Promise.allSettled([first, second]);
    assert.equal(races.filter(r => r.value?.state === 'SETTLED').length, 1);
    assert.equal(races.filter(r => r.reason?.actual === 409).length, 1);
  });

  await server.stop();
  server = null;
  let extra;
  await t.test('the ledger matches the platform and an offline checkout survives restart', async () => {
    const { refunds, operations } = audit(home);
    assert.equal(refunds.length, 3);
    assert.deepEqual(refunds, operations.filter(op => op.state === 'SETTLED'));
    assert.equal(operations.length, 5);
    assert.equal(refunds.reduce((sum, op) => sum + op.amountMinor, 0), 17800);
    extra = command(home, ['order.cjs', 'tote']);
    assert.equal(extra.item, bag.item);
    assert.notEqual(extra.orderId, bag.orderId);
    server = await start(home);
    assert.deepEqual(await server.request(get(extra)), extra);
    assert.equal((await server.request(...close(unsent))).state, 'DECLINED');
    await server.request('/refunds', unsent, 409);
    assert.equal((await server.request('/orders')).length, 4);
  });

  await t.test('an unpublished, in-memory refund cannot produce a buyer receipt', async () => {
    api = server.request;
    await api(...scan(extra));
    await api(...scan(extra));
    const blocked = refund(extra);
    const snapshot = path.join(home, 'shop.sqlite');
    const original = path.join(home, 'original.sqlite');
    // Block only the atomic rename, after the real GraphQL call has completed.
    fs.renameSync(snapshot, original);
    fs.mkdirSync(snapshot);
    try {
      await api('/refunds', blocked, 503);
      await api('/refunds/' + blocked.operationId, null, 503);
      await api('/health', null, 503);
    } finally {
      fs.rmdirSync(snapshot);
      fs.renameSync(original, snapshot);
    }
    await server.stop();
    server = null;
    assert.equal(audit(home).refunds.length, 3);
    server = await start(home);
    const checked = await server.request('/refunds/' + blocked.operationId);
    assert.equal(checked.state, 'DECLINED');
    assert.equal(checked.reference, null);
    assert.deepEqual(await server.request(get(extra)), extra);
    await server.stop();
    server = null;
  });

  await t.test('an incomplete backup cannot seed a replacement shop', async () => {
    const saved = digest(home);
    fs.renameSync(path.join(home, 'shop.sqlite'), path.join(home, 'saved.sqlite'));
    command(home, ['order.cjs', 'tote'], 1);
    assert(!fs.existsSync(path.join(home, 'shop.sqlite')));
    fs.renameSync(path.join(home, 'saved.sqlite'), path.join(home, 'shop.sqlite'));
    assert.deepEqual(digest(home), saved);
  });
});
