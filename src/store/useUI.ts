import { create } from 'zustand'

interface UIState {
  highlightId: string | null
  setHighlight: (id: string | null) => void
  /** AI 解析出课程后跳转课表页的信号 */
  importSignal: number
  bumpImport: () => void
}

export const useUI = create<UIState>((set) => ({
  highlightId: null,
  setHighlight: (id) => {
    set({ highlightId: id })
    if (id) {
      setTimeout(() => set({ highlightId: null }), 2400)
    }
  },
  importSignal: 0,
  bumpImport: () => set((s) => ({ importSignal: s.importSignal + 1 })),
}))
