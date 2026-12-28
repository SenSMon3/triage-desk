# Running Triage Desk with Signal Yard

[简体中文](README.zh-CN.md) · [Source and build instructions](https://github.com/SenSMon3/triage-desk) · [HTTP API](https://github.com/SenSMon3/triage-desk/blob/main/docs/RETURNS-API.md)

Run these commands from the extracted `triage-returns` folder. The package contains the web app, Java service and Python worker. The desk needs Java 21 and Python 3.11 or later. You can run a [regular desk](#first-start) offline. Only the optional test shop needs Node.js.

## Vendure sandbox

Use Node.js 24, or 22.15 and up. Install the pinned shop dependencies once, then start the desk. On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`.

~~~sh
npm --prefix sandbox/vendure ci --ignore-scripts --no-audit --no-fund
python desk.py --sandbox serve
~~~

In another terminal run `python desk.py --sandbox staff-code`. Open the [staff page](http://127.0.0.1:8313/returns/?view=shop&role=staff&lang=en) and use this key to import the $84 canvas bag. Copy the **order code** to the [buyer page](http://127.0.0.1:8313/returns/?view=shop&role=buyer&lang=en) in a separate window.

1. As the buyer, request a return. As staff, read the policy check and approve it. The buyer can now submit the assigned return label. Its number differs from the original delivery number.
2. Scan pickup and delivery on the staff page. **Sync tracking** reads the latest scan without moving the parcel. Inspect the delivered return and confirm receipt.
3. Select **Lost response** and confirm the test refund. The shop saves the refund but the desk gets a timeout. Click **Look up the original refund**. Both windows should show the same reference for $84.00.

The shop checks out test orders through Vendure, including shipping and payment. The return carrier and card processor run locally. No real parcel or money moves. Signal Yard reads the local policy and ignores model credentials in this mode. To see a delivery dispute, submit a different order with “Tracking says delivered but it's not here.”

| Refund setting | What happens | Staff action |
| --- | --- | --- |
| Success | Vendure confirms the refund | Compare the receipt in both windows |
| Lost response | The shop recorded the refund but the reply never reached the desk | Look it up, including after a restart |
| Declined | No refund was issued | Confirm a new attempt after reviewing the refusal |
| Request never sent | The desk recorded an intent but the shop has no matching request | Look it up, then close the unaccepted request. The shop blocks the original ID before allowing another attempt |

Closing a missing request can't undo a completed refund. If the original already went through, the shop returns its receipt. A timeout or an unavailable shop leaves the case open. Reconnect and check again.

### Check the ledgers

~~~sh
python desk.py --sandbox stop
python desk.py --sandbox audit
python desk.py --sandbox order cup
~~~

The audit reads both databases without starting the shop. Look for the same order ID, payment ID and receipt in `refunds` and `operations`. The tote has `amountMinor: 8400`. Declined attempts don't appear in `refunds`. Right after a lost response, the operation can still say `PENDING` while the platform already shows `SETTLED`. Start the sandbox and look up the refund.

The last command buys another cup. Substitute `tote` or `pack` to try another item. Restart with `python desk.py --sandbox serve`. The test shop keeps up to 100 orders. Use a new empty folder for a fresh shop, for example `python desk.py --sandbox --home study-2 serve`. Pass the same options on subsequent commands.

Sandbox data lives in `~/.triage-returns-sandbox` and ignores `AFTERCARE_HOME`. Use a dedicated directory, separate from ordinary orders. Only use synthetic data. Stop the launcher and back up the entire directory together, including `vendure/`, `data/`, the worker state and the keys. Treat the backup as private. Startup stops if a required database or login is missing. Never expose the sandbox to the internet.

See `sandbox/vendure/README.md` in the ZIP or the [shop API and tests on GitHub](https://github.com/SenSMon3/triage-desk/tree/main/sandbox/vendure).

## First start

~~~sh
python desk.py init
python desk.py serve
~~~

The first command creates `~/.triage-returns`. The second starts both services in the foreground on the same machine. Use another terminal, in the same folder, to run `python desk.py staff-code`. Treat the printed value as a password.

1. Open the [staff desk](http://127.0.0.1:8313/returns/?role=staff) and sign in. Register a delivered order and copy its access code. The shop should send that code privately to the buyer using an existing order channel.
2. Open the [buyer page](http://127.0.0.1:8313/returns/) in another browser session. Use the order code, choose a reason and submit a request.
3. Review the recommendation, ask the buyer a question if needed, then decline with a reason or approve with return instructions. The buyer can cancel until they submit tracking.
4. Record receipt only after the parcel arrives. Issue the refund through the original payment provider. Enter the amount and provider reference in Triage Desk, or reconcile a file as described below. The buyer will see the recorded receipt on the same page.

For regular orders the buyer page doubles as the message thread. The receipt shows what staff recorded. Buyers should check the payment provider for the settlement date. Each order represents one fully refundable unit. For an exchange, partial return or custom exception, check with the buyer and handle the other transaction separately.

## Shop policy

Edit `~/.triage-returns/returns.md` before taking requests. Keep the heading and one English rule. Change the number to a whole number from 1 to 3650.

~~~text
# Returns

Returns accepted within 14 days of delivery.
~~~

The day of delivery is day 0. The final day counts. The desk uses UTC calendar dates and freezes the age when a request arrives. The worker reads the rule on assessment. Let pending requests finish before changing it. A nonreturnable item, a request outside the window or a report of damage still reaches a person. Staff make every decision.

The optional classifier reads buyer notes. Enabling it sends them to the configured model endpoint. To opt in, set `AFTERCARE_MODEL_URL` to the full Chat Completions URL and `AFTERCARE_MODEL` to the model name before running `serve`. Set `AFTERCARE_MODEL_KEY` separately if needed. Use HTTPS for a remote model. See [worker configuration](https://github.com/SenSMon3/signal-yard/blob/main/docs/aftercare.md).

## Import orders

Save UTF-8 CSV with this header. Replace the examples with delivery dates from your store. `amountMinor` is the total in cents or fen. The supported currencies are USD, EUR and CNY.

~~~csv
orderId,item,amountMinor,currency,deliveredOn,returnable
SO-1048,Field tote,8400,USD,2026-09-07,true
SO-1049,Engraved pen,3600,CNY,2026-09-09,false
~~~

~~~sh
python desk.py import orders.csv --codes private-codes.csv
~~~

Use a new codes file for each batch. It stores one random buyer code and a retry ID per order. The file is written before the first request. If a connection fails, keep the CSV and run the identical command again. Wait for success before sharing the codes. Send each buyer only their own code. Never publish the file. If an access code leaks, issue a new one from the order view. The old code stops working.

## Match refunds to received returns

Export refunds from the payment provider. Convert only refund transactions into a UTF-8 CSV with these columns, keeping references and order IDs as text. Use the amount actually refunded in cents or fen. Include all attempts for an order in the same file.

~~~csv
transactionType,orderId,amountMinor,currency,state,reference
REFUND,SO-1048,8400,USD,PAID,refund_920014
REFUND,SO-1049,3600,CNY,PENDING,
~~~

Use `PAID` only for a completed refund. Pending or failed attempts use `PENDING` or `FAILED`. A sale for the same amount would be easy to confuse with a refund. The importer rejects a file containing any transaction type other than `REFUND`.

~~~sh
python desk.py match refunds.csv --ready ready.csv --exceptions review.csv
~~~

This step reads the current list of received returns. It writes two new files and leaves the cases alone.

- `ready.csv` contains one completed refund per matching order, with a unique reference and the exact amount and currency. The desk checks each reference for conflicts.
- `review.csv` lists the rest, including split refunds, repeats, missing payments, orders with no pending return and mismatched amounts. A receipt already recorded may have no pending return. Look up the order before taking any action. A missing match alone tells you nothing about whether money moved.

Check the two files. If there are matches, run the dry run, then record the approved rows.

~~~sh
python desk.py settle ready.csv
python desk.py settle ready.csv --apply
~~~

Only `--apply` changes cases. It validates the whole file again, then saves each return separately. If another operator changes a case partway through, earlier rows stay saved. Check and rerun the same file. An identical receipt on the same case is counted once. The desk does not call the payment provider.

To reconcile by hand, `python desk.py pending waiting.csv` exports the same columns as `ready.csv`. Copy only confirmed refunds into a new file. Set `state` to `PAID` and fill in the provider's `reference`. Keep `caseId`, `orderId`, `currency` and `amountMinor` unchanged.

Use up to 20,000 rows per input. Keep all rows for an order or a reference together. Matching sees the supplied file and receipts already recorded on the desk. If more than 20,000 returns are waiting for receipts, record older ones individually first.

## Operations

- If a running worker exits, the launcher tries again after 2, 8 and 30 seconds. The desk stays open. After three restarts, staff can keep processing cases manually while you investigate.
- Once a shop has started successfully, the launcher refuses to replace a missing or empty `data/desk.mv.db`. Restore the whole backup to its original path. If the worker data must move, follow the [Signal Yard recovery notes](https://github.com/SenSMon3/signal-yard/blob/main/docs/aftercare.md).
- `python desk.py health` checks the HTTP service. It does not probe the model or guarantee the worker has made progress. If a case is waiting, staff can take it over. Use `python desk.py serve --manual` during worker maintenance.
- `python desk.py stop` stops the launcher and both children. Use it before copying the whole private data folder for backup. Keep `credentials.json`, `returns.md`, `data/` and `yard/` together. Store exported access codes separately. These files are sensitive and the databases have no automatic retention cutoff.
- To upgrade, stop the old copy, back up, unpack the new build into a different program folder and use the same private data folder. Set `AFTERCARE_HOME` or pass `--home` **before** each command. Use the same service account. Keep the folder on a local disk and restrict it to that account.
- For another port, run `python desk.py --port 8413 serve` and pass `--port 8413` to the other commands too. Keep the port stable across worker restarts.
- The launcher listens only on `127.0.0.1`. For off-host access put HTTPS and rate limits in front of it. Expose the buyer paths `/returns/`, its static assets, `/api/returns/health` and `/api/returns/mine` with its subpaths. Keep staff and worker endpoints private. Avoid logging request bodies or authorization headers. Use a private origin for staff.

This is a single-store, single-host service. Staff share one key. The log can't identify individual operators. Regular orders have no live carrier or payment connector. The original code is under [PolyForm Noncommercial 1.0.0](https://github.com/SenSMon3/triage-desk/blob/main/LICENSE.md). See the bundled notices before distributing or using the software.
