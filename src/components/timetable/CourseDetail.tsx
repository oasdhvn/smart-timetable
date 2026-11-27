import { useState } from 'react'
import type { Course, Semester } from '../../lib/types'
import { courseClockLabel, courseTimeLabel, weekRangeLabel } from '../../lib/weeks'
import { useAppStore } from '../../store/useAppStore'
import { toast } from '../../store/useToast'
import { Modal } from '../layout/Modal'

interface CourseDetailProps {
  open: boolean
  course: Course | null
  semester: Semester
  onClose: () => void
  onEdit: (course: Course) => void
}

export function CourseDetail({ open, course, semester, onClose, onEdit }: CourseDetailProps) {
  const removeCourse = useAppStore((s) => s.removeCourse)
  const [confirming, setConfirming] = useState(false)

  if (!course) return null

  const rows = [
    { label: '时间', value: `${courseTimeLabel(course)} · ${courseClockLabel(semester, course)}` },
    { label: '周次', value: weekRangeLabel(course) },
    { label: '地点', value: course.location || '—' },
    { label: '教师', value: course.teacher || '—' },
    { label: '备注', value: course.note || '—' },
  ]

  return (
    <Modal
      open={open}
      title={course.name}
      subtitle="点击编辑可修改时间、周次与地点"
      onClose={() => {
        setConfirming(false)
        onClose()
      }}
      width={460}
      footer={
        confirming ? (
          <>
            <button className="btn btn--ghost" onClick={() => setConfirming(false)}>
              再想想
            </button>
            <button
              className="btn btn--danger"
              onClick={() => {
                removeCourse(course.id)
                toast('课程已删除', 'success')
                setConfirming(false)
                onClose()
              }}
            >
              确认删除
            </button>
          </>
        ) : (
          <>
            <button className="btn btn--ghost" onClick={() => setConfirming(true)}>
              删除
            </button>
            <button className="btn btn--primary" onClick={() => onEdit(course)}>
              编辑
            </button>
          </>
        )
      }
    >
      <div className="stack" style={{ gap: 10 }}>
        <span
          className="badge"
          style={{ background: `${course.color}22`, color: course.color, alignSelf: 'flex-start' }}
        >
          {weekRangeLabel(course)}
        </span>
        {rows.map((row) => (
          <div key={row.label} className="detail-row">
            <span className="tiny">{row.label}</span>
            <span>{row.value}</span>
          </div>
        ))}
      </div>
    </Modal>
  )
}
