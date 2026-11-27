import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Course, Semester } from '../../lib/types'
import { DAY_LABELS } from '../../lib/types'
import {
  courseClockLabel,
  courseTimeLabel,
  darken,
  hexToRgba,
  sectionRangeLabel,
  todayDayOfWeek,
  weekDayDate,
} from '../../lib/weeks'

interface WeekGridProps {
  semester: Semester
  week: number
  courses: Course[]
  highlightId?: string | null
  onCourseClick: (course: Course) => void
  onCreate: (day: number, section: number) => void
  onMoveCourse?: (course: Course, day: number, section: number) => void
}

interface DragInfo {
  course: Course
  width: number
  height: number
  offsetX: number
  offsetY: number
  x: number
  y: number
}

interface DragCtx extends DragInfo {
  pointerId: number
  startX: number
  startY: number
  active: boolean
}

export function WeekGrid({
  semester,
  week,
  courses,
  highlightId,
  onCourseClick,
  onCreate,
  onMoveCourse,
}: WeekGridProps) {
  const today = todayDayOfWeek()
  const total = semester.sectionsPerDay
  const sections = useMemo(() => Array.from({ length: total }, (_, i) => i + 1), [total])

  const gridRef = useRef<HTMLDivElement>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragCtx | null>(null)
  const rafRef = useRef(0)
  const lastCellRef = useRef<HTMLElement | null>(null)
  const [drag, setDrag] = useState<DragInfo | null>(null)

  const clearTarget = useCallback(() => {
    if (lastCellRef.current) {
      lastCellRef.current.classList.remove('is-drop-target')
      lastCellRef.current = null
    }
  }, [])

  const resetDrag = useCallback(() => {
    dragRef.current = null
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
    }
    clearTarget()
    setDrag(null)
    document.body.classList.remove('is-dragging')
    gridRef.current?.classList.remove('is-dragging')
  }, [clearTarget])

  useEffect(() => () => resetDrag(), [resetDrag])

  const handlePointerDown = (course: Course) => (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const rect = event.currentTarget.getBoundingClientRect()
    dragRef.current = {
      course,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
      width: rect.width,
      height: rect.height,
      x: event.clientX,
      y: event.clientY,
      active: false,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    const ctx = dragRef.current
    if (!ctx || ctx.pointerId !== event.pointerId) return

    if (!ctx.active) {
      const dx = event.clientX - ctx.startX
      const dy = event.clientY - ctx.startY
      if (Math.hypot(dx, dy) < 6) return
      ctx.active = true
      setDrag({
        course: ctx.course,
        width: ctx.width,
        height: ctx.height,
        offsetX: ctx.offsetX,
        offsetY: ctx.offsetY,
        x: event.clientX,
        y: event.clientY,
      })
      document.body.classList.add('is-dragging')
      gridRef.current?.classList.add('is-dragging')
    }

    ctx.x = event.clientX
    ctx.y = event.clientY
    if (rafRef.current) return

    // 逐帧合并：位移走 transform，目标格用 classList 直接改，均不触发 React 渲染
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0
      const current = dragRef.current
      if (!current?.active) return

      const ghost = ghostRef.current
      if (ghost) {
        ghost.style.transform = `translate3d(${current.x - current.offsetX}px, ${
          current.y - current.offsetY
        }px, 0)`
      }

      const element = document.elementFromPoint(current.x, current.y)
      const cell = element instanceof Element ? (element.closest('.tt-cell') as HTMLElement | null) : null
      if (cell !== lastCellRef.current) {
        clearTarget()
        if (cell) {
          cell.classList.add('is-drop-target')
          lastCellRef.current = cell
        }
      }
    })
  }

  const handlePointerUp = (event: React.PointerEvent<HTMLButtonElement>) => {
    const ctx = dragRef.current
    if (!ctx || ctx.pointerId !== event.pointerId) return

    if (!ctx.active) {
      dragRef.current = null
      onCourseClick(ctx.course)
      return
    }

    const cell = lastCellRef.current
    const day = Number(cell?.dataset.day ?? 0)
    const section = Number(cell?.dataset.section ?? 0)
    resetDrag()

    if (day && section && onMoveCourse) {
      event.preventDefault()
      onMoveCourse(ctx.course, day, section)
    }
  }

  return (
    <div
      ref={gridRef}
      className="tt-grid"
      style={{ gridTemplateRows: `auto repeat(${total}, minmax(52px, auto))` }}
    >
      <div className="tt-corner tiny">节次</div>

      {DAY_LABELS.map((label, index) => {
        const day = index + 1
        const date = weekDayDate(semester, week, day)
        const isToday = day === today
        return (
          <div
            key={label}
            className={`tt-dayhead${isToday ? ' is-today' : ''}`}
            style={{ gridColumn: day + 1, gridRow: 1 }}
          >
            <span className="tt-dayhead__name">
              {label}
              {isToday ? <em className="tt-dayhead__flag">今</em> : null}
            </span>
            <span className="tiny">
              {date.getMonth() + 1}/{date.getDate()}
            </span>
          </div>
        )
      })}

      {sections.map((section) => {
        const time = semester.sectionTimes.find((s) => s.no === section)
        const isBreak = section === 5 || section === 9
        return (
          <div
            key={`axis-${section}`}
            className={`tt-axis${isBreak ? ' is-break' : ''}`}
            style={{ gridColumn: 1, gridRow: section + 1 }}
          >
            <span className="tt-axis__no">{section}</span>
            <span className="tt-axis__time">{time?.start ?? ''}</span>
          </div>
        )
      })}

      {sections.map((section) =>
        DAY_LABELS.map((label, index) => {
          const day = index + 1
          return (
            <button
              key={`cell-${day}-${section}`}
              className={`tt-cell${day === today ? ' is-today-col' : ''}`}
              style={{ gridColumn: day + 1, gridRow: section + 1 }}
              data-day={day}
              data-section={section}
              onClick={() => onCreate(day, section)}
              aria-label={`在${label}第 ${section} 节添加课程`}
            />
          )
        })
      )}

      {courses.map((course, index) => {
        const color = course.color
        const span = course.endSection - course.startSection + 1
        return (
          <button
            key={`${course.id}-${course.dayOfWeek}-${course.startSection}`}
            className={`tt-block${highlightId === course.id ? ' is-highlight' : ''}${
              drag?.course.id === course.id ? ' is-dragged' : ''
            }`}
            style={{
              gridColumn: course.dayOfWeek + 1,
              gridRow: `${course.startSection + 1} / ${course.endSection + 2}`,
              background: hexToRgba(color, 0.14),
              borderLeft: `3px solid ${color}`,
              animationDelay: `${Math.min(index, 12) * 26}ms`,
            }}
            onPointerDown={handlePointerDown(course)}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={resetDrag}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                onCourseClick(course)
              }
            }}
            aria-label={`${course.name} ${courseTimeLabel(course)}，回车查看详情，可拖动改时间`}
            title={`${course.name} ${courseTimeLabel(course)} · 可拖动改时间`}
          >
            <span className="tt-block__name" style={{ color: darken(color, 0.3) }}>
              {course.name}
            </span>
            {course.location ? <span className="tt-block__loc">{course.location}</span> : null}
            {span >= 3 && course.teacher ? (
              <span className="tt-block__loc">{course.teacher}</span>
            ) : null}
            {span >= 3 ? (
              <span className="tt-block__meta">
                {sectionRangeLabel(course.startSection, course.endSection)} ·{' '}
                {courseClockLabel(semester, course)}
              </span>
            ) : null}
          </button>
        )
      })}

      {drag
        ? createPortal(
            <div
              ref={ghostRef}
              className="tt-ghost"
              style={{
                width: drag.width,
                height: drag.height,
                transform: `translate3d(${drag.x - drag.offsetX}px, ${drag.y - drag.offsetY}px, 0)`,
                background: hexToRgba(drag.course.color, 0.2),
                borderLeft: `3px solid ${drag.course.color}`,
              }}
            >
              <span style={{ color: darken(drag.course.color, 0.3) }}>{drag.course.name}</span>
              {drag.course.location ? <em>{drag.course.location}</em> : null}
            </div>,
            document.body
          )
        : null}
    </div>
  )
}

