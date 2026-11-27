import type { MemoryItem } from '../types'
import { createId } from '../weeks'
import { readJSON, writeJSON } from '../storage'

const KEY = 'agent.memory'
const LIMIT = 8

export function loadMemory(): MemoryItem[] {
  return readJSON<MemoryItem[]>(KEY, [])
}

export function saveMemory(items: MemoryItem[]): void {
  writeJSON(KEY, items.slice(0, LIMIT))
}

export function addMemory(text: string): MemoryItem[] {
  const items = loadMemory()
  const clean = text.trim()
  if (!clean) return items
  if (items.some((i) => i.text === clean)) return items
  const next = [{ id: createId('mem'), text: clean, createdAt: Date.now() }, ...items].slice(0, LIMIT)
  saveMemory(next)
  return next
}

export function removeMemory(id: string): MemoryItem[] {
  const next = loadMemory().filter((i) => i.id !== id)
  saveMemory(next)
  return next
}

export function memoryBlock(items: MemoryItem[]): string {
  if (!items.length) return ''
  return `用户偏好（长期记忆，请在建议中遵守）：\n${items.map((i) => `- ${i.text}`).join('\n')}`
}
