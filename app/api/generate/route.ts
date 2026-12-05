import {
  ALEX_EDIT_SYSTEM,
  ALEX_SYSTEM,
  BOB_SYSTEM,
  EMMA_SYSTEM,
  extractHtml,
} from '@/lib/agents'
import { hasKey, streamChat, type Msg } from '@/lib/llm'
import { BUBBLE_GAME, SNAKE_GAME, pickMockGame } from '@/lib/games'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

type AgentKey = 'emma' | 'bob' | 'alex'

type Event =
  | { t: 'agent'; id: AgentKey; status: 'start' | 'done'; text?: string }
  | { t: 'delta'; id: AgentKey; d: string }
  | { t: 'code'; id: 'alex'; d: string }
  | { t: 'ask'; text: string }
  | { t: 'artifact'; html: string }
  | { t: 'warn'; message: string }
  | { t: 'error'; message: string }

type Send = (e: Event) => void

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

function buildUserBrief(prompt: string, clarify?: { q: string; a: string } | null): string {
  if (!clarify) return `用户需求：${prompt}`
  return `用户需求：${prompt}\n\n我已经问过：${clarify.q}\n用户的回答：${clarify.a}`
}

function summarize(code: string): string {
  const lines = code.split('\n').length
  const kb = (Buffer.byteLength(code, 'utf8') / 1024).toFixed(1)
  return `index.html · ${lines} 行 · ${kb} KB`
}

/**
 * 首轮：Emma 澄清 → Bob 方案 → Alex 实现。
 * 三段独立的模型调用，前端因此能显示「谁在干什么」。
 */
async function runReal(send: Send, prompt: string, clarify?: { q: string; a: string } | null) {
  const brief = buildUserBrief(prompt, clarify)

  // --- 1. Emma：需求澄清 ---
  send({ t: 'agent', id: 'emma', status: 'start' })
  let emmaText = ''
  for await (const d of streamChat([
    { role: 'system', content: EMMA_SYSTEM },
    { role: 'user', content: brief },
  ])) {
    emmaText += d
    send({ t: 'delta', id: 'emma', d })
  }

  const ready = emmaText.includes('[[READY]]')
  if (ready) {
    send({ t: 'agent', id: 'emma', status: 'done', text: '需求足够清楚，直接开工。' })
  } else if (clarify) {
    // 第二轮还在追问就太啰嗦了，收敛成一句确认，直接进实现
    send({ t: 'agent', id: 'emma', status: 'done', text: '明白了，按这个方向做。' })
  } else {
    send({ t: 'agent', id: 'emma', status: 'done' })
  }

  // 第一轮且需求不够具体 → 停下来等用户回答，不浪费后面的调用
  if (!ready && !clarify) {
    send({ t: 'ask', text: emmaText.replace(/\[\[READY\]\]/g, '').trim() })
    return
  }

  // --- 2. Bob：方案 ---
  send({ t: 'agent', id: 'bob', status: 'start' })
  let bobText = ''
  for await (const d of streamChat(
    [
      { role: 'system', content: BOB_SYSTEM },
      { role: 'user', content: brief },
    ],
    0.4,
  )) {
    bobText += d
    send({ t: 'delta', id: 'bob', d })
  }
  send({ t: 'agent', id: 'bob', status: 'done' })

  // --- 3. Alex：实现 ---
  send({ t: 'agent', id: 'alex', status: 'start' })
  let alexText = ''
  for await (const d of streamChat(
    [
      { role: 'system', content: ALEX_SYSTEM },
      { role: 'user', content: `${brief}\n\n实现方案：\n${bobText}` },
    ],
    0.35,
  )) {
    alexText += d
    // 代码不进对话栏：只发体积信号，前端显示「正在生成 · 312 行」的进度
    send({ t: 'code', id: 'alex', d })
  }
  send({ t: 'agent', id: 'alex', status: 'done', text: summarize(alexText) })

  // --- 4. 抽取并交付 ---
  const html = extractHtml(alexText)
  if (!html) {
    send({ t: 'warn', message: '模型这次没有按格式输出，已切到备用样例' })
    send({ t: 'artifact', html: pickMockGame(prompt) })
    return
  }
  send({ t: 'artifact', html })
}

/**
 * 判断模型是不是把代码原样抄回来了。
 * 只认「归一化空白后完全一致」这一种情况——真实修改往往只动 5 行 / 348 行，
 * 用相似度阈值判断会把正常改动误判成没改（这个坑踩过）。
 */
function looksUnchanged(before: string, after: string): boolean {
  if (!before || !after) return false
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim()
  return norm(before) === norm(after)
}

/**
 * 修改轮：跳过 Emma 和 Bob，直接把「修改要求 + 当前代码」交给 Alex。
 * 要求放在代码前面——放在后面时模型会倾向于复制而不是修改。
 * 另外做一次改动检测：原样返回就换高温度重试，两次都不改就诚实报错，不产出版本。
 */
