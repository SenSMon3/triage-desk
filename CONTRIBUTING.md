# Run the inbox locally

Use Java 21, Maven and Node 24. Start at the repository root.

~~~sh
npm --prefix web ci
npm --prefix web test
npm --prefix web run demo
mvn clean package
cd web
npx playwright install chromium
npm run e2e
~~~

The demo build writes [the standalone page](docs/index.html) before Maven
embeds it. Edit the Vue source in [web/src](web/src) and rebuild. Keep
the third-party notices in the generated page.

For a review conflict, give the two ticket versions and the order in which
the tabs submitted. Add a service test for the winning update and a browser
test for the stale tab. Browser tests reserve port 18313 and use in-memory H2.

For a model parsing change, include a small synthetic response and the
expected ticket state. Check the [API examples](docs/API.md) for the accepted
envelope. Leave real tickets, provider URLs and reviewer names out of reports.
