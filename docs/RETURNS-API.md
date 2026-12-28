# Returns API

A return belongs to one delivered order. For regular orders, the seller refunds through the payment provider and records the receipt here. [Vendure test orders](#vendure-test-orders) use a separate return label and a sandbox payment handler. The desk cannot move real funds.

All paths below use the `/api/returns` prefix. Send JSON with `Content-Type: application/json`. Successful calls return HTTP 200. Each request body is limited to 32 KiB. Field lengths count UTF-16 code units.

## Access

`GET /health` returns `{"enabled":true}` or `{"enabled":false}` without a credential. The sandbox adds `"store":true` when configured. This flag describes configuration, not the state of a refund. For every other call, send `Authorization: Bearer <token>`. Keep tokens out of URLs, analytics and logs. Use HTTPS when serving customers.

| Caller | Credential | Scope |
| --- | --- | --- |
| Staff | `AFTERCARE_STAFF_TOKEN` | Orders, decisions and settlement receipts |
| Worker | `AFTERCARE_WORKER_TOKEN` | Claim work and return an assessment |
| Buyer | A code issued for one order | Read that order, apply, cancel or add tracking |

Configure both service tokens together. Use distinct random strings with 32–240 characters from `A–Z`, `a–z`, `0–9`, `_` and `-`. A buyer code uses the same alphabet with a 128-character maximum. In Python, `secrets.token_urlsafe(32)` generates a suitable value.

When both service tokens are absent, the local ticket inbox keeps its default behavior and the returns endpoints are disabled. With both tokens set, the [original ticket API](API.md) requires staff access except for `/api/health`. The returns queue and the original inbox have separate records.

## Register a delivery

The [merchant CSV tools](../deploy/merchant.py) use the same endpoints. For a direct integration, send one `POST /orders` per order as staff. Replace the code and request ID in this example before submitting.

~~~json
{
  "requestId": "5f163391-04ab-4101-a0f7-51278e69466a",
  "buyerToken": "<fresh code for this order>",
  "order": {
    "orderId": "SO-1038",
    "item": "Canvas bag",
    "amountMinor": 7490,
    "currency": "CNY",
    "deliveredOn": "2026-01-12",
    "returnable": true
  }
}
~~~

- `orderId` is case-sensitive. Start with a letter or digit and use up to 64 ASCII letters, digits, hyphens or underscores. `item` accepts 1–160 characters on one line.
- `amountMinor` is an integer from 1 to 1,000,000,000. In this example the order total is ¥74.90. Supported currencies are CNY, EUR and USD.
- `deliveredOn` is a calendar date in UTC. Future dates and deliveries older than 100,000 days are rejected. The day of delivery counts as day zero.
- Set `returnable` to `false` to require staff judgment even inside the usual return window. Buyers can still file a claim.

The response contains only the order. The desk stores a digest of the buyer code. Deliver the code through your existing private customer channel. To replace a lost or exposed code, send `POST /orders/{orderId}/access` with a fresh `requestId` and `buyerToken`. This immediately revokes the old code. Retired codes cannot be assigned to another order.

If a registration or rotation response was lost, retry with the original request ID and body. An HTTP 409 with `CODE_RETIRED` means someone has since replaced that code. Do not forward the obsolete code to the buyer.

## Submit and follow a return

With the buyer code, `GET /mine` returns `{"order":{…},"case":null}` until the first application. Use `POST /mine/cases` to file it.

~~~json
{
  "requestId": "e4328208-39c0-48cd-8e96-a15b86467c07",
  "reason": "DAMAGED",
  "detail": "The shoulder strap came loose at the seam.",
  "lang": "en"
}
~~~

Choose `CHANGE_MIND`, `DAMAGED`, `WRONG_ITEM` or `OTHER`. Write 1–1,200 characters of detail. `lang` is `en` or `zh`. The server computes `ageDays` when the buyer submits the application. An overnight review doesn't move the cutoff.

The response is the new case. It starts at `version: 0` with status `SCREENING`. The case includes its `id`, order, reason, detail, language, frozen age, creation and update times, tracking, refund and chronological `events`. Every event has `status`, `at` and `note`. Use `GET /mine` to read the latest case. Buyers see `assessment: null` even after screening.

Staff can call `GET /cases/{id}` to see the assessment and the original policy quote. `GET /orders` and `GET /cases` return up to 200 rows each. Pass `q` for a case-insensitive substring of the order ID or, for cases, the case ID. Filter cases by exact `status`. For example, `GET /cases?status=RECEIVED&offset=200` returns the second page of cases awaiting a refund. Rows can move between pages as other operators update them. For accounting, use the [settlement snapshot](#reconcile-a-batch-of-refunds).

To open a specific order, use `GET /orders?exactOrderId=PO-1` and `GET /cases?exactOrderId=PO-1`. This filter is case-sensitive and excludes both `PO-10` and `po-1`. It can be combined with `q`, `status` (cases only) and `offset`. An empty result is an empty array. A blank `exactOrderId` is invalid.

Use `GET /cases?queue=staff` for work awaiting staff (`SCREENING`, `REVIEW`, `SHIPPED`, `RECEIVED`). The `closed` queue contains `REFUNDED`, `REJECTED` and `CANCELLED`. The default `all` includes returns waiting on buyers too. These filters run before pagination. For unanswered questions use `GET /cases?status=NEEDS_INFO`.

## Change a case

Staff post to `/cases/{id}/actions`. Buyers post to `/mine/actions` and include `id` in the body. Every action requires a new `requestId`, the last observed `version` and an `action`. Successful changes increment the version and append one event. **Every note is visible to the buyer.**

| Caller | Action | Required status | Result | Other fields |
| --- | --- | --- | --- | --- |
| Staff | `TAKE_OVER` | SCREENING | REVIEW | Optional `note`. Stops a pending worker. |
| Staff | `ASK` | REVIEW | NEEDS_INFO | `note` with one question |
| Buyer | `REPLY` | NEEDS_INFO | REVIEW | `note` with the answer |
| Staff | `APPROVE` | REVIEW | APPROVED | `note` with return instructions |
| Staff | `REJECT` | REVIEW | REJECTED | `note` explaining the decision |
| Buyer | `CANCEL` | SCREENING, REVIEW, NEEDS_INFO or APPROVED | CANCELLED | Optional `note` |
| Buyer | `SHIP` | APPROVED | SHIPPED | `carrier` and tracking `number` |
| Staff | `RECEIVE` | SHIPPED | RECEIVED | Optional `note` |
| Staff | `RECORD_REFUND` | RECEIVED | REFUNDED | `amountMinor`, `reference`, optional `note` |

Notes allow up to 1,000 characters. Carrier names allow 80 characters and tracking numbers allow 120. A cancelled order can have a new case with its own ID. Only one case per order can proceed to a refund.

While a question is open the buyer can reply or cancel. Staff must wait for a reply before approving or declining the return. The answer goes into the next `REVIEW` event. Signal Yard keeps the initial assessment and does not screen the case again. Each question and reply adds one to the version, so use the latest value from the case instead of assuming a fixed step number. Staff can ask up to five questions per case. A sixth attempt returns HTTP 409 with `QUESTION_LIMIT`.

After paying through your provider, record their unique, buyer-safe receipt reference (1–120 characters) and the full original amount. The buyer can now see the receipt under `case.refund`.

~~~json
{
  "requestId": "4097628b-0191-4fd7-9093-06281a9f3a69",
  "version": 4,
  "action": "RECORD_REFUND",
  "reference": "REF-408217",
  "amountMinor": 7490
}
~~~

## Vendure test orders

These routes require the staff credential and a configured local shop. For a direct Java launch, set `AFTERCARE_STORE_URL` to the adapter's `http://127.0.0.1:<port>` and `AFTERCARE_STORE_TOKEN` to a distinct random 32–240 character URL-safe secret. Keep the token separate from the Vendure admin login. The adapter and the desk communicate over loopback. The browser only calls the desk.

1. `GET /store/orders` lists paid, delivered orders available for import and orders already linked to this shop. Each row has the six order fields plus `outboundNumber`, `carrier`, `number` and `imported`. The last two tracking numbers serve different trips. The outbound number is for the original delivery. The buyer uses `number` for the return.
2. `POST /store/import` takes `requestId`, `orderId` and a fresh `buyerToken`. It rereads the sale, binds the payment and return label, and returns the order. Amount and currency come from the shop. Save the buyer code privately before posting so a lost response can be retried.
3. Use the usual application and approval endpoints. `GET /mine` and the case now have a `store` object with `outboundNumber`, `carrier`, `number`, `trackingState` and `refundState`. The buyer's `SHIP` action must match this return label.
4. Use `POST /cases/{id}/store` for each row below. Send a fresh UUID in `requestId`, the latest case `version` and the `action`. The response is the updated case. Read its version after every request. A refund can add two events.

| Action | When | Result |
| --- | --- | --- |
| `SCAN` | Shipped | Simulate the next carrier scan. The label goes from `LABEL_CREATED` to `IN_TRANSIT` to `DELIVERED`. |
| `SYNC` | Shipped | Read the existing carrier status without advancing it. |
| `REFUND` | Received, `NONE` or `DECLINED` | Ask Vendure to refund the original payment in full. |
| `CHECK_REFUND` | Received, `UNKNOWN` or `PENDING` | Query the existing operation. This action never submits a refund. |
| `CLOSE_MISSING` | Received, `UNKNOWN` | Ask the shop to block an unreceived request permanently. If it already exists, return its actual state instead. |

Carrier delivery leaves the case at `SHIPPED`. Staff must inspect the parcel and use `RECEIVE` on the ordinary actions endpoint before requesting a refund. The manual receipt action and CSV settlement routes exclude linked orders, including when the adapter is offline.

To test a lost response after inspection, replace the version and UUID in this request.

~~~json
{
  "requestId": "1d73dbdb-90dc-4975-a78b-cab6df16a875",
  "version": 6,
  "action": "REFUND",
  "scenario": "LOST"
}
~~~

Only `REFUND` accepts a scenario. `NORMAL` is the default. `DECLINE` refuses the request before settlement and permits a new, deliberate request. `LOST` commits the test refund and withholds the response. The case remains `RECEIVED` with `refundState: UNKNOWN`. Use `CHECK_REFUND` with a fresh request ID and the returned version, even after restarting the desk.

The fourth scenario, `UNSENT`, stops after the desk saves its intent but before sending it. A lookup can't find this payment request. Use `CLOSE_MISSING` to ask the shop to reserve its original ID as declined. A later copy of that request can no longer settle. Only a verified decline allows a new request. A refund already recorded at the shop stays settled.

HTTP 200 alone doesn't indicate settlement. Look for `REFUNDED`, `store.refundState: SETTLED` and the matching `refund.reference`. A missing lookup, a timeout or a mismatched receipt is insufficient. Leave the case open until the shop confirms the order, payment, currency, total and reference. If the shop is offline, restore it and check both ledgers before intervening.

See the [store API tests](../src/test/java/dev/triage/returns/StoreApiTest.java) for racing staff requests and invalid replies.

## Reconcile a batch of refunds

Use staff access for both requests. `GET /settlements/pending` takes one snapshot of cases in `RECEIVED`, oldest receipt of goods first. Each row contains only `caseId`, `orderId`, `amountMinor` and `currency`. If the response contains 20,001 rows, the export exceeds the 20,000-row limit. Stop and reduce the queue before exporting again.

For each payment in a provider report, send the corresponding row plus its reference to `POST /settlements/check`.

~~~json
{
  "caseId": "2fdce9a6-1288-49dd-a0e0-bbd661141800",
  "orderId": "SO-1038",
  "amountMinor": 7490,
  "currency": "CNY",
  "reference": "REF-408217"
}
~~~

The check returns `{"ok":true}` when the details match and the case is awaiting this payment with an unused reference, or when this exact refund has already been recorded. A mismatch returns HTTP 409. This check has no side effects and needs no request ID. Another operator can still record a payment between the check and the actual write. Read the current case and submit `RECORD_REFUND` only if it is still in `RECEIVED`.

## Signal Yard worker

1. Send `POST /jobs/claim` with `{}`. An idle queue returns `{"job":null}`. Otherwise `job` contains `id`, `caseId`, `lease`, `attempt`, `orderId`, `item`, `ageDays`, `returnable`, `reason`, `detail` and `lang`.
2. A lease lasts 120 seconds. Send `POST /jobs/{id}/complete` using the job ID and the lease returned by that claim. The worker can suggest a decision. Staff make the decision.
3. On failure, send `POST /jobs/{id}/fail` with `{"lease":"<lease>"}`. The next attempt becomes available after 5 seconds, then 15 seconds. If a worker disappears, its claim expires and another worker can pick up the same job with a new lease. After three unsuccessful claims, the case moves to manual review on the final failure or the next poll after expiry. Staff can also take over at any time during screening.

A successful completion moves the case to `REVIEW` in the same transaction as the assessment. Both completion and failure return `{"ok":true}`. A worker receiving HTTP 409 must drop its stale result.

~~~json
{
  "lease": "<lease from claim>",
  "assessment": {
    "decision": "MANUAL_REVIEW",
    "summary": "The buyer reported a damaged strap.",
    "draft": "Could you confirm which seam came loose?",
    "policy": {
      "path": "returns.md",
      "line": 3,
      "quote": "Returns accepted within 14 days of delivery."
    },
    "windowDays": 14,
    "eligible": true,
    "source": "rules"
  }
}
~~~

`eligible` must match `ageDays <= windowDays`. The window is 1–3,650 days. Only a returnable `CHANGE_MIND` request inside the window can receive `RECOMMEND_APPROVAL`. All other cases require `MANUAL_REVIEW`. The source is `rules` or `model`. The worker provides the policy text. The desk checks the shape and consistency of the result and does not fetch that file.

The summary allows 700 characters, the draft 1,000 and the quote 500. The policy path must be a relative ASCII path (up to 240 characters, no `.` or `..` segments). Line numbers start at 1 and cannot exceed 1,000,000.

## Retries and conflicts

If the response to an order, application or action is lost, resend the same body with the same UUID and credential. The desk returns the current resource without repeating the action. Reusing that UUID for a different operation or payload returns HTTP 409. After an ambiguous settlement result, check the receipt in `GET /cases/{id}` before taking any further action with the payment provider.

A worker can retry a lost completion response with the same lease and assessment. An expired or replaced lease cannot change a case. Cancellation and human takeover invalidate pending work.

Error responses contain `message` and `code`. HTTP 400 indicates bad data, 401 invalid credentials, 404 a missing resource or disabled service, 409 a conflict, 413 an oversized body and 415 an unsupported content type. The store routes use 502 for inconsistent platform data and 503 when a response is unavailable. If the database is unavailable, retry the request with the original UUID after service recovers.

[API tests](../src/test/java/dev/triage/returns/ReturnsApiTest.java) · [Concurrent updates](../src/test/java/dev/triage/returns/ReturnsRaceTest.java) · [Lease recovery](../src/test/java/dev/triage/returns/ScreeningQueueTest.java)
