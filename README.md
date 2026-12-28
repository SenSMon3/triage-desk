# Triage Desk

A self-hosted returns desk for a single store. Buyers open an order with a private code. Staff can review the request, follow the parcel back to the warehouse and check the refund against the original payment.

[简体中文](README.zh-CN.md) · [Try a return](https://sensmon3.github.io/triage-desk/returns/?lang=en&view=shop) · [Watch the installed app · 36s](https://sensmon3.github.io/demos/?lang=en&film=shop) · [API](docs/RETURNS-API.md)

[![The return label and outbound tracking number for a canvas bag on its way back to the warehouse](docs/returns.png)](https://sensmon3.github.io/triage-desk/returns/?lang=en&view=shop)

Try returning the $84 bag. After inspection, choose **Lost response**. The shop issues the refund but the desk times out. **Look up the original refund** retrieves the receipt. Switch back to the buyer to see the same reference.

The browser demo resets on reload. The recording uses two sessions connected to a local Vendure store with a test card and simulated return scans.

## Run your own desk

Download `triage-returns.zip` from a [successful main build](https://github.com/SenSMon3/triage-desk/actions/workflows/ci.yml?query=branch%3Amain+event%3Apush+is%3Asuccess) and extract it. You need Java 21 and Python 3.11 or later.

To run the same shop as the recording, install Node.js 24 and run these commands.

~~~sh
cd triage-returns
npm --prefix sandbox/vendure ci --ignore-scripts --no-audit --no-fund
python desk.py --sandbox serve
~~~

In another terminal, run `python desk.py --sandbox staff-code` from the same directory. Sign in as [staff](http://127.0.0.1:8313/returns/?view=shop&role=staff), import an order and give the [buyer](http://127.0.0.1:8313/returns/?view=shop&role=buyer) its order code. [Check the ledgers](deploy/README.md#check-the-ledgers) after a refund or place another test order.

Vendure handles checkout, fulfillment and the refund. [Signal Yard](https://github.com/SenSMon3/signal-yard) checks the return window and drafts a reply. A buyer who writes “Tracking says delivered but it's not here” gets routed to staff for a delivery check. The worker has no payment credentials.

## Using your own orders

Run `python desk.py serve` without Node.js or the sandbox. Use `python desk.py staff-code` to sign in and [register a delivery](deploy/README.md#first-start) or [import orders](deploy/README.md#import-orders). This mode keeps a separate database. When the parcel arrives, check the item, refund through your provider and record the reference. [Try a manual receipt](https://sensmon3.github.io/triage-desk/returns/?lang=en).

For a batch, [match a refund export](deploy/README.md#match-refunds-to-received-returns) against received orders. The desk puts duplicate references, partial refunds and missing payments in a separate file for review.

The desk handles full returns in CNY, EUR and USD. It runs on one host with a shared staff key. Regular orders have no live carrier or payment connection. Read the [deployment notes](deploy/README.md#operations) before giving buyers remote access.

## Build from source

With Git, Maven 3.9, Java 21 and Python 3.11+ installed, run these commands from a checkout.

~~~sh
python deploy/build.py
python deploy/test_install.py dist/triage-returns
~~~

The build pulls a [pinned Signal Yard revision](deploy/signal-yard.rev) and writes `dist/triage-returns.zip`. Use `--yard PATH` for a local Signal Yard checkout that contains that revision.

To test the shop, install the [sandbox dependencies](sandbox/vendure/README.md) in `dist/triage-returns` and run `python deploy/test_store.py dist/triage-returns` from the repository root. The test stops the launcher after a refund and checks Vendure's records before restarting the desk.

The original [support inbox and chat](docs/inbox.md) run separately. [Try the chat](https://sensmon3.github.io/triage-desk/) or [review a ticket](https://sensmon3.github.io/triage-desk/inbox.html).

[PolyForm Noncommercial 1.0.0](LICENSE.md) · [Third-party notices](NOTICE). Commercial use outside the license requires separate permission.
