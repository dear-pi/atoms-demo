'use client'

import { useState } from 'react'
import { ArrowUp, Sparkles } from 'lucide-react'

const DEMOS = [
  { label: '霓虹贪吃蛇', prompt: '做一个霓虹风格的贪吃蛇，方向键控制，吃到食物加速' },
  { label: '30 秒戳泡泡', prompt: '做一个 30 秒限时的戳泡泡小游戏' },
  { label: '打砖块', prompt: '做一个打砖块，挡板跟随鼠标或手指移动' },
]

export default function Landing({ onStart }: { onStart: (prompt: string) => void }) {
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
