'use client'

import { useState } from 'react'
import { ArrowUp, History, Sparkles } from 'lucide-react'
import type { SavedProject } from '@/lib/store'

const DEMOS = [
  { label: '霓虹贪吃蛇', prompt: '做一个霓虹风格的贪吃蛇，方向键控制，吃到食物加速' },
  { label: '30 秒戳泡泡', prompt: '做一个 30 秒限时的戳泡泡小游戏' },
  { label: '打砖块', prompt: '做一个打砖块，挡板跟随鼠标或手指移动' },
]

function timeAgo(ts: number): string {
  const d = Date.now() - ts
  if (d < 60_000) return '刚刚'
  if (d < 3_600_000) return `${Math.floor(d / 60_000)} 分钟前`
  if (d < 86_400_000) return `${Math.floor(d / 3_600_000)} 小时前`
  return `${Math.floor(d / 86_400_000)} 天前`
}

export default function Landing({
  onStart,
  projects = [],
  onOpen,
}: {
  onStart: (prompt: string) => void
  projects?: SavedProject[]
  onOpen?: (p: SavedProject) => void
}) {
  const [value, setValue] = useState('')

  const submit = () => {
    const p = value.trim()
    if (!p) return
    onStart(p)
  }

  return (
    <div className="landing">
      <nav className="nav">
        <span className="brand">
          <span className="dot" />
          ATOMS · DEMO
        </span>
        <span className="badge">多智能体协作 · 概念验证</span>
      </nav>

      <main className="hero">
        <h1>
          一句话，
          <br />
          变成一个<em>能玩</em>的东西
        </h1>
        <p className="sub">
          Emma 理需求，Bob 定方案，Alex 写代码。
          <br />
          你只负责说想要什么。
        </p>

        {projects.length > 0 && onOpen && (
          <div className="recent">
            <span className="recent-label">
              <History size={11} style={{ verticalAlign: -1, marginRight: 4 }} />
              最近项目
            </span>
            <div className="recent-list">
              {projects.slice(0, 3).map((p) => (
                <button key={p.id} className="recent-item" onClick={() => onOpen(p)} type="button">
                  <span className="recent-title">{p.title}</span>
                  <span className="recent-meta">
                    {p.versions.length} 个版本 · {timeAgo(p.updatedAt)}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="prompt-card">
          <textarea
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                submit()
              }
            }}
            placeholder="描述你想要的游戏，比如：做一个霓虹风格的贪吃蛇，吃到食物会加速…"
            autoFocus
          />
          <div className="card-foot">
            <div className="chips">
              {DEMOS.map((d) => (
                <button key={d.label} className="chip" onClick={() => setValue(d.prompt)} type="button">
                  {d.label}
                </button>
              ))}
            </div>
            <button className="go" onClick={submit} disabled={!value.trim()} type="button">
              <Sparkles size={14} />
              开始构建
            </button>
          </div>
        </div>

        <p className="hint">
          未配置 API key 时自动进入离线回放模式，流程和界面完全一致
        </p>
      </main>
    </div>
  )
}
