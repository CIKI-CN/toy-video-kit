/**
 * render.js —— 把分镜页逐帧渲染成图片序列
 *
 * 用法：
 *   node render.js [--config kit.config.json] [--out frames] [--port 9229] [--from 0] [--to 1800]
 *
 * 说明：
 *   --from / --to 是「帧序号」，用来只重渲某一段（改了单个镜头时非常省时间）
 *   输出文件名是 00000.jpg 这种 5 位序号，ffmpeg 用 %05d.jpg 接
 */
const http = require("http");
const fs = require("fs");
const path = require("path");

function arg(name, dflt) {
  const i = process.argv.indexOf("--" + name);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
}

const CFG_PATH = arg("config", "kit.config.json");
const OUT = arg("out", "frames");
const PORT = Number(arg("port", 9229));
const FROM = Number(arg("from", 0));
const TO = Number(arg("to", 0)); // 0 = 全片

const cfg = JSON.parse(fs.readFileSync(CFG_PATH, "utf8"));
const FPS = cfg.fps || 30;
const DURATION = cfg.duration || Math.max(...cfg.scenes.map((s) => s.out)) / 1000;
const TOTAL = Math.round(FPS * DURATION);
const END = TO > 0 ? Math.min(TO, TOTAL) : TOTAL;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getJson = (u) =>
  new Promise((res, rej) => {
    http.get(u, (r) => {
      let b = "";
      r.on("data", (c) => (b += c));
      r.on("end", () => { try { res(JSON.parse(b)); } catch (e) { rej(e); } });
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
  await send("Emulation.setDeviceMetricsOverride", {
    width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false
  });

  const filmURL = arg("film", "http://127.0.0.1:8734/film.html") +
    "?cfg=" + encodeURIComponent(CFG_PATH.split(/[\\/]/).pop());
  await send("Page.navigate", { url: filmURL + "&t=" + Date.now() });
  await sleep(4000);

  const ready = await evalJs("!!window.__ready");
  if (!ready) throw new Error("分镜页没就绪，检查配置是否读到了（控制台看报错）");

  const t0 = Date.now();
  for (let i = FROM; i < END; i++) {
    const ms = Math.round((i * 1000) / FPS);
    await evalJs("window.__seek(" + ms + ")");
    const s = await send("Page.captureScreenshot", { format: "jpeg", quality: 92, fromSurface: true });
    fs.writeFileSync(path.join(OUT, String(i).padStart(5, "0") + ".jpg"), Buffer.from(s.result.data, "base64"));
    if (i % 300 === 0) {
      console.log(`frame ${i}/${END}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    }
  }

  console.log(`done: ${END - FROM} 帧，用时 ${((Date.now() - t0) / 1000).toFixed(0)}s → ${OUT}`);
  ws.close();
  process.exit(0);
})().catch((e) => { console.error("ERR", e.message); process.exit(1); });

