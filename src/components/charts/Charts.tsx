import { useEffect, useMemo, useRef, useState } from 'react'
import './charts.css'

interface BarChartProps {
  data: Array<{ label: string; value: number; highlight?: boolean }>
  unit?: string
}

export function BarChart({ data, unit = '节' }: BarChartProps) {
  const max = Math.max(1, ...data.map((d) => d.value))

  return (
    <div className="chart">
      <div className="bars" style={{ gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))` }}>
        {data.map((item, index) => {
          const height = item.value ? Math.max(6, (item.value / max) * 100) : 0
          return (
            <div className="bar-col" key={item.label}>
              <div className="bar-track">
                <div
                  className={`bar${item.highlight ? ' is-today' : ''}`}
                  style={{
                    ['--h' as string]: `${height}%`,
                    animationDelay: `${index * 55}ms`,
                  }}
                >
                  {item.value ? <span>{item.value}</span> : null}
                </div>
              </div>
              <span className="bar-day">{item.label}</span>
            </div>
          )
        })}
      </div>
      <p className="tiny chart__cap">单位：{unit}</p>
    </div>
  )
}

interface DonutProps {
  data: Array<{ label: string; value: number; color: string }>
}

export function DonutChart({ data }: DonutProps) {
  const total = data.reduce((sum, d) => sum + d.value, 0) || 1
  const radius = 54
  const circumference = 2 * Math.PI * radius

  const segments = useMemo(() => {
    let offset = 0
    return data.map((item) => {
      const fraction = item.value / total
      const dash = fraction * circumference
      const seg = { ...item, dash, offset, fraction }
      offset += dash
      return seg
    })
  }, [data, total, circumference])

  return (
    <div className="donut">
      <svg viewBox="0 0 140 140" width="140" height="140" role="img" className="donut__svg">
        <title>课程时长占比</title>
        <circle cx="70" cy="70" r={radius} fill="none" stroke="var(--bg-sunken)" strokeWidth="14" />
        {segments.map((seg) => (
          <circle
            key={seg.label}
            cx="70"
            cy="70"
            r={radius}
            fill="none"
            stroke={seg.color}
            strokeWidth="14"
            strokeDasharray={`${seg.dash} ${circumference - seg.dash}`}
            strokeDashoffset={-seg.offset}
            strokeLinecap="butt"
            transform="rotate(-90 70 70)"
          />
        ))}
        <text x="70" y="66" textAnchor="middle" fontSize="15" fill="var(--text-primary)">
          {total}
        </text>
        <text x="70" y="82" textAnchor="middle" fontSize="9" fill="var(--text-tertiary)">
          总课时
        </text>
      </svg>
      <ul className="donut__legend">
        {segments.slice(0, 6).map((seg, index) => (
          <li key={seg.label} style={{ animationDelay: `${180 + index * 45}ms` }}>
            <span className="dot" style={{ background: seg.color }} />
            <span className="donut__name">{seg.label}</span>
            <span className="tiny">{Math.round(seg.fraction * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

interface HBarProps {
  data: Array<{ label: string; value: number }>
}

export function HBarChart({ data }: HBarProps) {
  const max = Math.max(1, ...data.map((d) => d.value))
  if (!data.length) return <p className="tiny">暂无数据</p>
  return (
    <ul className="hbar">
      {data.map((item, index) => {
        const pct = `${(item.value / max) * 100}%`
        return (
          <li key={item.label} style={{ animationDelay: `${index * 60}ms` }} className="hbar__row">
            <span className="hbar__label">{item.label}</span>
            <span className="hbar__track">
              <span
                className="hbar__fill"
                style={{ ['--w' as string]: pct, animationDelay: `${index * 60}ms` }}
              />
            </span>
            <span className="tiny">{item.value}</span>
          </li>
        )
      })}
    </ul>
  )
}

interface HeatMapProps {
  weeks: number[]
  totalWeeks: number
}

export function HeatMap({ weeks, totalWeeks }: HeatMapProps) {
  const max = Math.max(1, ...weeks)
  return (
    <div className="heatmap">
      <div className="heatmap__grid" style={{ gridTemplateColumns: `repeat(${Math.min(totalWeeks, 20)}, 1fr)` }}>
        {weeks.slice(0, Math.min(totalWeeks, 20)).map((value, index) => {
          const intensity = value / max
          return (
            <div
              key={index}
              className="heatmap__cell"
              title={`第 ${index + 1} 周：${value} 节`}
              style={{
                background:
                  value === 0
                    ? 'var(--bg-sunken)'
                    : `rgba(78, 124, 246, ${0.16 + intensity * 0.7})`,
                animationDelay: `${index * 18}ms`,
              }}
            />
          )
        })}
      </div>
      <div className="heatmap__axis tiny">
        <span>第 1 周</span>
        <span>第 {Math.min(totalWeeks, 20)} 周</span>
      </div>
    </div>
  )
}

interface StatCardProps {
  label: string
  value: number | string
  unit?: string
  hint?: string
  /** 进场延迟序号，用于列队淡入 */
  order?: number
  /** 再次进入页面时直接显示结果，不做数字滚动 */
  instant?: boolean
}

export function StatCard({ label, value, unit, hint, order = 0, instant }: StatCardProps) {
  const numeric = typeof value === 'number' ? value : null
  const animated = useCountUp(numeric ?? 0, Boolean(instant))
  const display =
    numeric === null
      ? value
      : Number.isInteger(numeric)
        ? Math.round(animated).toString()
        : animated.toFixed(1)

  return (
    <div
      className="stat-card glass stagger-item"
      style={{ ['--i' as string]: order }}
    >
      <span className="tiny">{label}</span>
      <strong>
        {display}
        {unit ? <em>{unit}</em> : null}
      </strong>
      {hint ? <span className="tiny">{hint}</span> : null}
    </div>
  )
}

/** 数字滚动：缓出三次方，700ms 到位；instant 时直接给结果 */
function useCountUp(target: number, instant = false, duration = 700): number {
  const [value, setValue] = useState(() => (instant ? target : 0))
  const frame = useRef(0)

  useEffect(() => {
    if (instant) {
      setValue(target)
      return
    }
    if (!Number.isFinite(target)) {
      setValue(target)
      return
    }
    const start = performance.now()
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      setValue(target * eased)
      if (progress < 1) frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame.current)
  }, [target, duration, instant])

  return value
}
