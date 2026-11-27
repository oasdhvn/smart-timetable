/**
 * 字体兜底：主源（unpkg）不可达时，延迟 2.4 秒探测，
 * 若 Noto Sans SC 仍未注册成功，再挂一份 Google Fonts 作为备选。
 * 两处都失败时不做任何事，界面退回系统字体栈（雅黑 UI），不影响可用性。
 */
const FALLBACK_HREF =
  'https://fonts.googleapis.com/css2?family=Noto+Sans+SC:wght@400;500;700&display=swap'

export function ensureWebFont(): void {
  if (typeof document === 'undefined' || !('fonts' in document)) return

  const hasFont = () => {
    try {
      return document.fonts.check('400 14px "Noto Sans SC"')
    } catch {
      return false
    }
  }

  window.setTimeout(() => {
    if (hasFont()) return
    if (document.querySelector(`link[href="${FALLBACK_HREF}"]`)) return
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = FALLBACK_HREF
    link.media = 'print'
    link.addEventListener('load', () => {
      link.media = 'all'
    })
    document.head.appendChild(link)
    document.fonts.ready.then(() => {
      if (!hasFont()) {
        document.documentElement.style.setProperty(
          '--font-sans',
          '"Microsoft YaHei UI", "Microsoft YaHei", system-ui, -apple-system, "Segoe UI", Arial, sans-serif'
        )
      }
    })
  }, 2400)
}
