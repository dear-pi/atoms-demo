import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Atoms Demo — 一句话生成可玩的小游戏',
  description: '多智能体协作，把一句话变成能玩的网页游戏',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  )
}
