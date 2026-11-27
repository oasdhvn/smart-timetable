import type { AIConfig } from '../types'
import { readJSON, removeKey, writeJSON } from '../storage'

const KEY = 'ai.config'

/** DeepSeek 官方 OpenAI 兼容入口（与官方 curl 示例完全一致，不带 /v1） */
export const DEEPSEEK_BASE_URL = 'https://api.deepseek.com'

/** 识图能力只在 flash 上提供，固定使用，不随对话模型变化 */
export const DEEPSEEK_VISION_MODEL = 'deepseek-flash'

export const DEEPSEEK_MODELS = [
  {
    value: 'deepseek-flash',
    label: 'deepseek-flash',
    desc: '1M 上下文 · 支持图片 · 适合日常问答与调课',
    vision: true,
  },
  {
    value: 'deepseek-v4-pro',
    label: 'deepseek-v4-pro',
    desc: '能力更强，不支持图片识图',
    vision: false,
  },
]

export const DEFAULT_AI_CONFIG: AIConfig = {
  baseUrl: DEEPSEEK_BASE_URL,
  apiKey: '',
  chatModel: 'deepseek-flash',
  visionModel: DEEPSEEK_VISION_MODEL,
  temperature: 0.3,
}

export function loadAIConfig(): AIConfig {
  const stored = readJSON<Partial<AIConfig>>(KEY, {})
  return {
    ...DEFAULT_AI_CONFIG,
    ...stored,
    baseUrl: DEEPSEEK_BASE_URL,
    visionModel: DEEPSEEK_VISION_MODEL,
    apiKey: sanitizeApiKey(String(stored.apiKey ?? '')),
  }
}

export function saveAIConfig(config: AIConfig): void {
  writeJSON(KEY, {
    ...config,
    apiKey: sanitizeApiKey(config.apiKey),
    baseUrl: DEEPSEEK_BASE_URL,
    visionModel: DEEPSEEK_VISION_MODEL,
  })
}

export function clearAIConfig(): void {
  removeKey(KEY)
}

/**
 * 清洗用户粘贴的 Key：
 * 去掉零宽字符、空白与换行（含换行会导致请求头非法）、包裹引号，
 * 以及误粘贴进来的 "Bearer " / "Authorization:" 前缀。
 */
export function sanitizeApiKey(raw: string): string {
  let key = raw.replace(/[\u200b-\u200d\ufeff]/g, '')
  key = key.replace(/[\r\n\t\s]/g, '')
  key = key.replace(/^["'`]+|["'`]+$/g, '')
  key = key.replace(/^(authorization:|authorization)/i, '')
  key = key.replace(/^bearer/i, '')
  key = key.trim()
  return key
}

export function isConfigured(config: AIConfig): boolean {
  return Boolean(sanitizeApiKey(config.apiKey) && config.chatModel.trim())
}

export function normalizeBaseUrl(): string {
  return DEEPSEEK_BASE_URL
}

export function maskKey(key: string): string {
  if (!key) return ''
  if (key.length <= 8) return '••••••'
  return `${key.slice(0, 4)}••••${key.slice(-4)}`
}