interface DayViewProps {
  semester: Semester
  week: number
  courses: Course[]
  day: number
  onDayChange: (day: number) => void
  onCourseClick: (course: Course) => void
  onCreate: (day: number, section: number) => void
}

export function DayView({
  semester,
  week,
  courses,
  day,
  onDayChange,
  onCourseClick,
  onCreate,
}: DayViewProps) {
  const list = courses.filter((c) => c.dayOfWeek === day).sort((a, b) => a.startSection - b.startSection)
  const sections = Array.from({ length: semester.sectionsPerDay }, (_, i) => i + 1)

  return (
    <div className="day-view">
      <div className="day-view__switch">
        {DAY_LABELS.map((label, index) => (
          <button
            key={label}
            className={`day-chip${day === index + 1 ? ' is-active' : ''}`}
            onClick={() => onDayChange(index + 1)}
          >
            {label.slice(1)}
          </button>
        ))}
      </div>

      <div className="day-view__list">
        {sections.map((section) => {
          const course = list.find((c) => section >= c.startSection && section <= c.endSection)
          const time = semester.sectionTimes.find((s) => s.no === section)
          if (course && course.startSection !== section) return null
          return (
            <div key={section} className="day-row">
              <div className="day-row__axis">
                <strong>{section}</strong>
                <span className="tiny">{time?.start ?? ''}</span>
              </div>
              {course ? (
                <button
                  className="day-card"
                  style={{
                    background: hexToRgba(course.color, 0.14),
                    borderLeft: `3px solid ${course.color}`,
                  }}
                  onClick={() => onCourseClick(course)}
                >
                  <span style={{ color: darken(course.color, 0.3), fontWeight: 500 }}>
                    {course.name}
                  </span>
                  <span className="tiny">
                    {sectionRangeLabel(course.startSection, course.endSection)}
                    {course.location ? ` · ${course.location}` : ''}
                  </span>
                </button>
              ) : (
                <button className="day-empty" onClick={() => onCreate(day, section)}>
                  + 添加
                </button>
              )}
            </div>
          )
        })}
        {!list.length ? (
          <p className="tiny" style={{ padding: '10px 4px' }}>
            第 {week} 周{DAY_LABELS[day - 1]}没有课程
          </p>
        ) : null}
      </div>
    </div>
  )
}

