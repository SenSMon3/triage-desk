'use strict';

process.env.VENDURE_DISABLE_TELEMETRY = 'true';

const http = require('node:http');
const { createHash, randomBytes, randomUUID, timingSafeEqual } = require('node:crypto');
const { bootstrap, PaymentMethodHandler, Populator, TransactionalConnection } = require('@vendure/core');
const { settings, samples, checkout } = require('./checkout.cjs');

const host = '127.0.0.1';
const reference = id => 'RF-' + createHash('sha256').update('receipt:' + id).digest('hex').slice(0, 32);

function matches(a, b) {
  const actual = Buffer.from(a || ''), expected = Buffer.from(b);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// Vendure calls this handler when charging or refunding. No card data,
// webhooks, API keys or external payment provider are involved.
const card = new PaymentMethodHandler({
  code: 'local-test-card',
  description: [{ languageCode: 'en', value: 'Local test card' }],
  args: {},
  createPayment: (_ctx, _order, amount) => ({
    amount, state: 'Settled', transactionId: 'TEST-' + randomUUID(),
  }),
  settlePayment: () => ({ success: true }),
  createRefund: (_ctx, input, amount, order, payment) => {
    if (amount !== payment.amount || order.totalWithTax !== amount ||
        String(payment.id) !== String(input.paymentId) || !input.reason) {
      throw new Error('Expected the original payment in full');
    }
    return { state: 'Settled', transactionId: reference(input.reason) };
  },
});

// Each API session owns one bearer token. Use a fixed, direct loopback
// connection, even when the shell has an HTTP proxy or a custom DNS setup.
function session(port, secret, path) {
  let token;
  return (query, variables = {}) => new Promise((resolve, reject) => {
    const data = JSON.stringify({ query, variables });
    const headers = {
      'content-type': 'application/json',
      'content-length': Buffer.byteLength(data),
      'x-sandbox': secret,
    };
    if (token) headers.authorization = 'Bearer ' + token;
    const req = http.request({ host, port, method: 'POST', path, headers, agent: false }, response => {
      let body = '';
      response.setEncoding('utf8');
      response.on('error', reject);
      response.on('data', chunk => { body += chunk; });
      response.on('end', () => {
        try {
          const { data, errors } = JSON.parse(body);
          const value = Object.values(data || {})[0];
          if (errors?.length || !value || value.__typename?.endsWith('Error')) {
            // Never echo GraphQL errors, variables or headers into logs.
            const operation = query.trim().split(/[\s({]+/)[1];
            throw new Error('Vendure request failed at ' + operation);
          }
          token = response.headers['vendure-auth-token'] || token;
          resolve(value);
        } catch (error) {
          reject(error);
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(15000, () => req.destroy(new Error('Vendure request timed out')));
    req.end(data);
  });
}

const orderQuery = `
  query Orders($options: OrderListOptions!) {
    orders(options: $options) {
      items {
        code state totalWithTax currencyCode
        lines { productVariant { name } }
        fulfillments { state method trackingCode updatedAt }
        payments {
          id state method amount
          refunds { state paymentId total reason transactionId }
        }
      }
    }
  }`;

// Only this single-line, single-shipment, single-payment fixture is supported.
function describe(row) {
  const { code, payments, fulfillments, lines, totalWithTax, currencyCode } = row;
  const [payment] = payments, [outbound] = fulfillments;
  if (payments.length !== 1 || fulfillments.length !== 1 || lines.length !== 1 ||
      payment.method !== 'test-card' || payment.amount !== totalWithTax ||
      outbound.trackingCode !== 'OUT-' + code || payment.refunds.length > 1) {
    throw new Error('Unexpected order in test shop');
  }
  const order = {
    orderId: code, item: lines[0].productVariant.name, amountMinor: totalWithTax, currency: currencyCode,
    deliveredOn: outbound.updatedAt.slice(0, 10), returnable: true, paymentId: String(payment.id),
    paid: payment.state === 'Settled', delivered: outbound.state === 'Delivered',
    refunded: payment.refunds.some(r => r.state === 'Settled'),
    carrier: outbound.method, number: 'RT-' + code, outboundNumber: outbound.trackingCode,
  };
  return { order, refund: payment.refunds[0] };
}

async function startShop(port, storage) {
  const secret = randomBytes(32).toString('base64url');
  const { identifier, password } = storage.credentials;
  const app = await bootstrap({
    apiOptions: {
      hostname: host, port, cors: false, introspection: false,
      middleware: [{
        route: '/', beforeListen: true,
        handler(req, res, next) {
          if (req.method !== 'POST' || !matches(req.headers['x-sandbox'], secret)) {
            return res.status(403).end();
          }
          next();
        },
      }],
    },
    dbConnectionOptions: {
      type: 'sqljs', database: storage.readShop(), synchronize: storage.fresh,
      autoSave: false, logging: false,
    },
    authOptions: { tokenMethod: 'bearer', superadminCredentials: { identifier, password } },
    paymentOptions: { paymentMethodHandlers: [card] },
    logger: { error() {}, warn() {}, info() {}, verbose() {}, debug() {} },
  }, { nestApplicationOptions: { abortOnError: false } });
  const bound = app.getHttpServer().address().port;
  const admin = session(bound, secret, '/admin-api');
  const order = product => checkout(admin, session(bound, secret, '/shop-api'), product);
  const driver = app.get(TransactionalConnection).rawConnection.driver;
  // Snapshot writes are serialized by server.cjs. Publish the whole checkout
  // or the whole refund before acknowledging anything to the caller.
  const checkpoint = () => storage.writeShop(driver.export());
  await admin(`
    mutation SignIn($name: String!, $password: String!) {
      login(username: $name, password: $password) { __typename ... on CurrentUser { id } }
    }`, { name: identifier, password });
  if (storage.fresh) {
    await app.get(Populator).populateInitialData(settings);
    for (const product of samples) await order(product);
    checkpoint();
  }

  return {
    close: () => app.close(),
    async fetch(code) {
      const options = code ? { filter: { code: { eq: code } } } : { take: 100, sort: { createdAt: 'ASC' } };
      const { items } = await admin(orderQuery, { options });
      return items.map(describe);
    },
    async add([sku, name, price]) {
      const code = await order([sku + '-' + randomUUID(), name, price]);
      const [row] = await this.fetch(code);
      if (!row.order.delivered || !row.order.paid) throw new Error('Checkout did not finish');
      checkpoint();
      return row.order;
    },
    async refund({ paymentId, amountMinor, operationId }) {
      // Vendure can have committed in memory when its HTTP response is lost.
      // A failed mutation, export or rename leaves the REST service unavailable
      // until a cold start can reconcile the journal against the saved shop.
      storage.failed = true;
      await admin(`
        mutation Refund($input: RefundOrderInput!) {
          refundOrder(input: $input) { __typename ... on Refund { id state } }
        }`, { input: { paymentId, amount: amountMinor, reason: operationId } });
      checkpoint();
      storage.failed = false;
    },
  };
}

module.exports = { startShop, matches, reference };