async function runEdit(send: Send, instruction: string, baseHtml: string) {
  const attempt = async (temperature: number): Promise<string> => {
    send({ t: 'agent', id: 'alex', status: 'start' })

    const messages: Msg[] = [
      { role: 'system', content: ALEX_EDIT_SYSTEM },
      {
        role: 'user',
        content: `修改要求：${instruction}\n\n当前代码：\n\`\`\`html\n${baseHtml}\n\`\`\``,
      },
    ]

    let out = ''
    for await (const d of streamChat(messages, temperature)) {
      out += d
      send({ t: 'code', id: 'alex', d })
    }
    const html = extractHtml(out) || ''
    send({ t: 'agent', id: 'alex', status: 'done', text: summarize(html || out) })
    return html
  }

  let html = await attempt(0.35)

  if (!html) {
    send({ t: 'warn', message: '这次没按格式输出，已保留上一版' })
    return
  }

  if (looksUnchanged(baseHtml, html)) {
    send({ t: 'warn', message: '第一次没改到点上，换温度重试' })
    html = await attempt(0.85)
    if (!html) {
      send({ t: 'warn', message: '重试失败，已保留上一版' })
      return
    }
    if (looksUnchanged(baseHtml, html)) {
      send({ t: 'warn', message: '模型两次都没真正改动，已保留上一版。换个说法再试' })
      return
    }
  }

  send({ t: 'artifact', html })
}

/**
 * 离线回放：没有 API key 或带 ?offline=1 时走这里。
 * 用假延迟 + 逐字输出模拟流式，保证 UI 和真实链路完全一致，用于现场演示兜底。
 */
async function runMock(
  send: Send,
  prompt: string,
  clarify?: { q: string; a: string } | null,
  baseHtml?: string,
) {
  const type = async (id: AgentKey, text: string, delay = 16) => {
    for (const ch of text) {
      send({ t: 'delta', id, d: ch })
      await pause(delay)
    }
  }

  // 修改轮：跳过 Emma / Bob，并且换一个成品，让「改动了」这件事看得见
  if (baseHtml) {
    send({ t: 'agent', id: 'alex', status: 'start' })
    await pause(420)
    await type('alex', '改好了，换了个玩法给你看。', 18)
    send({ t: 'agent', id: 'alex', status: 'done', text: 'index.html · 300 行 · 10.0 KB' })
    const next = baseHtml.includes('贪吃蛇') ? BUBBLE_GAME : SNAKE_GAME
    send({ t: 'artifact', html: next })
    return
  }

  // 需求太短才反问，写清楚了就直接开工——这条规则和真实 prompt 里的判断保持一致
  const vague = prompt.replace(/\s/g, '').length < 15

  send({ t: 'agent', id: 'emma', status: 'start' })
  await pause(420)

  if (!clarify && vague) {
    const q = '这个游戏你想要「限时挑战」还是「无限玩到死」？'
    await type('emma', q)
    send({ t: 'agent', id: 'emma', status: 'done' })
    send({ t: 'ask', text: q })
    return
  }

  await type('emma', clarify ? '明白了，按这个方向做。' : '需求够清楚，直接开工。')
  send({ t: 'agent', id: 'emma', status: 'done' })

  send({ t: 'agent', id: 'bob', status: 'start' })
  await pause(360)
  await type(
    'bob',
    '- 单文件 canvas，零依赖\n- 键盘方向键 + 触屏滑动\n- 吃到目标物加分，撞墙或撞自己结束\n- 分数越高速度越快，制造紧张感',
    10,
  )
  send({ t: 'agent', id: 'bob', status: 'done' })

  send({ t: 'agent', id: 'alex', status: 'start' })
  await pause(500)
  await type('alex', '写完了，280 行，已挂到预览。', 20)
  await pause(400)
  send({ t: 'agent', id: 'alex', status: 'done', text: 'index.html · 280 行 · 9.4 KB' })
  send({ t: 'artifact', html: pickMockGame(prompt) })
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}))
  const prompt: string = (body.prompt || '').toString().slice(0, 2000)
  const clarify = body.clarify as { q: string; a: string } | null | undefined
  const baseHtml = typeof body.baseHtml === 'string' ? body.baseHtml.slice(0, 30000) : ''
  const offline = Boolean(body.offline)

  if (!prompt.trim()) {
    return Response.json({ error: 'prompt is empty' }, { status: 400 })
  }

  const encoder = new TextEncoder()

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send: Send = (e) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + '\n'))
        } catch {
          // 客户端已断开，忽略
        }
      }

      try {
        if (offline || !hasKey()) {
          await runMock(send, prompt, clarify, baseHtml || undefined)
        } else if (baseHtml) {
          await runEdit(send, prompt, baseHtml)
        } else {
          await runReal(send, prompt, clarify)
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        send({ t: 'error', message })
      } finally {
        try {
          controller.close()
        } catch {}
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  })
}
