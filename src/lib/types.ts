export type WeekType = 'all' | 'odd' | 'even'

export interface SectionTime {
  no: number
  start: string
  end: string
}

export interface Semester {
  id: string
  name: string
  /** 第 1 周周一，格式 YYYY-MM-DD */
  startDate: string
  totalWeeks: number
  sectionsPerDay: number
  sectionTimes: SectionTime[]
  createdAt: number
}

export interface Course {
  id: string
  semesterId: string
  name: string
  teacher: string
  location: string
  /** 1=周一 … 7=周日 */
  dayOfWeek: number
  startSection: number
  endSection: number
  weekStart: number
  weekEnd: number
  weekType: WeekType
  weeksExclude: number[]
  color: string
  note: string
  createdAt: number
}

export interface AIConfig {
  baseUrl: string
  apiKey: string
  chatModel: string
  visionModel: string
  temperature: number
}

export interface MemoryItem {
  id: string
  text: string
  createdAt: number
}

export interface ChatAttachment {
  id: string
  kind: 'image' | 'text'
  name: string
  size: number
  /** 图片的压缩后 data URL（仅内存保留，不落盘） */
  dataUrl?: string
  /** 文本文件内容 */
  text?: string
}

export interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  attachments?: ChatAttachment[]
  /** 本次回答触发的工具调用记录 */
  toolCalls?: ToolCallRecord[]
  pending?: boolean
  stopped?: boolean
  error?: string
  createdAt: number
}

export interface ToolCallRecord {
  id: string
  name: string
  args: Record<string, unknown>
  status: 'pending' | 'running' | 'done' | 'rejected' | 'failed'
  summary?: string
  detail?: ChangePreview | null
}

export interface CourseDraft {
  name: string
  teacher: string
  location: string
  dayOfWeek: number
  startSection: number
  endSection: number
  weekStart: number
  weekEnd: number
  weekType: WeekType
  color: string
  note: string
}

export interface FieldDiff {
  field: string
  label: string
  before: string
  after: string
}

export interface ChangePreview {
  kind: 'add' | 'update' | 'delete' | 'batch'
  title: string
  diffs: FieldDiff[]
  conflict?: string
  affected: number
  payload: unknown
}

export interface ParsedCourseRow extends CourseDraft {
  key: string
  status: 'new' | 'duplicate' | 'conflict'
  selected: boolean
  message?: string
}

export const COURSE_COLORS = [
  '#4E7CF6',
  '#8B5CF6',
  '#EC4899',
  '#F59E0B',
  '#10B981',
  '#06B6D4',
  '#F97316',
  '#64748B',
]

export const DAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

export const WEEK_TYPE_LABELS: Record<WeekType, string> = {
  all: '每周',
  odd: '单周',
  even: '双周',
}
