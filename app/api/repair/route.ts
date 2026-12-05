import { REPAIR_SYSTEM, extractHtml } from '@/lib/agents'
import { hasKey, streamChat } from '@/lib/llm'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

/**
 * 自修复：iframe 里捕获到运行时错误后，前端把错误和当前代码发过来，这里返回修好的版本。
 * 只在有 key 时生效；离线模式下直接跳过，避免假装修好了。
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}))
  const html: string = (body.html || '').toString()
  const error: string = (body.error || '').toString().slice(0, 500)

  if (!html || !error) {
    return Response.json({ error: 'missing html or error' }, { status: 400 })
  }
  if (!hasKey()) {
    return Response.json({ html: null, skipped: 'offline' })
  }

  // 控制上下文体积：只把出错代码的前 24000 字符发给模型
  const clipped = html.length > 24000 ? html.slice(0, 24000) : html

  try {
    let text = ''
    for await (const d of streamChat(
      [
        { role: 'system', content: REPAIR_SYSTEM },
        {
          role: 'user',
          content: `报错信息：${error}\n\n出错的代码：\n\`\`\`html\n${clipped}\n\`\`\``,
        },
      ],
      0.2,
    )) {
      text += d
    }
    const fixed = extractHtml(text)
    return Response.json({ html: fixed })
  } catch (err) {
    return Response.json(
      { html: null, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    )
  }
}
