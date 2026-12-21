import type { ReactNode } from 'react'
import { Link, Route, Routes } from 'react-router-dom'
import {
  ArrowRight,
  ChartNoAxesColumnIncreasing,
  CircleCheck,
  Settings2,
  Timer,
} from 'lucide-react'
import { AppShell } from '../components/layout/AppShell'
import { EmptyState, ToastProvider } from '../components/ui'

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

function Home() {
  return (
    <div className="ff-page-stack">
      <PageHeading
        eyebrow="NHỊP LÀM VIỆC CỦA BẠN"
        title="FocusFlow"
        description="Chọn một việc. Dành một phiên thật sự tập trung."
      />
      <section className="ff-home-feature" aria-labelledby="ff-home-focus-heading">
        <div className="ff-home-feature-top">
          <span className="ff-home-feature-icon">
            <Timer size={22} aria-hidden="true" />
          </span>
          <span className="ff-home-chip">POMODORO</span>
        </div>
        <h2 id="ff-home-focus-heading">Không gian tập trung</h2>
        <p>Dành trọn sự chú ý cho việc trước mắt.</p>
        <Link className="ff-button ff-button--primary" to="/focus">
          Đến màn hình tập trung <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </section>
      <section className="ff-home-links" aria-label="Truy cập nhanh">
        <Link to="/tasks">
          <CircleCheck size={20} aria-hidden="true" />
          <span>Công việc</span>
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
        <Link to="/statistics">
          <ChartNoAxesColumnIncreasing size={20} aria-hidden="true" />
          <span>Thống kê</span>
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </section>
    </div>
  )
}

function FeatureEntry({
  eyebrow,
  title,
  description,
  icon,
}: {
  eyebrow: string
  title: string
  description: string
  icon: ReactNode
}) {
  return (
    <div className="ff-page-stack">
      <PageHeading eyebrow={eyebrow} title={title} />
      <EmptyState title="Chưa có mục để hiển thị" description={description} icon={icon} />
    </div>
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
  return (
    <ToastProvider>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<Home />} />
          <Route
            path="tasks"
            element={
              <FeatureEntry
                eyebrow="KẾ HOẠCH"
                title="Công việc"
                description="Nơi xem những việc bạn muốn hoàn thành."
                icon={<CircleCheck size={24} />}
              />
            }
          />
          <Route
            path="focus"
            element={
              <FeatureEntry
                eyebrow="POMODORO"
                title="Tập trung"
                description="Nơi dành riêng cho những phiên tập trung."
                icon={<Timer size={24} />}
              />
            }
          />
          <Route
            path="statistics"
            element={
              <FeatureEntry
                eyebrow="TIẾN ĐỘ"
                title="Thống kê"
                description="Số liệu sẽ phản ánh các phiên bạn thực hiện."
                icon={<ChartNoAxesColumnIncreasing size={24} />}
              />
            }
          />
          <Route
            path="settings"
            element={
              <FeatureEntry
                eyebrow="TÙY CHỈNH"
                title="Cài đặt"
                description="Nơi quản lý tùy chọn của FocusFlow."
                icon={<Settings2 size={24} />}
              />
            }
          />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </ToastProvider>
  )
}
