'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUp,
  Code2,
  ExternalLink,
  Eye,
  Gamepad2,
  Loader2,
  Monitor,
  Plus,
  Smartphone,
} from 'lucide-react'
import { AGENTS, type AgentId } from '@/lib/agents'
import type { Item, Version } from '@/lib/types'

const PROBE = `<script>(function(){function s(m){try{parent.postMessage({__atoms:1,msg:String(m)},'*')}catch(e){}}window.addEventListener('error',function(e){s(e.message)});window.addEventListener('unhandledrejection',function(e){s(e.reason||'promise rejected')});})();</script>`

function injectProbe(html: string): string {
  if (html.includes('</body>')) return html.replace('</body>', PROBE + '</body>')
  return html + PROBE
}

const BUSY_LABEL: Record<AgentId, string> = {
  emma: 'Emma 正在理需求',
  bob: 'Bob 正在出方案',
  alex: 'Alex 正在写代码',
}

export default function Workspace({
  title,
  items,
  busy,
  activeAgent,
  versions,
  activeVersionId,
  ask,
  onSend,
  onSelectVersion,
  onNew,
  onRuntimeError,
  savedAt,
}: {
  title: string
  items: Item[]
  busy: boolean
  activeAgent: AgentId | null
  versions: Version[]
  activeVersionId: string | null
  ask: string | null
  onSend: (text: string) => void
  onSelectVersion: (id: string) => void
  onNew: () => void
  onRuntimeError: (msg: string) => void
  savedAt: number | null
}) {
  const [tab, setTab] = useState<'preview' | 'code'>('preview')
  const [device, setDevice] = useState<'desktop' | 'mobile'>('mobile')
  const [draft, setDraft] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)

  const active = versions.find((v) => v.id === activeVersionId) || null
  const html = active?.html ?? null
  const srcDoc = useMemo(() => (html ? injectProbe(html) : ''), [html])

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [items])

  useEffect(() => {
    const handler = (e: MessageEvent) => {
      if (e.data && e.data.__atoms) onRuntimeError(String(e.data.msg || 'unknown error'))
    }
    window.addEventListener('message', handler)
    return () => window.removeEventListener('message', handler)
  }, [onRuntimeError])

  useEffect(() => {
    if (html) setTab('preview')
  }, [activeVersionId, html])

  const submit = () => {
    const t = draft.trim()
    if (!t || busy) return
    setDraft('')
    onSend(t)
  }

  return (
    <div className="ws">
      <header className="ws-head">
        <div className="head-left">
          <span className="brand">
            <span className="dot" />
            ATOMS
          </span>
          <span className="project-name">{title}</span>
        </div>
        <div className="head-right">
          {savedAt && <span className="saved-tag">已保存到本地</span>}
          <div className="versions">
            {versions.map((v) => (
              <button
                key={v.id}
                className={`vpill ${v.id === activeVersionId ? 'on' : ''}`}
                onClick={() => onSelectVersion(v.id)}
              >
                {v.label}
              </button>
            ))}
          </div>
          <button className="ghost-btn" onClick={onNew}>
            <Plus size={13} /> 新建
          </button>
        </div>
      </header>

      <div className="ws-body">
        <section className="chat">
          <div className="chat-scroll" ref={scrollRef}>
            {items.map((it) => {
              if (it.kind === 'user') {
                return (
                  <div className="msg" key={it.id}>
                    <div className="msg-body">
                      <div className="text user">{it.text}</div>
                    </div>
                  </div>
                )
              }

              if (it.kind === 'note') {
                return (
                  <div className="msg" key={it.id}>
                    <div className="msg-body">
                      <div
                        className="text"
                        style={{
                          fontSize: 12,
                          color:
                            it.tone === 'error'
                              ? '#f09595'
                              : it.tone === 'warn'
                                ? '#f0b46a'
                                : '#7e7e93',
                        }}
                      >
                        {it.text}
                      </div>
                    </div>
                  </div>
                )
              }

              const meta = AGENTS[it.agent]
              const body =
                it.codeChars && !it.done
                  ? `正在生成 index.html · ${it.codeLines || 0} 行 · ${it.codeChars} 字`
                  : it.text
              return (
                <div className="msg" key={it.id}>
                  <div className="avatar" style={{ background: meta.color }}>
                    {meta.initial}
                  </div>
                  <div className="msg-body">
                    <div className="who">
                      <b>{meta.name}</b>
                      <span className="tag">{meta.role}</span>
                      {!it.done && <Loader2 size={11} className="spin" />}
                      {it.done && it.ask && <span className="wait">等待你的回答</span>}
                      {it.done && !it.ask && <span className="done-mark">已完成</span>}
                    </div>
                    <div className={`text ${it.done ? '' : 'caret'} ${it.ask ? 'ask' : ''}`}>
                      {body}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          <div className="composer">
            <div className="composer-inner">
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    submit()
                  }
                }}
                placeholder={ask ? '回答 Emma 的问题…' : '继续改：把速度调快一点、换成横屏…'}
                disabled={busy}
              />
              <div className="composer-foot">
                <span className="mode-note">
                  {busy ? '流水线运行中' : 'Enter 发送 · Shift+Enter 换行'}
                </span>
                <button className="send" onClick={submit} disabled={busy || !draft.trim()}>
                  <ArrowUp size={14} />
                </button>
              </div>
            </div>
          </div>
        </section>

        <section className="stage">
          <div className="stage-head">
            <div className="tabs">
              <button
                className={`tab ${tab === 'preview' ? 'on' : ''}`}
                onClick={() => setTab('preview')}
              >
                <Eye size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
                预览
              </button>
              <button
                className={`tab ${tab === 'code' ? 'on' : ''}`}
                onClick={() => setTab('code')}
              >
                <Code2 size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
                代码
              </button>
            </div>
            <div className="stage-spacer" />
            <div className="tabs">
              <button
                className={`tab ${device === 'desktop' ? 'on' : ''}`}
                onClick={() => setDevice('desktop')}
                title="桌面视口"
              >
                <Monitor size={12} />
              </button>
              <button
                className={`tab ${device === 'mobile' ? 'on' : ''}`}
                onClick={() => setDevice('mobile')}
                title="手机视口"
              >
                <Smartphone size={12} />
              </button>
            </div>
            {busy && activeAgent && (
              <div className="status">
                <span className="pulse" />
                {BUSY_LABEL[activeAgent]}
              </div>
            )}
            {!busy && html && (
              <button
                className="ghost-btn"
                onClick={() => {
                  const blob = new Blob([html], { type: 'text/html' })
                  const url = URL.createObjectURL(blob)
                  window.open(url, '_blank')
                }}
              >
                <ExternalLink size={12} /> 新窗口打开
              </button>
            )}
          </div>

          {tab === 'code' ? (
            <pre className="code-view">{html || '// 还没有生成任何代码'}</pre>
          ) : (
            <div className="browser">
              <div className={`frame-wrap ${device}`}>
                {html ? (
                  <iframe
                    key={activeVersionId || 'none'}
                    srcDoc={srcDoc}
                    sandbox="allow-scripts allow-forms allow-modals allow-popups"
                    title="game preview"
                  />
                ) : (
                  <div className="empty">
                    {busy ? (
                      <>
                        <Loader2 size={18} className="spin" />
                        <span>正在生成…</span>
                      </>
                    ) : (
                      <>
                        <Gamepad2 size={20} />
                        <span className="big">还没有作品</span>
                        <span>在左边描述你想要的游戏，Alex 会在这里交出成品</span>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
