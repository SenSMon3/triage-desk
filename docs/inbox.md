# Triage Desk · Ticket inbox and chat

A local support inbox built with Spring Boot and Vue 3. It suggests a category and priority for each ticket and shows the sentence that led to the suggestion. Reviewers can change either field before saving.

[简体中文](inbox.zh-CN.md) · [Returns](../README.md) · [Inbox](https://sensmon3.github.io/triage-desk/inbox.html) · [Chat](https://sensmon3.github.io/triage-desk/) · [HTTP API](API.md)

## Run locally

Java 21 and Maven 3.9 are required. The JAR includes the Vue client.

```sh
mvn clean package
java -jar target/triage-desk.jar
```

Open the [inbox](http://127.0.0.1:8313) to create a ticket, or transfer a conversation from the [chat](http://127.0.0.1:8313/chat). The local app saves tickets and review history in H2 under `./data`. It has no authentication. Keep it on loopback.

By default, routing uses English and Chinese keyword rules. The hosted demo uses sample tickets and keeps changes in your browser.

[![Ticket review](inbox.png)](https://sensmon3.github.io/triage-desk/inbox.html)

## Model settings

The [adapter](../src/main/java/dev/triage/ModelSuggester.java) sends non-streaming requests to an [OpenAI-compatible Chat Completions endpoint](https://developers.openai.com/api/reference/resources/chat). Chat lookup sends one question. **Suggest route** in the inbox sends the ticket title and body. Use HTTPS for remote providers, especially with a bearer token. Leave `TRIAGE_MODEL_BASE_URL` unset for offline use.

For a local gateway on port 8311 with strict JSON Schema support, restart the JAR from PowerShell.

```powershell
$env:TRIAGE_MODEL_BASE_URL = "http://127.0.0.1:8311/v1"
$env:TRIAGE_MODEL_NAME = "local-chat"
$env:TRIAGE_MODEL_STRUCTURED = "true"
java -jar target/triage-desk.jar
```

| Environment variable | Default | Notes |
| --- | --- | --- |
| `TRIAGE_MODEL_BASE_URL` | Unset | A trailing `/v1` is optional. |
| `TRIAGE_MODEL_NAME` | `local-chat` | Use the model name your gateway exposes. |
| `TRIAGE_MODEL_API_KEY` | Unset | Set only if the provider needs a bearer token. |
| `TRIAGE_MODEL_STRUCTURED` | `false` | Enable only if the gateway supports strict JSON Schema and temperature zero. |
| `TRIAGE_MODEL_TIMEOUT` | `20s` | A timeout leaves a retryable event on the ticket. |

[Local validation](../src/main/java/dev/triage/ModelOutput.java) runs with or without strict schema support. An inbox route must have exactly four string fields. `category` and `priority` must be recognized values, `reason` explains the choice and `evidence` must appear verbatim in the body. A correct quote can still support a bad suggestion. Only a reviewer can close the ticket.

A provider error or invalid response stays in the timeline. You can retry or finish the review by hand.

### HTTP 409 on save

The model call runs outside the database transaction. [TicketStore](../src/main/java/dev/triage/TicketStore.java) checks the ticket version and saves each update with its history entry in one transaction. If someone else saved first, a late suggestion or second review gets HTTP 409. Reload the ticket to see what changed. See the [API examples](API.md).

## Frontend development

Use Node.js 24 and npm from the repository root.

```sh
npm --prefix web ci
npm --prefix web test
npm --prefix web run demo
mvn clean package
```

The [Vite build](https://vite.dev/guide/build) checks the Vue types and bundles the inbox into `docs/inbox.html`. The same build writes the chat to `docs/index.html`. The JAR serves both pages in API mode. For live editing, run `npm --prefix web run dev` alongside the Java service.

Maven tests use H2 and a local mock provider. For the browser tests, package the JAR first and install Chromium once.

```sh
cd web
npx playwright install chromium
npm run e2e
```

Playwright starts its own Java process on port 18313 with an in-memory database. The suite covers offline use, narrow screens, Chinese input, draft retention across language changes, overrides and edits from conflicting tabs.

## License

[PolyForm Noncommercial 1.0.0](../LICENSE.md) applies to the original code. Commercial use outside its terms requires separate permission. See [NOTICE](../NOTICE) for scope and attribution.
