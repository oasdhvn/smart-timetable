import { useRef, useState } from 'react'
import type { Course, Semester } from '../../lib/types'
import { DAY_LABELS } from '../../lib/types'
import { exportNodeAsPng } from '../../lib/share'
import { darken, hexToRgba, sectionRangeLabel, weekDayDate } from '../../lib/weeks'
import { toast } from '../../store/useToast'
import { Modal } from '../layout/Modal'

interface ShareModalProps {
  open: boolean
  semester: Semester
  week: number
  courses: Course[]
  onClose: () => void
}

export function ShareModal({ open, semester, week, courses, onClose }: ShareModalProps) {
  const posterRef = useRef<HTMLDivElement>(null)
  const [showTeacher, setShowTeacher] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const total = semester.sectionsPerDay
  const sections = Array.from({ length: total }, (_, i) => i + 1)

  const download = async () => {
    if (!posterRef.current) return
    setBusy(true)
    try {
      await exportNodeAsPng(posterRef.current, `课表-第${week}周.png`)
      toast('图片已下载', 'success')
    } catch (error) {
      toast('图片生成失败，可改用系统截图', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      title="生成课表图片"
      subtitle="用于发到班级群的静态长图"
      onClose={onClose}
      width={720}
      footer={
        <>
          <button className="btn btn--ghost" onClick={onClose}>
            取消
          </button>
          <button className="btn btn--primary" onClick={download} disabled={busy}>
            {busy ? '生成中…' : '下载 PNG'}
          </button>
        </>
      }
    >
      <div className="row" style={{ flexWrap: 'wrap', marginBottom: 12 }}>
        <label className="row" style={{ gap: 6 }}>
          <input
            type="checkbox"
            checked={showTeacher}
            onChange={(e) => setShowTeacher(e.target.checked)}
          />
          <span className="tiny">显示教师名</span>
        </label>
        <input
          className="input"
          style={{ maxWidth: 220, height: 34 }}
          placeholder="备注（不超过 20 字）"
          maxLength={20}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </div>

      <div className="share-scroll">
        <div className="poster" ref={posterRef}>
          <header className="poster__head">
            <div>
              <h3>{semester.name}</h3>
              <p className="tiny">
                第 {week} 周 · 共 {courses.length} 门课
              </p>
            </div>
            <span className="poster__note">{note}</span>
          </header>

          <div
            className="poster__grid"
            style={{ gridTemplateRows: `auto repeat(${total}, 40px)` }}
          >
            <div className="poster__corner" />
            {DAY_LABELS.map((label, index) => {
              const date = weekDayDate(semester, week, index + 1)
              return (
                <div key={label} className="poster__day">
                  <strong>{label}</strong>
                  <span>{date.getMonth() + 1}/{date.getDate()}</span>
                </div>
              )
            })}

            {sections.map((section) => (
              <div key={`p-axis-${section}`} className="poster__axis" style={{ gridRow: section + 1 }}>
                {section}
              </div>
            ))}

            {sections.map((section) =>
              DAY_LABELS.map((label, index) => (
                <div
                  key={`p-cell-${label}-${section}`}
                  className="poster__cell"
                  style={{ gridColumn: index + 2, gridRow: section + 1 }}
                />
              ))
            )}

            {courses.map((course) => (
              <div
                key={course.id}
                className="poster__block"
                style={{
                  gridColumn: course.dayOfWeek + 1,
                  gridRow: `${course.startSection + 1} / ${course.endSection + 2}`,
                  background: hexToRgba(course.color, 0.16),
                  borderLeft: `3px solid ${course.color}`,
                }}
              >
                <strong style={{ color: darken(course.color, 0.32) }}>{course.name}</strong>
                <span>
                  {sectionRangeLabel(course.startSection, course.endSection)}
                  {course.location ? ` ${course.location}` : ''}
                </span>
                {showTeacher && course.teacher ? <span>{course.teacher}</span> : null}
              </div>
            ))}
          </div>

          <footer className="poster__foot">
            <span>智能课表 · {semester.name} 第 {week} 周</span>
          </footer>
        </div>
      </div>
    </Modal>
  )
}
