/**
 * 入场动画只播一次：切回页面时直接呈现，避免「重新加载」的错觉。
 * 用模块级 Set 记录，刷新页面后重置。
 *
 * 拆成「判断」与「标记」两步，是因为 StrictMode 下 useState 初始化函数会被调用两次，
 * 若在判断时顺手写入，第二次就会误判成「已访问过」而跳过动画。
 */
const played = new Set<string>()

export function isFirstVisit(key: string): boolean {
  return !played.has(key)
}

export function markVisited(key: string): void {
  played.add(key)
}
