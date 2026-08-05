/**
 * 最小复现 worker 侧：绑定全局 worker EndPoint，收到 ping 回 pong，启动即上报 ready。
 *
 * 注意：抖音 IDE bug 的表现是「本文件从未被执行」——
 * 主线程 tt.createWorker 返回对象，但 worker target 零 scriptParsed，
 * 因此这里的所有 console.log 都不会出现。
 * 唯一可靠的观测信号是主线程是否收到 ready/pong（见 game.js）。
 */
(function () {
    // 与业务工程 basis_worker.js 相同的 EndPoint 探测逻辑
    var g = typeof globalThis !== 'undefined' ? globalThis : self;
    var raw =
        (typeof worker !== 'undefined' ? worker : null) ||
        g.worker ||
        g.__worker ||
        null;

    console.log('[tt-worker-repro/worker] script evaluated, endpoint:', raw ? 'found' : 'MISSING', 'keys:', raw ? Object.keys(raw) : null);

    if (!raw || typeof raw.onMessage !== 'function' || typeof raw.postMessage !== 'function') {
        // 尽力让主线程知道这里发生了什么
        try {
            (raw || g).postMessage({ type: 'worker_global_missing', keys: Object.keys(g).filter(function (k) { return /work/i.test(k); }).slice(0, 20) });
        } catch (e) { /* no channel */ }
        return;
    }

    raw.onMessage(function (res) {
        // 拆 { data } 信封（tt 部分 API 会包一层）
        var msg = res && typeof res === 'object' && 'data' in res && !('type' in res) ? res.data : res;
        console.log('[tt-worker-repro/worker] onMessage:', JSON.stringify(msg));
        if (msg && msg.type === 'ping') {
            raw.postMessage({ type: 'pong', n: msg.n, ts: Date.now() });
        }
    });

    raw.postMessage({ type: 'ready', ts: Date.now() });
    console.log('[tt-worker-repro/worker] posted ready');
})();
