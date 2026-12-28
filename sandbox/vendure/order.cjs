'use strict';

const { openStorage } = require('./storage.cjs');
const { startShop } = require('./shop.cjs');
const { Returns } = require('./returns.cjs');
const { samples } = require('./checkout.cjs');

async function main() {
  const product = samples.find(([sku]) => sku === process.argv[2]);
  if (!product || process.argv.length !== 3) {
    console.error('Usage: node order.cjs tote|cup|pack');
    process.exit(2);
  }
  const storage = openStorage(process.env.AFTERCARE_STORE_HOME, true);
  const shop = await startShop(0, storage);
  try {
    const count = await new Returns(storage, shop).verify();
    if (count === 100) {
      console.error('The sandbox already has 100 orders. Start a new test store.');
      return 1;
    }
    const order = await shop.add(product);
    console.log(JSON.stringify(order));
    return 0;
  } finally {
    await shop.close();
    storage.close();
  }
}

main().then(code => process.exit(code)).catch(() => {
  console.error('Stop the sandbox and point AFTERCARE_STORE_HOME at an existing store.');
  process.exit(1);
});
