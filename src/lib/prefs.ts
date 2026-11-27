import { readJSON, writeJSON } from './storage'

export type FontChoice = 'noto' | 'system'
export type FontScale = 's' | 'm' | 'l'

export interface Prefs {
  font: FontChoice
  scale: FontScale
}

const KEY = 'prefs'

export const DEFAULT_PREFS: Prefs = { font: 'noto', scale: 'm' }

const FONT_STACKS: Record<FontChoice, string> = {
  noto: '"Noto Sans SC", "MiSans", "HarmonyOS Sans SC", "PingFang SC", "Source Han Sans SC", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, -apple-system, "Segoe UI", Arial, sans-serif',
  system:
    'system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", "Hiragino Sans GB", Arial, sans-serif',
}

const SCALES: Record<FontScale, string> = {
  s: '13px',
  m: '14px',
  l: '15px',
}

export function loadPrefs(): Prefs {
  return { ...DEFAULT_PREFS, ...readJSON<Partial<Prefs>>(KEY, {}) }
}

export function savePrefs(prefs: Prefs): void {
  writeJSON(KEY, prefs)
  applyPrefs(prefs)
}

export function applyPrefs(prefs: Prefs): void {
  const root = document.documentElement
  root.style.setProperty('--font-sans', FONT_STACKS[prefs.font] ?? FONT_STACKS.noto)
  root.style.setProperty('--ui-font-size', SCALES[prefs.scale] ?? SCALES.m)
}
