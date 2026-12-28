'use strict';

const { reference } = require('./shop.cjs');
const { samples } = require('./checkout.cjs');

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const refundKeys = ['operationId', 'orderId', 'paymentId', 'amountMinor', 'currency', 'scenario'];

class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function check(condition, status = 409, message = 'CONFLICT') {
  if (!condition) throw new Problem(status, message);
}

function fields(body, keys) {
  check(body && typeof body === 'object' && !Array.isArray(body) &&
    Object.keys(body).length === keys.length &&
    keys.every(key => Object.hasOwn(body, key)), 400, 'INVALID_FIELDS');
}

function sameOrder(order, operation) {
  return ['orderId', 'paymentId', 'amountMinor', 'currency'].every(key => order[key] === operation[key]);
}

function receipt({ operationId, orderId, paymentId, amountMinor, currency, state, reference }) {
  return { operationId, orderId, paymentId, amountMinor, currency, state, reference };
}

class Returns {
  constructor(storage, shop) {
    this.storage = storage;
    this.shop = shop;
    this.db = storage.db;
  }

  async verify() {
    const rows = await this.shop.fetch();
    const orders = new Map(rows.map(row => [row.order.orderId, row]));
    check(rows.length >= samples.length && orders.size === rows.length);
    if (this.storage.fresh) {
      this.db.prepare('INSERT INTO shop VALUES (?)').run(rows[0].order.orderId);
    }
    check(this.db.prepare('SELECT firstOrderId FROM shop').get()?.firstOrderId === rows[0].order.orderId);
    for (const { orderId } of this.db.prepare('SELECT DISTINCT orderId FROM scan').all()) {
      check(orders.has(orderId));
    }
    // A process may have died after Vendure committed but before we returned a
    // receipt. Recover by reading the actual Refund. Never run refundOrder here.
    for (const operation of this.db.prepare("SELECT * FROM operation WHERE state != 'DECLINED'").all()) {
      const row = orders.get(operation.orderId);
      check(row && sameOrder(row.order, operation));
      if (row.refund) {
        this.reconcile(operation, row);
      } else {
        check(operation.state === 'PENDING');
        // In this isolated test shop only the on-disk Vendure snapshot can
        // settle a payment. A cold start with no refund proves it never did.
        this.db.prepare("UPDATE operation SET state = 'DECLINED' WHERE operationId = ?")
          .run(operation.operationId);
      }
    }
    for (const { order, refund } of rows) {
      check(order.paid && order.delivered && order.currency === 'USD');
      if (refund) check(this.operation(refund.reason)?.state === 'SETTLED');
    }
    return rows.length;
  }

  async find(orderId) {
    const [row] = await this.shop.fetch(orderId);
    check(row && row.order.orderId === orderId, 404, 'ORDER_NOT_FOUND');
    return row;
  }

  tracking({ orderId, carrier, number }) {
    const latest = this.db.prepare('SELECT state FROM scan WHERE orderId = ? ORDER BY rowid DESC LIMIT 1')
      .get(orderId);
    return { orderId, carrier, number, state: latest?.state ?? 'LABEL_CREATED' };
  }

  scan(order, body) {
    fields(body, ['requestId']);
    const { requestId } = body;
    check(typeof requestId === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(requestId), 400, 'INVALID_ID');
    const current = this.tracking(order);
    const prior = this.db.prepare('SELECT orderId FROM scan WHERE requestId = ?').get(requestId);
    if (prior) {
      check(prior.orderId === order.orderId);
      return current;
    }
    const state = { LABEL_CREATED: 'IN_TRANSIT', IN_TRANSIT: 'DELIVERED' }[current.state];
    check(state, 409, 'ALREADY_DELIVERED');
    this.db.prepare('INSERT INTO scan VALUES (?, ?, ?)').run(requestId, order.orderId, state);
    return { ...current, state };
  }

  operation(id) {
    return this.db.prepare('SELECT * FROM operation WHERE operationId = ?').get(id);
  }

  reconcile(op, { order, refund }) {
    check(sameOrder(order, op) && order.paid && order.delivered);
    if (!refund) {
      check(op.state === 'PENDING');
      return receipt(op);
    }
    check(order.refunded && refund.state === 'Settled' && refund.paymentId === op.paymentId &&
      refund.total === op.amountMinor && refund.reason === op.operationId &&
      refund.transactionId === reference(op.operationId) && this.tracking(order).state === 'DELIVERED',
      409, 'RECEIPT_MISMATCH');
    if (op.state === 'PENDING') {
      this.db.prepare("UPDATE operation SET state = 'SETTLED', reference = ? WHERE operationId = ?")
        .run(refund.transactionId, op.operationId);
    } else {
      check(op.state === 'SETTLED' && op.reference === refund.transactionId);
    }
    return receipt(this.operation(op.operationId));
  }

  async lookup(id) {
    const op = this.operation(id);
    check(op, 404, 'REFUND_NOT_FOUND');
    if (op.state === 'DECLINED') return receipt(op);
    return this.reconcile(op, await this.find(op.orderId));
  }

  async submit(body, closeId = null) {
    const closing = closeId !== null;
    fields(body, closing ? refundKeys.slice(0, -1) : refundKeys);
    const { operationId, orderId, paymentId, amountMinor, currency } = body;
    const scenario = closing ? 'CLOSED' : body.scenario;
    check(typeof operationId === 'string' && uuid.test(operationId) &&
      typeof orderId === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(orderId) &&
      typeof paymentId === 'string' && Number.isSafeInteger(amountMinor) && amountMinor > 0 &&
      typeof currency === 'string' &&
      (closing ? operationId === closeId : ['NORMAL', 'LOST', 'DECLINE'].includes(scenario)),
      400, 'INVALID_REFUND');
    const prior = this.operation(operationId);
    if (prior) {
      check(sameOrder(prior, body) && (closing || prior.scenario === scenario), 409, 'REQUEST_ID_REUSED');
      return this.lookup(operationId);
    }
    const { order, refund } = await this.find(orderId);
    check(sameOrder(order, body) && order.paid && order.delivered && !refund &&
      this.tracking(order).state === 'DELIVERED', 409, 'REFUND_NOT_ALLOWED');
    const active = this.db.prepare("SELECT 1 FROM operation WHERE orderId = ? AND state != 'DECLINED'");
    check(!active.get(orderId), 409, 'REFUND_EXISTS');

    // Closing an unseen operation reserves its ID permanently. If a delayed
    // POST arrives after the close, its scenario cannot match this tombstone.
    const decline = closing || scenario === 'DECLINE';
    this.db.prepare('INSERT INTO operation VALUES (?, ?, ?, ?, ?, ?, ?, NULL)').run(
      operationId, orderId, paymentId, amountMinor, currency, scenario, decline ? 'DECLINED' : 'PENDING',
    );
    if (decline) return receipt(this.operation(operationId));
    await this.shop.refund(body);
    // Lose only the first response. A subsequent lookup must inspect Vendure,
    // including after a restart, rather than relying on a fabricated receipt.
    if (scenario === 'LOST') throw new Problem(504, 'RESPONSE_LOST');
    return this.lookup(operationId);
  }
}

module.exports = { Returns, Problem, check, uuid };
