import type { Course, ParsedCourseRow, Semester } from '../types'
import { COURSE_COLORS } from '../types'
import { clamp, colorForName, createId, normalizeWeekType } from '../weeks'
import { isConflict } from '../weeks'

/** 从模型返回文本中截取 JSON 数组并解析，失败抛错 */
export function extractJsonArray(text: string): unknown[] {
  const cleaned = text
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim()

  const start = cleaned.indexOf('[')
  const end = cleaned.lastIndexOf(']')
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('未识别到有效课程，请确认截图为课表区域')
  }
  const slice = cleaned.slice(start, end + 1)

  const attempts = [
    slice,
    slice.replace(/,\s*]/g, ']').replace(/,\s*}/g, '}'),
    slice.replace(/'/g, '"'),
  ]

  for (const attempt of attempts) {
    try {
      const parsed = JSON.parse(attempt)
      if (Array.isArray(parsed)) return parsed
    } catch {
      /* 尝试下一种修复 */
    }
  }
  throw new Error('模型返回内容不是合法 JSON，可点击重新解析')
}

function parseDay(value: unknown): number {
  if (typeof value === 'number' && value >= 1 && value <= 7) return Math.round(value)
  const text = String(value ?? '')
  const map: Record<string, number> = {
    一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7,
    mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7,
  }
  for (const [key, day] of Object.entries(map)) {
    if (text.includes(key)) return day
  }
  const num = Number(text.replace(/\D/g, ''))
  return num >= 1 && num <= 7 ? num : 1
}

function parseNum(value: unknown, fallback: number): number {
  const num = Number(value)
  return Number.isFinite(num) ? Math.round(num) : fallback
}

export function normalizeRows(
  raw: unknown[],
  ctx: { semester: Semester; existing: Course[] }
): ParsedCourseRow[] {
  const { semester, existing } = ctx
  const maxSection = semester.sectionsPerDay

  return raw
    .map((item, index) => {
      const row = (item ?? {}) as Record<string, unknown>
      const name = String(row.name ?? row.course ?? '').trim()
      if (!name) return null

      const startRaw = parseNum(row.start_section ?? row.start, 1)
      const endRaw = parseNum(row.end_section ?? row.end, startRaw)
      const startSection = clamp(startRaw, 1, maxSection)
      const endSection = clamp(Math.max(endRaw, startSection), startSection, maxSection)

      const weekStart = clamp(parseNum(row.week_start, 1), 1, semester.totalWeeks)
      const weekEnd = clamp(
        Math.max(parseNum(row.week_end, semester.totalWeeks), weekStart),
        weekStart,
        semester.totalWeeks
      )

      const draft = {
        name,
        teacher: String(row.teacher ?? '').trim(),
        location: String(row.location ?? row.room ?? '').trim(),
        dayOfWeek: parseDay(row.day_of_week ?? row.day),
        startSection,
        endSection,
        weekStart,
        weekEnd,
        weekType: normalizeWeekType(row.week_type ?? row.weekType),
        color: colorForName(name, COURSE_COLORS),
        note: '',
      }

      const candidate: Course = {
        ...draft,
        id: `preview_${index}`,
        semesterId: semester.id,
        weeksExclude: [],
        createdAt: Date.now(),
      }

      const duplicate = existing.find(
        (c) =>
          c.name === candidate.name &&
          c.dayOfWeek === candidate.dayOfWeek &&
          c.startSection === candidate.startSection &&
          c.endSection === candidate.endSection
      )

      const conflict = existing.find((c) => isConflict(candidate, c))

      let status: ParsedCourseRow['status'] = 'new'
      let message = ''
      if (duplicate) {
        status = 'duplicate'
        message = '课表中已存在'
      } else if (conflict) {
        status = 'conflict'
        message = `与「${conflict.name}」时间冲突`
      }

      return {
        key: createId('row'),
        ...draft,
        status,
        selected: status === 'new',
        message,
      } as ParsedCourseRow
    })
    .filter(Boolean) as ParsedCourseRow[]
}
