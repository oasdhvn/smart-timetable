import type { Course, SectionTime, Semester, WeekType } from './types'

export const DEFAULT_SECTION_TIMES: SectionTime[] = [
  { no: 1, start: '08:00', end: '08:45' },
  { no: 2, start: '08:55', end: '09:40' },
  { no: 3, start: '10:00', end: '10:45' },
  { no: 4, start: '10:55', end: '11:40' },
  { no: 5, start: '14:00', end: '14:45' },
  { no: 6, start: '14:55', end: '15:40' },
  { no: 7, start: '16:00', end: '16:45' },
  { no: 8, start: '16:55', end: '17:40' },
  { no: 9, start: '19:00', end: '19:45' },
  { no: 10, start: '19:55', end: '20:40' },
  { no: 11, start: '20:50', end: '21:35' },
  { no: 12, start: '21:45', end: '22:30' },
]

export function createId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 8)
  return `${prefix}_${Date.now().toString(36)}${rand}`
}

/** 把 'YYYY-MM-DD' 解析为本地时间当天 0 点，避免时区偏移 */
export function parseDate(input: string): Date {
  const [y, m, d] = input.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

export function toDateKey(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function todayKey(): string {
  return toDateKey(new Date())
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

export function daysBetween(a: Date, b: Date): number {
  const MS = 24 * 60 * 60 * 1000
  const start = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime()
  const end = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime()
  return Math.round((end - start) / MS)
}

/** 当前是第几周（依据开学第一周周一） */
export function currentWeek(semester: Semester, now = new Date()): number {
  if (!semester?.startDate) return 1
  const start = parseDate(semester.startDate)
  const diff = daysBetween(start, now)
  if (diff < 0) return 1
  const week = Math.floor(diff / 7) + 1
  return Math.min(Math.max(week, 1), semester.totalWeeks)
}

/** 今天是星期几（1-7，周一为 1） */
export function todayDayOfWeek(now = new Date()): number {
  const d = now.getDay()
  return d === 0 ? 7 : d
}

/** 某一周某一天的日期 */
export function weekDayDate(semester: Semester, week: number, dayOfWeek: number): Date {
  const start = parseDate(semester.startDate)
  return addDays(start, (week - 1) * 7 + (dayOfWeek - 1))
}

/** 展开课程实际生效的周次集合 */
export function courseWeeks(course: Course): number[] {
  const weeks: number[] = []
  for (let w = course.weekStart; w <= course.weekEnd; w += 1) {
    if (course.weekType === 'odd' && w % 2 === 0) continue
    if (course.weekType === 'even' && w % 2 === 1) continue
    if (course.weeksExclude?.includes(w)) continue
    weeks.push(w)
  }
  return weeks
}

export function isActiveInWeek(course: Course, week: number): boolean {
  if (week < course.weekStart || week > course.weekEnd) return false
  if (course.weekType === 'odd' && week % 2 === 0) return false
  if (course.weekType === 'even' && week % 2 === 1) return false
  return !course.weeksExclude?.includes(week)
}

export function sectionsOverlap(a: Course, b: Course): boolean {
  return a.startSection <= b.endSection && b.startSection <= a.endSection
}

export function weeksOverlap(a: Course, b: Course): boolean {
  const setB = new Set(courseWeeks(b))
  return courseWeeks(a).some((w) => setB.has(w))
}

/** 两门课是否冲突 */
export function isConflict(a: Course, b: Course): boolean {
  if (a.id === b.id) return false
  if (a.dayOfWeek !== b.dayOfWeek) return false
  if (!sectionsOverlap(a, b)) return false
  return weeksOverlap(a, b)
}

/** 找到与给定课程冲突的全部课程 */
export function findConflicts(target: Course, pool: Course[]): Course[] {
  return pool.filter((c) => isConflict(target, c))
}

/** 全学期冲突对 */
export function findAllConflictPairs(courses: Course[]): Array<[Course, Course]> {
  const pairs: Array<[Course, Course]> = []
  for (let i = 0; i < courses.length; i += 1) {
    for (let j = i + 1; j < courses.length; j += 1) {
      if (isConflict(courses[i], courses[j])) pairs.push([courses[i], courses[j]])
    }
  }
  return pairs
}

/** 课程节次显示：3-4 节 / 第 3 节 */
export function sectionRangeLabel(start: number, end: number): string {
  return start === end ? `第 ${start} 节` : `${start}-${end} 节`
}

/** 课程时间显示：周三 3-4 节 */
export function courseTimeLabel(course: Course): string {
  const day = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'][course.dayOfWeek - 1]
  return `${day} ${sectionRangeLabel(course.startSection, course.endSection)}`
}

export function weekRangeLabel(course: Course): string {
  const typeLabel = course.weekType === 'all' ? '全周' : course.weekType === 'odd' ? '单周' : '双周'
  const base = `${course.weekStart}-${course.weekEnd} 周${typeLabel}`
  if (course.weeksExclude?.length) {
    return `${base}（跳过 ${course.weeksExclude.join('、')} 周）`
  }
  return base
}

export function sectionTime(semester: Semester, no: number): SectionTime | undefined {
  return semester.sectionTimes.find((s) => s.no === no)
}

export function courseClockLabel(semester: Semester, course: Course): string {
  const start = sectionTime(semester, course.startSection)
  const end = sectionTime(semester, course.endSection)
  if (!start || !end) return ''
  return `${start.start} - ${end.end}`
}

/** 依据课程名稳定分配颜色 */
export function colorForName(name: string, palette: string[]): string {
  let hash = 0
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) % 100000
  }
  return palette[hash % palette.length]
}

export function hexToRgba(hex: string, alpha: number): string {
  const value = hex.replace('#', '')
  const full =
    value.length === 3
      ? value
          .split('')
          .map((c) => c + c)
          .join('')
      : value
  const r = parseInt(full.slice(0, 2), 16)
  const g = parseInt(full.slice(2, 4), 16)
  const b = parseInt(full.slice(4, 6), 16)
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

/** 用于深色文字：同色系加深 */
export function darken(hex: string, ratio = 0.35): string {
  const value = hex.replace('#', '')
  const full =
    value.length === 3
      ? value
          .split('')
          .map((c) => c + c)
          .join('')
      : value
  const r = Math.round(parseInt(full.slice(0, 2), 16) * (1 - ratio))
  const g = Math.round(parseInt(full.slice(2, 4), 16) * (1 - ratio))
  const b = Math.round(parseInt(full.slice(4, 6), 16) * (1 - ratio))
  return `rgb(${r}, ${g}, ${b})`
}

export function normalizeWeekType(input: unknown): WeekType {
  const text = String(input ?? '').toLowerCase()
  if (text.includes('单') || text.includes('odd')) return 'odd'
  if (text.includes('双') || text.includes('even')) return 'even'
  return 'all'
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}
