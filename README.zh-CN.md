# Triage Desk

客户只买了一份年费，卡上却有两笔 249 美元的记录。第二笔该退吗？

[试试客服对话](https://sensmon3.github.io/triage-desk/?lang=zh) · [看完整演示](https://sensmon3.github.io/triage-desk/?lang=zh&play=1) · [打开工单台](https://sensmon3.github.io/triage-desk/inbox.html?lang=zh) · [English](README.md)

[![Pip 核对两笔扣款，客服查看退款规则和回复草稿。](docs/chat.zh-CN.png)](https://sensmon3.github.io/triage-desk/?lang=zh&play=1)

[过了 5 个工作日](https://sensmon3.github.io/triage-desk/?lang=zh&followup=late)，林小禾还是没收到退款。点“查看交接单”，对比她说的时间和账单记录。再点“在工单台复核”，打开 #1049。高亮的那句话就是分流依据。

开一段新对话，先说“取消退款”，再说“不要取消了”。审批会继续暂停。打开交接单，能看到客户前后两次说法，账务组得先问清楚第二笔到底退不退。已经提交的申请能否撤销，也要由账务组核实。

再切到[预授权](https://sensmon3.github.io/triage-desk/?lang=zh&case=hold)或[已退款](https://sensmon3.github.io/triage-desk/?lang=zh&case=returned)。客户问的还是同一句话，处理方式却变了。

[对话演示](web/chat)用的是虚构订单和[本地规则](web/chat/chat-engine.cjs)。网页版只把场景和天数带到示例工单台，聊天原文留在本页。点“看完整演示”时，页面会把人工确认这一步也演给你看。整个过程不会给客户发消息或真的退款。

回复写到一半，退款期限变了。[看看工单台能不能拦住旧回复](https://sensmon3.github.io/demos/refund/?lang=zh)。

## 复核工单

[工单台](https://sensmon3.github.io/triage-desk/inbox.html?lang=zh)把客户原话和分流建议放在一起。在[工单 #1048](docs/inbox.zh-CN.png) 里，把“高”改成“普通”，点“保存修改”，再展开操作记录里的“已调整分流”，就能看到修改前后的优先级。

再点开 **#1044**。原文里找不到建议引用的那句话，所以这次分流失败了。刷新页面即可还原[示例工单](web/src/samples.ts)。

[HTTP 接口](docs/API.md)

## 本地运行

需要 Java 21 和 Maven 3.9。仓库里有编译好的 [Vue 3](https://vuejs.org/guide/typescript/overview.html) 页面，可以直接打包。

```sh
mvn clean package
java -jar target/triage-desk.jar
```

打开[本机客服对话](http://127.0.0.1:8313/chat?lang=zh&followup=late)，点“查看交接单”→“保存到本机工单台”。服务端用[交接模板](web/chat/handoff.json)生成摘要。[回执和工单一起保存](docs/API.md#chat-handoffs)。如果保存时断网，留在原弹窗重试即可，不会重复建单。

在[工单台](http://127.0.0.1:8313/?lang=zh)点“生成分流建议”，也可以手动选分类和优先级。默认规则能匹配中英文关键词。想换条消息试试，点“新建工单”。

[Spring Boot](https://docs.spring.io/spring-boot/3.5/system-requirements.html) 用 H2 保存工单正文和历史，数据库文件在启动目录的 `./data` 下。这是单人使用的本地应用，复核人姓名由本人填写。没有登录和权限控制，请只在本机监听。

## 让模型试着理解追问

配好模型后，打开[本机客服对话](http://127.0.0.1:8313/chat?lang=zh)，问一句“这回我到底花了几美元？”本地规则没听懂时，点“试试模型识别”，先核对原话。只有再点“发给已配置的模型”，这句话才会发出去。请用虚构信息测试。

模型只能选[问题类型并引用原话](docs/API.md#chat-topics)。比如它选了 `TOTAL`，页面就从本地账单读取实付金额。切到“预授权”再问一遍，这次只有第一笔计入实付。

## 模型配置

[模型适配器](src/main/java/dev/triage/ModelSuggester.java)用非流式请求调用[兼容 OpenAI 的 Chat Completions 接口](https://developers.openai.com/api/reference/resources/chat)。对话页只发送选中的那句话，工单台的“生成分流建议”会发送工单标题和正文。连接远端服务请使用 HTTPS，尤其是需要带密钥时。不设置 `TRIAGE_MODEL_BASE_URL` 时，程序继续用离线规则。

如果本机 8311 端口的网关支持严格 JSON Schema，可以在 PowerShell 里按下面的配置重启服务。

```powershell
$env:TRIAGE_MODEL_BASE_URL = "http://127.0.0.1:8311/v1"
$env:TRIAGE_MODEL_NAME = "local-chat"
$env:TRIAGE_MODEL_STRUCTURED = "true"
java -jar target/triage-desk.jar
```

| 环境变量 | 默认值 | 用法 |
| --- | --- | --- |
| `TRIAGE_MODEL_BASE_URL` | 未设置 | 地址末尾的 `/v1` 可省略。 |
| `TRIAGE_MODEL_NAME` | `local-chat` | 填网关提供的模型名。 |
| `TRIAGE_MODEL_API_KEY` | 未设置 | 服务需要 Bearer 密钥时再填。 |
| `TRIAGE_MODEL_STRUCTURED` | `false` | 网关同时支持严格 JSON Schema 和温度为零时才能开启。 |
| `TRIAGE_MODEL_TIMEOUT` | `20s` | 超时会留下一条可重试的记录。 |

无论模型是否支持严格 JSON Schema，程序都会在[本地校验输出](src/main/java/dev/triage/ModelOutput.java)。工单分流建议必须恰好有四个字符串字段。`category` 和 `priority` 要在允许范围内，`reason` 解释分流理由，`evidence` 必须能在正文里逐字找到。即使引文准确，模型也可能分错类，最后要由人确认。

服务报错或输出没通过校验时，失败记录会留在工单里。可以重试，也可以直接手动分流。

### 保存时返回 HTTP 409

服务先在数据库事务外调用模型。[TicketStore](src/main/java/dev/triage/TicketStore.java) 会核对工单版本，在同一个事务里保存修改和操作记录。要是另一个窗口已经保存了新版本，迟到的模型建议或第二次复核就会收到 HTTP 409。刷新工单即可查看最新结果。详见[接口示例](docs/API.md)。

## 修改前端

使用 Node.js 24 和 npm，在仓库根目录运行。

```sh
npm --prefix web ci
npm --prefix web test
npm --prefix web run demo
mvn clean package
```

[Vite](https://vite.dev/guide/build) 检查 Vue 组件类型，把工单台打包到 `docs/inbox.html`。JAR 启动后，工单台通过 API 读写工单。构建脚本还会生成独立的客服对话页 `docs/index.html`。开发时可以让 Java 服务保持运行，另开终端执行 `npm --prefix web run dev`。

Maven 测试使用 H2 和本机模拟服务。跑浏览器测试前先打包 JAR。Chromium 只需安装一次。

```sh
cd web
npx playwright install chromium
npm run e2e
```

Playwright 会在 18313 端口启动单独的 Java 进程，数据库放在内存里。测试覆盖离线操作、窄屏、中文输入、切换语言保留草稿、修改建议和多个窗口同时提交。

## 许可

原创代码采用 [PolyForm Noncommercial 1.0.0](LICENSE.md)。协议允许范围以外的商用需另行授权。适用范围和署名见 [NOTICE](NOTICE)。
