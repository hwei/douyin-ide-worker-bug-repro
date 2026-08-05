/**
 * 最小复现：抖音 IDE 模拟器「停止 → 重启」后 tt.createWorker 的 worker 脚本不执行。
 *
 * 现象（在抖音开发者工具 IDE 模拟器中，真机不复现）：
 *   1. 首次 Play：worker 正常，主线程收到 ready + 持续 pong；
 *   2. 点击 Stop，再点 Play：tt.createWorker 返回对象，但 worker 侧脚本从未执行
 *      （CDP 观察：worker target 存在但 scriptParsed = 0，console = 0，异常 = 0），
 *      主线程收不到任何 worker 消息。
 *
 * 本文件（主线程）：创建 worker、发 ping、把 worker 状态绘制到 canvas 并打印 console。
 */
const TAG = '[tt-worker-repro]';

main();

function main () {
    const canvas = tt.createCanvas();
    canvas.width = 375;
    canvas.height = 667;
    const ctx = canvas.getContext('2d');

    const t0 = Date.now();
    let state = 'creating';        // creating | ok | fail
    let stateSince = t0;
    let firstMsgAt = -1;
    let lastPongAt = -1;
    let pongCount = 0;
    let pingCount = 0;

    function log (...args) {
        console.log(TAG, new Date().toISOString().slice(11, 23), ...args);
    }

    function draw () {
        const ms = Date.now() - t0;
        ctx.fillStyle = '#101018';
        ctx.fillRect(0, 0, 375, 667);

        ctx.font = 'bold 30px sans-serif';
        ctx.fillStyle = state === 'ok' ? '#3ddc84' : state === 'fail' ? '#ff5252' : '#ffd740';
        ctx.fillText('worker: ' + state, 24, 90);

        ctx.font = '16px monospace';
        ctx.fillStyle = '#e0e0e0';
        ctx.fillText('elapsed: ' + ms + 'ms', 24, 140);
        ctx.fillText('ping: ' + pingCount, 24, 170);
        ctx.fillText('pong: ' + pongCount, 24, 200);
        ctx.fillText('firstMsgAt: ' + (firstMsgAt < 0 ? '-' : firstMsgAt - t0 + 'ms'), 24, 230);
        ctx.fillText('lastPongAt: ' + (lastPongAt < 0 ? '-' : lastPongAt - t0 + 'ms'), 24, 260);
        ctx.fillText('state since: ' + (stateSince - t0) + 'ms', 24, 290);
    }

    function fail (why) {
        state = 'fail';
        stateSince = Date.now();
        log('FAIL:', why);
    }

    let worker = null;
    try {
        worker = tt.createWorker('workers/worker.js');
        log('tt.createWorker returned:', typeof worker, worker == null ? '(null!)' : 'object');
    } catch (e) {
        fail('tt.createWorker THREW: ' + (e && e.message ? e.message : String(e)));
        return;
    }

    if (worker == null) {
        fail('tt.createWorker returned null/undefined');
        return;
    }

    log('has onMessage:', typeof worker.onMessage === 'function', 'has postMessage:', typeof worker.postMessage === 'function');

    worker.onMessage((res) => {
        const ms = Date.now() - t0;
        if (firstMsgAt < 0) {
            firstMsgAt = ms;
            state = 'ok';
            stateSince = ms;
            log('first worker message received');
        }
        if (res && res.type === 'pong') {
            pongCount++;
            lastPongAt = ms;
        }
        log('main <- worker:', JSON.stringify(res));
    });

    // 每 500ms 发一次 ping
    const pingTimer = setInterval(() => {
        if (state === 'fail') {
            clearInterval(pingTimer);
            return;
        }
        pingCount++;
        const payload = { type: 'ping', n: pingCount, ts: Date.now() };
        try {
            worker.postMessage(payload);
            log('main -> worker:', JSON.stringify(payload));
        } catch (e) {
            fail('postMessage THREW: ' + (e && e.message ? e.message : String(e)));
        }
        // 首个 ping 发出后 3 秒无任何回复 → fail
        if (pingCount === 1) {
            setTimeout(() => {
                if (state !== 'ok') {
                    fail('no worker reply within 3s of first ping');
                }
            }, 3000);
        }
    }, 500);

    // 每帧绘制（tt 无 tt.requestAnimationFrame，用 canvas 的 requestAnimationFrame）
    draw();
    const raf = typeof canvas.requestAnimationFrame === 'function'
        ? (cb) => canvas.requestAnimationFrame(cb)
        : (cb) => setTimeout(() => { cb(); }, 100);
    function frame () {
        draw();
        raf(frame);
    }
    frame();
}
