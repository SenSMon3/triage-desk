'use strict';

// Each customer gets a new Shop API session. The Admin API only handles
// catalog creation, warehouse fulfillment and, later, the refund.
const samples = [
  ['tote', 'Canvas bag', 8400],
  ['cup', 'Ceramic cup', 3600],
  ['pack', 'Daypack', 5800],
];

const settings = {
  defaultLanguage: 'en',
  defaultZone: 'Domestic',
  countries: [{ name: 'United States', code: 'US', zone: 'Domestic' }],
  taxRates: [{ name: 'Sample', percentage: 0 }],
  shippingMethods: [{ name: 'Parcel Lane', price: 0 }],
  paymentMethods: [
    { name: 'Test card', handler: { code: 'local-test-card', arguments: [] } },
  ],
  collections: [],
};

async function buy(admin, shop, sku, name, price) {
  const { id } = await admin(`
    mutation Product($input: CreateProductInput!) {
      createProduct(input: $input) { id }
    }`, { input: { translations: [{ languageCode: 'en', name, slug: sku, description: name }] } });
  const [variant] = await admin(`
    mutation Variant($input: [CreateProductVariantInput!]!) {
      createProductVariants(input: $input) { id }
    }`, { input: [{ productId: id, sku, price, stockOnHand: 1, translations: [{ languageCode: 'en', name }] }] });

  await shop(`
    mutation Cart($id: ID!) {
      addItemToOrder(productVariantId: $id, quantity: 1) { __typename ... on Order { id } }
    }`, { id: variant.id });
  await shop(`
    mutation Customer($input: CreateCustomerInput!) {
      setCustomerForOrder(input: $input) { __typename ... on Order { id } }
    }`, { input: { firstName: 'Test', lastName: 'Buyer', emailAddress: sku + '@example.com' } });
  await shop(`
    mutation Address {
      setOrderShippingAddress(input: { streetLine1: "1 Sample Street", countryCode: "US" }) {
        __typename ... on Order { id }
      }
    }`);
  const [delivery] = await shop('query Delivery { eligibleShippingMethods { id } }');
  await shop(`
    mutation Shipping($id: ID!) {
      setOrderShippingMethod(shippingMethodId: [$id]) { __typename ... on Order { id } }
    }`, { id: delivery.id });
  await shop(`
    mutation Checkout {
      transitionOrderToState(state: "ArrangingPayment") { __typename ... on Order { id } }
    }`);
  return shop(`
    mutation Pay {
      addPaymentToOrder(input: { method: "test-card", metadata: {} }) {
        __typename ... on Order { id code lines { id quantity } }
      }
    }`);
}

async function checkout(admin, shop, product) {
    const order = await buy(admin, shop, ...product);
    const parcel = await admin(`
      mutation Pack($input: FulfillOrderInput!) {
        addFulfillmentToOrder(input: $input) { __typename ... on Fulfillment { id state } }
      }`, {
      input: {
        lines: order.lines.map(line => ({ orderLineId: line.id, quantity: line.quantity })),
        handler: {
          code: 'manual-fulfillment',
          arguments: [
            { name: 'method', value: 'Parcel Lane' },
            { name: 'trackingCode', value: 'OUT-' + order.code },
          ],
        },
      },
    });
    for (const state of ['Shipped', 'Delivered']) {
      await admin(`
        mutation Ship($id: ID!, $state: String!) {
          transitionFulfillmentToState(id: $id, state: $state) {
            __typename ... on Fulfillment { id state }
          }
        }`, { id: parcel.id, state });
    }
    return order.code;
}

module.exports = { samples, settings, checkout };
