import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Course, CourseDraft } from '../lib/types'
import { DAY_LABELS } from '../lib/types'
import {
  courseClockLabel,
  currentWeek,
  findConflicts,
  sectionRangeLabel,
  todayDayOfWeek,
} from '../lib/weeks'
import { coursesInWeek, todayBriefing } from '../lib/insight'
import { demoCourses } from '../lib/demo'
import { isFirstVisit, markVisited } from '../lib/anim'
import { useAppStore } from '../store/useAppStore'
import { useUI } from '../store/useUI'
import { toast } from '../store/useToast'
import { CourseForm } from '../components/timetable/CourseForm'
import { CourseDetail } from '../components/timetable/CourseDetail'
import { ShareModal } from '../components/timetable/ShareModal'
import { CourseList, DayView, WeekGrid } from '../components/timetable/WeekGrid'
import { Modal } from '../components/layout/Modal'
import {
  IconCamera,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconGrid,
  IconList,
  IconPlus,
  IconShare,
  IconUpload,
} from '../components/icons'
import './timetable.css'

type ViewMode = 'week' | 'day' | 'list'

/** 离开页面再回来时，保留上次查看的周次与视图，避免「重新打开」的割裂感 */
const viewMemory: { week: number; view: ViewMode } = { week: 0, view: 'week' }

