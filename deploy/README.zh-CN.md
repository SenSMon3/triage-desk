# 部署退货工作台

[English](README.md) · [获取源码和构建安装包](https://github.com/SenSMon3/triage-desk/blob/main/README.zh-CN.md) · [接口文档](https://github.com/SenSMon3/triage-desk/blob/main/docs/RETURNS-API.md)

解压后进入 `triage-returns` 目录。下面的命令都在这个目录里运行。机器上需要 Java 21 和 Python 3.11 或更高版本。安装包里已经有网页、Java 服务和对应版本的 Signal Yard。默认不调用模型。

## 用 Vendure 试一笔退款

测试店铺还需要 Node.js 22.15 或更高版本，建议用 24。首次运行时联网安装依赖，以后只需运行第二条命令。Windows 如果不允许运行 `npm.ps1`，把 `npm` 写成 `npm.cmd` 即可。

~~~sh
npm --prefix sandbox/vendure ci --ignore-scripts --no-audit --no-fund
python desk.py --sandbox serve
~~~

再开一个终端，在同一目录运行 `python desk.py --sandbox staff-code`。用打印出的密钥登录[客服页](http://127.0.0.1:8313/returns/?view=shop&role=staff&lang=zh)。导入 84 美元的帆布包订单，把**这笔订单的查询码**填到另一个窗口的[买家页](http://127.0.0.1:8313/returns/?view=shop&role=buyer&lang=zh)。

1. 买家申请退货。客服核对初审建议，同意退货。买家点“已交给快递”，用系统分配的退货面单寄回。留意发货、退货用的是两个单号。
2. 客服依次点“模拟揽收”和“模拟签收”。点“同步物流”只会查询进度。包裹送达仓库后，客服还要核对实物、确认验货。
3. 退款时选“响应丢失”，确认测试退款。此时 Vendure 已经退了款，客服却没收到回执。点“查询原退款”，核对两个窗口里的金额和流水号。

换一笔订单，试着留言“物流显示已签收，家里没收到快递”。客服会看到核实签收凭证的提醒。沙箱里的 Signal Yard 只读取本地条款和留言，不会使用环境里已有的模型密钥。

| 退款时选择 | 店铺的记录 | 客服接下来做什么 |
| --- | --- | --- |
| 正常返回 | 已退款 | 和买家核对回执 |
| 响应丢失 | 已退款，回复没送到 | 查原退款，重启后也能查 |
| 支付渠道拒绝 | 没有退款 | 确认原因后再发起一笔 |
| 请求未送达 | 店铺还没收到这次请求 | 先查原退款，再关闭未受理请求，确认已关闭后才可以重试 |

关闭请求时，店铺会先核对原来的编号。若这笔钱已经退过，直接返回原回执。若原请求确实没到，店铺会锁住这个编号，迟到的请求也不会生效。店铺断线时先等它恢复，不能把“没查到”当成“没退过”。

### 停机查账，再下一单

~~~sh
python desk.py --sandbox stop
python desk.py --sandbox audit
python desk.py --sandbox order cup
~~~

第二条命令只读两个数据库。对照 Vendure 的 `refunds` 和退货操作记录 `operations`，检查订单号、支付单号和退款回执是否一致。帆布包的 `amountMinor` 应为 8400 美分。被拒绝的请求只会出现在 `operations` 里。刚丢失回执就停机，可能看到一边是 `SETTLED`，另一边还是 `PENDING`。重启后查询原退款即可核对。

第三条命令会再下一单陶瓷杯。换成 `tote` 买帆布包，`pack` 买双肩包。重新运行 `python desk.py --sandbox serve` 就能导入新订单。每家测试店最多 100 单。需要开新店时，指定空目录，例如 `python desk.py --sandbox --home study-2 serve`，以后每条命令都带同样的参数。

订单、发货和退款走本机 Vendure 接口。退件物流和支付卡是模拟的，不会真实寄件或打款。沙箱只用于测试数据，不要对公网开放。默认数据目录为 `~/.triage-returns-sandbox`，不读取 `AFTERCARE_HOME`。备份前先停机，把整个目录连同 `vendure/`、`data/`、初审记录和密钥一起保存，限制访问。缺少数据库或登录文件时，程序会停止启动。接口和独立测试见[店铺说明](https://github.com/SenSMon3/triage-desk/tree/main/sandbox/vendure)。

## 开店前先走一单

~~~sh
python desk.py init
python desk.py serve
~~~

第一条命令会在当前用户的主目录里建一个 `.triage-returns` 文件夹，存放店铺数据。第二条命令会启动工单台和初审服务。保持这个窗口开启，再开一个终端，运行 `python desk.py staff-code` 查看客服登录密钥。别把这串密钥发给买家。

1. 登录[客服工作台](http://127.0.0.1:8313/returns/?role=staff&lang=zh)，登记一笔已签收订单，复制这笔订单的查询码。正式使用时，通过原订单渠道私下交给买家。
2. 换一个浏览器窗口打开[买家页面](http://127.0.0.1:8313/returns/?lang=zh)，填查询码，选择原因，提交退货申请。
3. 客服查看初审建议和店铺条款。需要核实细节时，可以在退货单里提问。买家在原页面回复。决定同意退货时，填好寄回地址和要求。拒绝时，说明原因。
4. 买家寄出包裹后填写快递公司和运单号。在提交物流信息前，买家仍可撤销申请。
5. 仓库收到包裹后，客服确认收货。在原支付渠道完成退款，再把实际金额和退款流水号记入工单。买家可以在原页面看到这笔记录。实际到账时间以支付渠道为准。

普通店铺按整单退货处理。补发、换货或只退部分金额，需要客服另行处理。普通模式没有接入真实支付和快递账号，也不会给买家发邮件。

## 设置退货期

接收申请前，打开 `~/.triage-returns/returns.md`。保留标题和下面这句英文，只改天数，取值从 1 到 3650。

~~~text
# Returns

Returns accepted within 14 days of delivery.
~~~

签收当天算第 0 天，最后一天仍在期限内。按 UTC 日期计算。工单台会记下买家申请时已经签收几天。Signal Yard 初审时会读取当时的条款，所以改规则前先处理完适用旧规则的申请。

超过退货期、商品有退货限制，或者买家提到破损、错发等问题时，客服会看到需要核实的原因。最终决定由客服作出。

需要模型辅助分类时，在启动前设置 `AFTERCARE_MODEL_URL` 和 `AFTERCARE_MODEL`，分别填写完整的 Chat Completions 接口地址和模型名。密钥单独设为 `AFTERCARE_MODEL_KEY`。启用后，送往模型的内容会包含买家留言，请先确认服务商和数据使用范围。远程地址使用 HTTPS。详见 [Signal Yard 配置](https://github.com/SenSMon3/signal-yard/blob/main/docs/aftercare.zh-CN.md)。

## 批量登记订单

把已签收订单整理成 UTF-8 CSV。用自己的订单替换样例。`amountMinor` 填整数，人民币按分、美元和欧元按各自的分币计。下面两笔金额分别是 84 美元和 36 元人民币。

~~~csv
orderId,item,amountMinor,currency,deliveredOn,returnable
SO-1048,帆布手提袋,8400,USD,2026-09-07,true
SO-1049,刻字钢笔,3600,CNY,2026-09-09,false
~~~

~~~sh
python desk.py import orders.csv --codes private-codes.csv
~~~

每批指定一个新的查询码文件。程序先写入每单的查询码和请求编号，再登记订单。断网时保留这两个文件，用原命令重试。全部成功后再分发查询码。

一个买家只应收到自己那一行的查询码。整份文件保存在受限目录，别放进共享表格或 Git。查询码泄露时，客服可以在订单详情中重新生成，旧码随即失效。

## 拿支付渠道的退款流水对账

从支付渠道单独导出退款，按下面的列名整理成 UTF-8 CSV。订单号和流水号用文本格式保留前导零。`amountMinor` 填实际退款金额，人民币按分计。同一订单的几笔记录放在同一个文件里。

~~~csv
transactionType,orderId,amountMinor,currency,state,reference
REFUND,SO-1048,8400,USD,PAID,refund_920014
REFUND,SO-1049,3600,CNY,PENDING,
~~~

只有已成功退回的款项才填 `PAID`。处理中填 `PENDING`，失败填 `FAILED`。原订单收款和全额退款的金额相同，所以只要有一行交易类型不是 `REFUND`，程序就会拒绝整份文件。

~~~sh
python desk.py match refunds.csv --ready ready.csv --exceptions review.csv
~~~

这一步只读工单，生成两个新文件。

- `ready.csv` 里每笔退款都能对应一张已收货、待登记的退货单。金额和币种相同，流水号唯一，且通过了工单台的核对。
- `review.csv` 里是要人工查的记录，包括拆分退款、重复流水、金额不符、缺少流水或找不到待登记工单。已经登记过的退款也可能找不到待处理的单子。请先查原订单，别看到没匹配上就再退一次。

看过两个文件后，如果有匹配成功的记录，先预检，再登记。

~~~sh
python desk.py settle ready.csv
python desk.py settle ready.csv --apply
~~~

只有带 `--apply` 的命令会改工单。它会重新核对整份文件，再逐单保存。中途有人改了某一单，程序会停下，已保存的记录保留。核实后用原文件重试即可，同一张单的同一笔退款只登记一次。这些命令都不会调用支付渠道。

想手工核对时，用 `python desk.py pending waiting.csv` 导出待登记的退货单。只把确认已退款的行复制到新文件，填上 `PAID` 和退款流水号 `reference`。退货单号、订单号、币种和金额保持原样，再用上面的 `settle` 命令核对和登记。

每个输入文件最多 20,000 行。程序能核对的是当前文件和工单台里已经登记的凭证，同一订单或同一流水号的记录请勿分成几批。待登记的工单超过 20,000 张时，要先单独处理一部分。

## 停机、备份和升级

- 初审进程意外退出时，启动程序会在 2 秒、8 秒、30 秒后依次尝试重启，工单台保持在线。三次重启后仍然退出时，客服可以继续手工处理。
- 店铺首次启动成功后，如果 `data/desk.mv.db` 丢失或为空，服务会停止启动，避免把旧店铺当成新店。请把整份备份恢复到原路径。要换目录时，先看 [Signal Yard 恢复说明](https://github.com/SenSMon3/signal-yard/blob/main/docs/aftercare.zh-CN.md)。
- `python desk.py health` 检查工单台的 HTTP 接口。初审长时间没有结果时，客服可以手动接管。维护 worker 期间可用 `python desk.py serve --manual` 只启动工单台。
- 运行 `python desk.py stop` 停止两个进程。备份时完整复制店铺数据目录，保留 `credentials.json`、`returns.md`、`data/` 和 `yard/`。单独备份查询码文件。工单和初审数据会持续保留，需要店铺自行制定清理周期。
- 升级时先停机备份。把新版解压到新的程序目录，仍用原来的账号和数据目录启动。可以设置 `AFTERCARE_HOME`，或在每条命令前指定 `--home`。数据放在只有服务账号可读写的本地磁盘上。
- 默认端口 8313。需要换端口时，运行 `python desk.py --port 8413 serve`，其他命令也传入 `--port 8413`。日常重启请保持端口不变。
- 默认只监听 `127.0.0.1`。给外部买家用时，在前面配置 HTTPS 反向代理和访问频率限制。买家入口只需开放 `/returns/` 及其静态资源、`/api/returns/health`、`/api/returns/mine` 和它的子路径。客服通过内网访问，初审接口不对外开放。日志里不要记录请求正文和认证头。

适用于单店、单机部署。多个客服共用一把密钥，目前不能追溯到具体操作人。原创代码采用 [PolyForm Noncommercial 1.0.0](https://github.com/SenSMon3/triage-desk/blob/main/LICENSE.md)。分发或商用前请确认授权范围。
