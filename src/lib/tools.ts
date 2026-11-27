import type { ChangePreview, Course, FieldDiff, WeekType } from './types'
import { COURSE_COLORS, DAY_LABELS, WEEK_TYPE_LABELS } from './types'
import {
  clamp,
  colorForName,
  courseClockLabel,
  courseTimeLabel,
  currentWeek,
  findConflicts,
  normalizeWeekType,
  sectionRangeLabel,
  weekRangeLabel,
} from './weeks'
import { coursesInWeek, semesterStats, weekInsight } from './insight'
import type { ChatTool } from './ai/client'
import { useAppStore } from '../store/useAppStore'

export interface ToolExecution {
  result: Record<string, unknown>
  preview?: ChangePreview
  apply?: () => void
}

function num(value: unknown, fallback: number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.round(parsed) : fallback
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function dayName(day: number): string {
  return DAY_LABELS[clamp(day, 1, 7) - 1] ?? '周一'
}

function draftFromArgs(args: Record<string, unknown>): Course {
  const semester = useAppStore.getState().activeSemester()
  const name = str(args.name)
  const start = clamp(num(args.start_section, 1), 1, semester.sectionsPerDay)
  const end = clamp(num(args.end_section, start), start, semester.sectionsPerDay)
  const day = clamp(num(args.day_of_week, 1), 1, 7)
  const weekStart = clamp(num(args.week_start, 1), 1, semester.totalWeeks)
  const weekEnd = clamp(
    Math.max(num(args.week_end, semester.totalWeeks), weekStart),
    weekStart,
    semester.totalWeeks
  )
  return {
    id: 'draft',
    semesterId: semester.id,
    name,
    teacher: str(args.teacher),
    location: str(args.location),
    dayOfWeek: day,
    startSection: start,
    endSection: end,
    weekStart,
    weekEnd,
    weekType: normalizeWeekType(args.week_type) as WeekType,
    weeksExclude: [],
    color: str(args.color) || colorForName(name || '课程', COURSE_COLORS),
    note: str(args.note),
    createdAt: Date.now(),
  }
}

function diffOf(before: Course, after: Course): FieldDiff[] {
  const diffs: FieldDiff[] = []
  const push = (field: string, label: string, a: string, b: string) => {
    if (a !== b) diffs.push({ field, label, before: a || '—', after: b || '—' })
  }
  push('name', '课程名', before.name, after.name)
  push('day', '星期', dayName(before.dayOfWeek), dayName(after.dayOfWeek))
  push(
    'section',
    '节次',
    sectionRangeLabel(before.startSection, before.endSection),
    sectionRangeLabel(after.startSection, after.endSection)
  )
  push('weeks', '周次', weekRangeLabel(before), weekRangeLabel(after))
  push('location', '地点', before.location, after.location)
  push('teacher', '教师', before.teacher, after.teacher)
  push('note', '备注', before.note, after.note)
  return diffs
}

function conflictText(course: Course, pool: Course[]): string {
  const conflicts = findConflicts(course, pool)
  if (!conflicts.length) return ''
  return `与「${conflicts.map((c) => `${c.name}（${courseTimeLabel(c)}）`).join('、')}」时间冲突`
}

export const TOOL_DEFS: ChatTool[] = [
  {
    type: 'function',
    function: {
      name: 'list_courses',
      description: '查询当前学期的课程列表，可按星期或关键词筛选',
      parameters: {
        type: 'object',
        properties: {
          day: { type: 'integer', description: '星期几，1=周一 … 7=周日，省略表示全部' },
          keyword: { type: 'string', description: '课程名或地点关键词' },
          week: { type: 'integer', description: '只看某一周生效的课程' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_summary',
      description: '获取某一周的课时统计（总节数、每日分布、最长连堂）',
      parameters: {
        type: 'object',
        properties: { week: { type: 'integer', description: '周次，省略表示当前周' } },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'find_free_slots',
      description: '查找某一周的空档时间段',
      parameters: {
        type: 'object',
        properties: {
          week: { type: 'integer' },
          min_gap: { type: 'integer', description: '最少连续几节算空档，默认 2' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'detect_conflicts',
      description: '扫描整个学期的课程时间冲突',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_section_times',
      description:
        '修改每天各节的上下课时间（例如按教务系统的作息表校准）。传入需要调整的节次即可，未传的节次保持原样',
      parameters: {
        type: 'object',
        properties: {
          times: {
            type: 'array',
            description: '要调整的节次时间列表',
            items: {
              type: 'object',
              properties: {
                no: { type: 'integer', description: '第几节，从 1 开始' },
                start: { type: 'string', description: '开始时间，HH:MM' },
                end: { type: 'string', description: '结束时间，HH:MM' },
              },
              required: ['no', 'start', 'end'],
            },
          },
        },
        required: ['times'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_semester',
      description: '修改当前学期的名称、开学日期或总周数',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '学期名称，如 2026 秋' },
          start_date: { type: 'string', description: '第 1 周周一，格式 YYYY-MM-DD' },
          total_weeks: { type: 'integer', description: '学期总周数，1-30' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_semester',
      description: '新建一个学期并切换过去；课程默认为空',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          start_date: { type: 'string', description: '第 1 周周一，YYYY-MM-DD' },
          total_weeks: { type: 'integer', description: '总周数，默认 20' },
        },
        required: ['name', 'start_date'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_course',
      description: '新增一门课程；节次按每天 12 节编号，周一=1',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: '课程名，必填' },
          day_of_week: { type: 'integer', description: '1-7' },
          start_section: { type: 'integer' },
          end_section: { type: 'integer' },
          week_start: { type: 'integer' },
          week_end: { type: 'integer' },
          week_type: { type: 'string', enum: ['all', 'odd', 'even'] },
          location: { type: 'string' },
          teacher: { type: 'string' },
          note: { type: 'string' },
        },
        required: ['name', 'day_of_week', 'start_section', 'end_section'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_course',
      description: '修改已有课程的字段，需要先通过 list_courses 获得 id',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          day_of_week: { type: 'integer' },
          start_section: { type: 'integer' },
          end_section: { type: 'integer' },
          week_start: { type: 'integer' },
          week_end: { type: 'integer' },
          week_type: { type: 'string', enum: ['all', 'odd', 'even'] },
          location: { type: 'string' },
          teacher: { type: 'string' },
          note: { type: 'string' },
        },
        required: ['id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'move_course',
      description: '把课程调到另一个星期或另一个开始节次，节次跨度保持不变',
      parameters: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          day_of_week: { type: 'integer' },
          start_section: { type: 'integer' },
        },
        required: ['id', 'day_of_week', 'start_section'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_course',
      description: '删除一门课程',
      parameters: {
        type: 'object',
        properties: { id: { type: 'string' } },
        required: ['id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'batch_add_courses',
      description: '批量新增课程，用于一次性导入多门课',
      parameters: {
        type: 'object',
        properties: {
          courses: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                day_of_week: { type: 'integer' },
                start_section: { type: 'integer' },
                end_section: { type: 'integer' },
                week_start: { type: 'integer' },
                week_end: { type: 'integer' },
                week_type: { type: 'string' },
                location: { type: 'string' },
                teacher: { type: 'string' },
              },
              required: ['name', 'day_of_week', 'start_section', 'end_section'],
            },
          },
        },
        required: ['courses'],
      },
    },
  },
]

export function isWriteTool(name: string): boolean {
  return [
    'add_course',
    'update_course',
    'move_course',
    'delete_course',
    'batch_add_courses',
    'update_section_times',
    'update_semester',
    'create_semester',
  ].includes(name)
}

export function toolLabel(name: string): string {
  const map: Record<string, string> = {
    list_courses: '查询课程',
    get_summary: '统计课时',
    find_free_slots: '查找空档',
    detect_conflicts: '检查冲突',
    add_course: '新增课程',
    update_course: '修改课程',
    move_course: '调整课程',
    delete_course: '删除课程',
    batch_add_courses: '批量导入',
    update_section_times: '调整节次时间',
    update_semester: '修改学期',
    create_semester: '新建学期',
  }
  return map[name] ?? name
}

/** 统一把 9:5 / 9：55 / 09:55:00 规整成 09:55 */
function normalizeTime(input: unknown): string | null {
  const text = String(input ?? '')
    .replace(/：/g, ':')
    .trim()
  const match = text.match(/^(\d{1,2}):(\d{1,2})/)
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return null
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

export function executeTool(name: string, args: Record<string, unknown>): ToolExecution {
  const store = useAppStore.getState()
  const semester = store.activeSemester()
  const courses = store.coursesOfActive()

  switch (name) {
    case 'list_courses': {
      const day = args.day ? clamp(num(args.day, 0), 1, 7) : 0
      const keyword = str(args.keyword).toLowerCase()
      const week = args.week ? num(args.week, 0) : 0
      let list = week ? coursesInWeek(courses, week) : courses
      if (day) list = list.filter((c) => c.dayOfWeek === day)
      if (keyword) {
        list = list.filter(
          (c) =>
            c.name.toLowerCase().includes(keyword) ||
            c.location.toLowerCase().includes(keyword) ||
            c.teacher.toLowerCase().includes(keyword)
        )
      }
      return {
        result: {
          count: list.length,
          courses: list.map((c) => ({
            id: c.id,
            name: c.name,
            day: dayName(c.dayOfWeek),
            sections: sectionRangeLabel(c.startSection, c.endSection),
            clock: courseClockLabel(semester, c),
            weeks: weekRangeLabel(c),
            location: c.location || null,
            teacher: c.teacher || null,
          })),
        },
      }
    }

    case 'get_summary': {
      const week = args.week ? num(args.week, 1) : currentWeek(semester)
      const insight = weekInsight(courses, week, semester.sectionsPerDay)
      const stats = semesterStats(courses, semester)
      return {
        result: {
          week,
          totalSections: insight.totalSections,
          courseCount: insight.courses.length,
          perDay: insight.dayLoads.map((d) => ({ day: dayName(d.day), sections: d.sections })),
          longestStreak: insight.longestStreak,
          avgSectionsPerWeek: stats.avgSectionsPerWeek,
        },
      }
    }

    case 'find_free_slots': {
      const week = num(args.week, 1)
      const gap = num(args.min_gap, 2)
      const insight = weekInsight(courses, week, semester.sectionsPerDay)
      return {
        result: {
          week,
          slots: insight.freeSlots
            .filter((s) => s.length >= gap)
            .slice(0, 8)
            .map((s) => ({ label: s.label, sections: s.length })),
        },
      }
    }

    case 'detect_conflicts': {
      const pairs: Array<{ a: string; b: string; when: string }> = []
      for (let i = 0; i < courses.length; i += 1) {
        for (let j = i + 1; j < courses.length; j += 1) {
          const a = courses[i]
          const b = courses[j]
          if (findConflicts(a, [b]).length) {
            pairs.push({ a: a.name, b: b.name, when: courseTimeLabel(a) })
          }
        }
      }
      return { result: { conflictCount: pairs.length, pairs } }
    }

    case 'update_section_times': {
      const raw = Array.isArray(args.times) ? args.times : []
      if (!raw.length) return { result: { ok: false, error: 'times 不能为空' } }

      const parsed = raw.map((item, index) => {
        const row = (item ?? {}) as Record<string, unknown>
        return {
          no: clamp(num(row.no, index + 1), 1, semester.sectionsPerDay),
          start: normalizeTime(row.start),
          end: normalizeTime(row.end),
        }
      })

      const badFormat = parsed.find((t) => !t.start || !t.end)
      if (badFormat) {
        return { result: { ok: false, error: `第 ${badFormat.no} 节时间格式不正确，应为 HH:MM` } }
      }
      const badOrder = parsed.find((t) => (t.start as string) >= (t.end as string))
      if (badOrder) {
        return { result: { ok: false, error: `第 ${badOrder.no} 节结束时间需晚于开始时间` } }
      }

      const diffs: FieldDiff[] = parsed
        .map((t) => {
          const current = semester.sectionTimes.find((s) => s.no === t.no)
          return {
            field: `section-${t.no}`,
            label: `第 ${t.no} 节`,
            before: current ? `${current.start}-${current.end}` : '—',
            after: `${t.start}-${t.end}`,
          }
        })
        .filter((d) => d.before !== d.after)

      if (!diffs.length) {
        return { result: { ok: true, changed: false, message: '这些节次时间与当前设置一致' } }
      }

      const nextTimes = semester.sectionTimes.map((slot) => {
        const hit = parsed.find((t) => t.no === slot.no)
        return hit ? { ...slot, start: hit.start as string, end: hit.end as string } : slot
      })

      return {
        result: { ok: true, willApply: true, changedCount: diffs.length },
        preview: {
          kind: 'update',
          title: `调整 ${diffs.length} 个节次的上课时间`,
          diffs: diffs.slice(0, 10),
          affected: diffs.length,
          payload: nextTimes,
        },
        apply: () => store.setSectionTimes(semester.id, nextTimes),
      }
    }

    case 'update_semester': {
      const patch: Partial<typeof semester> = {}
      const diffs: FieldDiff[] = []

      const name = str(args.name)
      if (name && name !== semester.name) {
        patch.name = name
        diffs.push({ field: 'name', label: '学期名称', before: semester.name, after: name })
      }

      const startDate = str(args.start_date)
      if (startDate) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
          return { result: { ok: false, error: '开学日期格式应为 YYYY-MM-DD' } }
        }
        if (startDate !== semester.startDate) {
          patch.startDate = startDate
          diffs.push({
            field: 'startDate',
            label: '开学第一周周一',
            before: semester.startDate,
            after: startDate,
          })
        }
      }

      if (args.total_weeks !== undefined) {
        const weeks = clamp(num(args.total_weeks, semester.totalWeeks), 1, 30)
        if (weeks !== semester.totalWeeks) {
          patch.totalWeeks = weeks
          diffs.push({
            field: 'totalWeeks',
            label: '总周数',
            before: String(semester.totalWeeks),
            after: String(weeks),
          })
        }
      }

      if (!diffs.length) {
        return { result: { ok: true, changed: false, message: '学期设置没有变化' } }
      }

      return {
        result: { ok: true, willApply: true },
        preview: {
          kind: 'update',
          title: `修改「${semester.name}」的设置`,
          diffs,
          affected: 1,
          payload: patch,
        },
        apply: () => store.updateSemester(semester.id, patch),
      }
    }

    case 'create_semester': {
      const name = str(args.name) || `${new Date().getFullYear()} 学期`
      const startDate = str(args.start_date)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
        return { result: { ok: false, error: '开学日期格式应为 YYYY-MM-DD' } }
      }
      const weeks = clamp(num(args.total_weeks, 20), 1, 30)

      return {
        result: { ok: true, willApply: true },
        preview: {
          kind: 'add',
          title: `新建学期「${name}」`,
          diffs: [
            { field: 'name', label: '学期名称', before: '—', after: name },
            { field: 'startDate', label: '开学第一周周一', before: '—', after: startDate },
            { field: 'totalWeeks', label: '总周数', before: '—', after: String(weeks) },
          ],
          affected: 1,
          payload: { name, startDate, weeks },
        },
        apply: () => {
          const created = store.addSemester(name)
          store.updateSemester(created.id, { startDate, totalWeeks: weeks })
        },
      }
    }

    case 'add_course': {
      const draft = draftFromArgs(args)
      if (!draft.name) return { result: { ok: false, error: '课程名不能为空' } }
      const conflict = conflictText(draft, courses)
      const preview: ChangePreview = {
        kind: 'add',
        title: `新增课程「${draft.name}」`,
        diffs: [
          { field: 'day', label: '星期', before: '—', after: dayName(draft.dayOfWeek) },
          {
            field: 'section',
            label: '节次',
            before: '—',
            after: sectionRangeLabel(draft.startSection, draft.endSection),
          },
          { field: 'weeks', label: '周次', before: '—', after: weekRangeLabel(draft) },
          { field: 'location', label: '地点', before: '—', after: draft.location || '—' },
        ],
        conflict: conflict || undefined,
        affected: 1,
        payload: draft,
      }
      return {
        result: { ok: true, willApply: true, conflict: conflict || null },
        preview,
        apply: () => {
          const { id: _i, createdAt: _c, ...rest } = draft
          store.addCourse(rest)
        },
      }
    }

    case 'update_course': {
      const id = str(args.id)
      const target = courses.find((c) => c.id === id)
      if (!target) return { result: { ok: false, error: '未找到该课程，请先用 list_courses 获取 id' } }
      const merged: Course = {
        ...target,
        weekType: (args.week_type ? normalizeWeekType(args.week_type) : target.weekType) as WeekType,
        weeksExclude: target.weeksExclude,
      }
      const draft = draftFromArgs({
        ...merged,
        day_of_week: args.day_of_week ?? merged.dayOfWeek,
        start_section: args.start_section ?? merged.startSection,
        end_section: args.end_section ?? merged.endSection,
        week_start: args.week_start ?? merged.weekStart,
        week_end: args.week_end ?? merged.weekEnd,
        name: args.name ?? merged.name,
        teacher: args.teacher ?? merged.teacher,
        location: args.location ?? merged.location,
        note: args.note ?? merged.note,
        week_type: merged.weekType,
      })
      const pool = courses.filter((c) => c.id !== id)
      const conflict = conflictText(draft, pool)
      const diffs = diffOf(target, draft)
      if (!diffs.length) return { result: { ok: true, changed: false, message: '没有需要修改的字段' } }
      return {
        result: { ok: true, willApply: true, conflict: conflict || null },
        preview: {
          kind: 'update',
          title: `修改「${target.name}」`,
          diffs,
          conflict: conflict || undefined,
          affected: 1,
          payload: draft,
        },
        apply: () => {
          const { id: _i, createdAt: _c, semesterId: _s, ...rest } = draft
          store.updateCourse(id, rest)
        },
      }
    }

    case 'move_course': {
      const id = str(args.id)
      const target = courses.find((c) => c.id === id)
      if (!target) return { result: { ok: false, error: '未找到该课程，请先用 list_courses 获取 id' } }
      const span = target.endSection - target.startSection
      const day = clamp(num(args.day_of_week, target.dayOfWeek), 1, 7)
      const start = clamp(num(args.start_section, target.startSection), 1, semester.sectionsPerDay - span)
      const next: Course = { ...target, dayOfWeek: day, startSection: start, endSection: start + span }
      const pool = courses.filter((c) => c.id !== id)
      const conflict = conflictText(next, pool)
      return {
        result: { ok: true, willApply: true, conflict: conflict || null },
        preview: {
          kind: 'update',
          title: `调整「${target.name}」`,
          diffs: diffOf(target, next),
          conflict: conflict || undefined,
          affected: 1,
          payload: next,
        },
        apply: () => store.updateCourse(id, { dayOfWeek: day, startSection: start, endSection: start + span }),
      }
    }

    case 'delete_course': {
      const id = str(args.id)
      const target = courses.find((c) => c.id === id)
      if (!target) return { result: { ok: false, error: '未找到该课程' } }
      return {
        result: { ok: true, willApply: true },
        preview: {
          kind: 'delete',
          title: `删除「${target.name}」`,
          diffs: [
            { field: 'course', label: '课程', before: target.name, after: '（删除）' },
            { field: 'when', label: '时间', before: courseTimeLabel(target), after: '—' },
          ],
          affected: 1,
          payload: { id },
        },
        apply: () => store.removeCourse(id),
      }
    }

    case 'batch_add_courses': {
      const list = Array.isArray(args.courses) ? args.courses : []
      const drafts = list
        .map((item) => draftFromArgs(item as Record<string, unknown>))
        .filter((c) => c.name)
      if (!drafts.length) return { result: { ok: false, error: '没有可导入的课程' } }
      return {
        result: { ok: true, willApply: true, count: drafts.length },
        preview: {
          kind: 'batch',
          title: `批量导入 ${drafts.length} 门课程`,
          diffs: drafts.slice(0, 6).map((c) => ({
            field: c.name,
            label: `${dayName(c.dayOfWeek)} ${sectionRangeLabel(c.startSection, c.endSection)}`,
            before: '—',
            after: c.name,
          })),
          affected: drafts.length,
          payload: drafts,
        },
        apply: () => {
          const rest = drafts.map(({ id: _i, createdAt: _c, ...r }) => r)
          useAppStore.getState().addCourses(rest)
        },
      }
    }

    default:
      return { result: { ok: false, error: `未知工具 ${name}` } }
  }
}