export function TimetablePage() {
  const navigate = useNavigate()
  const semesters = useAppStore((s) => s.semesters)
  const activeId = useAppStore((s) => s.activeId)
  const setActive = useAppStore((s) => s.setActive)
  const semester = useAppStore((s) => s.activeSemester())
  const allCourses = useAppStore((s) => s.coursesOfActive())
  const addCourses = useAppStore((s) => s.addCourses)
  const updateCourse = useAppStore((s) => s.updateCourse)
  const highlightId = useUI((s) => s.highlightId)
  const setHighlight = useUI((s) => s.setHighlight)

  const [week, setWeek] = useState(() =>
    viewMemory.week
      ? Math.min(Math.max(1, viewMemory.week), semester.totalWeeks)
      : currentWeek(semester)
  )
  const [view, setView] = useState<ViewMode>(viewMemory.view)
  const [animateIn] = useState(() => isFirstVisit('timetable'))
  useEffect(() => {
    markVisited('timetable')
  }, [])

  useEffect(() => {
    viewMemory.week = week
    viewMemory.view = view
  }, [week, view])
  const [day, setDay] = useState(() => todayDayOfWeek())
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Course | null>(null)
  const [preset, setPreset] = useState<Partial<CourseDraft>>({})
  const [detail, setDetail] = useState<Course | null>(null)
  const [shareOpen, setShareOpen] = useState(false)
  const [pendingMove, setPendingMove] = useState<{ target: Course; conflicts: Course[] } | null>(null)

  const nowWeek = currentWeek(semester)
  const weekCourses = useMemo(() => coursesInWeek(allCourses, week), [allCourses, week])

  /** 每一周的实际上课节数，用于下拉里区分前几周/后几周 */
  const weekOptions = useMemo(
    () =>
      Array.from({ length: semester.totalWeeks }, (_, index) => {
        const target = index + 1
        const sections = coursesInWeek(allCourses, target).reduce(
          (sum, course) => sum + (course.endSection - course.startSection + 1),
          0
        )
        return { week: target, sections }
      }),
    [allCourses, semester.totalWeeks]
  )

  // 仅当「切换到另一个学期」时才重置到当前周；首次挂载沿用上次浏览的周次
  const lastSemesterRef = useRef(semester.id)
  useEffect(() => {
    if (lastSemesterRef.current === semester.id) return
    lastSemesterRef.current = semester.id
    setWeek(currentWeek(semester))
  }, [semester.id])

  useEffect(() => {
    if (window.innerWidth < 768) setView('day')
  }, [])

  // 快捷键：← → 切换周，T 回到本周，N 新建课程
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const tag = target?.tagName?.toLowerCase()
      if (
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        target?.isContentEditable ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) {
        return
      }
      if (formOpen || detail || shareOpen) return

      if (event.key === 'ArrowLeft') {
        setWeek((w) => Math.max(1, w - 1))
      } else if (event.key === 'ArrowRight') {
        setWeek((w) => Math.min(semester.totalWeeks, w + 1))
      } else if (event.key.toLowerCase() === 't') {
        setWeek(currentWeek(semester))
      } else if (event.key.toLowerCase() === 'n') {
        openCreate()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [semester, formOpen, detail, shareOpen])

  const openCreate = (targetDay?: number, section?: number) => {
    setEditing(null)
    setPreset({
      dayOfWeek: targetDay ?? todayDayOfWeek(),
      startSection: section ?? 1,
      endSection: section ?? 2,
      weekStart: 1,
      weekEnd: Math.min(16, semester.totalWeeks),
    })
    setFormOpen(true)
  }

  const openEdit = (course: Course) => {
    setEditing(course)
    setPreset({})
    setDetail(null)
    setFormOpen(true)
  }

  const commitMove = (target: Course) => {
    updateCourse(target.id, {
      dayOfWeek: target.dayOfWeek,
      startSection: target.startSection,
      endSection: target.endSection,
    })
    setHighlight(target.id)
    toast(
      `已移动到 ${DAY_LABELS[target.dayOfWeek - 1]} ${sectionRangeLabel(
        target.startSection,
        target.endSection
      )}`,
      'success'
    )
  }

  /** 拖拽落点：换算成新的星期与节次，冲突时先弹确认 */
  const handleMoveCourse = (course: Course, day: number, section: number) => {
    const span = course.endSection - course.startSection
    const start = Math.min(Math.max(1, section), Math.max(1, semester.sectionsPerDay - span))
    const target: Course = {
      ...course,
      dayOfWeek: day,
      startSection: start,
      endSection: start + span,
    }
    if (target.dayOfWeek === course.dayOfWeek && target.startSection === course.startSection) {
      return
    }
    const conflicts = findConflicts(target, allCourses.filter((c) => c.id !== course.id))
    if (conflicts.length) {
      setPendingMove({ target, conflicts })
      return
    }
    commitMove(target)
  }

  const briefing = todayBriefing(allCourses, semester, nowWeek)
  const isCurrentWeek = week === nowWeek

  return (
    <div className={`tt-page${animateIn ? '' : ' no-anim'}`}>
      <section className="tt-brief glass">
        <div className="tt-brief__text">
          <span className="badge">第 {nowWeek} 周 · 今天</span>
          <p>{allCourses.length ? briefing : '还没有课程，试试用截图一键导入，或手动添加第一门课。'}</p>
        </div>
        <div className="row">
          {!isCurrentWeek ? (
            <button className="btn btn--sm btn--ghost" onClick={() => setWeek(nowWeek)}>
              回到本周
            </button>
          ) : null}
          <button className="btn btn--sm btn--primary" onClick={() => openCreate()}>
            <IconPlus size={15} /> 添加课程
          </button>
        </div>
      </section>

      <section className="tt-toolbar glass">
        <div className="tt-weeknav">
          <button
            className="icon-btn"
            onClick={() => setWeek((w) => Math.max(1, w - 1))}
            disabled={week <= 1}
            aria-label="上一周"
          >
            <IconChevronLeft size={18} />
          </button>

          <label className={`tt-weekpick${isCurrentWeek ? ' is-current' : ''}`}>
            <select
              className="tt-weekselect"
              value={week}
              onChange={(e) => {
                const value = e.target.value
                if (value.startsWith('sem:')) {
                  setActive(value.slice(4))
                } else {
                  setWeek(Number(value))
                }
              }}
              aria-label="选择周次"
            >
              <optgroup label={`${semester.name} · 共 ${semester.totalWeeks} 周`}>
                {weekOptions.map((option) => (
                  <option key={option.week} value={option.week}>
                    第 {option.week} 周
                    {option.week === nowWeek ? ' · 本周' : ''}
                    {option.sections ? ` · ${option.sections} 节` : ' · 无课'}
                  </option>
                ))}
              </optgroup>
              {semesters.length > 1 ? (
                <optgroup label="切换学期">
                  {semesters.map((s) => (
                    <option key={s.id} value={`sem:${s.id}`}>
                      {s.name}
                      {s.id === activeId ? '（当前）' : ''}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
            <IconChevronDown size={14} className="tt-weekpick__caret" />
          </label>

          <button
            className="icon-btn"
            onClick={() => setWeek((w) => Math.min(semester.totalWeeks, w + 1))}
            disabled={week >= semester.totalWeeks}
            aria-label="下一周"
          >
            <IconChevronRight size={18} />
          </button>

          {!isCurrentWeek ? (
            <button className="tt-today-btn" onClick={() => setWeek(nowWeek)}>
              回本周
            </button>
          ) : null}
        </div>

        <div className="row">
          <div className="segmented segmented--compact">
            <button
              className={`segmented__item${view === 'week' ? ' is-active' : ''}`}
              onClick={() => setView('week')}
              title="周视图"
            >
              <IconGrid size={15} />
            </button>
            <button
              className={`segmented__item${view === 'day' ? ' is-active' : ''}`}
              onClick={() => setView('day')}
              title="日视图"
            >
              日
            </button>
            <button
              className={`segmented__item${view === 'list' ? ' is-active' : ''}`}
              onClick={() => setView('list')}
              title="列表视图"
            >
              <IconList size={15} />
            </button>
          </div>
          <button className="icon-btn" onClick={() => setShareOpen(true)} title="生成图片">
            <IconShare size={18} />
          </button>
        </div>
      </section>

      {!allCourses.length ? (
        <EmptyState
          onCreate={() => openCreate()}
          onImport={() => navigate('/settings')}
          onAI={() => navigate('/ai')}
          onDemo={() => {
            const created = addCourses(
              demoCourses(semester.totalWeeks).map((d) => ({
                ...d,
                semesterId: semester.id,
                weeksExclude: [],
              }))
            )
            toast(`已载入 ${created} 门示例课程，可随时删除`, 'success')
          }}
        />
      ) : (
        <>
          {!weekCourses.length ? (
            <div className="tt-week-empty glass">
              <strong>第 {week} 周没有课程</strong>
              {weekOptions.some((o) => o.sections > 0) ? (
                <button
                  className="btn btn--sm btn--ghost"
                  onClick={() => {
                    const first = weekOptions.find((o) => o.sections > 0)
                    if (first) setWeek(first.week)
                  }}
                >
                  跳到最近的排课周
                </button>
              ) : null}
            </div>
          ) : null}
          <section className="tt-surface glass">
            {view === 'week' ? (
              <div className="tt-scroll" key={`w-${week}`}>
                <WeekGrid
                  semester={semester}
                  week={week}
                  courses={weekCourses}
                  highlightId={highlightId}
                  onCourseClick={setDetail}
                  onCreate={openCreate}
                  onMoveCourse={handleMoveCourse}
                />
              </div>
            ) : null}

            {view === 'day' ? (
              <DayView
                semester={semester}
                week={week}
                courses={weekCourses}
                day={day}
                onDayChange={setDay}
                onCourseClick={setDetail}
                onCreate={openCreate}
              />
            ) : null}

            {view === 'list' ? (
              <CourseList semester={semester} courses={weekCourses} onCourseClick={setDetail} />
            ) : null}
          </section>
        </>
      )}

      <Modal
        open={!!pendingMove}
        title="目标时段已有课"
        subtitle="移动后两门课时间重叠，可之后手动调整"
        onClose={() => setPendingMove(null)}
        width={440}
        footer={
          <>
            <button className="btn btn--ghost" onClick={() => setPendingMove(null)}>
              取消
            </button>
            <button
              className="btn btn--primary"
              onClick={() => {
                if (pendingMove) commitMove(pendingMove.target)
                setPendingMove(null)
              }}
            >
              仍然移动
            </button>
          </>
        }
      >
        {pendingMove ? (
          <div className="stack" style={{ gap: 10 }}>
            <div className="detail-row">
              <span className="tiny">将移动到</span>
              <span>
                {DAY_LABELS[pendingMove.target.dayOfWeek - 1]}{' '}
                {sectionRangeLabel(pendingMove.target.startSection, pendingMove.target.endSection)}
              </span>
            </div>
            <div className="conflict-box">
              <strong>与以下课程冲突</strong>
              <p className="tiny">
                {pendingMove.conflicts
                  .map((c) => `${c.name}（${DAY_LABELS[c.dayOfWeek - 1]} ${sectionRangeLabel(
                    c.startSection,
                    c.endSection
                  )}）`)
                  .join('、')}
              </p>
            </div>
          </div>
        ) : null}
      </Modal>

      <CourseForm
        open={formOpen}
        initial={editing}
        preset={preset}
        onClose={() => setFormOpen(false)}
      />

      <CourseDetail
        open={!!detail}
        course={detail}
        semester={semester}
        onClose={() => setDetail(null)}
        onEdit={openEdit}
      />

      <ShareModal
        open={shareOpen}
        semester={semester}
        week={week}
        courses={weekCourses}
        onClose={() => setShareOpen(false)}
      />
    </div>
  )
}

function EmptyState({
  onCreate,
  onImport,
  onAI,
  onDemo,
}: {
  onCreate: () => void
  onImport: () => void
  onAI: () => void
  onDemo: () => void
}) {
  const cards = [
    {
      icon: <IconCamera size={22} />,
      title: 'AI 识别课表截图',
      desc: '',
      action: onAI,
      tag: '推荐',
    },
    {
      icon: <IconUpload size={22} />,
      title: 'Excel 批量导入',
      desc: '',
      action: onImport,
    },
    {
      icon: <IconPlus size={22} />,
      title: '手动添加',
      desc: '',
      action: onCreate,
    },
  ]
  return (
    <section className="tt-empty">
      <div className="tt-empty__head">
        <h2>你的课表还是空的</h2>
      </div>
      <div className="tt-empty__cards">
        {cards.map((card) => (
          <button key={card.title} className="empty-card glass" onClick={card.action}>
            <span className="empty-card__icon">{card.icon}</span>
            <strong>
              {card.title}
              {card.tag ? <em className="empty-card__tag">{card.tag}</em> : null}
            </strong>
            {card.desc ? <span className="tiny">{card.desc}</span> : null}
          </button>
        ))}
      </div>
      <button className="tt-demo" onClick={onDemo}>
        先载入 7 门示例课程看看效果
      </button>
    </section>
  )
}
