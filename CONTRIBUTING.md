# Test the returns desk

Use Git, Java 21, Maven 3.9, Python 3.11+ and Node 24. From a clean checkout run

~~~sh
npm --prefix web ci
npm --prefix web test
npm --prefix web run demo
python deploy/build.py
python deploy/practice.py dist/triage-returns --check
python deploy/test_matching.py
python deploy/test_install.py dist/triage-returns
npm --prefix dist/triage-returns/sandbox/vendure ci --ignore-scripts --no-audit --no-fund
npm --prefix dist/triage-returns/sandbox/vendure test
python deploy/test_store.py dist/triage-returns
cd web
npx playwright install chromium
npm run e2e
cd ..
python deploy/test_browser.py dist/triage-returns
python deploy/test_platform_browser.py dist/triage-returns
~~~

The installer test uses a temporary store, a nine-day policy, two service
processes and synthetic payment records. The browser test also starts its own
installation. Never point these tests at a running shop.

The [Vendure test](deploy/test_store.py) creates a temporary shop, loses the
reply to a refund and kills its own launcher. It reads the original receipt
from the stopped platform before restarting the desk. It also checks an
unsent request, a payment refusal and a race between two staff sessions.
For a bug in this path, include the two states and the order of operations.
Leave out buyer codes, staff keys, admin files and database copies.

The [returns page](docs/returns) ships in the JAR. On GitHub Pages the same
interface uses an in-memory [sample shop](docs/returns/sandbox.js). If you
change the [Signal Yard revision](deploy/signal-yard.rev), build into an
empty output folder and run `python deploy/practice.py dist/triage-returns`
to update the sample policy. Include the generated file in the change.

For changes to [return actions](docs/RETURNS-API.md), test both a valid
transition and a retry from another tab. Keep private staff advice out of
buyer responses and make sure receipt checks can run without changing data.

## Run the inbox locally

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
