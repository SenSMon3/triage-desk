# Triage Desk · 工单台与对话

Triage Desk 是一个用 Spring Boot 和 Vue 3 写的本地工单台。它会建议工单分类和优先级，并标出判断所依据的原话。审核人可以修改建议，保存后能查到每次调整。

[English](inbox.md) · [退货服务](../README.zh-CN.md) · [工单台](https://sensmon3.github.io/triage-desk/inbox.html?lang=zh) · [客服对话](https://sensmon3.github.io/triage-desk/?lang=zh) · [HTTP 接口](API.md)

## 本地运行

需要 Java 21 和 Maven 3.9。JAR 包里已经包含编译好的 Vue 页面。

```sh
mvn clean package
java -jar target/triage-desk.jar
```

可以在[工单台](http://127.0.0.1:8313/?lang=zh)直接建单，也可以把[客服对话](http://127.0.0.1:8313/chat?lang=zh)转成工单。工单和审核记录保存在 `./data` 下的 H2 数据库里。程序没有登录和权限控制，只适合在本机使用。

默认按中英文关键词分流。在线演示使用示例工单，修改只保留在浏览器中。

[![工单审核](inbox.png)](https://sensmon3.github.io/triage-desk/inbox.html?lang=zh)

## 模型配置

[模型适配器](../src/main/java/dev/triage/ModelSuggester.java)用非流式请求调用[兼容 OpenAI 的 Chat Completions 接口](https://developers.openai.com/api/reference/resources/chat)。对话页只发送选中的那句话，工单台的“生成分流建议”会发送工单标题和正文。连接远端服务请使用 HTTPS，尤其是需要带密钥时。不设置 `TRIAGE_MODEL_BASE_URL` 时，程序继续用离线规则。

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

无论模型是否支持严格 JSON Schema，程序都会在[本地校验输出](../src/main/java/dev/triage/ModelOutput.java)。工单分流建议必须恰好有四个字符串字段。`category` 和 `priority` 要在允许范围内，`reason` 解释分流理由，`evidence` 必须能在正文里逐字找到。即使引文准确，模型也可能分错类，最后要由人确认。

服务报错或输出没通过校验时，失败记录会留在工单里。可以重试，也可以直接手动分流。

### 保存时返回 HTTP 409

服务先在数据库事务外调用模型。[TicketStore](../src/main/java/dev/triage/TicketStore.java) 会核对工单版本，在同一个事务里保存修改和操作记录。要是另一个窗口已经保存了新版本，迟到的模型建议或第二次复核就会收到 HTTP 409。刷新工单即可查看最新结果。详见[接口示例](API.md)。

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

原创代码采用 [PolyForm Noncommercial 1.0.0](../LICENSE.md)。协议允许范围以外的商用需另行授权。适用范围和署名见 [NOTICE](../NOTICE)。
