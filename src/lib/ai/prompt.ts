import type { Course, MemoryItem, Semester } from '../types'
import { DAY_LABELS, WEEK_TYPE_LABELS } from '../types'
import { sectionRangeLabel, todayDayOfWeek, toDateKey, weekRangeLabel } from '../weeks'
import { coursesInWeek, weekInsight } from '../insight'
import { memoryBlock } from './memory'

export function courseLines(courses: Course[]): string {
  if (!courses.length) return '（当前学期还没有课程）'
  return courses
    .slice()
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startSection - b.startSection)
    .map((c) => {
      const parts = [
        DAY_LABELS[c.dayOfWeek - 1],
        sectionRangeLabel(c.startSection, c.endSection),
        c.name,
        c.teacher || '',
        c.location || '',
        weekRangeLabel(c),
      ].filter(Boolean)
      return parts.join(' | ')
    })
    .join('\n')
}

export function buildSystemPrompt(params: {
  semester: Semester
  week: number
  courses: Course[]
  memory: MemoryItem[]
}): string {
  const { semester, week, courses, memory } = params
  const day = todayDayOfWeek()
  const insight = weekInsight(courses, week, semester.sectionsPerDay)
  const todayCourses = coursesInWeek(courses, week).filter((c) => c.dayOfWeek === day)

  const sectionTable = semester.sectionTimes
    .map((s) => `${s.no}节 ${s.start}-${s.end}`)
    .join('  ')

  return [
    '你是「智能课表」的助手，帮助大学生管理和理解自己的课程表。',
    `今天是 ${toDateKey(new Date())}，第 ${week} 周，${DAY_LABELS[day - 1]}。`,
    `当前学期：${semester.name}，共 ${semester.totalWeeks} 周，每天 ${semester.sectionsPerDay} 节。`,
    `节次时间：${sectionTable}`,
    '',
    '本学期的课：',
    courseLines(courses),
    '',
    `本周已算出的数据（请直接引用，不要自己重新计算）：共 ${insight.totalSections} 节；今天 ${todayCourses.length} 节课；最长连堂 ${insight.longestStreak} 节。`,
    insight.freeSlots.length
      ? `本周空档：${insight.freeSlots
          .slice(0, 5)
          .map((s) => `${s.label}（${s.length} 节）`)
          .join('、')}`
      : '本周没有连续 2 节以上的空档。',
    '',
    memoryBlock(memory),
    '',
    '工作规则：',
    '1. 涉及修改课表数据（新增、删除、调课、改时间地点、改学期设置、调整节次作息时间）时，必须调用对应工具，不要凭空声称已修改。',
    '2. 用户提供教务系统的作息时间表要求校对时，用 update_section_times 逐节修改，不要只做记录。',
    '3. 查询类问题优先调用只读工具获取真实数据，不要臆测。',
    '4. 回答简洁，中文，控制在 120 字以内；涉及时间给出节次与具体钟点。',
    '5. 数据中没有的信息直接说不知道，不要编造课程名、教师或地点。',
    '6. 用户明显是在陈述偏好（例如“我讨厌早八”）时，可以直接记住并在后续建议中遵守。',
  ]
    .filter(Boolean)
    .join('\n')
}

export const VISION_PARSE_PROMPT = `你是课表识别助手。请从图片中提取课程表信息，只输出 JSON 数组，不要输出任何解释文字或 Markdown 代码块。

每个元素字段：
{
  "name": "课程名",
  "teacher": "教师，没有就空字符串",
  "location": "上课地点，没有就空字符串",
  "day_of_week": 1到7的整数（周一=1，周日=7）,
  "start_section": 开始节次整数,
  "end_section": 结束节次整数,
  "week_start": 起始周整数，不确定填1,
  "week_end": 结束周整数，不确定填16,
  "week_type": "all" 或 "odd" 或 "even"
}

要求：
- 节次按每天 12 节编号，一门课跨多节时用 start/end 区间表示。
- 同一门课出现在多天，请拆成多条。
- 无法识别的字段留空字符串或按上面说明填默认值。
- 只输出 JSON。`

export const WEEK_TYPE_HINT = WEEK_TYPE_LABELS
