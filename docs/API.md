# Ticket API

The default origin is `http://127.0.0.1:8313`. Send JSON with `Content-Type: application/json`. A ticket begins at version 0. Use the version returned by the last read or write.

Text limits count UTF-16 code units. A supplementary character such as 🔍 counts as two. Unpaired surrogate escapes in the title, body, reviewer or note return HTTP 400 before any write.

| Method | Path | Result |
| --- | --- | --- |
| GET | `/api/health` | Service status and configured engine, `rules` or `model`. Does not call the provider. |
| GET | `/api/tickets` | Summaries, newest first. Includes the current category and priority when present. |
| GET | `/api/tickets/{id}` | Ticket body, proposal, failure, final review and events in ascending revision order. |
| POST | `/api/tickets` | Create a ticket. Returns 201 and the ticket. |
| POST | `/api/handoffs` | Save a curated chat handoff. Repeating the same request ID returns the original ticket at its current revision. |
| POST | `/api/chat/topic` | Ask the configured model to match one question to a read-only topic. |
| POST | `/api/tickets/{id}/suggest` | Request a suggested route. Returns 200 with a recorded outcome. |
| POST | `/api/tickets/{id}/review` | Close an open ticket. Returns 200 with the final decision. |

## Chat topics

The local chat offers a lookup when its own rules miss a question and a model is configured. It previews the question and waits for a second click before sending it. This endpoint never reads or updates a ticket.

```http
POST /api/chat/topic
Content-Type: application/json

{"question":"What did you collect from me?"}
```

The **only** accepted input is a single nonblank question up to 300 UTF-16 code units. Basic checks reject common secrets, long digit sequences, email markers and links. They cannot detect all private information. Use fictional text.

An example response is `{"topic":"TOTAL","evidence":"collect"}`. The quote must be a literal substring of the question containing at least two letters or digits and at most 120 UTF-16 code units. Permitted topics are `PAYMENTS`, `INVOICE`, `MEMBERSHIP`, `TOTAL`, `CARD`, `REFUND_STATUS` and `OTHER`. The browser looks up the matching fact from the original local payment state. `OTHER` leaves the question unresolved. Even a valid quote can point to the wrong topic.

Unknown input fields return 400. The server returns 503 without a configured model, 504 for a timeout, and 502 for other upstream failures or invalid responses. The browser stops waiting after 25 seconds, even if the server deadline is longer. Neither side accepts generated amounts, actions, status updates or free-form answers.

## Chat handoffs

The JAR serves a sample conversation at [`/chat`](http://127.0.0.1:8313/chat?followup=late). A visitor has to choose **Create local ticket** to write a ticket. Saving the handoff does not run the model, charge a card, refund a payment or close a ticket.

```http
POST /api/handoffs
Content-Type: application/json

{"requestId":"197542f8-4375-491c-b11d-b42cdbb5530a","lang":"en","state":"requested","reason":"late","days":5}
```

Use a fresh UUID per handoff. Keep the same ID and payload when retrying after a timeout. The success response is HTTP 200 with the ticket. Reusing the ID for a different valid request returns 409. Concurrent retries use [one transaction](../src/main/java/dev/triage/TicketStore.java) per attempt. The unique receipt key rolls back any losing insert, including the opening event.

| Reason | Valid payment states | Days |
| --- | --- | --- |
| `late` | `requested` | The customer reports 4–999 business days. |
| `withdraw` | `review`, `requested` | Omit or send null. |
| `reconfirm` | `review` only, after a customer retracts a cancellation request. Approval stays paused. | Omit or send null. |
| `posted` | `hold` | Omit or send null. |
| `missing` | `returned` | Omit or send null. |
| `human` | Any of the four states | Omit or send null. |

The server accepts `en` or `zh` and renders the [same fictional order](../web/chat/handoff.json) shown in the chat. Unknown fields or an invalid combination return 400. The browser retains the request ID for that scenario until replay, case change or reload. On GitHub Pages the transfer opens a sample ticket in the browser. No POST occurs.

## Example

Create a ticket with a nonblank title (up to 150 characters) and body (up to 8,000). Use the returned ID in the next two paths.

```http
POST /api/tickets
Content-Type: application/json

{"title":"Second payment","body":"We were charged twice for one invoice."}
```

A suggestion is optional. The offline rules match the word `charged` and the duplicate-payment signal `twice`.

```http
POST /api/tickets/1/suggest
Content-Type: application/json

{"version":0}
```

An accepted model reply must contain a JSON object in the string `choices[0].message.content`. Only these four keys are permitted.

```json
{
  "category": "BILLING",
  "priority": "HIGH",
  "reason": "The customer reports two charges for one invoice.",
  "evidence": "charged twice"
}
```

- Category is `BILLING`, `ACCESS`, `BUG` or `OTHER`.
- Priority is `LOW`, `NORMAL`, `HIGH` or `URGENT`.
- Reason must be nonblank and at most 320 characters.
- Evidence must be a nonblank, case-sensitive substring of the message body, at most 240 characters.

Both model operations require valid UTF-8 within 64 KiB and exactly one choice. A top-level error, a non-assistant role, an error or refusal in the choice or message, and any function or tool call invalidate a completion. Duplicate keys, trailing JSON and Markdown fences fail validation.

The first choice may omit `finish_reason` for compatibility with local gateways. When present it must be `"stop"`. A non-null `message.refusal` also invalidates the suggestion. Even if the content contains a matching quote, a truncated, filtered or refused response records a retryable failure without storing the provider's explanation.

Failed suggestions update the ticket to `FAILED`, clear the active suggestion and keep the earlier events. Read the new version before retrying or reviewing.

Submit a decision with a nonblank reviewer (up to 80 characters) and optional note (up to 600). Review can start directly from `NEW`, `SUGGESTED` or `FAILED`.

```http
POST /api/tickets/1/review
Content-Type: application/json

{"version":1,"reviewer":"Alex","category":"BILLING","priority":"NORMAL","note":"The pending hold was released."}
```

The final event is `ACCEPTED` when both fields match the proposal, `OVERRIDDEN` when either changes and `MANUAL` when there is no active proposal. The ticket is now `REVIEWED` and rejects further writes.

## Recovery

Invalid fields return 400, missing tickets return 404, and stale or completed tickets return 409. A conflict does not append an event. Read the latest ticket before deciding how to proceed. Concurrent suggestion calls may both reach the provider, but only one result can be stored for a given version.
