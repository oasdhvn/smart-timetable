import { create } from 'zustand'

export interface ToastItem {
  id: string
  text: string
  type: 'info' | 'success' | 'error'
}

interface ToastState {
  items: ToastItem[]
  push: (text: string, type?: ToastItem['type']) => void
  dismiss: (id: string) => void
}

export const useToast = create<ToastState>((set) => ({
  items: [],
  push: (text, type = 'info') => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    set((state) => ({ items: [...state.items, { id, text, type }] }))
    setTimeout(() => {
      set((state) => ({ items: state.items.filter((i) => i.id !== id) }))
    }, 3200)
  },
  dismiss: (id) => set((state) => ({ items: state.items.filter((i) => i.id !== id) })),
}))

export function toast(text: string, type: ToastItem['type'] = 'info'): void {
  useToast.getState().push(text, type)
}
