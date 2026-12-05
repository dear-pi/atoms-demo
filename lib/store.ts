import type { Item, Version } from './types'

/**
 * 数据持久化：项目 + 版本历史存在浏览器本地。
 *
 * 为什么选 localStorage 而不是数据库：
 * 需求写明「不限技术方案」，而这是一个无需注册的应用——没有用户体系就没有归属问题，
 * 服务端存反而要额外编造一个匿名会话 ID，复杂度上去了但体验没有变好。
 * 代价是换设备/清缓存就没了，所以留了导出接口（见 exportProject）。
 */

const KEY = 'atoms:projects:v1'
const MAX_PROJECTS = 8

export type SavedProject = {
  id: string
  title: string
  prompt: string
  versions: Version[]
  items: Item[]
  activeVersionId: string | null
  updatedAt: number
}

function read(): SavedProject[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return []
    const list = JSON.parse(raw)
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

function write(list: SavedProject[]) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_PROJECTS)))
  } catch {
    // 配额满了就丢掉最旧的再试一次
    try {
      window.localStorage.setItem(KEY, JSON.stringify(list.slice(0, 2)))
    } catch {}
  }
}

export function loadProjects(): SavedProject[] {
  return read().sort((a, b) => b.updatedAt - a.updatedAt)
}

export function upsertProject(p: SavedProject) {
  const list = read().filter((x) => x.id !== p.id)
  list.unshift(p)
  write(list.sort((a, b) => b.updatedAt - a.updatedAt))
}

export function removeProject(id: string) {
  write(read().filter((x) => x.id !== id))
}

export function exportProject(p: SavedProject): string {
  return JSON.stringify(
    { title: p.title, prompt: p.prompt, versions: p.versions, updatedAt: p.updatedAt },
    null,
    2,
  )
}

export function newProjectId(): string {
  return `p${Date.now().toString(36)}`
}
