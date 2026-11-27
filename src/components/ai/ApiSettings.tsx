import { useState } from 'react'
import type { AIConfig } from '../../lib/types'
import {
  DEEPSEEK_BASE_URL,
  DEEPSEEK_MODELS,
  DEEPSEEK_VISION_MODEL,
  clearAIConfig,
  isConfigured,
  sanitizeApiKey,
  saveAIConfig,
} from '../../lib/ai/config'
import { testConnection, getLastExchange } from '../../lib/ai/client'
import { toast } from '../../store/useToast'
import { IconCheck, IconEye } from '../icons'

interface ApiSettingsProps {
  config: AIConfig
  onChange: (config: AIConfig) => void
}

export function ApiSettings({ config, onChange }: ApiSettingsProps) {
  const [draft, setDraft] = useState<AIConfig>(config)
  const [showKey, setShowKey] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState<{
    ok: boolean
    message: string
    status?: number
    detail?: string
  } | null>(null)
  const [showDebug, setShowDebug] = useState(false)

  const patch = (key: keyof AIConfig, value: string | number) => {
    setDraft((prev) => ({ ...prev, [key]: value }))
    setTestResult(null)
  }

  const cleanKey = sanitizeApiKey(draft.apiKey)
  const keyDirty = cleanKey !== draft.apiKey
  const dirty =
    cleanKey !== sanitizeApiKey(config.apiKey) ||
    draft.chatModel !== config.chatModel ||
    draft.temperature !== config.temperature

  const save = () => {
    const cleaned: AIConfig = { ...draft, apiKey: cleanKey }
    saveAIConfig(cleaned)
    setDraft(cleaned)
    onChange(cleaned)
    toast(keyDirty ? '配置已保存（已自动清理 Key 中的空白字符）' : '配置已保存到本机', 'success')
  }

  const runTest = async () => {
    if (!isConfigured(draft)) {
      toast('请先填写 DeepSeek API Key', 'error')
      return
    }
    const cleaned: AIConfig = { ...draft, apiKey: cleanKey }
    setTesting(true)
    const result = await testConnection(cleaned)
    setTesting(false)
    setTestResult(result)
    if (result.ok) {
      saveAIConfig(cleaned)
      setDraft(cleaned)
      onChange(cleaned)
      toast('连通成功，配置已自动保存', 'success')
    }
  }

  const reset = () => {
    clearAIConfig()
    const empty: AIConfig = { ...draft, apiKey: '' }
    setDraft(empty)
    onChange(empty)
    setTestResult(null)
    toast('已清除本机保存的 Key')
  }

  return (
    <div className="ai-settings">
      <section className="glass card">
        <div className="card-title">
          <span>DeepSeek 接口</span>
          <small>仅接入 DeepSeek 官方 API</small>
        </div>

        <div className="locked-row">
          <span className="tiny">接口地址</span>
          <code>{DEEPSEEK_BASE_URL}</code>
          <span className="badge badge--muted">已固定</span>
        </div>

        <div className="stack" style={{ marginTop: 14 }}>
          <div className="field">
            <label htmlFor="ai-key">API Key</label>
            <div className="row">
              <input
                id="ai-key"
                className="input"
                type={showKey ? 'text' : 'password'}
                value={draft.apiKey}
                placeholder="sk-..."
                autoComplete="new-password"
                name="deepseek-api-key"
                spellCheck={false}
                onChange={(e) => patch('apiKey', e.target.value)}
                onBlur={() => {
                  if (keyDirty) patch('apiKey', cleanKey)
                }}
              />
              <button className="icon-btn" onClick={() => setShowKey((v) => !v)} title="显示/隐藏">
                <IconEye size={18} />
              </button>
            </div>
            {cleanKey ? (
              <span className="tiny">
                实际使用：{cleanKey.slice(0, 4)}…{cleanKey.slice(-4)} · 共 {cleanKey.length} 位
                {keyDirty ? '（已自动去掉空白等字符，失焦后回写）' : ''}
              </span>
            ) : null}
          </div>

          <div className="field">
            <label htmlFor="ai-model">对话模型</label>
            <select
              id="ai-model"
              className="select"
              value={draft.chatModel}
              onChange={(e) => patch('chatModel', e.target.value)}
            >
              {DEEPSEEK_MODELS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="locked-row">
            <span className="tiny">识图模型</span>
            <code>{DEEPSEEK_VISION_MODEL}</code>
            <span className="badge badge--muted">固定</span>
          </div>

          <div className="field">
            <label htmlFor="ai-temp">温度：{draft.temperature.toFixed(1)}</label>
            <input
              id="ai-temp"
              type="range"
              min={0}
              max={1}
              step={0.1}
              value={draft.temperature}
              onChange={(e) => patch('temperature', Number(e.target.value))}
            />
          </div>
        </div>

        <div className="row" style={{ marginTop: 16, flexWrap: 'wrap' }}>
          <button className="btn btn--primary" onClick={save}>
            保存配置
          </button>
          <button className="btn btn--ghost" onClick={runTest} disabled={testing}>
            {testing ? '测试中…' : '测试连通'}
          </button>
          <button className="btn btn--ghost" onClick={reset}>
            清除配置
          </button>
          <span
            className={`badge ${dirty ? 'badge--warning' : cleanKey ? 'badge--success' : 'badge--muted'}`}
          >
            {dirty ? '有未保存的修改' : cleanKey ? '已保存' : '未配置'}
          </span>
        </div>

        {testResult ? (
          <div className="test-result" style={{ marginTop: 12 }}>
            <p
              className="tiny"
              style={{ color: testResult.ok ? '#16a34a' : '#dc2626', fontWeight: 500 }}
            >
              {testResult.ok ? <IconCheck size={13} /> : null} {testResult.message}
            </p>
            {testResult.detail ? <p className="tiny">{testResult.detail}</p> : null}
            {!testResult.ok && testResult.status === 401 ? (
              <p className="tiny" style={{ color: '#b45309', lineHeight: 1.8 }}>
                常见原因：① 粘贴时带了换行或空格（已自动清理，若仍失败请重新复制一遍）；
                ② 把「Bearer 」前缀一起粘了进来；③ 浏览器自动填充覆盖了输入框；
                ④ 用的是其他平台的 Key。可先点右侧眼睛图标核对前后四位。
              </p>
            ) : null}
            <button
              className="btn btn--sm btn--ghost"
              style={{ marginTop: 8 }}
              onClick={() => setShowDebug((v) => !v)}
            >
              {showDebug ? '收起实际请求' : '查看实际请求'}
            </button>
            {showDebug ? (
              <pre className="raw-box">
                {(() => {
                  const ex = getLastExchange()
                  if (!ex) return '还没有发出过请求'
                  return [
                    `请求地址：${ex.url}`,
                    `模型：${ex.model}`,
                    `发送的 Key：${ex.keyMask}`,
                    `HTTP 状态：${ex.status}`,
                    `请求体：${ex.request.slice(0, 700)}`,
                    `响应：${ex.response}`,
                  ].join('\n\n')
                })()}
              </pre>
            ) : null}
          </div>
        ) : null}
      </section>

    </div>
  )
}
