# Vendure test shop

[简体中文](#本地测试店铺)

The first run buys a canvas bag ($84), a ceramic cup ($36) and a daypack ($58) in three separate [Vendure](https://github.com/vendurehq/vendure) Shop API sessions. The Admin API packs, ships and delivers each order. The test card settles charges and refunds locally. Parcel Lane is a simulated return carrier.

## Try a lost refund response

From the extracted **triage-returns** directory, install the sandbox dependencies once. Use Node.js 24 or 22.15+, Java 21 and Python 3.11+.

~~~sh
npm --prefix sandbox/vendure ci --ignore-scripts --no-fund --no-audit
python desk.py --sandbox serve
~~~

Run `python desk.py --sandbox staff-code` in another terminal. Open the returns desk, import the bag order and give its code to the buyer in a separate window. Approve the return, submit its label and scan it twice. Inspect the parcel before issuing the refund.

Choose **lost response**. Vendure saves the refund before the shop returns HTTP 504. Check the existing refund on the case. The desk reads the original payment, amount and receipt back from Vendure.

Stop the desk and wait for it to exit before checking the databases or placing another order.

~~~sh
python desk.py --sandbox stop
python desk.py --sandbox audit
python desk.py --sandbox order cup
~~~

The audit prints three arrays. `orders` includes the outbound and return tracking numbers. `refunds` comes from Vendure. `operations` comes from the separate return ledger. One settled refund for the bag has `amountMinor: 8400` and the same reference in both ledgers. A declined attempt appears only in `operations`.

Use `tote`, `cup` or `pack` for a new order. Each test shop supports up to 100 orders. Back up the **whole** stopped sandbox directory. Restoring the shop alone can separate a receipt from its case.

## Local interface

`desk.py` assigns two loopback ports, a new bearer token and a private directory. Only the Java service gets the token. Vendure's GraphQL listener also checks a separate in-memory secret. The test shop never needs merchant, carrier or payment credentials.

| Route | Behavior |
| --- | --- |
| `GET /health` | Ready once the shop and return ledger agree. |
| `GET /orders`, `GET /orders/{orderId}` | Read the original Vendure payment, delivery and assigned return label. |
| `GET /orders/{orderId}/tracking` | Read the latest return scan. |
| `POST /orders/{orderId}/scan` | Send a fresh `requestId` to advance from label created to in transit to delivered. Reusing it cannot advance the parcel. |
| `POST /refunds` | Send a UUID `operationId`, `orderId`, `paymentId`, `amountMinor`, `currency` and `scenario`. Only the full amount of a delivered return qualifies. |
| `GET /refunds/{operationId}` | Read the result without submitting another refund. |
| `POST /refunds/{operationId}/close` | Send the same five payment fields without `scenario`. The ID in the body must match the URL. If the request arrived earlier, return its current result. Otherwise reserve the ID as declined so a late copy cannot pay out. |

`NORMAL` calls Vendure's `refundOrder`. `LOST` does the same and drops the successful response. `DECLINE` records a refusal before any refund. If a database write fails the service stops accepting requests. Restart it to check the saved shop against pending operations. Only this isolated test card can treat an absent refund after a cold start as proof that no money moved.

A missing operation can also mean the desk never reached the shop. A 404 alone cannot rule out a delayed request. Close the original operation first. Only after confirming a decline can staff issue a new refund. The shop serializes closing and refunding so the first request to arrive decides the outcome.

From this directory, run `npm test` for a fresh shop, duplicate requests, competing refunds, a forced restart and a failed snapshot write. The test uses a temporary directory. Dependencies are installed separately and retain their own licenses. Vendure is available under [GPL-3.0-or-later](https://github.com/vendurehq/vendure/blob/master/LICENSE.md).

## 本地测试店铺

第一次启动时，程序通过 Vendure 的买家接口分三次下单，买一个帆布包（84 美元）、一个陶瓷杯（36 美元）和一个双肩包（58 美元）。发货和签收走 Vendure 管理接口。支付用本地测试卡，退件扫描由模拟承运商 Parcel Lane 提供，不会扣款或寄件。

在解压后的 **triage-returns** 目录执行上面的安装和启动命令。另开一个终端，运行 `python desk.py --sandbox staff-code` 查看客服密钥。

1. 客服导入帆布包订单，把查询码交给另一个窗口的买家。
2. 买家申请退货，客服同意后，买家提交退货运单。客服扫描两次，分别代表运输中和送达。
3. 客服验收后，选择退款时丢失响应。Vendure 已经退了 84 美元，客服端看到的却是超时。
4. 点击查单。系统按原操作编号核对支付记录，买家就能看到退款回执。

如果店铺查不到这次退款，先关闭原请求，再核对结果。若退款已完成，关闭操作会返回已有回执。若原请求确实没到，店铺会记下这个编号，即使请求随后到达，也不会执行退款。确认原请求已被拒绝后，客服才可以重新发起退款。

用 `python desk.py --sandbox stop` 停机，等服务退出后再执行以下命令。

- `python desk.py --sandbox audit` 只读核对两个数据库。`refunds` 是 Vendure 的退款记录，`operations` 是退货台向店铺发起的操作。帆布包的两条记录应有相同的回执号，金额都是 8400 美分。被拒绝的尝试只出现在 `operations`。
- `python desk.py --sandbox order cup` 再下一笔陶瓷杯订单。把 `cup` 换成 `tote` 或 `pack` 就能买帆布包或双肩包。重启后即可导入新订单，每家测试店最多 100 单。

备份时复制整个已停机的沙箱目录。若写盘失败，接口会停止接单。重启后程序先查已落盘的退款，再处理悬而未决的记录。真实支付渠道可能延迟入账，不能照搬测试卡的判定规则。
