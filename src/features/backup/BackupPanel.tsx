import { useState } from 'react'
import { Download, HardDriveDownload, History, ShieldAlert, Trash2 } from 'lucide-react'
import { Button, ConfirmDialog, Input, useToast } from '../../components/ui'
import type { FocusFlowDatabase } from '../../database'
import type { Settings } from '../../types/domain'
import { exportFocusCsv } from './csv'
import { BackupError, type BackupData, readBackupFile, serializeBackup } from './format'
import { createBackup, recordBackupCreated, resetAllData, restoreBackup } from './service'

type BackupAction = 'export' | 'csv' | 'read' | 'restore' | 'reset'

const reminderAgeMs = 7 * 24 * 60 * 60_000
const formatDateTime = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const downloadInBrowser = (filename: string, body: string, type: string) => {
  const url = URL.createObjectURL(new Blob([body], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  try {
    link.click()
  } finally {
    link.remove()
    // Let Safari's download handling consume the object URL before revoking it.
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
  }
}

interface BackupPanelProps {
  db: FocusFlowDatabase
  settings: Settings
  hasActive: boolean
  onDataReset: () => void
  download?: (filename: string, body: string, type: string) => void
}

export function BackupPanel({
  db,
  settings,
  hasActive,
  onDataReset,
  download = downloadInBrowser,
}: BackupPanelProps) {
  const { notify } = useToast()
  const [preview, setPreview] = useState<BackupData | null>(null)
  const [confirm, setConfirm] = useState<'restore' | 'reset' | null>(null)
  const [busy, setBusy] = useState<BackupAction | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [openedAt] = useState(Date.now)

  function run(kind: BackupAction, action: () => Promise<void>) {
    if (busy) return
    setError(null)
    setBusy(kind)
    void action()
      .catch((error: unknown) => {
        if (kind === 'restore' || kind === 'reset') setConfirm(null)
        setError(
          error instanceof BackupError
            ? error.message
            : 'Không thể thực hiện thao tác. Thử lại nhé.',
        )
      })
      .finally(() => setBusy(null))
  }

  function doExport() {
    run('export', async () => {
      const backup = await createBackup(db)
      const json = serializeBackup(backup)
      download(
        `focusflow-backup-${backup.exportedAt.replaceAll(':', '-')}.json`,
        json,
        'application/json;charset=utf-8',
      )
      try {
        await recordBackupCreated(db, Date.parse(backup.exportedAt))
      } catch {
        notify({ text: 'Đã tạo tệp nhưng chưa cập nhật được ngày sao lưu.', tone: 'error' })
        return
      }
      notify({ text: 'Đã tạo bản sao lưu. Hãy giữ tệp ở nơi bạn có thể tìm lại.', tone: 'success' })
    })
  }

  function doCsv() {
    run('csv', async () => {
      const sessions = await db.sessions.toArray()
      const stamp = new Date().toISOString().replaceAll(':', '-')
      download(`focusflow-history-${stamp}.csv`, exportFocusCsv(sessions), 'text/csv;charset=utf-8')
      notify({ text: 'Đã tạo tệp CSV lịch sử tập trung.', tone: 'success' })
    })
  }

  const lastBackup = settings.lastBackupAt
  const needsBackup = lastBackup === null || openedAt - lastBackup >= reminderAgeMs

  return (
    <section className="ff-settings-card" aria-labelledby="ff-backup-title">
      <header className="ff-settings-section-title">
        <span className="ff-settings-icon">
          <HardDriveDownload size={19} aria-hidden="true" />
        </span>
        <h2 id="ff-backup-title">Sao lưu &amp; dữ liệu</h2>
      </header>
      <p className="ff-settings-copy">
        Dữ liệu chỉ lưu trên thiết bị này và có thể mất nếu bạn xóa dữ liệu website hoặc trình duyệt
        thu hồi dung lượng.
      </p>
      <div className="ff-settings-backup-date">
        <History size={17} aria-hidden="true" />
        <span>
          Lần tạo bản sao lưu: {lastBackup === null ? 'Chưa có' : formatDateTime.format(lastBackup)}
        </span>
      </div>
      {needsBackup && (
        <p className="ff-settings-note">
          Nên tạo một bản sao lưu ít nhất mỗi tuần nếu bạn dùng ứng dụng thường xuyên.
        </p>
      )}
      <p className="ff-settings-copy">
        JSON giữ dự án, công việc, lịch sử, cài đặt và số phiên trong chu kỳ. Không chuyển bộ đếm
        đang chạy sang thiết bị khác.
      </p>
      {hasActive && (
        <p className="ff-settings-note">
          <ShieldAlert size={17} aria-hidden="true" /> Hãy kết thúc phiên hiện tại trước khi sao lưu
          JSON, khôi phục hoặc xóa dữ liệu, kể cả khi phiên đang tạm dừng.
        </p>
      )}
      <div className="ff-settings-actions">
        <Button
          variant="secondary"
          onClick={doExport}
          busy={busy === 'export'}
          disabled={hasActive || Boolean(busy)}
        >
          <Download size={17} aria-hidden="true" /> Xuất JSON
        </Button>
        <Button variant="secondary" onClick={doCsv} busy={busy === 'csv'} disabled={Boolean(busy)}>
          <Download size={17} aria-hidden="true" /> Xuất lịch sử CSV
        </Button>
      </div>
      <Input
        label="Chọn tệp JSON để khôi phục"
        type="file"
        accept=".json,application/json"
        hint="Tối đa 16 MiB. Chọn tệp chỉ mở bản xem trước, chưa thay đổi dữ liệu."
        disabled={Boolean(busy) || hasActive}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (!file) return
          setPreview(null)
          run('read', async () => setPreview(await readBackupFile(file)))
        }}
      />
      {preview && (
        <section className="ff-settings-preview" aria-label="Xem trước bản sao lưu">
          <h3>Xem trước bản sao lưu</h3>
          <p>
            {preview.projects.length} dự án · {preview.tasks.length} công việc ·{' '}
            {preview.sessions.length} phiên.
          </p>
          <p>
            Tạo lúc {formatDateTime.format(new Date(preview.exportedAt))}. Dữ liệu hiện tại sẽ bị
            thay thế.
          </p>
          <div className="ff-settings-actions">
            <Button variant="ghost" onClick={() => setPreview(null)} disabled={Boolean(busy)}>
              Bỏ qua
            </Button>
            <Button
              variant="danger"
              onClick={() => setConfirm('restore')}
              disabled={Boolean(busy) || hasActive}
            >
              Khôi phục từ tệp
            </Button>
          </div>
        </section>
      )}
      <div className="ff-settings-danger">
        <Button
          variant="danger"
          onClick={() => setConfirm('reset')}
          disabled={Boolean(busy) || hasActive}
        >
          <Trash2 size={17} aria-hidden="true" /> Xóa toàn bộ dữ liệu
        </Button>
      </div>
      {error && (
        <p className="ff-field-error" role="alert">
          {error}
        </p>
      )}
      {confirm && (
        <ConfirmDialog
          open
          title={confirm === 'restore' ? 'Thay thế dữ liệu hiện tại?' : 'Xóa toàn bộ dữ liệu?'}
          description={
            confirm === 'restore'
              ? 'Tất cả dự án, công việc, phiên và cài đặt hiện tại sẽ được thay bằng bản sao lưu. Hãy xuất bản sao dữ liệu hiện tại trước nếu còn cần.'
              : 'Toàn bộ dự án, công việc, phiên và cài đặt trên thiết bị này sẽ bị xóa. Bạn chỉ có thể khôi phục nếu còn tệp JSON đã sao lưu.'
          }
          confirmLabel={confirm === 'restore' ? 'Thay thế dữ liệu' : 'Xóa dữ liệu'}
          destructive
          busy={Boolean(busy)}
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            const next = confirm
            run(next, async () => {
              if (next === 'restore' && preview) {
                await restoreBackup(db, preview)
                notify({ text: 'Đã khôi phục bản sao lưu.', tone: 'success' })
              } else if (next === 'reset') {
                await resetAllData(db)
                notify({ text: 'Đã xóa dữ liệu trên thiết bị này.', tone: 'success' })
              } else {
                throw new BackupError('Hãy chọn lại tệp bản sao lưu.')
              }
              setPreview(null)
              setConfirm(null)
              onDataReset()
            })
          }}
        />
      )}
    </section>
  )
}
