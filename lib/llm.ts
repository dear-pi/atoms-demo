export type Msg = { role: 'system' | 'user' | 'assistant'; content: string }

export function hasKey(): boolean {
  return Boolean(process.env.DEEPSEEK_API_KEY && process.env.DEEPSEEK_API_KEY.trim())
}

const ENDPOINT = 'https://api.deepseek.com/chat/completions'

/**
 * 以异步生成器的方式吐出 token。
 * 用生成器而不是回调，是为了让上层可以用 for await 直接组织多段串行流水线。
 */
export async function* streamChat(messages: Msg[], temperature = 0.6): AsyncGenerator<string> {
  const key = (process.env.DEEPSEEK_API_KEY || '').trim()
  const model = process.env.DEEPSEEK_MODEL || 'deepseek-chat'

  const res = await fetch(ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      temperature,
      max_tokens: 8000,
    }),
  })

  if (!res.ok || !res.body) {
    const detail = await res.text().catch(() => '')
    throw new Error(`DeepSeek ${res.status} ${detail.slice(0, 300)}`)
  }

  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })

    let idx: number
    while ((idx = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, idx).trim()
      buffer = buffer.slice(idx + 1)
      if (!line.startsWith('data:')) continue
      const payload = line.slice(5).trim()
      if (payload === '[DONE]') return
      try {
        const json = JSON.parse(payload)
        const delta = json?.choices?.[0]?.delta?.content
        if (typeof delta === 'string' && delta.length > 0) yield delta
      } catch {
        // 半行 JSON，忽略即可，下一轮会补齐
      }
    }
  }
}