interface CourseListProps {
  semester: Semester
  courses: Course[]
  onCourseClick: (course: Course) => void
}

export function CourseList({ semester, courses, onCourseClick }: CourseListProps) {
  if (!courses.length) {
    return <p className="tiny">这一周没有课程。</p>
  }
  return (
    <ul className="course-list">
      {DAY_LABELS.map((label, index) => {
        const day = index + 1
        const list = courses
          .filter((c) => c.dayOfWeek === day)
          .sort((a, b) => a.startSection - b.startSection)
        if (!list.length) return null
        return (
          <li key={label} className="course-list__group">
            <h4>{label}</h4>
            {list.map((course) => (
              <button
                key={course.id}
                className="course-list__item"
                onClick={() => onCourseClick(course)}
              >
                <span className="course-list__dot" style={{ background: course.color }} />
                <span className="course-list__main">
                  <strong>{course.name}</strong>
                  <span className="tiny">
                    {sectionRangeLabel(course.startSection, course.endSection)}
                    {course.location ? ` · ${course.location}` : ''}
                    {course.teacher ? ` · ${course.teacher}` : ''}
                  </span>
                </span>
                <span className="tiny">{courseClockLabel(semester, course)}</span>
              </button>
            ))}
          </li>
        )
      })}
    </ul>
  )
}
