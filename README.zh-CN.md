# Triage Desk

工单分流台，用 Spring Boot 和 Vue 3 写成。模型给出分类、优先级和一段客户原话。复核人可以改判，历史里会保留两次决定。

[打开示例工单](https://sensmon3.github.io/triage-desk/?lang=zh) · [HTTP 接口](docs/API.md) · [English](README.md)

[![第 1048 号工单。中间是两笔 249 美元的扣款，右侧是复核表单。](docs/inbox.zh-CN.png)](https://sensmon3.github.io/triage-desk/?lang=zh)

打开 **#1048**，客户只收到一张发票，卡上却有两笔 249 美元的扣款。把优先级从 **高** 改成 **普通**，点 **保存修改**，再展开操作记录里的 **已调整分流**。想看引用核对失败时的界面，打开 **#1044**。

网页版使用[示例工单](web/src/samples.ts)和本地规则。刷新页面即可重置。要接自己的模型，请运行下面的 Java 服务。

## 在本机运行

准备 Java 21 和 Maven 3.9。[Vue 3](https://vuejs.org/guide/typescript/overview.html) 界面已经打包好了。

```sh
mvn clean package
java -jar target/triage-desk.jar
```

打开[本地工单台](http://127.0.0.1:8313/?lang=zh)。初始收件箱为空。新建一张工单后，可以点“生成分流建议”，也可以直接手动分类。Java 服务内置的离线规则匹配英文关键词。[Spring Boot](https://docs.spring.io/spring-boot/3.5/system-requirements.html) 把工单和历史记录写进启动目录下 `./data` 中的 H2 文件。

## 接入模型

设置服务地址即可使用[兼容 OpenAI 的 Chat Completions 接口](https://developers.openai.com/api/reference/resources/chat)。下面是 PowerShell 示例，假设本机的模型网关已在 8311 端口启动。

```powershell
$env:TRIAGE_MODEL_BASE_URL = "http://127.0.0.1:8311/v1"
$env:TRIAGE_MODEL_NAME = "local-chat"
$env:TRIAGE_MODEL_STRUCTURED = "true"
java -jar target/triage-desk.jar
```

- `TRIAGE_MODEL_BASE_URL` 末尾的 `/v1` 可省略。留空时使用离线规则。
- `TRIAGE_MODEL_NAME` 默认是 `local-chat`。如果服务要求 Bearer 密钥，用环境变量 `TRIAGE_MODEL_API_KEY` 传入。
- `TRIAGE_MODEL_STRUCTURED` 默认是 `false`。只有网关支持严格 JSON Schema 和零温度时才启用它。两种模式都会在本地校验输出。
- `TRIAGE_MODEL_TIMEOUT` 默认是 `20s`。服务报错、超时或输出不合规，都会留下可重试的记录。复核人仍然可以手动完成分流。

申请建议时，标题和正文会发给已配置的服务。请使用可信端点和测试数据。这个单用户应用只监听本机地址，复核人姓名由本人填写，数据库会保存消息正文。应用没有登录和访问控制。

## 一次决定怎么落库

[模型适配器](src/main/java/dev/triage/ModelSuggester.java)发送非流式请求。[校验器](src/main/java/dev/triage/ModelOutput.java)要求返回四个字符串字段，分类和优先级必须在允许范围内，引文必须逐字出现在正文中。即使引用准确，分类也可能错，只有人工确认才能结束复核。

模型调用在数据库事务之外执行。[TicketStore](src/main/java/dev/triage/TicketStore.java) 每次更新都会比对原版本，并在同一个事务里追加一条事件。模型回复来晚了，或其他窗口抢先提交了复核结果，服务会返回 HTTP 409。重新加载就能查看最新版本，失败记录也会保留。

请求示例和错误处理见 [HTTP 接口说明](docs/API.md)。

## 修改界面和运行测试

准备 Node.js 24 和 npm，在仓库根目录运行下面几条命令。

```sh
npm --prefix web ci
npm --prefix web test
npm --prefix web run demo
mvn clean package
```

[Vite 构建](https://vite.dev/guide/build)会先检查 Vue 组件的类型，再生成 `docs/index.html`，其中包含字体、图标和第三方许可声明。JAR 提供页面时会切到 API 模式。开发时可以在 Java 服务旁边运行 `npm --prefix web run dev`。

Maven 测试使用 H2 和本机模拟模型服务。运行浏览器测试前先打包 JAR，再进入 `web` 目录。Chromium 只需安装一次。

```sh
cd web
npx playwright install chromium
npm run e2e
```

浏览器测试会在 18313 端口启动独立的 Java 进程并使用内存数据库，覆盖离线操作、窄屏、中文输入、切换语言保留草稿、改判和多窗口冲突。

## 许可

原创代码采用 [PolyForm Noncommercial 1.0.0](LICENSE.md)。协议允许范围以外的商用需另行授权。适用范围和署名见 [NOTICE](NOTICE)。
