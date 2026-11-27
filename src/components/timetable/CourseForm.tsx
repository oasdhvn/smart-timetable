import { useEffect, useState } from 'react'
import type { Course, CourseDraft, WeekType } from '../../lib/types'
import { COURSE_COLORS, DAY_LABELS, WEEK_TYPE_LABELS } from '../../lib/types'
import { findConflicts, courseTimeLabel, sectionRangeLabel } from '../../lib/weeks'
import { useAppStore } from '../../store/useAppStore'
import { toast } from '../../store/useToast'
import { Modal } from '../layout/Modal'

interface CourseFormProps {
  open: boolean
  initial?: Course | null
  preset?: Partial<CourseDraft>
  onClose: () => void
  onSaved?: (course: Course) => void
}

const EMPTY: CourseDraft = {
  name: '',
  teacher: '',
  location: '',
  dayOfWeek: 1,
  startSection: 1,
  endSection: 2,
  weekStart: 1,
  weekEnd: 16,
  weekType: 'all',
  color: COURSE_COLORS[0],
  note: '',
}

export function CourseForm({ open, initial, preset, onClose, onSaved }: CourseFormProps) {
  const semester = useAppStore((s) => s.activeSemester())
  const courses = useAppStore((s) => s.coursesOfActive())
  const addCourse = useAppStore((s) => s.addCourse)
  const updateCourse = useAppStore((s) => s.updateCourse)
  const nextColor = useAppStore((s) => s.nextColor)

  const [draft, setDraft] = useState<CourseDraft>(EMPTY)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [conflicts, setConflicts] = useState<Course[]>([])

  useEffect(() => {
    if (!open) return
    setErrors({})
    setConflicts([])
    if (initial) {
      setDraft({
        name: initial.name,
        teacher: initial.teacher,
        location: initial.location,
        dayOfWeek: initial.dayOfWeek,
        startSection: initial.startSection,
        endSection: initial.endSection,
        weekStart: initial.weekStart,
        weekEnd: initial.weekEnd,
        weekType: initial.weekType,
        color: initial.color,
        note: initial.note,
      })
    } else {
      setDraft({ ...EMPTY, ...preset, color: preset?.color ?? nextColor() })
    }
  }, [open, initial, preset])

  const patch = (key: keyof CourseDraft, value: CourseDraft[keyof CourseDraft]) => {
    setDraft((prev) => ({ ...prev, [key]: value }))
    setErrors((prev) => ({ ...prev, [key]: '' }))
    setConflicts([])
  }

  const validate = (): boolean => {
    const next: Record<string, string> = {}
    if (!draft.name.trim()) next.name = '请填写课程名称'
    if (draft.name.trim().length > 30) next.name = '课程名称不超过 30 个字'
    if (draft.startSection > draft.endSection) next.section = '结束节次不能早于开始节次'
    if (draft.weekStart > draft.weekEnd) next.week = '结束周不能早于开始周'
    if (draft.weekEnd > semester.totalWeeks)
      next.week = `结束周不能超过本学期总周数 ${semester.totalWeeks}`
    setErrors(next)
    return Object.keys(next).length === 0
  }

  const buildCandidate = (): Course => ({
    id: initial?.id ?? 'tmp_candidate',
    semesterId: semester.id,
    teacher: draft.teacher.trim(),
    location: draft.location.trim(),
    name: draft.name.trim(),
    dayOfWeek: draft.dayOfWeek,
    startSection: draft.startSection,
    endSection: draft.endSection,
    weekStart: draft.weekStart,
    weekEnd: draft.weekEnd,
    weekType: draft.weekType,
    weeksExclude: initial?.weeksExclude ?? [],
    color: draft.color,
    note: draft.note.trim(),
    createdAt: initial?.createdAt ?? Date.now(),
  })

  const submit = (force = false) => {
    if (!validate()) return
    const candidate = buildCandidate()
    const pool = courses.filter((c) => c.id !== initial?.id)
    const found = findConflicts(candidate, pool)
    if (found.length && !force) {
      setConflicts(found)
      return
    }
    if (initial) {
      updateCourse(initial.id, candidate)
      toast('课程已更新', 'success')
      onSaved?.(candidate)
    } else {
      const { id: _ignoredId, createdAt: _ignoredAt, ...rest } = candidate
      const created = addCourse(rest)
      toast('课程已添加', 'success')
      onSaved?.(created)
    }
    onClose()
  }

  const sections = Array.from({ length: semester.sectionsPerDay }, (_, i) => i + 1)

  return (
    <Modal
      open={open}
      title={initial ? '编辑课程' : '添加课程'}
      subtitle="单双周与周次区间会影响课程实际出现的时间"
      onClose={onClose}
      width={560}
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose}>
            取消
          </button>
          <button className="btn btn--primary" onClick={() => submit(false)}>
            {initial ? '保存修改' : '添加课程'}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <div className="field" style={{ gridColumn: '1 / -1' }}>
          <label htmlFor="course-name">课程名称</label>
          <input
            id="course-name"
            className={`input${errors.name ? ' input--error' : ''}`}
            value={draft.name}
            maxLength={30}
            placeholder="例如：高等数学"
            onChange={(e) => patch('name', e.target.value)}
          />
          {errors.name ? <span className="field-error">{errors.name}</span> : null}
        </div>

        <div className="field">
          <label htmlFor="course-teacher">任课教师</label>
          <input
            id="course-teacher"
            className="input"
            value={draft.teacher}
            placeholder="选填"
            onChange={(e) => patch('teacher', e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="course-location">上课地点</label>
          <input
            id="course-location"
            className="input"
            value={draft.location}
            placeholder="例如：A302"
            onChange={(e) => patch('location', e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="course-day">星期</label>
          <select
            id="course-day"
            className="select"
            value={draft.dayOfWeek}
            onChange={(e) => patch('dayOfWeek', Number(e.target.value))}
          >
            {DAY_LABELS.map((label, index) => (
              <option key={label} value={index + 1}>
                {label}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label>节次</label>
          <div className="row">
            <select
              className={`select${errors.section ? ' select--error' : ''}`}
              value={draft.startSection}
              onChange={(e) => patch('startSection', Number(e.target.value))}
              aria-label="开始节次"
            >
              {sections.map((n) => (
                <option key={n} value={n}>
                  第 {n} 节
                </option>
              ))}
            </select>
            <span className="tiny">至</span>
            <select
              className={`select${errors.section ? ' select--error' : ''}`}
              value={draft.endSection}
              onChange={(e) => patch('endSection', Number(e.target.value))}
              aria-label="结束节次"
            >
              {sections.map((n) => (
                <option key={n} value={n}>
                  第 {n} 节
                </option>
              ))}
            </select>
          </div>
          {errors.section ? <span className="field-error">{errors.section}</span> : null}
        </div>

        <div className="field">
          <label>周次区间</label>
          <div className="row">
            <input
              className={`input${errors.week ? ' input--error' : ''}`}
              type="number"
              min={1}
              max={semester.totalWeeks}
              value={draft.weekStart}
              onChange={(e) => patch('weekStart', Number(e.target.value))}
              aria-label="起始周"
            />
            <span className="tiny">至</span>
            <input
              className={`input${errors.week ? ' input--error' : ''}`}
              type="number"
              min={1}
              max={semester.totalWeeks}
              value={draft.weekEnd}
              onChange={(e) => patch('weekEnd', Number(e.target.value))}
              aria-label="结束周"
            />
          </div>
          {errors.week ? <span className="field-error">{errors.week}</span> : null}
        </div>

        <div className="field">
          <label>周次类型</label>
          <div className="segmented">
            {(Object.keys(WEEK_TYPE_LABELS) as WeekType[]).map((type) => (
              <button
                key={type}
                type="button"
                className={`segmented__item${draft.weekType === type ? ' is-active' : ''}`}
                onClick={() => patch('weekType', type)}
              >
                {WEEK_TYPE_LABELS[type]}
              </button>
            ))}
          </div>
        </div>

        <div className="field" style={{ gridColumn: '1 / -1' }}>
          <label>课程颜色</label>
          <div className="swatches">
            {COURSE_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                className={`swatch${draft.color === color ? ' is-active' : ''}`}
                style={{ background: color }}
                aria-label={`选择颜色 ${color}`}
                onClick={() => patch('color', color)}
              />
            ))}
          </div>
        </div>

        <div className="field" style={{ gridColumn: '1 / -1' }}>
          <label htmlFor="course-note">备注</label>
          <textarea
            id="course-note"
            className="textarea"
            value={draft.note}
            placeholder="选填，例如：带计算器、第三周交作业"
            onChange={(e) => patch('note', e.target.value)}
          />
        </div>
      </div>

      {conflicts.length ? (
        <div className="conflict-box">
          <strong>时间冲突</strong>
          <p className="tiny">
            与以下课程在同一时间且周次重叠：
            {conflicts.map((c) => `${c.name}（${courseTimeLabel(c)}）`).join('、')}
          </p>
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn btn--sm btn--danger" onClick={() => setConflicts([])}>
              返回修改
            </button>
            <button className="btn btn--sm btn--ghost" onClick={() => submit(true)}>
              仍然保存
            </button>
          </div>
        </div>
      ) : null}

      <p className="tiny" style={{ marginTop: 12 }}>
        预览：{DAY_LABELS[draft.dayOfWeek - 1]} {sectionRangeLabel(draft.startSection, draft.endSection)}
        ，{WEEK_TYPE_LABELS[draft.weekType]}
      </p>
    </Modal>
  )
}
