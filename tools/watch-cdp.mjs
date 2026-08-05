/**
 * CDP 观察工具：抓「tt.createWorker 后 worker target 零脚本」证据。
 *
 * 用法：
 *   node tools/watch-cdp.mjs [cdpPort] [durationSec]
 *   cd <tt-worker-repro> && node tools/watch-cdp.mjs 8031 40
 *
 * 输出：每个 attached target 的 scriptParsed / exception / console 计数。
 * Bug 现场：worker target url 为 http://127.0.0.1:<port>/app-dist/workers.js 且全为 0。
 */
const cdpPort = Number(process.argv[2] ?? 8031);
const durationMs = Number(process.argv[3] ?? 40_000);

const version = await (await fetch(`http://127.0.0.1:${cdpPort}/json/version`)).json();
const ws = new WebSocket(version.webSocketDebuggerUrl);
let seq = 0;
const pending = new Map();
const sessions = new Map();
const stats = new Map(); // sessionId -> { targetInfo, scriptParsed, exception, console, failed }

function send (method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
        const id = ++seq;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
}

ws.onmessage = async event => {
    const message = JSON.parse(event.data);
    if (message.id) {
        const p = pending.get(message.id);
        if (p) {
            pending.delete(message.id);
            message.error ? p.reject(new Error(JSON.stringify(message.error))) : p.resolve(message.result);
        }
        return;
    }
    const sid = message.sessionId;
    if (message.method === 'Target.attachedToTarget') {
        const { targetInfo } = message.params;
        sessions.set(sid, targetInfo);
        stats.set(sid, { targetInfo, scriptParsed: 0, exception: 0, console: 0, failed: 0 });
        try {
            await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, sid);
            if (targetInfo.type === 'worker' || targetInfo.type === 'page' || targetInfo.type === 'webview') {
                await send('Runtime.enable', {}, sid);
                await send('Debugger.enable', {}, sid);
            }
        } catch (e) { /* ignore */ }
        return;
    }
    const st = stats.get(sid);
    if (!st) return;
    if (message.method === 'Debugger.scriptParsed') st.scriptParsed++;
    else if (message.method === 'Debugger.scriptFailedToParse') st.failed++;
    else if (message.method === 'Runtime.exceptionThrown') st.exception++;
    else if (message.method === 'Runtime.consoleAPICalled') st.console++;
};

await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
await send('Target.setDiscoverTargets', { discover: true });
await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
console.log(`monitor ready on :${cdpPort}, watching ${durationMs}ms`);

setTimeout(() => {
    console.log('\n=== target summary ===');
    for (const [sid, st] of stats) {
        const t = st.targetInfo;
        console.log([
            t.type.padEnd(8),
            `scriptParsed=${st.scriptParsed}`.padEnd(20),
            `exception=${st.exception}`.padEnd(14),
            `console=${st.console}`.padEnd(12),
            `failed=${st.failed}`.padEnd(10),
            (t.url || '(no url)').slice(0, 90),
        ].join(' '));
    }
    ws.close();
    process.exit(0);
}, durationMs);
