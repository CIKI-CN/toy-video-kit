/**
 * capture.js —— 批量截取 Toy 界面（手机尺寸），给宣传片当素材
 *
 * 用法：
 *   1. 先起浏览器（见 README）：msedge --headless=new --remote-debugging-port=9222
 *   2. node capture.js shots.json
 *
 * shots.json 格式：
 *   {
 *     "port": 9222,
 *     "url": "http://127.0.0.1:8731/index.html",
 *     "width": 390, "height": 844, "scale": 2,
 *     "out": "shots",
 *     "items": [
 *       { "name": "01-home", "wait": 5000 },
 *       { "name": "02-board", "hash": "#/game", "wait": 4000, "actions": "document.querySelector('[data-level=normal]').click()" },
 *       { "name": "03-detail", "url": "http://127.0.0.1:8731/index.html#/roster", "wait": 4000 }
 *     ]
 *   }
 *
 * actions 会在截图前执行一次；需要多步就用分号连起来，或写成函数字符串。
 */
const http = require("http");
const fs = require("fs");
const path = require("path");

const cfgPath = process.argv[2] || "shots.json";
const cfg = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
const PORT = cfg.port || 9222;
const OUT = cfg.out || "shots";
const W = cfg.width || 390;
const H = cfg.height || 844;
const SCALE = cfg.scale || 2;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getJson = (u) =>
  new Promise((res, rej) => {
    http.get(u, (r) => {
      let b = "";
      r.on("data", (c) => (b += c));
      r.on("end", () => {
        try { res(JSON.parse(b)); } catch (e) { rej(e); }
      });
    }).on("error", rej);
  });

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const list = await getJson(`http://127.0.0.1:${PORT}/json`);
  const page = list.find((x) => x.type === "page");
  if (!page) throw new Error("没找到可用的页面，浏览器是不是没起？");

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });

  let seq = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) =>
    new Promise((res) => {
      const id = ++seq;
      pending.set(id, res);
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evalJs = async (expr) => {
    const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
    return r.result && r.result.result ? r.result.result.value : undefined;
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Network.setCacheDisabled", { cacheDisabled: true });
  await send("Emulation.setDeviceMetricsOverride", {
    width: W, height: H, deviceScaleFactor: SCALE, mobile: true
  });

  for (const it of cfg.items) {
    const url = it.url || (cfg.url + (it.hash || ""));
    process.stdout.write(`  ${it.name} … `);
    await send("Page.navigate", { url: url + (url.includes("?") ? "&" : "?") + "cb=" + Date.now() });
    await sleep(it.wait || 5000);
    if (it.actions) { await evalJs(it.actions); await sleep(it.after || 1200); }
    const shot = await send("Page.captureScreenshot", { format: "png", fromSurface: true });
    const file = path.join(OUT, it.name + ".png");
    fs.writeFileSync(file, Buffer.from(shot.result.data, "base64"));
    const kb = Math.round(fs.statSync(file).size / 1024);
    console.log(`ok  (${kb} KB)`);
  }

  console.log(`\n完成，共 ${cfg.items.length} 张 → ${OUT}`);
  ws.close();
  process.exit(0);
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });
