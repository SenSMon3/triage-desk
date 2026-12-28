# Triage Desk

A self-hosted returns desk for a single store. Buyers use an order code to request a return, answer questions and track the refund. Staff handle the whole conversation on the order.

[简体中文](README.zh-CN.md) · [Try a return](https://sensmon3.github.io/triage-desk/returns/?lang=en) · [Setup and operations](deploy/README.md) · [API](docs/RETURNS-API.md)

[![A buyer returning a canvas tote six days after delivery](docs/returns.png)](https://sensmon3.github.io/triage-desk/returns/?lang=en)

Try the tote, then the chipped mug. [Signal Yard](https://github.com/SenSMon3/signal-yard) checks the return window and flags damage even if the buyer selected *Changed my mind*. Staff can ask a question, send return instructions or explain why they declined. The online version uses sample orders and resets on reload.

## Run your own desk

Download `triage-returns.zip` from a [successful main build](https://github.com/SenSMon3/triage-desk/actions/workflows/ci.yml?query=branch%3Amain+event%3Apush+is%3Asuccess) and extract it. You need Java 21 and Python 3.11 or later.

~~~sh
cd triage-returns
python desk.py serve
~~~

In a second terminal, run `python desk.py staff-code` from the same directory. Sign in to the [staff desk](http://127.0.0.1:8313/returns/?role=staff&lang=en) and add a delivered order. Give the buyer the code for **that order only**. Use a separate window to try the [buyer page](http://127.0.0.1:8313/returns/?lang=en).

The launcher starts Spring Boot and the Python worker on one machine. Orders and case history live in H2. Signal Yard saves its progress in SQLite. The default configuration runs offline. A Chat Completions endpoint is optional.

## Closing a return

Once the parcel arrives, mark it received. Issue the refund through your payment provider and record its reference on the case. The buyer can now see the amount and reference. Triage Desk never transfers money.

For a batch, [match a refund export](deploy/README.md#match-refunds-to-received-returns) against received orders. The desk puts duplicate references, partial refunds and missing payments in a separate file for review.

The first release handles full returns in CNY, EUR and USD. Staff share a key. The service binds to loopback. Read the [deployment notes](deploy/README.md#operations) before giving buyers remote access.

## Build from source

With Git, Maven 3.9, Java 21 and Python 3.11+ installed, run these commands from a checkout.

~~~sh
python deploy/build.py
python deploy/test_install.py dist/triage-returns
~~~

The build pulls a [pinned Signal Yard revision](deploy/signal-yard.rev) and writes `dist/triage-returns.zip`. Use `--yard PATH` for a local Signal Yard checkout that contains that revision.

The original [support inbox and chat](docs/inbox.md) run separately. [Try the chat](https://sensmon3.github.io/triage-desk/) or [review a ticket](https://sensmon3.github.io/triage-desk/inbox.html).

[PolyForm Noncommercial 1.0.0](LICENSE.md) · [Third-party notices](NOTICE). Commercial use outside the license requires separate permission.
