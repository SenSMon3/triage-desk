'use strict';

// Offline inspection only. Use independent SELECTs on the two ledgers: after
// a lost response a real Refund can coexist with a still-pending operation.
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');
const fs = require('node:fs');

function audit(home) {
  if (!home || !path.isAbsolute(home)) throw new Error('Missing store directory');
  const read = name => new DatabaseSync(path.join(home, name), { readOnly: true });
  const lock = fs.existsSync(path.join(home, 'lock.sqlite')) ? read('lock.sqlite') : null;
  lock?.exec('BEGIN; PRAGMA schema_version');
  const shop = read('shop.sqlite');
  const ledger = read('returns.sqlite');
  try {
    const orders = shop.prepare(`
      SELECT o.code orderId, CAST(p.id AS TEXT) paymentId,
             p.amount amountMinor, o.currencyCode currency,
             upper(o.state) state, f.state delivery, f.trackingCode outboundNumber
      FROM "order" o
      JOIN payment p ON p.orderId = o.id
      JOIN order_fulfillments_fulfillment line ON line.orderId = o.id
      JOIN fulfillment f ON f.id = line.fulfillmentId
      ORDER BY o.id
    `).all();
    const last = ledger.prepare('SELECT state FROM scan WHERE orderId = ? ORDER BY rowid DESC LIMIT 1');
    const refunds = shop.prepare(`
      SELECT o.code orderId, CAST(r.paymentId AS TEXT) paymentId, r.total amountMinor,
             r.reason operationId, upper(r.state) state, r.transactionId reference
      FROM refund r
      JOIN payment p ON p.id = r.paymentId
      JOIN "order" o ON o.id = p.orderId
      ORDER BY r.id
    `).all();
    const operations = ledger.prepare(`
      SELECT orderId, paymentId, amountMinor, operationId, state, reference FROM operation ORDER BY rowid
    `).all();
    if (!orders.length || ledger.prepare('SELECT firstOrderId FROM shop').get()?.firstOrderId !== orders[0].orderId) {
      throw new Error('Mismatched shop files');
    }
    return {
      orders: orders.map(({ delivery, ...order }) => ({
        ...order, delivered: delivery === 'Delivered', number: 'RT-' + order.orderId,
        trackingState: last.get(order.orderId)?.state ?? 'LABEL_CREATED',
      })),
      refunds,
      operations,
    };
  } finally {
    ledger.close();
    shop.close();
    lock?.close();
  }
}

try {
  console.log(JSON.stringify(audit(process.env.AFTERCARE_STORE_HOME)));
} catch {
  console.error('Stop the sandbox. Set AFTERCARE_STORE_HOME to the folder with both SQLite files.');
  process.exitCode = 1;
}
