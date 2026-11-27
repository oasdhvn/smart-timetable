import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BarChart, DonutChart, HBarChart, HeatMap, StatCard } from '../components/charts/Charts'
import { DAY_LABELS } from '../lib/types'
import { semesterStats } from '../lib/insight'
import { isFirstVisit, markVisited } from '../lib/anim'
import { todayDayOfWeek } from '../lib/weeks'
import { useAppStore } from '../store/useAppStore'
import './stats.css'

export function StatsPage() {
  const semester = useAppStore((s) => s.activeSemester())
  const courses = useAppStore((s) => s.coursesOfActive())
  const stats = useMemo(() => semesterStats(courses, semester), [courses, semester])
  const [animateIn] = useState(() => isFirstVisit('stats'))
  useEffect(() => {
    markVisited('stats')
  }, [])

  if (!courses.length) {
    return (
      <div className="stats-page">
        <section className="glass card empty">
          <h2 style={{ fontSize: 16, fontWeight: 500 }}>还没有课程数据</h2>
          <Link className="btn btn--primary" to="/timetable">
            去添加课程
          </Link>
        </section>
      </div>
    )
  }

  const today = todayDayOfWeek()

  return (
    <div className={`stats-page${animateIn ? "" : " no-anim"}`}>
      <div className="stats-cards">
        <StatCard instant={!animateIn} order={0} label="课程总数" value={stats.courseCount} unit="门" />
        <StatCard instant={!animateIn} order={1} label="周均课时" value={stats.avgSectionsPerWeek} unit="节" />
        <StatCard
          instant={!animateIn}
          order={2}
          label="单日最满"
          value={stats.maxSectionsInDay}
          unit="节"
          hint={stats.maxSectionsDay ? DAY_LABELS[stats.maxSectionsDay - 1] : ''}
        />
        <StatCard
          instant={!animateIn}
          order={3}
          label="最长连堂"
          value={stats.longestStreak}
          unit="节"
          hint={
            stats.maxStreakDay
              ? `${DAY_LABELS[stats.maxStreakDay - 1]}${stats.longestStreak >= 4 ? ' · 注意休息' : ''}`
              : ''
          }
        />
      </div>

      <div className="stats-grid">
        <section className="glass card stats-card--wide stagger-item" style={{ ['--i' as string]: 4 }}>
          <div className="card-title">
            <span>每日课时分布</span>
            <small>本周实际排课</small>
          </div>
          <BarChart
            data={stats.dayLoads.map((value, index) => ({
              label: DAY_LABELS[index].slice(1),
              value,
              highlight: index + 1 === today,
            }))}
          />
        </section>

        <section className="glass card stagger-item" style={{ ['--i' as string]: 5 }}>
          <div className="card-title">
            <span>课程时长占比</span>
            <small>按学期总节数</small>
          </div>
          <DonutChart
            data={stats.courseShare.map((c) => ({
              label: c.name,
              value: c.sections,
              color: c.color,
            }))}
          />
        </section>

        <section className="glass card stagger-item" style={{ ['--i' as string]: 6 }}>
          <div className="card-title">
            <span>学期周课时热力</span>
            <small>{semester.totalWeeks} 周</small>
          </div>
          <HeatMap weeks={stats.weekLoads} totalWeeks={semester.totalWeeks} />
          <div className="divider" />
          <div className="card-title" style={{ marginBottom: 8 }}>
            <span>教室使用频率</span>
          </div>
          <HBarChart data={stats.roomRank.map((r) => ({ label: r.name, value: r.count }))} />
        </section>
      </div>
    </div>
  )
}
