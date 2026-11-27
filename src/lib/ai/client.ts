import type { AIConfig } from '../types'
import { normalizeBaseUrl, sanitizeApiKey } from './config'

export interface OpenAIToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export interface OpenAIMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string | Array<Record<string, unknown>>
  tool_calls?: OpenAIToolCall[]
  tool_call_id?: string
  name?: string
}

export interface ChatTool {
  type: 'function'
  function: {
    name: string
    description: string
    parameters: Record<string, unknown>
  }
}

export type AIErrorKind = 'auth' | 'balance' | 'model' | 'param' | 'rate' | 'server' | 'network' | 'abort' | 'unknown'

export class AIError extends Error {
  kind: AIErrorKind
  status?: number

  constructor(kind: AIErrorKind, message: string, status?: number) {
    super(message)
    this.kind = kind
    this.status = status
  }
}

export interface DebugExchange {
  at: number
  url: string
  model: string
  keyMask: string
  status: number | 'network-error'
  request: string
  response: string
}

let lastExchange: DebugExchange | null = null

export function getLastExchange(): DebugExchange | null {
  return lastExchange
}

function recordExchange(exchange: DebugExchange): void {
  lastExchange = exchange
}

const KIND_MESSAGE: Record<AIErrorKind, string> = {
  auth: 'API Key 无效或已过期，请检查后重试',
  balance: '账户余额不足，请到 DeepSeek 平台充值后再试',
  model: '模型名不存在或无权限访问，请确认模型名称',
  param: '请求参数不被该模型支持，可尝试更换模型',
  rate: '触发限流，请稍后再试',
  server: '模型服务异常，请稍后重试',
  network: '网络连接失败，请检查网络或接口地址',
  abort: '已停止生成',
  unknown: '调用失败，请重试',
}

export function mapStatus(status: number): AIError {
  if (status === 401 || status === 403) return new AIError('auth', KIND_MESSAGE.auth, status)
  if (status === 402) return new AIError('balance', KIND_MESSAGE.balance, status)
  if (status === 404) return new AIError('model', KIND_MESSAGE.model, status)
  if (status === 400 || status === 422) return new AIError('param', KIND_MESSAGE.param, status)
  if (status === 429) return new AIError('rate', KIND_MESSAGE.rate, status)
  if (status >= 500) return new AIError('server', KIND_MESSAGE.server, status)
  return new AIError('unknown', KIND_MESSAGE.unknown, status)
}

function endpoint(): string {
  return `${normalizeBaseUrl()}/chat/completions`
}
/** 关闭思考模式以获得更快的响应，并让 temperature 生效 */
function baseBody(config: AIConfig, stream: boolean, temperature?: number) {
  return {
    model: config.chatModel,
    stream,
    thinking: { type: 'disabled' },
    temperature: temperature ?? config.temperature,
  }
}

