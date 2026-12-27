# Triage Desk

One annual plan, two $249 entries on the card. Should support issue a refund?

[Try the chat](https://sensmon3.github.io/triage-desk/) · [Watch a run](https://sensmon3.github.io/triage-desk/?play=1) · [Open the inbox](https://sensmon3.github.io/triage-desk/inbox.html) · [简体中文](README.zh-CN.md)

[![Pip checks two payments while a support agent reviews the suggested reply.](docs/chat.png)](https://sensmon3.github.io/triage-desk/?play=1)

Open [the chat five business days later](https://sensmon3.github.io/triage-desk/?followup=late). Mia still hasn't seen the credit. Click **Review handoff** to compare what she reported with the payment record, then **Review in inbox** to open ticket #1049. The highlighted sentence is the evidence for the suggested route.

In a fresh chat, say “Cancel the refund,” then “Don’t cancel it.” Approval stays paused. Open the handoff to see both instructions and the question billing needs to ask. If the request has already gone out, billing has to check whether it can still be stopped.

Switch to [Card hold](https://sensmon3.github.io/triage-desk/?case=hold) or [Refunded](https://sensmon3.github.io/triage-desk/?case=returned). The customer asks the same question, but the second entry now calls for a different reply.

The [chat](web/chat) uses a fictional order and [local rules](web/chat/chat-engine.cjs). GitHub Pages opens a sample inbox from the scenario and day count. The conversation stays in the tab. **Play demo** plays both roles, including approval. Nothing reaches a bank or a customer.

In the [refund lab](https://sensmon3.github.io/demos/refund/?lang=en), the policy changes halfway through a draft. Does the desk catch it?

## Review a ticket

The [sample inbox](https://sensmon3.github.io/triage-desk/inbox.html) shows the routing suggestion alongside the customer's words. On [ticket #1048](docs/inbox.png), change **High** to **Normal** and click **Save changes**. Open **Route changed** in Activity to see both decisions.

On **#1044**, the suggested quote doesn't appear in the message. The inbox rejects that suggestion. Reload to restore the [sample tickets](web/src/samples.ts).

[HTTP API](docs/API.md)

## Run your own inbox

Build with Java 21 and Maven 3.9. The [Vue 3](https://vuejs.org/guide/typescript/overview.html) client is already bundled.

```sh
mvn clean package
java -jar target/triage-desk.jar
```

Open [the local chat](http://127.0.0.1:8313/chat?followup=late), click **Review handoff** and choose **Create local ticket**. The server builds a summary from its [handoff catalog](web/chat/handoff.json). If you lose the response, retry in the same dialog. [The receipt and the ticket](docs/API.md#chat-handoffs) commit together, so the retry brings back the same ticket.

In the [inbox](http://127.0.0.1:8313), click **Suggest route** or set the category and priority yourself. The default rules match Chinese and English keywords. You can also start from **New ticket**.

[Spring Boot](https://docs.spring.io/spring-boot/3.5/system-requirements.html) saves messages and history in an H2 file under `./data` in the directory you launched it from. Keep this single-user app on loopback. It has no login or access controls, and reviewers enter their own names.

## Ask a model to interpret a question

With a model configured, open the [local chat](http://127.0.0.1:8313/chat) and ask “What did you collect from me?” If the rules don't recognize your wording, **Try model lookup** shows you the exact text first. Only **Send to configured model** shares that question. Use made-up details.

The model can pick a [topic and a quote](docs/API.md#chat-topics). For a match on `TOTAL`, the page reads the balance from the local ledger. Switch from **Charged twice** to **Card hold** and try the same question again. Only the first charge counts toward the total in the second case.

## Model settings

The [adapter](src/main/java/dev/triage/ModelSuggester.java) sends non-streaming requests to an [OpenAI-compatible Chat Completions endpoint](https://developers.openai.com/api/reference/resources/chat). Chat lookup sends one question. **Suggest route** in the inbox sends the ticket title and body. Use HTTPS for remote providers, especially with a bearer token. Leave `TRIAGE_MODEL_BASE_URL` unset for offline use.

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

[Local validation](src/main/java/dev/triage/ModelOutput.java) runs with or without strict schema support. An inbox route must have exactly four string fields. `category` and `priority` must be recognized values, `reason` explains the choice and `evidence` must appear verbatim in the body. A correct quote can still support a bad suggestion. Only a reviewer can close the ticket.

A provider error or invalid response stays in the timeline. You can retry or finish the review by hand.

### HTTP 409 on save

The model call runs outside the database transaction. [TicketStore](src/main/java/dev/triage/TicketStore.java) checks the ticket version and saves each update with its history entry in one transaction. If someone else saved first, a late suggestion or second review gets HTTP 409. Reload the ticket to see what changed. See the [API examples](docs/API.md).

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

[PolyForm Noncommercial 1.0.0](LICENSE.md) applies to the original code. Commercial use outside its terms requires separate permission. See [NOTICE](NOTICE) for scope and attribution.
