import type { Course, Semester } from './types'
import { courseWeeks, currentWeek, isActiveInWeek, sectionTime, todayDayOfWeek } from './weeks'

export interface DayLoad {
  day: number
  sections: number
  courses: number
}

export interface FreeSlot {
  day: number
  from: number
  to: number
  length: number
  label: string
}

export interface WeekInsight {
  week: number
  courses: Course[]
  totalSections: number
  dayLoads: DayLoad[]
  longestStreak: number
  longestStreakDay: number
  freeSlots: FreeSlot[]
}

export function coursesInWeek(courses: Course[], week: number): Course[] {
  return courses
    .filter((c) => isActiveInWeek(c, week))
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startSection - b.startSection)
}

export function coursesOnDay(courses: Course[], week: number, day: number): Course[] {
  return coursesInWeek(courses, week)
    .filter((c) => c.dayOfWeek === day)
    .sort((a, b) => a.startSection - b.startSection)
}

export function totalSections(courses: Course[]): number {
  return courses.reduce((sum, c) => sum + (c.endSection - c.startSection + 1), 0)
}

/** 单日最长连堂 */
export function longestStreak(
  courses: Course[],
  week: number
): { length: number; day: number } {
  let best = { length: 0, day: 0 }
  for (let day = 1; day <= 7; day += 1) {
    const list = coursesOnDay(courses, week, day)
    if (!list.length) continue
    let run = 0
    let prevEnd = -2
    let current = 0
    for (const course of list) {
      if (course.startSection === prevEnd + 1) {
        current += course.endSection - course.startSection + 1
      } else {
        current = course.endSection - course.startSection + 1
      }
      run = Math.max(run, current)
      prevEnd = course.endSection
    }
    if (run > best.length) best = { length: run, day }
  }
  return best
}

/** 每日空档（连续 >= 2 节且位于已排课程之间或首尾） */
export function findFreeSlots(
  courses: Course[],
  week: number,
  sectionsPerDay: number,
  minGap = 2
): FreeSlot[] {
  const slots: FreeSlot[] = []
  for (let day = 1; day <= 7; day += 1) {
    const list = coursesOnDay(courses, week, day)
    const occupied = new Set<number>()
    for (const c of list) {
      for (let s = c.startSection; s <= c.endSection; s += 1) occupied.add(s)
    }
    let start = 0
    for (let s = 1; s <= sectionsPerDay + 1; s += 1) {
      const busy = s <= sectionsPerDay && occupied.has(s)
      if (!busy && start === 0) start = s
      if ((busy || s > sectionsPerDay) && start !== 0) {
        const end = s - 1
        const length = end - start + 1
        if (length >= minGap) {
          slots.push({
            day,
            from: start,
            to: end,
            length,
            label: `${['周一', '周二', '周三', '周四', '周五', '周六', '周日'][day - 1]} 第 ${start}-${end} 节`,
          })
        }
        start = 0
      }
    }
  }
  return slots.sort((a, b) => b.length - a.length)
}

export function weekInsight(
  courses: Course[],
  week: number,
  sectionsPerDay: number
): WeekInsight {
  const list = coursesInWeek(courses, week)
  const dayLoads: DayLoad[] = []
  for (let day = 1; day <= 7; day += 1) {
    const dayCourses = list.filter((c) => c.dayOfWeek === day)
    dayLoads.push({
      day,
      sections: totalSections(dayCourses),
      courses: dayCourses.length,
    })
  }
  const streak = longestStreak(courses, week)
  return {
    week,
    courses: list,
    totalSections: totalSections(list),
    dayLoads,
    longestStreak: streak.length,
    longestStreakDay: streak.day,
    freeSlots: findFreeSlots(courses, week, sectionsPerDay),
  }
}

export interface SemesterStats {
  courseCount: number
  avgSectionsPerWeek: number
  maxSectionsInDay: number
  maxSectionsDay: number
  longestStreak: number
  maxStreakDay: number
  dayLoads: number[]
  courseShare: Array<{ name: string; sections: number; color: string }>
  roomRank: Array<{ name: string; count: number }>
  weekLoads: number[]
}

export function semesterStats(courses: Course[], semester: Semester): SemesterStats {
  const weeks = semester.totalWeeks
  const weekLoads: number[] = []
  const nowWeek = currentWeek(semester)
  const currentWeekLoads = new Array(8).fill(0)
  let maxSectionsInDay = 0
  let maxSectionsDay = 0
  let maxStreak = { length: 0, day: 0 }

  for (let w = 1; w <= weeks; w += 1) {
    const list = coursesInWeek(courses, w)
    weekLoads.push(totalSections(list))

    // 按「某一周的某一天」统计，不能跨周累加
    const byDay = new Array(8).fill(0)
    for (const c of list) {
      byDay[c.dayOfWeek] += c.endSection - c.startSection + 1
    }
    for (let day = 1; day <= 7; day += 1) {
      if (byDay[day] > maxSectionsInDay) {
        maxSectionsInDay = byDay[day]
        maxSectionsDay = day
      }
      if (w === nowWeek) currentWeekLoads[day] = byDay[day]
    }

    const streak = longestStreak(courses, w)
    if (streak.length > maxStreak.length) maxStreak = streak
  }

  const shareMap = new Map<string, { sections: number; color: string }>()
  for (const c of courses) {
    const span = (c.endSection - c.startSection + 1) * courseWeeks(c).length
    const prev = shareMap.get(c.name)
    if (prev) prev.sections += span
    else shareMap.set(c.name, { sections: span, color: c.color })
  }

  const roomMap = new Map<string, number>()
  for (const c of courses) {
    const key = c.location?.trim() || '未填写'
    roomMap.set(key, (roomMap.get(key) ?? 0) + 1)
  }

  const nonEmptyWeeks = weekLoads.filter((n) => n > 0).length || 1
  const total = weekLoads.reduce((a, b) => a + b, 0)

  return {
    courseCount: courses.length,
    avgSectionsPerWeek: Math.round((total / nonEmptyWeeks) * 10) / 10,
    maxSectionsInDay,
    maxSectionsDay,
    longestStreak: maxStreak.length,
    maxStreakDay: maxStreak.day,
    dayLoads: currentWeekLoads.slice(1),
    courseShare: [...shareMap.entries()]
      .map(([name, v]) => ({ name, sections: v.sections, color: v.color }))
      .sort((a, b) => b.sections - a.sections),
    roomRank: [...roomMap.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
    weekLoads,
  }
}

/** 今日简报文案 */
export function todayBriefing(courses: Course[], semester: Semester, week: number): string {
  const day = todayDayOfWeek()
  const list = coursesOnDay(courses, week, day)
  if (!list.length) {
    return `今天是第 ${week} 周${['一', '二', '三', '四', '五', '六', '日'][day - 1]}，今天没有课。`
  }
  const first = list[0]
  const time = sectionTime(semester, first.startSection)
  const place = first.location ? `，地点 ${first.location}` : ''
  return `今天 ${list.length} 节课，第一节 ${time?.start ?? ''} ${first.name}${place}。`
}
