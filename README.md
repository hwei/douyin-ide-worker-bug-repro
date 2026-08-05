# tt-worker-repro — 抖音 IDE 模拟器 tt.createWorker 重启后脚本不执行的最小复现

## 问题一句话

抖音开发者工具 IDE 模拟器中，**模拟器运行中点击工具栏「刷新」按钮**后，`tt.createWorker()` 返回的对象是「空壳」：worker target 被创建（CDP 可 attach），但 **worker 侧脚本从未被解析执行**（`scriptParsed = 0`），主线程收不到任何 worker 消息。真机（抖音 App 小游戏运行环境）无法复现。

## 目录

```
tt-worker-repro/
  project.config.json   appid + 工程名
  game.json             "workers": "workers"（声明 worker 目录）
  game.js               主线程：tt.createWorker + 500ms ping + canvas 状态
  workers/worker.js     worker 侧：绑定全局 EndPoint，回 pong、上报 ready
  tools/watch-cdp.mjs   可选：CDP 监听，抓「worker target 零脚本」证据
```

## 复现步骤（成功率高，实测 3/3）

1. 用抖音开发者工具打开本目录（`tt4f7739cad1161bf507`），点击 **Play**。
2. 确认首次运行正常：console 出现 `main <- worker: {"type":"ready",...}`，随后每 500ms 一组 `ping → pong`；canvas 显示 `worker: ok`。
3. **在模拟器运行中**，点击工具栏「刷新」按钮（aria-label="刷新"；注意：不是先 Stop 再刷新）。
4. 观察 console：
   - bug 触发时：出现 `tt.createWorker returned: object object` 后，**只有 `main -> worker: ping`，没有 `main <- worker` 的任何消息**；约 3 秒后 `FAIL: no worker reply within 3s of first ping`，canvas 显示 `worker: fail`。
   - 正常情形：刷新后应再次收到 ready/pong。

补充观察：
- 「停止 → 再 Play/刷新」路径偶发正常（与 bug 是概率性/时序相关，运行中刷新最稳定触发）。
- bug 触发时 worker target 仍存在且 CDP `Runtime.evaluate` 可响应（壳是活的），但 `Debugger.scriptParsed = 0` —— 平台创建了 worker 壳，却没有加载/执行 `workers/worker.js`。

## 附加证据（CDP）

```bash
cd <tt-worker-repro>
node tools/watch-cdp.mjs 8031 45000
# 启动后点击「刷新」，等待 45 秒
```

Bug 触发时，新建的 `app-dist/workers.js` worker target 全为 0：

```
worker  http://127.0.0.1:<port>/app-dist/workers.js
  scriptParsed=0   exception=0   console=0   failed=0
```

## 已排除的因素

- 不是并发上限：每次 `tt.createWorker` 都返回 object，未报 `exceed max concurrent workers limit`。
- 不是握手丢包：worker 侧连 setup 日志都没有（零 scriptParsed），说明脚本压根没执行。
- 不是业务问题：本工程不依赖 Unity/Puerts/任何第三方库，仅 `game.js + game.json + workers/worker.js`。
- 真机不复现：在真机运行环境（抖音 App）中同样代码 worker 正常。

## 环境

- 抖音开发者工具 V4.5.5（bytedminiprogram-ide）
- Chrome/136.0.7103.59 / Electron/36.4.0（IDE 内嵌）
- 模拟器设备：iPhone 15 Pro，iOS 15
- 基础库：tmg-core 4.19.0.2
