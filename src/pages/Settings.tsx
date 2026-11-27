import { useMemo, useRef, useState } from 'react'
import type { Course, Semester } from '../lib/types'
import { COURSE_COLORS, DAY_LABELS } from '../lib/types'
import { DEFAULT_SECTION_TIMES, currentWeek, parseDate, sectionRangeLabel } from '../lib/weeks'
import { downloadTemplate, exportCSV, exportExcel, parseExcelFile } from '../lib/excel'
import { addMemory, loadMemory, removeMemory } from '../lib/ai/memory'
import { loadPrefs, savePrefs, type FontChoice, type FontScale } from '../lib/prefs'
import type { MemoryItem } from '../lib/types'
import { downloadText, readJSON } from '../lib/storage'
import { useAppStore } from '../store/useAppStore'
import { toast } from '../store/useToast'
import { Modal } from '../components/layout/Modal'
import { IconDownload, IconPlus, IconTrash, IconUpload } from '../components/icons'
import './settings.css'

interface BackupPayload {
  version: number
  exportedAt: string
  semesters: Semester[]
  activeId: string
  courses: Course[]
}

export function SettingsPage() {
  const semesters = useAppStore((s) => s.semesters)
  const courses = useAppStore((s) => s.courses)
  const activeId = useAppStore((s) => s.activeId)
  const semester = useAppStore((s) => s.activeSemester())
  const addSemester = useAppStore((s) => s.addSemester)
  const updateSemester = useAppStore((s) => s.updateSemester)
  const removeSemester = useAppStore((s) => s.removeSemester)
  const setActive = useAppStore((s) => s.setActive)
  const setSectionTimes = useAppStore((s) => s.setSectionTimes)
  const addCourses = useAppStore((s) => s.addCourses)
  const clearCourses = useAppStore((s) => s.clearCourses)
  const replaceAll = useAppStore((s) => s.replaceAll)
  const coursesOfActive = useAppStore((s) => s.coursesOfActive())

  const [semesterModal, setSemesterModal] = useState<{ mode: 'create' | 'edit'; target?: Semester } | null>(null)
  const [form, setForm] = useState({ name: '', startDate: '', totalWeeks: 20 })
  const [times, setTimes] = useState(semester.sectionTimes)
  const [memories, setMemories] = useState<MemoryItem[]>(() => loadMemory())
  const [memoryDraft, setMemoryDraft] = useState('')
  const [prefs, setPrefs] = useState(() => loadPrefs())
  const [confirmClear, setConfirmClear] = useState(false)
  const [pendingDrafts, setPendingDrafts] = useState<Awaited<ReturnType<typeof parseExcelFile>> | null>(null)

  const excelRef = useRef<HTMLInputElement>(null)
  const jsonRef = useRef<HTMLInputElement>(null)

  const counts = useMemo(() => {
    const map = new Map<string, number>()
    for (const c of courses) map.set(c.semesterId, (map.get(c.semesterId) ?? 0) + 1)
    return map
  }, [courses])

  const openCreate = () => {
    setForm({ name: '2027 春', startDate: semester.startDate, totalWeeks: 20 })
    setSemesterModal({ mode: 'create' })
  }

  const openEdit = (target: Semester) => {
    setForm({ name: target.name, startDate: target.startDate, totalWeeks: target.totalWeeks })
    setSemesterModal({ mode: 'edit', target })
  }

  const saveSemester = () => {
    if (!form.name.trim()) {
      toast('请填写学期名称', 'error')
      return
    }
    if (!form.startDate) {
      toast('请选择开学第一周周一', 'error')
      return
    }
    if (semesterModal?.mode === 'create') {
      const created = addSemester(form.name.trim())
      updateSemester(created.id, {
        startDate: form.startDate,
        totalWeeks: Math.min(30, Math.max(1, form.totalWeeks)),
        sectionTimes: DEFAULT_SECTION_TIMES.map((s) => ({ ...s })),
        sectionsPerDay: 12,
      })
      toast('学期已创建', 'success')
    } else if (semesterModal?.target) {
      updateSemester(semesterModal.target.id, {
        name: form.name.trim(),
        startDate: form.startDate,
        totalWeeks: Math.min(30, Math.max(1, form.totalWeeks)),
      })
      toast('学期已更新', 'success')
    }
    setSemesterModal(null)
  }

  const saveTimes = () => {
    const invalid = times.find((t) => t.start >= t.end)
    if (invalid) {
      toast(`第 ${invalid.no} 节的结束时间必须晚于开始时间`, 'error')
      return
    }
    setSectionTimes(semester.id, times)
    toast('节次时间已保存', 'success')
  }

  const exportJSON = () => {
    const payload: BackupPayload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      semesters,
      activeId,
      courses,
    }
    downloadText(JSON.stringify(payload, null, 2), `课表备份-${semester.name}.json`, 'application/json')
  }

  const restoreJSON = async (file: File) => {
    try {
      const text = await file.text()
      const parsed = JSON.parse(text) as BackupPayload
      if (!Array.isArray(parsed.semesters) || !Array.isArray(parsed.courses)) {
        throw new Error('文件结构不正确')
      }
      replaceAll({
        semesters: parsed.semesters,
        activeId: parsed.activeId ?? parsed.semesters[0]?.id,
        courses: parsed.courses,
      })
      toast(`已恢复 ${parsed.courses.length} 门课程`, 'success')
    } catch (error) {
      toast(`恢复失败：${(error as Error).message}`, 'error')
    }
  }

  const handleExcel = async (file: File) => {
    try {
      const result = await parseExcelFile(file, semester, COURSE_COLORS)
      if (!result.drafts.length) {
        toast(result.errors[0] ?? '没有可导入的数据', 'error')
        return
      }
      setPendingDrafts(result)

    } catch (error) {
      toast((error as Error).message, 'error')
    }
  }

  return (
    <div className="settings-page">
      <section className="glass card settings-card settings-card--wide">
        <div className="card-title">
          <span>学期管理</span>
          <button className="btn btn--sm btn--ghost" onClick={openCreate}>
            <IconPlus size={14} /> 新建学期
          </button>
        </div>
        <ul className="semester-list">
          {semesters.map((s) => (
            <li key={s.id} className={s.id === activeId ? 'is-active' : ''}>
              <div className="semester-list__main">
                <strong>
                  {s.name}
                  {s.id === activeId ? <span className="badge">当前</span> : null}
                </strong>
                <span className="tiny">
                  {s.startDate} 开学 · 共 {s.totalWeeks} 周 · 第 {currentWeek(s)} 周 ·{' '}
                  {counts.get(s.id) ?? 0} 门课
                </span>
              </div>
              <div className="row">
                {s.id !== activeId ? (
                  <button className="btn btn--sm btn--ghost" onClick={() => setActive(s.id)}>
                    切换
                  </button>
                ) : null}
                <button className="btn btn--sm btn--ghost" onClick={() => openEdit(s)}>
                  编辑
                </button>
                <button
                  className="btn btn--sm btn--danger"
                  disabled={semesters.length <= 1}
                  onClick={() => {
                    if (window.confirm(`删除「${s.name}」会同时删除该学期全部课程，确认？`)) {
                      removeSemester(s.id)
                      toast('学期已删除', 'success')
                    }
                  }}
                >
                  删除
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="glass card settings-card settings-card--wide">
        <div className="card-title">
          <span>节次时间</span>
        </div>
        <div className="time-grid">
          {times.map((t, index) => (
            <div key={t.no} className="time-row">
              <span className="tiny">第 {t.no} 节</span>
              <input
                className="input"
                type="time"
                value={t.start}
                onChange={(e) =>
                  setTimes((prev) =>
                    prev.map((item, i) => (i === index ? { ...item, start: e.target.value } : item))
                  )
                }
              />
              <input
                className="input"
                type="time"
                value={t.end}
                onChange={(e) =>
                  setTimes((prev) =>
                    prev.map((item, i) => (i === index ? { ...item, end: e.target.value } : item))
                  )
                }
              />
            </div>
          ))}
        </div>
        <div className="row" style={{ marginTop: 12 }}>
          <button className="btn btn--sm btn--primary" onClick={saveTimes}>
            保存
          </button>
          <button
            className="btn btn--sm btn--ghost"
            onClick={() => setTimes(DEFAULT_SECTION_TIMES.map((s) => ({ ...s })))}
          >
            恢复默认
          </button>
        </div>
      </section>

      <section className="glass card">
        <div className="card-title">
          <span>数据管理</span>
        </div>
        <div className="data-actions">
          <button className="btn btn--ghost" onClick={exportJSON}>
            <IconDownload size={15} /> 备份 JSON
          </button>
          <button className="btn btn--ghost" onClick={() => jsonRef.current?.click()}>
            <IconUpload size={15} /> 恢复备份
          </button>
          <button className="btn btn--ghost" onClick={() => downloadTemplate(semester)}>
            <IconDownload size={15} /> Excel 模板
          </button>
          <button
            className="btn btn--ghost"
            onClick={() => excelRef.current?.click()}
          >
            <IconUpload size={15} /> 导入 Excel
          </button>
          <button className="btn btn--ghost" onClick={() => exportExcel(coursesOfActive, semester)}>
            <IconDownload size={15} /> 导出 Excel
          </button>
          <button
            className="btn btn--ghost"
            onClick={() =>
              downloadText(exportCSV(coursesOfActive), `${semester.name}-课程.csv`, 'text/csv')
            }
          >
            <IconDownload size={15} /> 导出 CSV
          </button>
        </div>

        <input
          ref={excelRef}
          type="file"
          accept=".xlsx,.xls"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void handleExcel(file)
            e.target.value = ''
          }}
        />
        <input
          ref={jsonRef}
          type="file"
          accept=".json"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void restoreJSON(file)
            e.target.value = ''
          }}
        />

        <div className="divider" />

        <div className="spread">
          <strong style={{ fontSize: 13 }}>清空当前学期课程</strong>
          <button className="btn btn--sm btn--danger" onClick={() => setConfirmClear(true)}>
            <IconTrash size={14} /> 清空
          </button>
        </div>
      </section>

      <section className="glass card">
        <div className="card-title">
          <span>助手记忆</span>
        </div>
        <div className="row">
          <input
            className="input"
            value={memoryDraft}
            onChange={(e) => setMemoryDraft(e.target.value)}
          />
          <button
            className="btn btn--sm btn--primary"
            onClick={() => {
              if (!memoryDraft.trim()) return
              setMemories(addMemory(memoryDraft))
              setMemoryDraft('')
              toast('已记住', 'success')
            }}
          >
            添加
          </button>
        </div>
        {memories.length ? (
          <ul className="memory-list" style={{ marginTop: 12 }}>
            {memories.map((item) => (
              <li key={item.id}>
                <span>{item.text}</span>
                <button
                  className="icon-btn"
                  onClick={() => setMemories(removeMemory(item.id))}
                  aria-label="删除记忆"
                >
                  <IconTrash size={15} />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="glass card">
        <div className="card-title">
          <span>外观</span>
        </div>

        <div className="stack">
          <div className="field">
            <label>字体</label>
            <div className="segmented">
              {(
                [
                  { value: 'noto', label: '思源黑体' },
                  { value: 'system', label: '系统字体' },
                ] as Array<{ value: FontChoice; label: string }>
              ).map((opt) => (
                <button
                  key={opt.value}
                  className={`segmented__item${prefs.font === opt.value ? ' is-active' : ''}`}
                  onClick={() => {
                    const next = { ...prefs, font: opt.value }
                    setPrefs(next)
                    savePrefs(next)
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>界面字号</label>
            <div className="segmented">
              {(
                [
                  { value: 's', label: '小 13' },
                  { value: 'm', label: '标准 14' },
                  { value: 'l', label: '大 15' },
                ] as Array<{ value: FontScale; label: string }>
              ).map((opt) => (
                <button
                  key={opt.value}
                  className={`segmented__item${prefs.scale === opt.value ? ' is-active' : ''}`}
                  onClick={() => {
                    const next = { ...prefs, scale: opt.value }
                    setPrefs(next)
                    savePrefs(next)
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="glass card">
        <div className="card-title">
          <span>关于</span>
        </div>
        <p className="tiny">智能课表 V1.0</p>
      </section>

      <Modal
        open={!!semesterModal}
        title={semesterModal?.mode === 'create' ? '新建学期' : '编辑学期'}
        onClose={() => setSemesterModal(null)}
        width={440}
        footer={
          <>
            <button className="btn btn--ghost" onClick={() => setSemesterModal(null)}>
              取消
            </button>
            <button className="btn btn--primary" onClick={saveSemester}>
              保存
            </button>
          </>
        }
      >
        <div className="stack">
          <div className="field">
            <label htmlFor="sem-name">学期名称</label>
            <input
              id="sem-name"
              className="input"
              value={form.name}
              placeholder="如 2027 春"
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="sem-date">开学第一周周一</label>
            <input
              id="sem-date"
              className="input"
              type="date"
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="sem-weeks">总周数</label>
            <input
              id="sem-weeks"
              className="input"
              type="number"
              min={1}
              max={30}
              value={form.totalWeeks}
              onChange={(e) => setForm({ ...form, totalWeeks: Number(e.target.value) })}
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={confirmClear}
        title="确认清空课程"
        subtitle={`将删除「${semester.name}」下的 ${coursesOfActive.length} 门课程，此操作不可撤销`}
        onClose={() => setConfirmClear(false)}
        width={420}
        footer={
          <>
            <button className="btn btn--ghost" onClick={() => setConfirmClear(false)}>
              取消
            </button>
            <button
              className="btn btn--danger"
              onClick={() => {
                clearCourses(semester.id)
                setConfirmClear(false)
                toast('已清空当前学期课程', 'success')
              }}
            >
              确认清空
            </button>
          </>
        }
      >
        <p className="tiny">建议先「备份 JSON」，清空后可用备份恢复。</p>
      </Modal>

      <Modal
        open={!!pendingDrafts}
        title="确认导入"
        subtitle={`来自 Excel，共 ${pendingDrafts?.drafts.length ?? 0} 门课程`}
        onClose={() => setPendingDrafts(null)}
        width={560}
        footer={
          <>
            <button className="btn btn--ghost" onClick={() => setPendingDrafts(null)}>
              取消
            </button>
            <button
              className="btn btn--primary"
              onClick={() => {
                if (!pendingDrafts) return
                const created = addCourses(
                  pendingDrafts.drafts.map((d) => ({ ...d, semesterId: semester.id, weeksExclude: [] }))
                )
                toast(`已导入 ${created} 门课程`, 'success')
                setPendingDrafts(null)

              }}
            >
              导入 {pendingDrafts?.drafts.length ?? 0} 门
            </button>
          </>
        }
      >
        <div className="import-preview">
          {(pendingDrafts?.drafts ?? []).slice(0, 12).map((d, index) => (
            <div key={index} className="import-preview__row">
              <strong>{d.name}</strong>
              <span className="tiny">
                {DAY_LABELS[d.dayOfWeek - 1]} {sectionRangeLabel(d.startSection, d.endSection)} ·{' '}
                {d.weekStart}-{d.weekEnd} 周
              </span>
              <span className="tiny">{d.location || '—'}</span>
            </div>
          ))}
          {(pendingDrafts?.drafts.length ?? 0) > 12 ? (
            <p className="tiny">还有 {(pendingDrafts?.drafts.length ?? 0) - 12} 门未展示</p>
          ) : null}
          {pendingDrafts?.errors.length ? (
            <div className="import-errors">
              {pendingDrafts.errors.map((e) => (
                <p key={e} className="tiny">
                  {e}
                </p>
              ))}
            </div>
          ) : null}
        </div>
      </Modal>
    </div>
  )
}
