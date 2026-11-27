import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppShell } from './components/layout/AppShell'
import { TimetablePage } from './pages/Timetable'
import { StatsPage } from './pages/Stats'
import { AIPage } from './pages/AI'
import { SettingsPage } from './pages/Settings'

export function App() {
  return (
    <HashRouter>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Navigate to="/timetable" replace />} />
          <Route path="/timetable" element={<TimetablePage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/ai" element={<AIPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/timetable" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}
