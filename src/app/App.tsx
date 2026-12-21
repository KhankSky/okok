import { lazy, Suspense, useState } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import { AppShell } from '../components/layout/AppShell'
import { Skeleton, ToastProvider } from '../components/ui'
import { FocusRuntimeProvider, FocusScreen, MiniTimer } from '../features/timer/ui'
import { TaskManagementPage } from '../features/tasks'
import { SettingsPage } from '../features/settings'
import { SessionHistoryPage } from '../features/sessions'
import { DashboardPage } from '../features/dashboard'
import { useFocusUi } from '../features/timer/runtime'

const StatisticsPage = lazy(async () => {
  const { StatisticsPage } = await import('../features/statistics')
  return { default: StatisticsPage }
})

export function PageHeading({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string
  title: string
  description?: string
}) {
  return (
    <header className="ff-page-heading">
      <p className="ff-eyebrow">{eyebrow}</p>
      <h1>{title}</h1>
      {description && <p className="ff-page-description">{description}</p>}
    </header>
  )
}

function NotFound() {
  return (
    <div className="ff-page-stack">
      <PageHeading eyebrow="FOCUSFLOW" title="Không tìm thấy trang" />
      <Link to="/" className="ff-button ff-button--secondary">
        Về Trang chủ
      </Link>
    </div>
  )
}

export function App() {
  const [focusGeneration, setFocusGeneration] = useState(0)
  const afterReplacingData = () => {
    useFocusUi.getState().selectTask('')
    setFocusGeneration((current) => current + 1)
  }
  return (
    <ToastProvider>
      <FocusRuntimeProvider key={focusGeneration}>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<DashboardPage />} />
            <Route path="tasks" element={<TaskManagementPage />} />
            <Route path="focus" element={<FocusScreen />} />
            <Route path="history" element={<SessionHistoryPage />} />
            <Route
              path="statistics"
              element={
                <Suspense fallback={<Skeleton label="Đang tải thống kê" />}>
                  <StatisticsPage />
                </Suspense>
              }
            />
            <Route path="settings" element={<SettingsPage onDataReset={afterReplacingData} />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
        <MiniTimer />
      </FocusRuntimeProvider>
    </ToastProvider>
  )
}
