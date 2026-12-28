# Triage Desk

一套可以自己部署的退货工作台。买家凭查询码申请退货，客服在同一张单上看留言、查物流、确认收货。退完款，买家和客服都能查到这笔流水。

[English](README.md) · [在线试用](https://sensmon3.github.io/triage-desk/returns/?lang=zh&view=shop) · [安装版实录 · 36 秒](https://sensmon3.github.io/demos/?lang=zh&film=shop) · [接口文档](docs/RETURNS-API.md)

[![帆布包正在寄回仓库，左边能看到发货和退货两个运单号](docs/returns.zh-CN.png)](https://sensmon3.github.io/triage-desk/returns/?lang=zh&view=shop)

先退一次 84 美元的帆布包。验货后选“响应丢失”，再确认退款。店铺已经退了钱，客服这边却没收到回执。点“查询原退款”就能拿到流水号。切回买家，看看两边的号码能不能对上。

在线版的示例订单刷新后会重置。实录用的是本机安装版，买家和客服各开一个窗口，连着同一家 Vendure 测试店。退件物流和支付卡都是模拟的。

## 在自己的电脑上运行

准备 Java 21 和 Python 3.11 或更高版本。从 [main 分支构建记录](https://github.com/SenSMon3/triage-desk/actions/workflows/ci.yml?query=branch%3Amain+event%3Apush+is%3Asuccess) 下载 `triage-returns.zip` 并解压。要跑实录里的测试店，再装一个 Node.js 24。

~~~sh
cd triage-returns
npm --prefix sandbox/vendure ci --ignore-scripts --no-audit --no-fund
python desk.py --sandbox serve
~~~

另开一个终端，进入同一目录，运行 `python desk.py --sandbox staff-code` 查看客服密钥。登录[客服页](http://127.0.0.1:8313/returns/?view=shop&role=staff&lang=zh)，导入一笔订单。把生成的订单查询码填到另一个窗口的[买家页](http://127.0.0.1:8313/returns/?view=shop&role=buyer&lang=zh)。退完款可以[停机查账，再下一单](deploy/README.zh-CN.md#停机查账再下一单)。

下单、发货和退款走 Vendure 接口。[Signal Yard](https://github.com/SenSMon3/signal-yard/blob/main/README.zh-CN.md) 负责核对退货期、给客服拟回复。比如买家写“显示已签收，家里没收到快递”，客服会看到核实签收凭证的提醒。初审进程拿不到支付密钥。

## 用自己的订单

直接运行 `python desk.py serve`，用 `python desk.py staff-code` 查看客服密钥。普通模式不用装 Node.js，数据和测试店分开保存。可以[手工登记订单](deploy/README.zh-CN.md#开店前先走一单)，也可以[批量导入](deploy/README.zh-CN.md#批量登记订单)。收到退件后，店家在原支付渠道退款，回到工作台[登记流水号](https://sensmon3.github.io/triage-desk/returns/?lang=zh)。

单子多时，可以[导入支付渠道的退款流水](deploy/README.zh-CN.md#拿支付渠道的退款流水对账)。同一订单退了两笔、金额对不上，或者仓库收了货却查不到退款，这些都会单独列出来。

目前支持单店整单退货，币种包括人民币、美元和欧元。普通模式没接真实快递和支付账号。客服共用一把密钥。服务默认只允许本机访问，给外部买家用之前请先看[部署说明](deploy/README.zh-CN.md#停机备份和升级)。

## 从源码构建

装好 Git、Maven 3.9、Java 21 和 Python 3.11 或更高版本，在仓库根目录运行以下命令。

~~~sh
python deploy/build.py
python deploy/test_install.py dist/triage-returns
~~~

构建脚本会拉取[指定版本的 Signal Yard](deploy/signal-yard.rev)，生成 `dist/triage-returns.zip`。如果本地已经有包含该版本的 Signal Yard 仓库，可以给构建命令加上 `--yard 仓库路径`。

要测店铺接口，在 `dist/triage-returns` 里装好[沙箱依赖](sandbox/vendure/README.md#本地测试店铺)，再回仓库根目录运行 `python deploy/test_store.py dist/triage-returns`。测试会在退款后强制结束启动器，直接查 Vendure 的账，再重启工作台核对回执。

原有的[工单台和客服对话](docs/inbox.zh-CN.md)可以单独运行。[试用客服对话](https://sensmon3.github.io/triage-desk/?lang=zh) · [查看工单台](https://sensmon3.github.io/triage-desk/inbox.html?lang=zh)

[PolyForm Noncommercial 1.0.0](LICENSE.md) · [第三方声明](NOTICE)。超出许可范围的商用需另行授权。
