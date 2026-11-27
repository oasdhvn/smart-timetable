import type { AIConfig } from '../types'
import { AIError, chatCompletion } from './client'
import { DEEPSEEK_VISION_MODEL } from './config'
import { VISION_PARSE_PROMPT } from './prompt'

const MAX_EDGE = 1600
const MAX_BYTES = 5 * 1024 * 1024

export const ACCEPTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp']

export function validateImage(file: File): string | null {
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) return '仅支持 PNG / JPG / WebP 图片'
  if (file.size > MAX_BYTES) return '图片不能超过 5MB'
  return null
}

export async function fileToCompressedDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const width = Math.round(bitmap.width * scale)
  const height = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('当前浏览器无法处理图片')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()
  return canvas.toDataURL('image/jpeg', 0.85)
}

/**
 * 调用 DeepSeek 视觉模型识别课表截图。
 * 识图固定走 deepseek-flash（DeepSeek 只有 flash 支持图像输入），
 * 且关闭思考模式以获得更快响应。
 */
export async function visionParse(
  config: AIConfig,
  imageDataUrls: string[],
  signal?: AbortSignal
): Promise<string> {
  if (!config.apiKey.trim()) {
    throw new AIError('auth', '请先在 API 设置中填写 DeepSeek API Key')
  }

  const content: Array<Record<string, unknown>> = [
    { type: 'text', text: VISION_PARSE_PROMPT },
    ...imageDataUrls.map((url) => ({
      type: 'image_url',
      image_url: { url, detail: 'high' },
    })),
  ]

  const visionConfig: AIConfig = {
    ...config,
    chatModel: DEEPSEEK_VISION_MODEL,
    temperature: 0.1,
  }

  const result = await chatCompletion(
    visionConfig,
    [{ role: 'user', content }],
    { temperature: 0.1, signal }
  )
  return result.content
}
