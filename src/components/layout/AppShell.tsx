import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { IconCalendar, IconChart, IconSettings, IconSparkles } from '../icons'
import { ToastHost } from './Toast'
import './layout.css'

const NAV = [
  { to: '/timetable', label: '课表', icon: IconCalendar },
  { to: '/stats', label: '统计', icon: IconChart },
  { to: '/ai', label: '助手', icon: IconSparkles },
  { to: '/settings', label: '设置', icon: IconSettings },
]

export function AppShell() {
  const location = useLocation()
  const current = NAV.find((n) => location.pathname.startsWith(n.to))

  return (
    <div className="shell">
      <aside className="shell__rail glass">
        <div className="shell__brand" title="智能课表">
          <span className="shell__brand-mark">课</span>
        </div>
        <nav className="shell__nav">
          {NAV.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `shell__link${isActive ? ' is-active' : ''}`}
              >
                <Icon size={20} />
                <span>{item.label}</span>
              </NavLink>
            )
          })}
        </nav>
        <div className="shell__foot">
          <span className="tiny">v1.0</span>
        </div>
      </aside>

      <main className="shell__main">
        <header className="shell__topbar">
          <h1 className="shell__title">{current?.label ?? '智能课表'}</h1>
          <span className="shell__sub">截图即课表，课表会说话</span>
        </header>
        <div className="shell__content">
          <div className="shell__view">
            <Outlet />
          </div>
        </div>
      </main>

      <nav className="shell__tabbar glass">
        {NAV.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `shell__tab${isActive ? ' is-active' : ''}`}
            >
              <Icon size={20} />
              <span>{item.label}</span>
            </NavLink>
          )
        })}
      </nav>

      <ToastHost />
    </div>
  )
}
