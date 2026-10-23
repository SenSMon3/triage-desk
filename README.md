# Triage Desk

A support inbox built with Spring Boot and Vue 3. Review a suggested route alongside the customer's message. If you change the team or priority, the ticket keeps both decisions.

[Open the sample inbox](https://sensmon3.github.io/triage-desk/) · [HTTP API](docs/API.md) · [简体中文](README.zh-CN.md)

[![Ticket 1048 highlights a duplicate charge next to the review form.](docs/inbox.png)](https://sensmon3.github.io/triage-desk/)

Open **#1048**. The customer got one invoice and two $249 charges. Change **High** to **Normal**, click **Save changes**, then expand **Route changed** in Activity. For a suggestion rejected because the quote didn't match, open **#1044**.

The browser demo uses [sample tickets](web/src/samples.ts) and local rules. Reload to reset it. Run the Java service below to use your own model.

## Run locally

Use Java 21 and Maven 3.9. The bundled [Vue 3](https://vuejs.org/guide/typescript/overview.html) interface is already built.

```sh
mvn clean package
java -jar target/triage-desk.jar
```

Open [127.0.0.1:8313](http://127.0.0.1:8313). The inbox starts empty. Click **New ticket**, enter a message and choose **Suggest route** or classify the ticket directly. The local rules match English keywords. [Spring Boot](https://docs.spring.io/spring-boot/3.5/system-requirements.html) stores the inbox and its history in an H2 file under `./data`, relative to the launch directory.

## Connect a model

Set the base URL to enable an [OpenAI-compatible Chat Completions](https://developers.openai.com/api/reference/resources/chat) service. This PowerShell example assumes a model gateway already running on port 8311.

```powershell
$env:TRIAGE_MODEL_BASE_URL = "http://127.0.0.1:8311/v1"
$env:TRIAGE_MODEL_NAME = "local-chat"
$env:TRIAGE_MODEL_STRUCTURED = "true"
java -jar target/triage-desk.jar
```

- The base URL accepts an optional trailing `/v1`. Leave it unset to use the offline rules.
- `TRIAGE_MODEL_NAME` defaults to `local-chat`. Set `TRIAGE_MODEL_API_KEY` through the environment if your provider requires a bearer token.
- Enable `TRIAGE_MODEL_STRUCTURED` only for gateways that support a strict JSON schema and temperature zero. It defaults to `false`. Both modes validate the result locally.
- `TRIAGE_MODEL_TIMEOUT` defaults to `20s`. Provider errors, timeouts and rejected output become retryable events. A reviewer can still finish the ticket manually.

A suggestion request sends the title and body to the configured provider. Use a trusted endpoint and test data. This single-user application binds to loopback. Reviewer names are self-reported and the local database contains message text. It has no login or access-control layer.

## How a decision is recorded

The [model adapter](src/main/java/dev/triage/ModelSuggester.java) sends a non-streaming request. [Validation](src/main/java/dev/triage/ModelOutput.java) requires four string fields, a known category and priority, and a verbatim quote from the body. A valid quote can still accompany a wrong classification. Only a human review closes the ticket.

The model runs outside the database transaction. [TicketStore](src/main/java/dev/triage/TicketStore.java) compares the original version during each update and appends one event in the same transaction. A late response or competing review gets HTTP 409. Reload to inspect the winning revision. Failed attempts stay in the timeline.

See the [HTTP contract](docs/API.md) for request examples and failure handling.

## Change the interface

Use Node.js 24 and npm. Run the following from the repository root.

```sh
npm --prefix web ci
npm --prefix web test
npm --prefix web run demo
mvn clean package
```

The [Vite build](https://vite.dev/guide/build) type-checks the Vue components and regenerates `docs/index.html` with the font, icons and third-party notices embedded. The JAR switches this same page into API mode at serve time. For live editing, run `npm --prefix web run dev` alongside the Java service.

Maven tests use H2 and a loopback mock provider. For the browser suite, install Chromium once and run the tests from `web` after packaging the JAR.

```sh
cd web
npx playwright install chromium
npm run e2e
```

The browser suite starts its own Java process on port 18313 with an in-memory database. It covers offline use, narrow screens, Chinese input, overrides and conflicting browser tabs.

## License

[PolyForm Noncommercial 1.0.0](LICENSE.md) applies to the original code. Commercial use outside its terms requires separate permission. See [NOTICE](NOTICE) for scope and attribution.
