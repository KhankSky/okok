import { CloudOff, Download, X } from 'lucide-react'
import { useState } from 'react'
import { type PwaStatus, usePwaStatus } from './registration'
import './notice.css'

const textByStatus: Partial<Record<PwaStatus, { title: string; detail: string }>> = {
  'offline-ready': {
    title: 'Đã sẵn sàng dùng ngoại tuyến',
    detail: 'Bạn có thể mở lại FocusFlow khi không có mạng.',
  },
  'update-waiting': {
    title: 'FocusFlow có bản mới',
    detail: 'Xong phiên tập trung, hãy đóng mọi cửa sổ FocusFlow rồi mở lại để cập nhật.',
  },
  unavailable: {
    title: 'Chưa thiết lập được chế độ ngoại tuyến',
    detail: 'Bạn vẫn có thể dùng app. Thử mở lại khi có mạng ổn định.',
  },
}

export function PwaNotice() {
  const status = usePwaStatus()
  const [dismissed, setDismissed] = useState<PwaStatus>()
  const text = textByStatus[status]
  if (!text || status === dismissed) return null
  const Icon = status === 'unavailable' ? CloudOff : Download

  return (
    <aside className="focusflow-pwa-notice" aria-label="Thông báo ứng dụng">
      <Icon aria-hidden className="focusflow-pwa-notice-icon" size={20} />
      <div role="status" aria-live="polite">
        <strong>{text.title}</strong>
        <p>{text.detail}</p>
      </div>
      <button type="button" onClick={() => setDismissed(status)} aria-label="Đóng thông báo">
        <X aria-hidden size={20} />
      </button>
    </aside>
  )
}
