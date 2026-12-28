# Triage Desk

一套能自己部署的退货系统。买家凭订单查询码申请退货、回复客服、填写运单号，最后在同一页看退款记录。客服打开订单，就能看到之前聊过什么、包裹寄到哪一步、钱退了多少。

[English](README.md) · [在线试用](https://sensmon3.github.io/triage-desk/returns/?lang=zh) · [部署和日常操作](deploy/README.zh-CN.md) · [接口文档](docs/RETURNS-API.md)

[![买家为签收六天的帆布包申请退货](docs/returns.zh-CN.png)](https://sensmon3.github.io/triage-desk/returns/?lang=zh)

可以先退一次帆布包，再试试签收 21 天的陶瓷杯。就算原因选了“不想要了”，只要在留言里写“杯子有裂纹”，[Signal Yard](https://github.com/SenSMon3/signal-yard/blob/main/README.zh-CN.md) 也会提醒客服核实破损情况。客服可以追问，确认后再给寄回地址或说明拒绝原因。在线版用的是示例订单，刷新后恢复原样。

## 在自己的电脑上运行

准备 Java 21 和 Python 3.11 或更高版本。从 [main 分支构建记录](https://github.com/SenSMon3/triage-desk/actions/workflows/ci.yml?query=branch%3Amain+event%3Apush+is%3Asuccess) 下载 `triage-returns.zip`，解压后运行下面两条命令。

~~~sh
cd triage-returns
python desk.py serve
~~~

再开一个终端，进入同一目录，运行 `python desk.py staff-code` 查看客服密钥。登录[客服工作台](http://127.0.0.1:8313/returns/?role=staff&lang=zh)，登记一笔已签收的订单。**给买家的是这笔订单的查询码。** 可以另开窗口，在[买家页面](http://127.0.0.1:8313/returns/?lang=zh) 试一遍。

启动时会同时运行 Spring Boot 服务和 Signal Yard。订单和处理记录存进 H2，初审进度保存在 SQLite。默认离线运行，需要模型辅助分类时再接入 Chat Completions 接口。

## 收到退货后怎么对账

仓库收到包裹，客服确认收货。店家在原支付渠道退款后，把实际金额和退款流水号记到退货单里，买家就能查到。系统本身不会打款。

单子多时，可以[导入支付渠道的退款流水](deploy/README.zh-CN.md#拿支付渠道的退款流水对账)。同一订单退了两笔、金额对不上，或者仓库收了货却查不到退款，这些都会单独列出来。

目前支持单店整单退货，币种包括人民币、美元和欧元。客服共用一把密钥。服务默认只允许本机访问，给外部买家用之前请先看[部署说明](deploy/README.zh-CN.md#停机备份和升级)。

## 从源码构建

装好 Git、Maven 3.9、Java 21 和 Python 3.11 或更高版本，在仓库根目录运行以下命令。

~~~sh
python deploy/build.py
python deploy/test_install.py dist/triage-returns
~~~

构建脚本会拉取[指定版本的 Signal Yard](deploy/signal-yard.rev)，生成 `dist/triage-returns.zip`。如果本地已经有包含该版本的 Signal Yard 仓库，可以给构建命令加上 `--yard 仓库路径`。

原有的[工单台和客服对话](docs/inbox.zh-CN.md)可以单独运行。[试用客服对话](https://sensmon3.github.io/triage-desk/?lang=zh) · [查看工单台](https://sensmon3.github.io/triage-desk/inbox.html?lang=zh)

[PolyForm Noncommercial 1.0.0](LICENSE.md) · [第三方声明](NOTICE)。超出许可范围的商用需另行授权。
