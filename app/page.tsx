'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Landing from '@/components/Landing'
import Workspace from '@/components/Workspace'
import type { AgentId } from '@/lib/agents'
import type { Item, Version } from '@/lib/types'
import { loadProjects, newProjectId, upsertProject, type SavedProject } from '@/lib/store'

type StreamEvent =
  | { t: 'agent'; id: AgentId; status: 'start' | 'done'; text?: string }
  | { t: 'delta'; id: AgentId; d: string }
  | { t: 'code'; id: AgentId; d: string }
  | { t: 'ask'; text: string }
  | { t: 'artifact'; html: string }
  | { t: 'warn'; message: string }
  | { t: 'error'; message: string }

export default function Page() {
  const [view, setView] = useState<'landing' | 'ws'>('landing')
  const [basePrompt, setBasePrompt] = useState('')
  const [items, setItems] = useState<Item[]>([])
  const [versions, setVersions] = useState<Version[]>([])
  const [activeVersionId, setActiveVersionId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [activeAgent, setActiveAgent] = useState<AgentId | null>(null)
  const [ask, setAsk] = useState<string | null>(null)

  const [projects, setProjects] = useState<SavedProject[]>([])
  const [projectId, setProjectId] = useState<string | null>(null)
  const [savedAt, setSavedAt] = useState<number | null>(null)

  const idc = useRef(0)
  const askRef = useRef<string | null>(null)
  const repaired = useRef<Set<string>>(new Set())
  const offlineRef = useRef(false)

  const nid = () => `i${++idc.current}`

  const push = (it: Item) => setItems((prev) => [...prev, it])
  const patch = (id: string, fn: (it: Item) => Item) =>
    setItems((prev) => prev.map((it) => (it.id === id ? fn(it) : it)))

  const addVersion = (html: string, prompt: string, tag?: string) => {
    const id = `v${Date.now()}`
    setVersions((prev) => [
      ...prev,
      {
        id,
        label: `v${prev.length + 1}${tag ? ' ' + tag : ''}`,
        html,
        prompt,
        at: Date.now(),
      },
    ])
    setActiveVersionId(id)
    return id
  }

  /** 消费 NDJSON 流：把 agent / delta / artifact 事件翻译成时间线状态 */
  const consume = async (res: Response, promptForApi: string) => {
    if (!res.body) throw new Error('服务端没有返回流')

    const reader = res.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let curId: string | null = null
    let lastAgentId: string | null = null

    const handle = (e: StreamEvent) => {
      switch (e.t) {
        case 'agent':
          if (e.status === 'start') {
            curId = nid()
            lastAgentId = curId
            setActiveAgent(e.id)
            push({ id: curId, kind: 'agent', agent: e.id, text: '', done: false })
          } else {
            const target = curId
            if (target) {
              patch(target, (it) =>
                it.kind === 'agent' ? { ...it, done: true, text: e.text ?? it.text } : it,
              )
            }
            curId = null
            setActiveAgent(null)
          }
          break

        case 'delta': {
          const target = curId
          if (target) {
            patch(target, (it) =>
              it.kind === 'agent' ? { ...it, text: it.text + e.d } : it,
            )
          }
          break
        }

        case 'code': {
          const target = curId
          if (target) {
            patch(target, (it) =>
              it.kind === 'agent'
                ? {
                    ...it,
                    codeChars: (it.codeChars || 0) + e.d.length,
                    codeLines: (it.codeLines || 0) + (e.d.match(/\n/g)?.length || 0),
                  }
                : it,
            )
          }
          break
        }

        case 'ask': {
          // 不另起一张卡片，直接给 Emma 这条消息加上「等待回答」的标记，避免内容重复
          const target = lastAgentId
          if (target) {
            patch(target, (it) => (it.kind === 'agent' ? { ...it, ask: true } : it))
          }
          askRef.current = e.text
          setAsk(e.text)
          break
        }

        case 'artifact':
          addVersion(e.html, promptForApi)
          break

        case 'warn':
          push({ id: nid(), kind: 'note', text: e.message, tone: 'warn' })
          break

        case 'error':
          push({ id: nid(), kind: 'note', text: `出错了：${e.message}`, tone: 'error' })
          break
      }
    }

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })

      let idx: number
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).trim()
        buffer = buffer.slice(idx + 1)
        if (!line) continue
        try {
          handle(JSON.parse(line) as StreamEvent)
        } catch {
          // 半行，忽略
        }
      }
    }
  }

  const run = async (userText: string) => {
    if (busy) return

    setBusy(true)
    setAsk(null)
    setItems((prev) => prev.map((it) => (it.kind === 'agent' ? { ...it, ask: false } : it)))

    const pendingQ = askRef.current
    askRef.current = null

    let promptForApi = userText
    let clarify: { q: string; a: string } | null = null
    let baseHtml: string | undefined

    if (pendingQ) {
      // 用户在回答 Emma 的澄清问题
      promptForApi = basePrompt
      clarify = { q: pendingQ, a: userText }
    } else if (!basePrompt) {
      // 第一轮
      setBasePrompt(userText)
      setView('ws')
    } else {
      // 修改轮：基于当前选中的版本改，这样「切回 v1 再改」才真的有语义
      const cur = versions.find((v) => v.id === activeVersionId) ?? versions[versions.length - 1]
      baseHtml = cur?.html
    }

    push({ id: nid(), kind: 'user', text: userText })

    try {
      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: promptForApi,
          clarify,
          baseHtml,
          offline: offlineRef.current,
        }),
      })
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      await consume(res, promptForApi)
    } catch (err) {
      push({
        id: nid(),
        kind: 'note',
        text: `请求失败：${err instanceof Error ? err.message : String(err)}`,
        tone: 'error',
      })
    } finally {
      setBusy(false)
      setActiveAgent(null)
    }
  }

  // 支持 ?p=... 直接进工作区、?offline=1 强制离线回放：方便分享复现链接、也方便截图验收
  const booted = useRef(false)
  useEffect(() => {
    if (booted.current) return
    booted.current = true
    const qs = new URLSearchParams(window.location.search)
    offlineRef.current = qs.get('offline') === '1'
    setProjects(loadProjects())
    const p = qs.get('p')
    if (p) void run(p)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 自动保存：产物一出现就落盘，刷新/关页面后能恢复
  useEffect(() => {
    if (!basePrompt || versions.length === 0) return
    const id = projectId ?? newProjectId()
    if (!projectId) setProjectId(id)

    const timer = setTimeout(() => {
      upsertProject({
        id,
        title: basePrompt.slice(0, 40),
        prompt: basePrompt,
        versions,
        items,
        activeVersionId,
        updatedAt: Date.now(),
      })
      setSavedAt(Date.now())
      setProjects(loadProjects())
    }, 600)

    return () => clearTimeout(timer)
  }, [versions, items, activeVersionId, basePrompt, projectId])

  const openProject = (p: SavedProject) => {
    setProjectId(p.id)
    setBasePrompt(p.prompt)
    setVersions(p.versions)
    setItems(p.items)
    setActiveVersionId(p.activeVersionId ?? p.versions[p.versions.length - 1]?.id ?? null)
    setAsk(null)
    askRef.current = null
    repaired.current.clear()
    setView('ws')
  }

  /** 预览区捕获到运行时错误 → 自动触发一次修复 */
  const onRuntimeError = useCallback(
    async (msg: string) => {
      const current = versions.find((v) => v.id === activeVersionId)
      if (!current || repaired.current.has(current.id) || busy) return
      repaired.current.add(current.id)

      push({ id: `e${Date.now()}`, kind: 'note', text: `检测到运行时报错：${msg}`, tone: 'warn' })
      setBusy(true)
      setActiveAgent('alex')

      try {
        const res = await fetch('/api/repair', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ html: current.html, error: msg }),
        })
        const json = await res.json()
        if (json.html) {
          addVersion(json.html, current.prompt, '修复')
          push({ id: `e${Date.now()}`, kind: 'note', text: '已修复并发布新版本', tone: 'info' })
        } else {
          push({
            id: `e${Date.now()}`,
            kind: 'note',
            text: '离线模式不调用修复模型，跳过自动修复',
            tone: 'info',
          })
        }
      } catch {
        push({ id: `e${Date.now()}`, kind: 'note', text: '自动修复失败', tone: 'error' })
      } finally {
        setBusy(false)
        setActiveAgent(null)
      }
    },
    [versions, activeVersionId, busy],
  )

  const reset = () => {
    setView('landing')
    setBasePrompt('')
    setItems([])
    setVersions([])
    setActiveVersionId(null)
    setAsk(null)
    setProjectId(null)
    setSavedAt(null)
    askRef.current = null
    repaired.current.clear()
  }

  if (view === 'landing') {
    return <Landing onStart={run} projects={projects} onOpen={openProject} />
  }

  return (
    <Workspace
      title={basePrompt.slice(0, 40) || '未命名项目'}
      items={items}
      busy={busy}
      activeAgent={activeAgent}
      versions={versions}
      activeVersionId={activeVersionId}
      ask={ask}
      onSend={run}
      onSelectVersion={setActiveVersionId}
      onNew={reset}
      onRuntimeError={onRuntimeError}
      savedAt={savedAt}
    />
  )
}
