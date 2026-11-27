import * as XLSX from 'xlsx'
import type { Course, CourseDraft, Semester, WeekType } from './types'
import { DAY_LABELS } from './types'
import { downloadBlob } from './storage'
import { sectionRangeLabel } from './weeks'

export const TEMPLATE_HEADERS = [
  '课程名称',
  '教师',
  '地点',
  '星期',
  '开始节次',
  '结束节次',
  '起始周',
  '结束周',
  '周次类型',
  '备注',
]

export function downloadTemplate(semester: Semester): void {
  const sample = [
    {
      课程名称: '高等数学',
      教师: '王老师',
      地点: 'A302',
      星期: '周三',
      开始节次: 3,
      结束节次: 4,
      起始周: 1,
      结束周: 16,
      周次类型: '每周',
      备注: '带计算器',
    },
    {
      课程名称: '大学英语',
      教师: '李老师',
      地点: 'B201',
      星期: '周一',
      开始节次: 1,
      结束节次: 2,
      起始周: 1,
      结束周: 8,
      周次类型: '双周',
      备注: '',
    },
  ]
  const sheet = XLSX.utils.json_to_sheet(sample, { header: TEMPLATE_HEADERS })
  sheet['!cols'] = TEMPLATE_HEADERS.map((h) => ({ wch: Math.max(10, h.length * 2) }))
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, '课程表模板')
  const info = XLSX.utils.aoa_to_sheet([
    ['填写说明'],
    [`每天节数：${semester.sectionsPerDay}，学期总周数：${semester.totalWeeks}`],
    ['星期可填：周一…周日 / 1-7 / 一…日'],
    ['周次类型可填：每周 / 单周 / 双周（留空默认每周）'],
    ['节次按每天实际节次编号，一门课跨多节填开始与结束节次'],
  ])
  XLSX.utils.book_append_sheet(book, info, '说明')
  const buffer = XLSX.write(book, { bookType: 'xlsx', type: 'array' })
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    '课表导入模板.xlsx'
  )
}

function parseDayCell(value: unknown): number | null {
  if (typeof value === 'number' && value >= 1 && value <= 7) return value
  const text = String(value ?? '').trim()
  if (!text) return null
  const numeric = Number(text)
  if (Number.isFinite(numeric) && numeric >= 1 && numeric <= 7) return numeric
  for (let i = 0; i < DAY_LABELS.length; i += 1) {
    if (text.includes(DAY_LABELS[i]) || text.includes(DAY_LABELS[i].slice(1))) return i + 1
  }
  const map: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 }
  for (const [key, day] of Object.entries(map)) {
    if (text.includes(key)) return day
  }
  return null
}

function parseWeekTypeCell(value: unknown): WeekType {
  const text = String(value ?? '')
  if (text.includes('单') || text.includes('odd')) return 'odd'
  if (text.includes('双') || text.includes('even')) return 'even'
  return 'all'
}

export interface ExcelParseResult {
  drafts: CourseDraft[]
  errors: string[]
}

export async function parseExcelFile(
  file: File,
  semester: Semester,
  colorPool: string[]
): Promise<ExcelParseResult> {
  const buffer = await file.arrayBuffer()
  const book = XLSX.read(buffer, { type: 'array' })
  const sheetName = book.SheetNames.find((n) => n.includes('课程')) ?? book.SheetNames[0]
  const sheet = book.Sheets[sheetName]
  if (!sheet) throw new Error('文件中没有可读取的工作表')

  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' })
  if (!rows.length) throw new Error('表格是空的，请先按模板填写')
  if (rows.length > 200) throw new Error('单次最多导入 200 行，请拆分后再试')

  const required = ['课程名称', '星期', '开始节次', '结束节次']
  const first = rows[0]
  const missing = required.filter((key) => !(key in first))
  if (missing.length) {
    throw new Error(`缺少必要列：${missing.join('、')}。请先下载模板对照填写。`)
  }

  const drafts: CourseDraft[] = []
  const errors: string[] = []

  rows.forEach((row, index) => {
    const lineNo = index + 2
    const name = String(row['课程名称'] ?? '').trim()
    if (!name) {
      errors.push(`第 ${lineNo} 行：课程名称为空，已跳过`)
      return
    }
    const day = parseDayCell(row['星期'])
    if (!day) {
      errors.push(`第 ${lineNo} 行：星期无法识别（${String(row['星期'])}），已跳过`)
      return
    }
    const start = Number(row['开始节次'])
    const end = Number(row['结束节次'])
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 1 || end < start) {
      errors.push(`第 ${lineNo} 行：节次不合法，已跳过`)
      return
    }
    if (end > semester.sectionsPerDay) {
      errors.push(`第 ${lineNo} 行：结束节次超过每天 ${semester.sectionsPerDay} 节，已截断`)
    }
    const weekStart = Number(row['起始周']) || 1
    const weekEnd = Number(row['结束周']) || semester.totalWeeks

    drafts.push({
      name,
      teacher: String(row['教师'] ?? '').trim(),
      location: String(row['地点'] ?? '').trim(),
      dayOfWeek: day,
      startSection: Math.max(1, Math.min(start, semester.sectionsPerDay)),
      endSection: Math.max(start, Math.min(end, semester.sectionsPerDay)),
      weekStart: Math.max(1, weekStart),
      weekEnd: Math.min(semester.totalWeeks, Math.max(weekStart, weekEnd)),
      weekType: parseWeekTypeCell(row['周次类型']),
      color: colorPool[index % colorPool.length],
      note: String(row['备注'] ?? '').trim(),
    })
  })

  return { drafts, errors }
}

export function exportExcel(courses: Course[], semester: Semester): void {
  const rows = courses
    .slice()
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startSection - b.startSection)
    .map((c) => ({
      课程名称: c.name,
      教师: c.teacher,
      地点: c.location,
      星期: DAY_LABELS[c.dayOfWeek - 1],
      节次: sectionRangeLabel(c.startSection, c.endSection),
      起始周: c.weekStart,
      结束周: c.weekEnd,
      周次类型: c.weekType === 'all' ? '每周' : c.weekType === 'odd' ? '单周' : '双周',
      备注: c.note,
    }))
  const sheet = XLSX.utils.json_to_sheet(rows)
  const book = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book, sheet, semester.name)
  const buffer = XLSX.write(book, { bookType: 'xlsx', type: 'array' })
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    `${semester.name}-课程表.xlsx`
  )
}

export function exportCSV(courses: Course[]): string {
  const header = ['课程名称', '教师', '地点', '星期', '开始节次', '结束节次', '起始周', '结束周', '周次类型']
  const lines = [header.join(',')]
  for (const c of courses) {
    lines.push(
      [
        c.name,
        c.teacher,
        c.location,
        DAY_LABELS[c.dayOfWeek - 1],
        c.startSection,
        c.endSection,
        c.weekStart,
        c.weekEnd,
        c.weekType,
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',')
    )
  }
  return lines.join('\n')
}
