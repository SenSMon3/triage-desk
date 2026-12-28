'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, randomUUID } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const schema = `
  CREATE TABLE shop (firstOrderId TEXT PRIMARY KEY) STRICT;
  CREATE TABLE scan (
    requestId TEXT PRIMARY KEY, orderId TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('IN_TRANSIT', 'DELIVERED')),
    UNIQUE(orderId, state)
  ) STRICT;
  CREATE TABLE operation (
    operationId TEXT PRIMARY KEY, orderId TEXT NOT NULL,
    paymentId TEXT NOT NULL, amountMinor INTEGER NOT NULL, currency TEXT NOT NULL,
    scenario TEXT NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('PENDING', 'DECLINED', 'SETTLED')),
    reference TEXT UNIQUE
  ) STRICT;
  CREATE UNIQUE INDEX single_refund ON operation(orderId) WHERE state != 'DECLINED';
`;

function openStorage(home, existing = false) {
  if (!home || !path.isAbsolute(home)) throw new Error('Set an absolute AFTERCARE_STORE_HOME');
  if (process.platform !== 'win32') process.umask(0o077);
  if (!existing) fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  if (!fs.lstatSync(home).isDirectory()) throw new Error('Expected a private store directory');

  // A short-lived lock file would survive a crash. SQLite releases the lock
  // automatically when the process dies, even while Vendure is bootstrapping.
  const lockPath = path.join(home, 'lock.sqlite');
  const prior = fs.lstatSync(lockPath, { throwIfNoEntry: false });
  if (prior && !prior.isFile()) throw new Error('Invalid store lock');
  const lock = new DatabaseSync(lockPath);
  lock.exec('PRAGMA journal_mode = MEMORY; BEGIN EXCLUSIVE');
  const admin = path.join(home, 'admin.json');
  const shop = path.join(home, 'shop.sqlite');
  const returns = path.join(home, 'returns.sqlite');
  const fresh = !prior && fs.readdirSync(home).every(name => name === 'lock.sqlite');
  if ((existing || !fresh) && ![admin, shop, returns].every(p =>
    fs.existsSync(p) && fs.lstatSync(p).isFile() && fs.statSync(p).size > 0)) {
    throw new Error('Incomplete shop backup');
  }
  if (fresh) {
    const credentials = {
      identifier: randomUUID() + '@example.com',
      password: randomBytes(36).toString('base64url'),
    };
    fs.writeFileSync(admin, JSON.stringify(credentials), { mode: 0o600, flag: 'wx', flush: true });
  }
  if (process.platform !== 'win32' && (fs.statSync(admin).mode & 0o077)) {
    throw new Error('Restrict admin.json to its owner');
  }
  const credentials = JSON.parse(fs.readFileSync(admin, 'utf8'));
  if (!/^[a-f0-9-]{36}@example\.com$/.test(credentials.identifier) ||
      !/^[A-Za-z0-9_-]{48}$/.test(credentials.password)) {
    throw new Error('Invalid shop credentials');
  }
  const db = new DatabaseSync(returns);
  if (fresh) db.exec(schema);
  return {
    db, fresh, credentials, failed: false,
    readShop: () => fresh ? undefined : fs.readFileSync(shop),
    writeShop(snapshot) {
      const temp = path.join(home, randomUUID() + '.tmp');
      fs.writeFileSync(temp, snapshot, { mode: 0o600, flag: 'wx', flush: true });
      fs.renameSync(temp, shop);
    },
    close() {
      db.close();
      lock.close();
    },
  };
}

module.exports = { openStorage };
