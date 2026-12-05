# Atoms Demo

写一句描述，三个 agent 协作把它变成一个**能玩的网页游戏**。

> 笔试作业：实现一个类似 [Atoms](https://atoms.dev) 的可运行 Demo —— 通过智能体驱动的方式生成应用，并以可视化网页形式展示。

---

## 快速开始

```bash
pnpm install
pnpm dev          # http://localhost:3000
```

`.env.local` 里填 `DEEPSEEK_API_KEY`（[申请地址](https://platform.deepseek.com/api_keys)）。**不填也能跑**：会自动进入离线回放模式，界面和流程完全一致，只是不调用模型。

演示视频：`_video/demo.mp4`（33 秒，从一句话到可玩，含一次迭代修改）

三个调试参数：

| 参数 | 作用 |
|---|---|
| `?p=做一个贪吃蛇` | 跳过落地页，直接进工作区 |
| `?offline=1` | 强制离线回放（现场演示兜底） |
| — | 无 key 时自动回放 |

---

## 它做了什么

1. **落地页**：一句话输入 + 三个示例。
2. **Emma（产品经理）**：判断需求够不够具体。够具体就直接开工；不够就问一个真正影响玩法的问题，然后**停下来等你回答**——不浪费后面的调用。
3. **Bob（架构师）**：四条要点，玩法循环 / 操作 / 胜负条件 / 技术选型。
4. **Alex（工程师）**：输出单文件 HTML，右侧 iframe 立刻渲染，可以直接玩。
5. **迭代**：继续说"把速度调快一倍"，8 秒后出新版本，可回滚。
6. **自修复**：iframe 里的运行时错误通过 `postMessage` 回传，自动触发一次修复（有 key 时）。

---

## 架构

```
浏览器 ──POST /api/generate──▶ Route Handler
                                  │
                    ┌─────────────┼─────────────┐
                 Emma 澄清      Bob 方案      Alex 实现
                    └─────────────┴─────────────┘
                                  │  NDJSON 流
浏览器 ◀──────────────────────────┘
   │  事件：agent / delta / code / ask / artifact / warn
   ├─▶ 对话时间线（谁在干什么，实时可见）
   └─▶ iframe srcDoc 渲染 ──error 探针──▶ /api/repair ──▶ 新版本
```

目录：

```
app/
  page.tsx                状态机 + NDJSON 消费
  api/generate/route.ts   三段流水线 / 修改轮 / 离线回放
  api/repair/route.ts     自修复
components/
  Landing.tsx  Workspace.tsx
lib/
  agents.ts              三个 agent 的 prompt + HTML 抽取
  llm.ts                 DeepSeek 流式调用（生成器）
  games.ts               两个手写游戏（离线兜底 + few-shot 参考）
  types.ts
```

---

## 四个决策，以及各自的代价

### 1. 产物是单文件 HTML，用 iframe srcDoc 渲染

**为什么**：省掉整个构建链。不用起容器、不用打包、不用做文件系统抽象——模型吐一段字符串，`srcDoc` 一挂就能玩。

**代价**：做不了多文件项目，做不了 `npm install`，产物上限约 350 行。真要做复杂应用，必须换成 WebContainer 那一套。

### 2. 自研 NDJSON 事件流，不用 AI SDK

**为什么**：我需要的不只是"流式文本"，而是**多个 agent 的阶段事件**。自己定协议，每个字段为什么存在都能讲清楚：

| 事件 | 用途 |
|---|---|
| `agent start/done` | 时间线上的一行，带状态 |
| `delta` | 普通文本逐字输出 |
| `code` | **只传体积信号，不显示内容** |
| `ask` | 流水线暂停，等用户输入 |
| `artifact` | 交付产物 |

**代价**：断线重连、多路复用、工具调用这些都要自己写。产品化之后应该换回去。

### 3. 代码不进对话栏

第一版把 Alex 的输出直接流进时间线，结果 11 KB 的 HTML 把聊天记录冲成一片乱码。改成 `code` 事件只传字符数和行数，前端显示 `正在生成 index.html · 128 行 · 5.2 千字`，完成时替换为 `index.html · 310 行 · 10.1 KB`。

**这条是 mock 模式掩盖不了的**——只有真实长输出才会暴露信息密度问题。

### 4. 修改轮跳过 Emma 和 Bob

第一版每次修改都重跑整条流水线，改一句话要等 **60 秒**，因为 Emma 和 Bob 在做完全重复的劳动。

现在：修改轮直接把「修改要求 + 当前版本代码」交给 Alex，**8 秒**。同时"基于当前选中版本修改"让版本回滚有了真实语义——切回 v1 再改，改的就是 v1。

---

## 踩过的坑

**1. 用相似度判断"有没有改"，误判了正常改动**
模型改背景色 + 调速度，只动了 5 行 / 348 行，相似度 98.6%。我一开始按"相似度 > 97% 判定为没改"，把一个**完全正确**的修改判成了失败，还触发了重试。改成归一化空白后精确比对才对。教训：校验规则要贴着真实分布设计，不能拍脑袋定阈值。

**2. `draw()` 在 `snake` 还没定义时就执行**
初始化顺序错了，报 `Cannot read properties of undefined`。这正是自修复探针要抓的错误类型，但 baseline 不能带 bug 上线，手动修了。

**3. dev 运行时跑 `next build`，两者共用 `.next` 互相覆盖**
dev 服务器之后一直返回 404、页面不 hydration。症状很迷惑（HTML 正常、JS 全挂），原因是构建产物被覆盖。教训：跑 build 前先停 dev。

**4. iframe 沙箱里 `localStorage` 会抛 SecurityError**
`sandbox="allow-scripts"` 不带 `allow-same-origin` 时是 opaque origin，访问存储直接抛异常。所有存储调用都得包 try/catch，否则会误触发自修复。

**5. 中文 query 参数必须 encodeURIComponent**
否则 `?p=做一个贪吃蛇` 在某些客户端会被截断。

---

## 我砍掉了什么

| 砍掉 | 原因 |
|---|---|
| 登录 / 支付 / 多租户 | 8 小时里最不值钱的部分，评委不会点 |
| 多文件项目树 + 代码编辑器 | 单文件已经能证明链路，做文件树要多花 3 小时 |
| 多模型竞赛模式 | 需要并发调度 + 对比 UI，收益低于成本 |
| 真实部署流水线 | Atoms 的核心卖点之一，但和"生成"这条主链路无关 |

---

## 已知限制（诚实清单）

- **自修复的 UI 链路已实现，但从未在真实生成中触发过**。因为模型生成的代码一次都没报错。接口单独测过，前端探针没跑通过真实案例。
- 生成质量受模型能力限制。简单玩法（贪吃蛇、打砖块、反应类）稳定，复杂玩法（物理、多人）大概率失败。
- 单文件产物上限约 350 行，超出后模型容易截断或漏闭合标签。
- 没有并发控制。两个人同时点会各跑各的，没有队列。

---

## 如果再多给我两周

1. **多文件产物 + WebContainer 沙箱**：真正的 `npm install` 和构建，产物上限从 350 行提到无上限。
2. **自动冒烟测试**：每次生成后用 headless 浏览器跑一遍，抓 console error 和首屏渲染，失败自动进修复循环。这比"人眼看一眼"可靠得多。
3. **评测集**：20 个 prompt，每次改 prompt 跑一轮，看通过率——不然调 prompt 全靠感觉。
4. **版本 diff 视图**：现在只能切版本，看不到"改了什么"。
5. **流式断线重连**：现在刷新页面就丢了。

---

## 技术栈

Next.js 15.5 · React 19 · TypeScript · 手写 CSS（刻意不用 Tailwind：少一层构建依赖，样式能一眼改）· DeepSeek `deepseek-chat`

---

## 部署

两个 API 路由需要 Node 运行时，所以只能用支持 Serverless Function 的平台（Vercel / Netlify / Cloudflare Workers），静态托管不行。

**已部署（Vercel）**：https://atoms-demo-topaz.vercel.app

> ⚠️ 已知问题：`*.vercel.app` 在国内是 IP 级封锁（DNS 会解析到伪造地址），**不带代理打不开**。如果要给国内的人看，建议换 Netlify（`*.netlify.app` 实测可达），项目里已备好 `netlify.toml`。

```bash
vercel --prod
vercel env add DEEPSEEK_API_KEY production   # 交互式，粘贴 key
```

不配 key 也能上线：线上会自动走离线回放，流程照样完整——这是有意的兜底设计。

