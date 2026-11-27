import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Course, Semester, SectionTime } from '../lib/types'
import { COURSE_COLORS } from '../lib/types'
import {
  DEFAULT_SECTION_TIMES,
  createId,
  parseDate,
  toDateKey,
  todayDayOfWeek,
} from '../lib/weeks'

function mondayOfThisWeek(): string {
  const now = new Date()
  const day = todayDayOfWeek(now)
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  monday.setDate(monday.getDate() - (day - 1))
  return toDateKey(monday)
}

function makeSemester(name: string): Semester {
  return {
    id: createId('sem'),
    name,
    startDate: mondayOfThisWeek(),
    totalWeeks: 20,
    sectionsPerDay: 12,
    sectionTimes: DEFAULT_SECTION_TIMES.map((s) => ({ ...s })),
    createdAt: Date.now(),
  }
}

export interface AppState {
  semesters: Semester[]
  activeId: string
  courses: Course[]
  nickname: string

  activeSemester: () => Semester
  coursesOfActive: () => Course[]

  addSemester: (name: string) => Semester
  updateSemester: (id: string, patch: Partial<Semester>) => void
  removeSemester: (id: string) => void
  setActive: (id: string) => void
  setSectionTimes: (id: string, times: SectionTime[]) => void

  addCourse: (course: Omit<Course, 'id' | 'createdAt'>) => Course
  addCourses: (courses: Array<Omit<Course, 'id' | 'createdAt'>>) => number
  updateCourse: (id: string, patch: Partial<Course>) => void
  removeCourse: (id: string) => void
  clearCourses: (semesterId: string) => void

  replaceAll: (data: { semesters: Semester[]; activeId: string; courses: Course[] }) => void
  setNickname: (name: string) => void
  nextColor: () => string
}

const initialSemester = makeSemester('2026 秋')

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      semesters: [initialSemester],
      activeId: initialSemester.id,
      courses: [],
      nickname: '',

      activeSemester: () => {
        const { semesters, activeId } = get()
        return semesters.find((s) => s.id === activeId) ?? semesters[0] ?? initialSemester
      },

      coursesOfActive: () => {
        const { courses } = get()
        const semester = get().activeSemester()
        return courses.filter((c) => c.semesterId === semester.id)
      },

      addSemester: (name) => {
        const semester = makeSemester(name)
        set((state) => ({
          semesters: [...state.semesters, semester],
          activeId: semester.id,
        }))
        return semester
      },

      updateSemester: (id, patch) =>
        set((state) => ({
          semesters: state.semesters.map((s) => (s.id === id ? { ...s, ...patch } : s)),
        })),

      removeSemester: (id) =>
        set((state) => {
          const rest = state.semesters.filter((s) => s.id !== id)
          if (!rest.length) return state
          return {
            semesters: rest,
            activeId: state.activeId === id ? rest[0].id : state.activeId,
            courses: state.courses.filter((c) => c.semesterId !== id),
          }
        }),

      setActive: (id) => set({ activeId: id }),

      setSectionTimes: (id, times) =>
        set((state) => ({
          semesters: state.semesters.map((s) =>
            s.id === id ? { ...s, sectionTimes: times, sectionsPerDay: times.length } : s
          ),
        })),

      addCourse: (course) => {
        const created: Course = { ...course, id: createId('course'), createdAt: Date.now() }
        set((state) => ({ courses: [...state.courses, created] }))
        return created
      },

      addCourses: (list) => {
        const created = list.map((course) => ({
          ...course,
          id: createId('course'),
          createdAt: Date.now(),
        }))
        set((state) => ({ courses: [...state.courses, ...created] }))
        return created.length
      },

      updateCourse: (id, patch) =>
        set((state) => ({
          courses: state.courses.map((c) => (c.id === id ? { ...c, ...patch } : c)),
        })),

      removeCourse: (id) =>
        set((state) => ({ courses: state.courses.filter((c) => c.id !== id) })),

      clearCourses: (semesterId) =>
        set((state) => ({ courses: state.courses.filter((c) => c.semesterId !== semesterId) })),

      replaceAll: (data) =>
        set({
          semesters: data.semesters.length ? data.semesters : [initialSemester],
          activeId: data.activeId,
          courses: data.courses,
        }),

      setNickname: (name) => set({ nickname: name }),

      nextColor: () => {
        const used = get().coursesOfActive().map((c) => c.color)
        return COURSE_COLORS.find((c) => !used.includes(c)) ?? COURSE_COLORS[used.length % 8]
      },
    }),
    {
      name: 'smart-timetable:app',
      version: 1,
      partialize: (state) => ({
        semesters: state.semesters,
        activeId: state.activeId,
        courses: state.courses,
        nickname: state.nickname,
      }),
    }
  )
)

export function semesterStartTs(semester: Semester): number {
  return parseDate(semester.startDate).getTime()
}
