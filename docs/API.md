# Ticket API

The default origin is `http://127.0.0.1:8313`. Send JSON with `Content-Type: application/json`. A ticket begins at version 0. Use the version returned by the last read or write.

Text limits count UTF-16 code units. A supplementary character such as 🔍 counts as two. Unpaired surrogate escapes in the title, body, reviewer or note return HTTP 400 before any write.

| Method | Path | Result |
| --- | --- | --- |
| GET | `/api/health` | Service status and configured engine, `rules` or `model`. Does not call the provider. |
| GET | `/api/tickets` | Summaries, newest first. Includes the current category and priority when present. |
| GET | `/api/tickets/{id}` | Ticket body, proposal, failure, final review and events in ascending revision order. |
| POST | `/api/tickets` | Create a ticket. Returns 201 and the ticket. |
| POST | `/api/tickets/{id}/suggest` | Request a suggested route. Returns 200 with a recorded outcome. |
| POST | `/api/tickets/{id}/review` | Close an open ticket. Returns 200 with the final decision. |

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

The response envelope must be valid UTF-8 under a 64 KiB limit. A top-level `error` field invalidates the entire response, even if it also includes a suggestion. `choices` must be a nonempty array. Duplicate keys, trailing JSON and Markdown fences fail validation.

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
