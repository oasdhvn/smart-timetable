import { useRef, useState } from 'react'
import type { AIConfig, ParsedCourseRow } from '../../lib/types'
import { DAY_LABELS, WEEK_TYPE_LABELS } from '../../lib/types'
import { extractJsonArray, normalizeRows } from '../../lib/ai/parse'
import { fileToCompressedDataUrl, validateImage, visionParse } from '../../lib/ai/vision'
import { sectionRangeLabel } from '../../lib/weeks'
import { useAppStore } from '../../store/useAppStore'
import { useUI } from '../../store/useUI'
import { toast } from '../../store/useToast'
import { IconCamera, IconCheck, IconClose, IconRefresh, IconUpload } from '../icons'

interface ImageImportProps {
  config: AIConfig
  onOpenSettings: () => void
}

type Phase = 'idle' | 'parsing' | 'review'

export function ImageImport({ config, onOpenSettings }: ImageImportProps) {
  const semester = useAppStore((s) => s.activeSemester())
  const courses = useAppStore((s) => s.coursesOfActive())
  const addCourses = useAppStore((s) => s.addCourses)
  const bumpImport = useUI((s) => s.bumpImport)
  const bumpHighlight = useUI((s) => s.setHighlight)

  const inputRef = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>([])
  const [thumbs, setThumbs] = useState<string[]>([])
  const [phase, setPhase] = useState<Phase>('idle')
  const [rows, setRows] = useState<ParsedCourseRow[]>([])
  const [error, setError] = useState('')
  const [raw, setRaw] = useState('')
  const [showRaw, setShowRaw] = useState(false)

  const visionReady = Boolean(config.apiKey.trim())

  const addFiles = async (list: FileList | null) => {
    if (!list?.length) return
    const next: File[] = []
    for (const file of Array.from(list)) {
      const problem = validateImage(file)
      if (problem) {
        toast(`${file.name}：${problem}`, 'error')
        continue
      }
      next.push(file)
    }
    const merged = [...files, ...next].slice(0, 3)
    setFiles(merged)
    setError('')
    try {
      const urls = await Promise.all(merged.map((f) => fileToCompressedDataUrl(f)))
      setThumbs(urls)
    } catch {
      toast('图片读取失败，请换个格式试试', 'error')
    }
  }

  const removeAt = (index: number) => {
    const next = files.filter((_, i) => i !== index)
    setFiles(next)
    setThumbs(thumbs.filter((_, i) => i !== index))
    if (!next.length) {
      setPhase('idle')
      setRows([])
    }
  }

  const start = async () => {
    if (!visionReady) {
      setError('请先在「API 设置」中填写 DeepSeek API Key，截图识别由 deepseek-flash 完成。')
      return
    }
    if (!files.length) return
    setPhase('parsing')
    setError('')
    setRaw('')
    try {
      const text = await visionParse(config, thumbs)
      setRaw(text)
      const parsed = extractJsonArray(text)
      const normalized = normalizeRows(parsed, { semester, existing: courses })
      if (!normalized.length) {
        setError('未识别到有效课程，请确认截图为课表区域且包含课程名。')
        setPhase('idle')
        return
      }
      setRows(normalized)
      setPhase('review')
      toast(`识别到 ${normalized.length} 门课程，请确认后导入`, 'success')
    } catch (err) {
      setError((err as Error).message || '识别失败，请重试')
      setPhase('idle')
    }
  }

  const updateRow = (key: string, patch: Partial<ParsedCourseRow>) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  }

  const toggleRow = (key: string) => {
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, selected: !r.selected } : r)))
  }

  const allSelected = rows.length > 0 && rows.every((r) => r.selected)
  const selectedCount = rows.filter((r) => r.selected).length

  const doImport = () => {
    const chosen = rows.filter((r) => r.selected)
    if (!chosen.length) {
      toast('请至少勾选一门课程', 'error')
      return
    }
    const created = addCourses(
      chosen.map((r) => ({
        semesterId: semester.id,
        name: r.name,
        teacher: r.teacher,
        location: r.location,
        dayOfWeek: r.dayOfWeek,
        startSection: r.startSection,
        endSection: r.endSection,
        weekStart: r.weekStart,
        weekEnd: r.weekEnd,
        weekType: r.weekType,
        weeksExclude: [],
        color: r.color,
        note: r.note,
      }))
    )
    toast(`已导入 ${created} 门课程`, 'success')
    setRows([])
    setFiles([])
    setThumbs([])
    setPhase('idle')
    bumpImport()
    bumpHighlight(null)
  }

  return (
    <div className="ai-import">
      {!visionReady ? (
        <section className="glass card import-hint">
          <IconCamera size={22} />
          <div>
            <strong>还没有填写 DeepSeek API Key</strong>
            <p className="tiny">截图识别由 deepseek-flash 完成，填好 Key 即可使用。</p>
          </div>
          <button className="btn btn--sm btn--primary" onClick={onOpenSettings}>
            去配置
          </button>
        </section>
      ) : null}

      <section className="glass card">
        <div
          className="dropzone"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            void addFiles(e.dataTransfer.files)
          }}
          onClick={() => inputRef.current?.click()}
        >
          <IconUpload size={24} />
          <strong>点击选择或拖拽课表截图</strong>
          <span className="tiny">支持 PNG / JPG / WebP，单张 ≤ 5MB，最多 3 张</span>
          <input
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            multiple
            hidden
            onChange={(e) => void addFiles(e.target.files)}
          />
        </div>

        {thumbs.length ? (
          <div className="thumbs">
            {thumbs.map((src, index) => (
              <div key={index} className="thumb">
                <img src={src} alt={`课表截图 ${index + 1}`} />
                <button className="thumb__close" onClick={() => removeAt(index)} aria-label="移除">
                  <IconClose size={13} />
                </button>
              </div>
            ))}
          </div>
        ) : null}

        <div className="row" style={{ marginTop: 14 }}>
          <button
            className="btn btn--primary"
            onClick={start}
            disabled={!files.length || phase === 'parsing' || !visionReady}
          >
            {phase === 'parsing' ? '识别中…' : '开始识别'}
          </button>
          {phase === 'parsing' ? (
            <span className="tiny">正在压缩图片并请求模型，通常 5–15 秒</span>
          ) : null}
        </div>

        {phase === 'parsing' ? (
          <div className="parse-steps">
            <span className="is-done">上传</span>
            <span className="is-active">识别</span>
            <span>结构化</span>
            <span>校验</span>
          </div>
        ) : null}

        {error ? (
          <div className="import-error">
            <p>{error}</p>
            {raw ? (
              <>
                <button className="btn btn--sm btn--ghost" onClick={() => setShowRaw((v) => !v)}>
                  {showRaw ? '收起原始返回' : '查看原始返回'}
                </button>
                {showRaw ? <pre className="raw-box">{raw.slice(0, 1200)}</pre> : null}
              </>
            ) : null}
          </div>
        ) : null}
      </section>

      {phase === 'review' && rows.length ? (
        <section className="glass card">
          <div className="card-title">
            <span>识别结果（{rows.length}）</span>
            <small>可编辑后勾选导入</small>
          </div>

          <div className="parse-table">
            <div className="parse-table__head">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={() =>
                  setRows((prev) => prev.map((r) => ({ ...r, selected: !allSelected })))
                }
                aria-label="全选"
              />
              <span>课程</span>
              <span>星期</span>
              <span>节次</span>
              <span>周次</span>
              <span>状态</span>
            </div>
            {rows.map((row) => (
              <div key={row.key} className={`parse-row parse-row--${row.status}`}>
                <input
                  type="checkbox"
                  checked={row.selected}
                  onChange={() => toggleRow(row.key)}
                  aria-label={`选择 ${row.name}`}
                />
                <input
                  className="parse-input"
                  value={row.name}
                  onChange={(e) => updateRow(row.key, { name: e.target.value })}
                />
                <select
                  className="parse-input"
                  value={row.dayOfWeek}
                  onChange={(e) => updateRow(row.key, { dayOfWeek: Number(e.target.value) })}
                >
                  {DAY_LABELS.map((label, index) => (
                    <option key={label} value={index + 1}>
                      {label}
                    </option>
                  ))}
                </select>
                <span className="tiny">{sectionRangeLabel(row.startSection, row.endSection)}</span>
                <span className="tiny">
                  {row.weekStart}-{row.weekEnd} {WEEK_TYPE_LABELS[row.weekType]}
                </span>
                <span
                  className={`badge ${
                    row.status === 'new'
                      ? 'badge--success'
                      : row.status === 'conflict'
                        ? 'badge--warning'
                        : 'badge--muted'
                  }`}
                  title={row.message}
                >
                  {row.status === 'new' ? '新增' : row.status === 'conflict' ? '冲突' : '重复'}
                </span>
              </div>
            ))}
          </div>

          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn btn--primary" onClick={doImport}>
              <IconCheck size={15} /> 导入 {selectedCount} 门课程
            </button>
            <button className="btn btn--ghost" onClick={start}>
              <IconRefresh size={15} /> 重新解析
            </button>
          </div>
        </section>
      ) : null}
    </div>
  )
}
