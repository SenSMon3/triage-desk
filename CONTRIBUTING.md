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

Edit the [chat demo](web/chat) or the [Vue inbox](web/src), then run
`npm --prefix web run demo` to rebuild [the chat](docs/index.html) and
[the inbox](docs/inbox.html). Maven embeds both pages and the
[handoff catalog](web/chat/handoff.json). Keep the font
and library notices in both pages.

For a review conflict, give the two ticket versions and the order in which
the tabs submitted. Add a service test for the winning update and a browser
test for the stale tab. Browser tests reserve port 18313 and use in-memory H2.

For a model parsing change, include a small synthetic response and the
expected ticket state. Check the [API examples](docs/API.md) for the accepted
envelope. Leave real tickets, provider URLs and reviewer names out of reports.

## Check a save across a process crash

After packaging the JAR, run the restart test from the repository root.

~~~sh
npm --prefix web run e2e -- restart.spec.ts
~~~

The test starts its own Java process in a temporary working directory. It
stops the process as soon as the review request succeeds, restarts it and
checks the entire ticket history. Retrying the chat handoff must still return
that ticket. A normal shutdown would flush pending writes and miss this bug.

The default file database uses [H2's WRITE_DELAY setting](https://h2database.com/html/commands.html#set_write_delay)
with a value of zero. If you override the database URL, check the write policy
on your own database. This test covers a process exit on a local disk.
