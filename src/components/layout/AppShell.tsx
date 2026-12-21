import { NavLink, Outlet } from 'react-router-dom'
import {
  ChartNoAxesColumnIncreasing,
  CircleCheck,
  House,
  ScanLine,
  Settings2,
  Timer,
} from 'lucide-react'
import { PwaNotice } from '../../pwa/PwaNotice'

export const navigation = [
  { path: '/', label: 'Trang chủ', icon: House },
  { path: '/tasks', label: 'Công việc', icon: CircleCheck },
  { path: '/focus', label: 'Tập trung', icon: Timer, spotlight: true },
  { path: '/statistics', label: 'Thống kê', icon: ChartNoAxesColumnIncreasing },
  { path: '/settings', label: 'Cài đặt', icon: Settings2 },
] as const

export function AppShell() {
  return (
    <div className="ff-shell">
      <a
        href="#ff-main"
        className="ff-skip"
        onClick={(event) => {
          event.preventDefault()
          document.getElementById('ff-main')?.focus()
        }}
      >
        Đến nội dung
      </a>
      <header className="ff-shell-header">
        <NavLink to="/" className="ff-brand" aria-label="FocusFlow, về trang chủ">
          <span className="ff-brand-mark" aria-hidden="true">
            <ScanLine size={20} strokeWidth={2.4} />
          </span>
          <span>
            Focus<span className="ff-brand-end">Flow</span>
          </span>
        </NavLink>
        <span className="ff-shell-badge">
          <span aria-hidden="true" />
          Không gian cá nhân
        </span>
      </header>
      <PwaNotice />
      <main className="ff-main" id="ff-main" tabIndex={-1}>
        <Outlet />
      </main>
      <nav className="ff-nav" aria-label="Điều hướng chính">
        <div className="ff-nav-inner">
          {navigation.map(({ path, label, icon: Icon, ...item }) => (
            <NavLink
              key={path}
              to={path}
              end={path === '/'}
              className={'spotlight' in item ? 'ff-nav-item ff-nav-item--spotlight' : 'ff-nav-item'}
            >
              <span className="ff-nav-icon">
                <Icon size={20} strokeWidth={1.9} aria-hidden="true" />
              </span>
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
