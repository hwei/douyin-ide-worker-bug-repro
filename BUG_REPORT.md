# Bug 报告：抖音开发者工具模拟器 tt.createWorker 在模拟器刷新后脚本不执行

> 提交渠道：抖音开放平台开发者社区帮助中心
> https://developer.open-douyin.com/forum/helpCenter/home/list
> 或抖音开发者工具内「帮助 → 问题反馈」

## 环境

| 项 | 值 |
|---|---|
| 抖音开发者工具版本 | V4.5.5（bytedminiprogram-ide） |
| 内嵌浏览器 | Chrome/136.0.7103.59 Electron/36.4.0 |
| 模拟器设备 | iPhone 15 Pro（iOS 15） |
| 基础库 | tmg-core 4.19.0.2 |
| 平台 | 仅 IDE 模拟器；**真机（抖音 App）不复现** |

## 问题摘要

`tt.createWorker()` 在模拟器**运行中点击「刷新」按钮**后，返回的对象是「空壳」：
- worker target 被创建（CDP 可 attach、可 evaluate），但 **`Debugger.scriptParsed = 0`**
- worker 侧脚本（`workers/worker.js`）从未被加载/执行，主线程收不到任何消息
- 行为是**概率性**的：运行中刷新实测 3/3 触发；「停止 → 再 Play」偶发触发

## 最小复现工程

目录：`tt-worker-repro/`（随报告附上，仅 5 个文件 22KB，无任何第三方依赖）

```
game.js           主线程：tt.createWorker + 500ms ping + canvas 状态显示
game.json         { "workers": "workers" }
workers/worker.js worker 侧：回 pong、上报 ready
project.config.json
tools/watch-cdp.mjs   CDP 监听取证工具
```

## 复现步骤

1. 用抖音开发者工具打开 `tt-worker-repro/`，点击 Play。
2. 首次运行应正常：console 出现 `main <- worker: {"type":"ready",...}`，之后每 500ms 一组 `ping → pong`。
3. **在模拟器运行中**点击工具栏「刷新」按钮。
4. 观察：bug 触发时 console 只有 `main -> worker: ping`，**无任何 `main <- worker` 消息**，约 3 秒后 `FAIL: no worker reply within 3s of first ping`。

## 实测日志（失败现场）

```
11:28:07.210 [tt-worker-repro] tt.createWorker returned: object object
11:28:07.719 [tt-worker-repro] main -> worker: {"type":"ping","n":1}
11:28:08.212 [tt-worker-repro] main -> worker: {"type":"ping","n":2}
11:28:08.716 [tt-worker-repro] main -> worker: {"type":"ping","n":3}
11:28:09.215 [tt-worker-repro] main -> worker: {"type":"ping","n":4}
11:28:09.714 [tt-worker-repro] main -> worker: {"type":"ping","n":5}
11:28:10.214 [tt-worker-repro] main -> worker: {"type":"ping","n":6}
（无任何回复 → FAIL）
```

正常对照（首次 Play）：`createWorker` 后约 300ms 内收到 `ready` + 持续 pong。

## CDP 取证（可选复现）

```bash
node tools/watch-cdp.mjs 8031 45000   # 启动后点击「刷新」
```

失败时新建的 worker target：

```
worker  http://127.0.0.1:<port>/app-dist/workers.js
  scriptParsed=0   exception=0   console=0   failed=0
```

即平台动态生成的 worker loader（`app-dist/workers.js`，内含内联的 worker 代码）创建了 target，但 **V8 未执行任何脚本**。worker 壳是活的（`Runtime.evaluate` 可响应），但从未加载 worker 代码。

## 已排除

- **不是并发上限**：每次 `createWorker` 都返回 object，未报 `exceed max concurrent workers limit`。
- **不是握手丢包**：worker 侧连 setup 日志都没有（零 scriptParsed），脚本压根没跑。
- **不是业务问题**：最小工程无 Unity/Puerts/第三方库。
- **真机正常**：同样代码在真机运行环境 worker 工作正常。

## 期望行为

模拟器刷新/重启后，`tt.createWorker` 创建的 worker 应正常加载并执行 `workers/*.js` 脚本（与首次 Play 一致）。