function headers(config: AIConfig): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${sanitizeApiKey(config.apiKey)}`,
  }
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const text = await response.text()
    const parsed = JSON.parse(text)
    return parsed?.error?.message ?? text.slice(0, 160)
  } catch {
    return ''
  }
}

function safeMessage(raw: string): string {
  try {
    const parsed = JSON.parse(raw)
    return parsed?.error?.message ?? ''
  } catch {
    return ''
  }
}

export interface ChatOptions {
  tools?: ChatTool[]
  toolChoice?: 'auto' | 'none'
  signal?: AbortSignal
  temperature?: number
  maxTokens?: number
}

export interface ChatResult {
  content: string
  toolCalls: OpenAIToolCall[]
}

/** 非流式请求：用于工具调用轮 */
export async function chatCompletion(
  config: AIConfig,
  messages: OpenAIMessage[],
  options: ChatOptions = {}
): Promise<ChatResult> {
  const body = JSON.stringify({
    ...baseBody(config, false, options.temperature),
    messages,
    ...(options.tools?.length ? { tools: options.tools, tool_choice: 'auto' } : {}),
    ...(options.maxTokens ? { max_tokens: options.maxTokens } : {}),
  })
  const key = sanitizeApiKey(config.apiKey)

  let response: Response
  try {
    response = await fetch(endpoint(), {
      method: 'POST',
      headers: headers(config),
      signal: options.signal,
      body,
    })
  } catch (error) {
    recordExchange({
      at: Date.now(),
      url: endpoint(),
      model: config.chatModel,
      keyMask: `${key.slice(0, 4)}…${key.slice(-4)}（${key.length} 位）`,
      status: 'network-error',
      request: body,
      response: (error as Error)?.message ?? 'fetch 抛出异常',
    })
    if ((error as Error)?.name === 'AbortError') throw new AIError('abort', KIND_MESSAGE.abort)
    throw new AIError('network', KIND_MESSAGE.network)
  }

  if (!response.ok) {
    const raw = await response.clone().text()
    recordExchange({
      at: Date.now(),
      url: endpoint(),
      model: config.chatModel,
      keyMask: `${key.slice(0, 4)}…${key.slice(-4)}（${key.length} 位）`,
      status: response.status,
      request: body,
      response: raw.slice(0, 1200),
    })
    const mapped = mapStatus(response.status)
    const detail = safeMessage(raw)
    if (detail) mapped.message = `${mapped.message}（${detail}）`
    throw mapped
  }

  const data = await response.json()
  const message = data?.choices?.[0]?.message
  return {
    content: typeof message?.content === 'string' ? message.content : '',
    toolCalls: Array.isArray(message?.tool_calls) ? message.tool_calls : [],
  }
}

/** 流式请求：同时解析正文增量与 tool_calls 增量 */
export async function chatStreamFull(
  config: AIConfig,
  messages: OpenAIMessage[],
  onDelta: (text: string) => void,
  options: ChatOptions = {}
): Promise<ChatResult> {
  let response: Response
  try {
    response = await fetch(endpoint(), {
      method: 'POST',
      headers: headers(config),
      signal: options.signal,
      body: JSON.stringify({
        ...baseBody(config, true, options.temperature),
        messages,
        ...(options.tools?.length ? { tools: options.tools, tool_choice: 'auto' } : {}),
      }),
    })
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') throw new AIError('abort', KIND_MESSAGE.abort)
    throw new AIError('network', KIND_MESSAGE.network)
  }

  if (!response.ok) {
    const detail = await readErrorDetail(response)
    const mapped = mapStatus(response.status)
    if (detail) mapped.message = `${mapped.message}（${detail}）`
    throw mapped
  }
  if (!response.body) throw new AIError('server', KIND_MESSAGE.server)

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let content = ''
  let pending = ''
  let lastFlush = Date.now()
  const toolAcc = new Map<number, { id: string; name: string; args: string }>()

  const flush = (force = false) => {
    if (!pending) return
    if (!force && Date.now() - lastFlush < 40) return
    onDelta(pending)
    pending = ''
    lastFlush = Date.now()
  }

  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const chunks = buffer.split('\n\n')
      buffer = chunks.pop() ?? ''
      for (const chunk of chunks) {
        const line = chunk
          .split('\n')
          .find((l) => l.trim().startsWith('data:'))
        if (!line) continue
        const payload = line.replace(/^\s*data:\s*/, '').trim()
        if (!payload || payload === '[DONE]') continue
        try {
          const parsed = JSON.parse(payload)
          const delta = parsed?.choices?.[0]?.delta
          if (typeof delta?.content === 'string' && delta.content) {
            content += delta.content
            pending += delta.content
            flush()
          }
          if (Array.isArray(delta?.tool_calls)) {
            for (const call of delta.tool_calls) {
              const index = typeof call.index === 'number' ? call.index : 0
              const prev = toolAcc.get(index) ?? { id: '', name: '', args: '' }
              toolAcc.set(index, {
                id: call.id ?? prev.id,
                name: call.function?.name ?? prev.name,
                args: prev.args + (call.function?.arguments ?? ''),
              })
            }
          }
        } catch {
          /* 忽略单条事件解析失败 */
        }
      }
    }
    flush(true)
  } catch (error) {
    if ((error as Error)?.name === 'AbortError') {
      flush(true)
      throw new AIError('abort', KIND_MESSAGE.abort)
    }
    throw new AIError('network', KIND_MESSAGE.network)
  }

  const toolCalls: OpenAIToolCall[] = [...toolAcc.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([index, value]) => ({
      id: value.id || `call_${index}`,
      type: 'function' as const,
      function: { name: value.name, arguments: value.args || '{}' },
    }))
    .filter((c) => c.function.name)

  return { content, toolCalls }
}

export interface TestResult {
  ok: boolean
  latency: number
  message: string
  status?: number
  detail?: string
}

export async function testConnection(config: AIConfig): Promise<TestResult> {
  const started = performance.now()
  const key = sanitizeApiKey(config.apiKey)
  try {
    await chatCompletion(
      config,
      [{ role: 'user', content: 'ping' }],
      { maxTokens: 1, temperature: 0 }
    )
    return {
      ok: true,
      latency: Math.round(performance.now() - started),
      message: `连通正常 · ${config.chatModel} · Key ${key.slice(0, 4)}…${key.slice(-4)}`,
    }
  } catch (error) {
    const aiError = error as AIError
    return {
      ok: false,
      latency: Math.round(performance.now() - started),
      message: aiError.message ?? KIND_MESSAGE.unknown,
      status: aiError.status,
      detail: `模型 ${config.chatModel} · Key ${key ? `${key.slice(0, 4)}…${key.slice(-4)}（共 ${key.length} 位）` : '未填写'}`,
    }
  }
}
