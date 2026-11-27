import type { AIConfig, ChangePreview, ToolCallRecord } from '../types'
import { createId } from '../weeks'
import { chatStreamFull, type OpenAIMessage } from './client'
import { TOOL_DEFS, executeTool, toolLabel } from '../tools'

export interface AgentHooks {
  onDelta: (text: string) => void
  onToolCall: (record: ToolCallRecord & { preview?: ChangePreview | null }) => void
  onToolDone: (record: ToolCallRecord) => void
  confirm: (preview: ChangePreview, toolName: string) => Promise<boolean>
  signal: AbortSignal
}

export interface HistoryTurn {
  role: 'user' | 'assistant'
  content: string
}

const MAX_ROUNDS = 5

function parseArgs(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw || '{}')
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

export async function runAgent(params: {
  config: AIConfig
  system: string
  history: HistoryTurn[]
  /** 纯文本或 OpenAI 多模态内容块数组（图片/文件） */
  userContent: string | Array<Record<string, unknown>>
  hooks: AgentHooks
  enableTools: boolean
}): Promise<string> {
  const { config, system, history, userContent, hooks, enableTools } = params

  const messages: OpenAIMessage[] = [
    { role: 'system', content: system },
    ...history.slice(-8).map((h) => ({ role: h.role, content: h.content })),
    { role: 'user', content: userContent },
  ]

  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const result = await chatStreamFull(config, messages, hooks.onDelta, {
      tools: enableTools ? TOOL_DEFS : undefined,
      signal: hooks.signal,
    })

    if (!result.toolCalls.length) {
      return result.content
    }

    messages.push({
      role: 'assistant',
      content: result.content || '',
      tool_calls: result.toolCalls,
    })

    for (const call of result.toolCalls) {
      const args = parseArgs(call.function.arguments)
      const record: ToolCallRecord = {
        id: call.id || createId('call'),
        name: call.function.name,
        args,
        status: 'running',
        summary: toolLabel(call.function.name),
      }
      hooks.onToolCall(record)

      let payload: Record<string, unknown>
      try {
        const execution = executeTool(call.function.name, args)
        if (execution.preview && execution.apply) {
          const approved = await hooks.confirm(execution.preview, call.function.name)
          if (approved) {
            execution.apply()
            payload = { ...execution.result, applied: true, message: '用户已确认，变更已生效' }
            hooks.onToolDone({ ...record, status: 'done', detail: execution.preview })
          } else {
            payload = { applied: false, message: '用户取消了这次修改，课表未变更' }
            hooks.onToolDone({ ...record, status: 'rejected', detail: execution.preview })
          }
        } else {
          payload = execution.result
          const ok = payload.ok !== false
          hooks.onToolDone({
            ...record,
            status: ok ? 'done' : 'failed',
            summary: ok ? record.summary : String(payload.error ?? '执行失败'),
          })
        }
      } catch (error) {
        payload = { error: (error as Error).message }
        hooks.onToolDone({ ...record, status: 'failed', summary: (error as Error).message })
      }

      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        content: JSON.stringify(payload),
      })
    }
  }

  return '操作步骤过多，已中止。请把需求拆成几次再说。'
}
