import { useEffect, useMemo, useRef, useState } from 'react'
import type {
  AIConfig,
  ChangePreview,
  ChatAttachment,
  ChatMessage,
  MemoryItem,
  ToolCallRecord,
} from '../lib/types'
import { currentWeek, createId } from '../lib/weeks'
import { buildSystemPrompt } from '../lib/ai/prompt'
import { isConfigured, loadAIConfig } from '../lib/ai/config'
import { AIError } from '../lib/ai/client'
import { runAgent } from '../lib/ai/agent'
import { addMemory, loadMemory, removeMemory } from '../lib/ai/memory'
import { fileToCompressedDataUrl, validateImage } from '../lib/ai/vision'
import { toolLabel } from '../lib/tools'
import { readJSON, writeJSON } from '../lib/storage'
import { useAppStore } from '../store/useAppStore'
import { useUI } from '../store/useUI'
import { toast } from '../store/useToast'
import { ApiSettings } from '../components/ai/ApiSettings'
import { ConfirmChangeCard } from '../components/ai/ConfirmChangeCard'
import { ImageImport } from '../components/ai/ImageImport'
import { Modal } from '../components/layout/Modal'
import {
  IconCamera,
  IconClose,
  IconPlus,
  IconSend,
  IconSparkles,
  IconStop,
  IconTrash,
  IconUpload,
} from '../components/icons'
import './ai.css'

const SUGGESTIONS = [
  '我这周三有几节课？',
  '哪天的空档最长？',
  '帮我总结一下本周课表',
  '这学期有课程冲突吗？',
]

const TEXT_FILE_EXT = ['.txt', '.md', '.markdown', '.csv', '.json', '.log', '.yaml', '.yml']
const MAX_TEXT_CHARS = 20000

type Tab = 'chat' | 'import' | 'settings'

