# Toy 宣传片工具包

给**任意 B 站 Toy** 做宣传片的一套流水线。不是剪辑软件工程——分镜写在 JSON 里，浏览器逐帧渲染，ffmpeg 合成。

改 `kit.config.json` 就能出片，不需要碰代码。

---

## 30 秒上手

```powershell
# 1. 起服务（工具包根目录）
python -m http.server 8734 --bind 127.0.0.1

# 2. 起浏览器（另开一个窗口）
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" `
  --headless=new --disable-gpu --no-first-run `
  --user-data-dir=E:\tmp\_edge --remote-debugging-port=9229 `
  --window-size=1920,1080 about:blank

# 3. 截素材（可选，已有截图跳过）
node capture.js shots.example.json

# 4. 渲帧
node render.js --config kit.config.json --out frames --port 9229

# 5. 配乐 + 合成
python audio\make_bed.py --duration 60 --mood calm --out bed.wav
.\encode.ps1 -Frames frames -Audio bed.wav -Out "宣传片.mp4"
```

---

## 目录

```
toy-video-kit/
├── kit.config.json       ← 改这里：标题、主题色、镜头列表
├── film.html             分镜页（读 config 自动生成，一般不用改）
├── render.js             逐帧渲染
├── capture.js            批量截 Toy 界面（手机尺寸）
├── shots.example.json    截图配置示例
├── encode.ps1            ffmpeg 封装
├── audio/make_bed.py     生成免版权 BGM（calm / drive / dark）
├── shots/                素材（自带 3 张示例）
└── README.md
```

---

## 配置怎么写

```json
{
  "fps": 30,
  "duration": 60,
  "title": "你的 Toy",
  "brand": "左上角小字",
  "theme": { "bg": "#F4E7F1", "line": "#A62E6B", "text": "#3A1B33" },
  "scenes": [ ... ]
}
```

`theme` 里能改的：`bg` `bg2` `line` `text` `muted` `btnA` `btnB`。换一套色就是换一个 Toy 的调性。

### 五种镜头

| type | 用途 | 关键字段 |
|---|---|---|
| `title` | 开场 | `h1` `desc` `tags[]` `shot` |
| `howto` | 教怎么玩 | `kicker` `h2` `desc` `shot` |
| `split` | 讲单个功能 | 同上 |
| `bleed` | 全屏展示复杂界面 | `shot` `h2` `desc` |
| `cta` / `outro` | 收尾 | `line` `h1` `btn` `note` |

每个镜头都有 `in` / `out`（毫秒）和 `sub`（底部字幕，留空则不显示）。

**单镜头不要超过 8000ms**——超过 8 秒观众就开始划走了。

`h2` / `desc` 支持 HTML，可以用 `<br>` 换行、`<em>` 高亮、`<b>` 加粗。

---

## 为什么这么设计

**分镜是可编程的**。时间轴是纯函数 `__seek(ms)`，同一个毫秒永远渲染出同一帧。好处：

- 改一个镜头只需重渲那几秒：`node render.js --from 1800 --to 2280`
- 不会出现「这条时间线崩了，全部重剪」的情况
- 可以批量出多版本（竖版改 CSS 就行）

**截图和成片分离**。素材是静态 PNG，渲染时只是缩放平移，所以同一批图能出横版、竖版、封面三种产物。

**BGM 是合成出来的**。`make_bed.py` 用正弦波堆和弦 + 琶音 + 简易混响，没有任何外部素材，发 B 站不存在版权风险。

---

## 踩过的坑

1. **headless 下 `--window-size` 不可靠**——真正生效的是 `Emulation.setDeviceMetricsOverride`，`render.js` 里已经设成 1920×1080。手动调试时忘了设，会得到一张 500×320 的空白图。
2. **设备模拟是「会话级」的**——CDP 连接一断，视口就弹回默认值。所以截图必须和设视口在同一个连接里。
3. **素材路径是相对页面解析的**——`film.html` 必须放在工具包根目录（和 `shots/` 平级），否则图片 404，画面里是白框。
4. **手机截图必须 390×844 比例**，否则 `object-fit: cover` 会把界面裁掉。
5. **字幕直接烧进画面**，别用 SRT 外挂——不同播放器行为不一致。
6. **改完 HTML 要强刷**，`render.js` 已经带了 `?t=时间戳`。

---

## 出竖版

`film.html` 里 `#stage` 是写死 1920×1080 的。要 1080×1920：

1. 复制 `film.html` 成 `film-v.html`
2. 把宽高换成 1080×1920
3. 把 `.split` 的 `grid-template-columns: 1fr 860px` 改成上下堆叠
4. `render.js --film http://127.0.0.1:8734/film-v.html --out frames_v`

建议竖版只放 8 个以内的镜头，信息密度比横版低很多。

---

## 输出规格建议

| 平台 | 画幅 | 时长 | 备注 |
|---|---|---|---|
| B 站横屏 | 1920×1080 | 60–120s | 单镜头 ≤8s |
| B 站竖屏 | 1080×1920 | 30–60s | 镜头再短一半 |
| 封面 | 1920×1080 | — | 大字 + 实机截图，小尺寸下能看清 |

编码参数：`-crf 20 -preset medium -pix_fmt yuv420p -movflags +faststart`，1080p 一分钟大约 10–20 MB。
