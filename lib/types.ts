import type { AgentId } from './agents'

export type Item =
  | { id: string; kind: 'user'; text: string }
  | {
      id: string
      kind: 'agent'
      agent: AgentId
      text: string
      done: boolean
      ask?: boolean
      codeChars?: number
      codeLines?: number
    }
  | { id: string; kind: 'note'; text: string; tone: 'warn' | 'error' | 'info' }

export type Version = {
  id: string
  label: string
  html: string
  prompt: string
  at: number
}