export function AIPage() {
  const semester = useAppStore((s) => s.activeSemester())
  const courses = useAppStore((s) => s.coursesOfActive())
  const setHighlight = useUI((s) => s.setHighlight)

  const [tab, setTab] = useState<Tab>('chat')
  const [config, setConfig] = useState<AIConfig>(() => loadAIConfig())
  const [messages, setMessages] = useState<ChatMessage[]>(() => readJSON<ChatMessage[]>('ai.chat', []))
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [attachments, setAttachments] = useState<ChatAttachment[]>([])
  const [dragging, setDragging] = useState(false)
  const [memory, setMemory] = useState<MemoryItem[]>(() => loadMemory())
  const [memoryOpen, setMemoryOpen] = useState(false)
  const [memoryDraft, setMemoryDraft] = useState('')
  const [pending, setPending] = useState<{
    preview: ChangePreview
    toolName: string
    resolve: (value: boolean) => void
  } | null>(null)

  const abortRef = useRef<AbortController | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const composerRef = useRef<HTMLTextAreaElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const configured = isConfigured(config)

  const autoGrow = () => {
    const el = composerRef.current
    if (!el) return
    const max = 168
    el.style.height = '0px'
    const next = Math.min(el.scrollHeight, max)
    el.style.height = `${next}px`
    el.style.overflowY = el.scrollHeight > max ? 'auto' : 'hidden'
  }

  // 每次渲染后校正高度：字体加载、窗口缩放、内容变化都能跟上
  useEffect(() => {
    autoGrow()
  })

  useEffect(() => {
    // 图片与文件内容体积大，持久化时只留元信息
    const slim = messages.slice(-20).map((m) => ({
      ...m,
      attachments: m.attachments?.map((a) => ({
        id: a.id,
        kind: a.kind,
        name: a.name,
        size: a.size,
      })),
    }))
    writeJSON('ai.chat', slim)
  }, [messages])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages])

  const system = useMemo(
    () =>
      buildSystemPrompt({
        semester,
        week: currentWeek(semester),
        courses,
        memory,
      }),
    [semester, courses, memory]
  )

  const patchMessage = (id: string, patch: Partial<ChatMessage> | ((m: ChatMessage) => Partial<ChatMessage>)) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...(typeof patch === 'function' ? patch(m) : patch) } : m))
    )
  }

  const updateTool = (messageId: string, record: ToolCallRecord) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId) return m
        const calls = m.toolCalls ?? []
        const exists = calls.some((c) => c.id === record.id)
        return {
          ...m,
          toolCalls: exists
            ? calls.map((c) => (c.id === record.id ? { ...c, ...record } : c))
            : [...calls, record],
        }
      })
    )
  }

  const addFiles = async (list: FileList | File[] | null) => {
    if (!list) return
    const files = Array.from(list)
    if (!files.length) return
    if (attachments.length + files.length > 5) {
      toast('一次最多附 5 个文件', 'error')
      return
    }

    const next: ChatAttachment[] = []
    for (const file of files) {
      const isImage = file.type.startsWith('image/')
      const ext = `.${file.name.split('.').pop()?.toLowerCase() ?? ''}`

      if (isImage) {
        const problem = validateImage(file)
        if (problem) {
          toast(`${file.name}：${problem}`, 'error')
          continue
        }
        try {
          const dataUrl = await fileToCompressedDataUrl(file)
          next.push({
            id: createId('att'),
            kind: 'image',
            name: file.name,
            size: file.size,
            dataUrl,
          })
        } catch {
          toast(`${file.name}：读取失败`, 'error')
        }
        continue
      }

      if (TEXT_FILE_EXT.includes(ext) || file.type.startsWith('text/')) {
        if (file.size > 1024 * 1024) {
          toast(`${file.name}：文本文件不能超过 1MB`, 'error')
          continue
        }
        const raw = await file.text()
        const text = raw.length > MAX_TEXT_CHARS ? `${raw.slice(0, MAX_TEXT_CHARS)}\n…（已截断）` : raw
        next.push({
          id: createId('att'),
          kind: 'text',
          name: file.name,
          size: file.size,
          text,
        })
        continue
      }

      toast(`${file.name}：暂不支持该格式，可上传图片或 txt/md/csv/json`, 'error')
    }

    if (next.length) setAttachments((prev) => [...prev, ...next])
  }

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id))
  }

  const send = async (text?: string) => {
    const content = (text ?? input).trim()
    const pendingAttachments = attachments
    if ((!content && !pendingAttachments.length) || busy) return
    if (!configured) {
      toast('请先在「API 设置」里填写 Key 与模型名', 'error')
      setTab('settings')
      return
    }

    const images = pendingAttachments.filter((a) => a.kind === 'image')
    const textFiles = pendingAttachments.filter((a) => a.kind === 'text')

    let effectiveConfig = config
    if (images.length && config.chatModel !== 'deepseek-flash') {
      effectiveConfig = { ...config, chatModel: 'deepseek-flash' }
      toast('当前模型不支持图片，本次已自动改用 deepseek-flash', 'info')
    }

    const fileBlock = textFiles.length
      ? textFiles.map((a) => `【附件：${a.name}】\n${a.text ?? ''}`).join('\n\n')
      : ''
    const composedText = [content || '（见附件）', fileBlock].filter(Boolean).join('\n\n')

    const userContent: string | Array<Record<string, unknown>> = images.length
      ? [
          { type: 'text', text: composedText },
          ...images.map((img) => ({
            type: 'image_url',
            image_url: { url: img.dataUrl, detail: 'high' },
          })),
        ]
      : composedText

    const userMessage: ChatMessage = {
      id: createId('msg'),
      role: 'user',
      content: content || '（已上传附件）',
      attachments: pendingAttachments,
      createdAt: Date.now(),
    }
    const assistantId = createId('msg')
    const assistantMessage: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      pending: true,
      toolCalls: [],
      createdAt: Date.now(),
    }

    const history = messages
      .filter((m) => m.content && m.role)
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }))

    setMessages((prev) => [...prev, userMessage, assistantMessage])
    setInput('')
    setAttachments([])
    setBusy(true)

    const controller = new AbortController()
    abortRef.current = controller

    try {
      await runAgent({
        config: effectiveConfig,
        system,
        history,
        userContent,
        enableTools: true,
        hooks: {
          onDelta: (delta) => patchMessage(assistantId, (m) => ({ content: m.content + delta })),
          onToolCall: (record) => updateTool(assistantId, record),
          onToolDone: (record) => {
            updateTool(assistantId, record)
            if (record.status === 'done' && record.detail?.kind !== 'delete') {
              const payload = record.detail?.payload as { id?: string } | undefined
              if (payload?.id && payload.id !== 'draft') setHighlight(payload.id)
            }
          },
          confirm: (preview, toolName) =>
            new Promise<boolean>((resolve) => {
              setPending({ preview, toolName, resolve })
            }),
          signal: controller.signal,
        },
      })
      patchMessage(assistantId, { pending: false })
    } catch (error) {
      const aiError = error as AIError
      patchMessage(assistantId, {
        pending: false,
        error: aiError?.message ?? '请求失败，请重试',
        stopped: aiError?.kind === 'abort',
      })
    } finally {
      setBusy(false)
      abortRef.current = null
    }
  }

  const stop = () => {
    abortRef.current?.abort()
  }

  const answerConfirm = (approved: boolean) => {
    pending?.resolve(approved)
    setPending(null)
  }

  const remember = (text: string) => {
    const next = addMemory(text)
    setMemory(next)
  }

  return (
    <div className="ai-page">
      <div className="ai-tabs">
        <button className={`ai-tab${tab === 'chat' ? ' is-active' : ''}`} onClick={() => setTab('chat')}>
          对话
        </button>
        <button className={`ai-tab${tab === 'import' ? ' is-active' : ''}`} onClick={() => setTab('import')}>
          截图导入
        </button>
        <button
          className={`ai-tab${tab === 'settings' ? ' is-active' : ''}`}
          onClick={() => setTab('settings')}
        >
          API 设置
        </button>
        <span className="ai-tabs__spacer" />
        <button className="btn btn--sm btn--ghost" onClick={() => setMemoryOpen(true)}>
          记忆 {memory.length}
        </button>
      </div>

      {tab === 'chat' ? (
        <section className="ai-chat glass">
          <div className="ai-chat__scroll" ref={scrollRef}>
            {!messages.length ? (
              <div className="ai-welcome">
                <span className="ai-welcome__icon">
                  <IconSparkles size={24} />
                </span>
                <h2>课表会说话</h2>
                <div className="ai-chips">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} className="ai-chip" onClick={() => void send(s)}>
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {messages.map((message) => (
              <div key={message.id} className={`bubble-row bubble-row--${message.role}`}>
                <div className={`bubble bubble--${message.role}`}>
                  {message.toolCalls?.length ? (
                    <div className="tool-chips">
                      {message.toolCalls.map((call) => (
                        <span key={call.id} className={`tool-chip tool-chip--${call.status}`}>
                          {toolLabel(call.name)}
                          <em>
                            {call.status === 'done'
                              ? '已完成'
                              : call.status === 'rejected'
                                ? '已取消'
                                : call.status === 'failed'
                                  ? '失败'
                                  : '执行中'}
                          </em>
                        </span>
                      ))}
                    </div>
                  ) : null}

                  {message.attachments?.length ? (
                    <div className="bubble__atts">
                      {message.attachments.map((att) =>
                        att.kind === 'image' && att.dataUrl ? (
                          <img key={att.id} src={att.dataUrl} alt={att.name} />
                        ) : (
                          <span key={att.id} className="att-chip att-chip--static">
                            <IconUpload size={12} /> {att.name}
                          </span>
                        )
                      )}
                    </div>
                  ) : null}

                  {message.content ? (
                    <p className={`bubble__text${message.pending ? ' is-streaming' : ''}`}>
                      {message.content}
                    </p>
                  ) : null}
                  {message.pending && !message.content ? (
                    <span className="typing">
                      <i />
                      <i />
                      <i />
                    </span>
                  ) : null}
                  {message.error ? <p className="bubble__error">{message.error}</p> : null}
                  {message.stopped ? <p className="tiny">（已停止）</p> : null}
                </div>
              </div>
            ))}
          </div>

          {!configured ? (
            <div className="ai-gate">
              <p>还没配置模型 API，助手无法回答</p>
              <button className="btn btn--sm btn--primary" onClick={() => setTab('settings')}>
                去配置
              </button>
            </div>
          ) : null}

          <div
            className={`ai-compose${dragging ? ' is-dragging' : ''}`}
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              void addFiles(e.dataTransfer.files)
            }}
          >
            <div className="ai-compose__main">
              {attachments.length ? (
                <div className="att-row">
                  {attachments.map((att) => (
                    <span key={att.id} className="att-chip">
                      {att.kind === 'image' && att.dataUrl ? (
                        <img src={att.dataUrl} alt={att.name} />
                      ) : (
                        <IconUpload size={12} />
                      )}
                      <span className="att-chip__name">{att.name}</span>
                      <button onClick={() => removeAttachment(att.id)} aria-label="移除附件">
                        <IconClose size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}

              <div className="row ai-compose__row">
                <textarea
                  ref={composerRef}
                  className="input ai-textarea"
                  rows={1}
                  placeholder=""
                  value={input}
                  disabled={!configured || busy}
                  onChange={(e) => {
                    setInput(e.target.value)
                    autoGrow()
                  }}
                  onPaste={(e) => {
                    const files = Array.from(e.clipboardData.files)
                    if (files.length) {
                      e.preventDefault()
                      void addFiles(files)
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      void send()
                    }
                  }}
                />

                <button
                  className="icon-btn"
                  title="添加图片"
                  disabled={!configured || busy}
                  onClick={() => imageInputRef.current?.click()}
                >
                  <IconCamera size={18} />
                </button>
                <button
                  className="icon-btn"
                  title="添加文件（txt / md / csv / json）"
                  disabled={!configured || busy}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <IconUpload size={18} />
                </button>

                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  hidden
                  onChange={(e) => {
                    void addFiles(e.target.files)
                    e.target.value = ''
                  }}
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.markdown,.csv,.json,.log,.yaml,.yml,text/plain"
                  multiple
                  hidden
                  onChange={(e) => {
                    void addFiles(e.target.files)
                    e.target.value = ''
                  }}
                />

                {busy ? (
                  <button className="btn btn--ghost" onClick={stop}>
                    <IconStop size={14} /> 停止
                  </button>
                ) : (
                  <button className="btn btn--primary" onClick={() => void send()} disabled={!configured}>
                    <IconSend size={15} /> 发送
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {tab === 'import' ? (
        <ImageImport config={config} onOpenSettings={() => setTab('settings')} />
      ) : null}

      {tab === 'settings' ? <ApiSettings config={config} onChange={setConfig} /> : null}

      <ConfirmChangeCard
        preview={pending?.preview ?? null}
        toolName={pending?.toolName ?? ''}
        onApprove={() => answerConfirm(true)}
        onReject={() => answerConfirm(false)}
      />

      <Modal
        open={memoryOpen}
        title="助手记忆"
        subtitle="最多保存 8 条，只在你的浏览器里"
        onClose={() => setMemoryOpen(false)}
        width={460}
        footer={
          <button className="btn btn--ghost" onClick={() => setMemoryOpen(false)}>
            关闭
          </button>
        }
      >
        <div className="stack">
          <div className="row">
            <input
              className="input"
              placeholder="例如：不要把课排在早上第一节"
              value={memoryDraft}
              onChange={(e) => setMemoryDraft(e.target.value)}
            />
            <button
              className="btn btn--primary"
              onClick={() => {
                if (!memoryDraft.trim()) return
                remember(memoryDraft)
                setMemoryDraft('')
                toast('已记住这条偏好', 'success')
              }}
            >
              <IconPlus size={14} />
            </button>
          </div>

          {memory.length ? (
            <ul className="memory-list">
              {memory.map((item) => (
                <li key={item.id}>
                  <span>{item.text}</span>
                  <button
                    className="icon-btn"
                    onClick={() => setMemory(removeMemory(item.id))}
                    aria-label="删除记忆"
                  >
                    <IconTrash size={15} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="tiny">还没有记忆。你可以让它记住作息偏好，后续建议会遵守。</p>
          )}
        </div>
      </Modal>
    </div>
  )
}
