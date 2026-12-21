import { type FormEvent, useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import { Clock3, Database, RotateCcw, Settings2, Volume2 } from 'lucide-react'
import {
  Button,
  ConfirmDialog,
  ErrorState,
  Input,
  Skeleton,
  Toggle,
  useToast,
} from '../../components/ui'
import { createDefaultSettings } from '../../constants/defaults'
import { ACTIVE_SLOT, type FocusFlowDatabase, getDatabase } from '../../database'
import type { Settings } from '../../types/domain'
import { BackupPanel } from '../backup/BackupPanel'
import { type Preferences, resetPreferences, savePreferences } from './preferences'
import './settings.css'

interface SettingsData {
  value: Settings
  active: boolean
}
type LoadState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: SettingsData }

function useSettingsData(db: FocusFlowDatabase, attempt: number) {
  const [state, setState] = useState<LoadState>({ status: 'loading' })
  useEffect(() => {
    const source = liveQuery(() =>
      db.transaction('r', [db.settings, db.activeSession], async () => {
        const [settings, active] = await Promise.all([
          db.settings.get('settings'),
          db.activeSession.get(ACTIVE_SLOT),
        ])
        return { value: settings ?? createDefaultSettings(0), active: Boolean(active) }
      }),
    )
    const subscription = source.subscribe({
      next: (data) => setState({ status: 'ready', data }),
      error: () => setState({ status: 'error' }),
    })
    return () => subscription.unsubscribe()
  }, [db, attempt])
  return state
}

interface Draft {
  focus: string
  short: string
  long: string
  interval: string
  goal: string
  autoStartFocus: boolean
  autoStartBreak: boolean
  soundEnabled: boolean
  volume: number
  wakeLockEnabled: boolean
}

type NumericField = 'focus' | 'short' | 'long' | 'interval' | 'goal'
type DraftError = Partial<Record<NumericField, string>>

function draftFromSettings(settings: Settings): Draft {
  return {
    focus: String(settings.focusDurationSeconds / 60),
    short: String(settings.shortBreakDurationSeconds / 60),
    long: String(settings.longBreakDurationSeconds / 60),
    interval: String(settings.longBreakInterval),
    goal: String(settings.dailyGoal),
    autoStartFocus: settings.autoStartFocus,
    autoStartBreak: settings.autoStartBreak,
    soundEnabled: settings.soundEnabled,
    volume: Math.round(settings.soundVolume * 100),
    wakeLockEnabled: settings.wakeLockEnabled,
  }
}

function parseDraft(
  draft: Draft,
  settings: Settings,
): { value: Preferences | null; errors: DraftError } {
  const errors: DraftError = {}
  function count(field: NumericField, max: number) {
    const value = Number(draft[field])
    if (!draft[field].trim() || !Number.isSafeInteger(value) || value < 1 || value > max) {
      errors[field] = `Nhập số nguyên từ 1 đến ${max}.`
    }
    return value
  }
  // Preserve an existing sub-minute precision value if the user only adjusts another field.
  function duration(field: 'focus' | 'short' | 'long', seconds: number) {
    return draft[field] === String(seconds / 60) ? seconds : count(field, 240) * 60
  }
  const value: Preferences = {
    focusDurationSeconds: duration('focus', settings.focusDurationSeconds),
    shortBreakDurationSeconds: duration('short', settings.shortBreakDurationSeconds),
    longBreakDurationSeconds: duration('long', settings.longBreakDurationSeconds),
    longBreakInterval: count('interval', 999),
    dailyGoal: count('goal', 999),
    autoStartFocus: draft.autoStartFocus,
    autoStartBreak: draft.autoStartBreak,
    soundEnabled: draft.soundEnabled,
    soundVolume: draft.volume / 100,
    wakeLockEnabled: draft.wakeLockEnabled,
  }
  return { value: Object.keys(errors).length ? null : value, errors }
}

function PreferencesEditor({ db, settings }: { db: FocusFlowDatabase; settings: Settings }) {
  const { notify } = useToast()
  const [override, setOverride] = useState<Draft | null>(null)
  const [errors, setErrors] = useState<DraftError>({})
  const [saving, setSaving] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [error, setError] = useState(false)
  const draft = override ?? draftFromSettings(settings)

  function change<K extends keyof Draft>(key: K, value: Draft[K]) {
    setOverride({ ...draft, [key]: value })
  }

  function adjustFocus(delta: -5 | 5) {
    const typed = Number(draft.focus)
    const current =
      draft.focus.trim() && Number.isFinite(typed)
        ? Math.round(typed)
        : Math.round(settings.focusDurationSeconds / 60)
    change('focus', String(Math.max(1, Math.min(240, current + delta))))
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || resetting) return
    const parsed = parseDraft(draft, settings)
    setErrors(parsed.errors)
    if (!parsed.value) return
    setError(false)
    setSaving(true)
    void savePreferences(db, parsed.value)
      .then(() => {
        setOverride(null)
        notify({ text: 'Đã lưu cài đặt.', tone: 'success' })
      })
      .catch(() => setError(true))
      .finally(() => setSaving(false))
  }

  function confirmReset() {
    if (resetting) return
    setResetting(true)
    setError(false)
    void resetPreferences(db)
      .then(() => {
        setOverride(null)
        setErrors({})
        notify({ text: 'Đã đặt lại cài đặt mặc định.', tone: 'success' })
      })
      .catch(() => setError(true))
      .finally(() => {
        setResetting(false)
        setResetOpen(false)
      })
  }

  const durationFields = [
    { key: 'short', label: 'Nghỉ ngắn (phút)' },
    { key: 'long', label: 'Nghỉ dài (phút)' },
    { key: 'interval', label: 'Chu kỳ nghỉ dài (Pomodoro)' },
    { key: 'goal', label: 'Mục tiêu mỗi ngày (Pomodoro)' },
  ] as const

  return (
    <form className="ff-settings-form" onSubmit={save} noValidate>
      <section className="ff-settings-card" aria-labelledby="ff-settings-timer">
        <header className="ff-settings-section-title">
          <span className="ff-settings-icon">
            <Clock3 size={19} aria-hidden="true" />
          </span>
          <h2 id="ff-settings-timer">Bộ đếm Pomodoro</h2>
        </header>
        <p className="ff-settings-copy">Thay đổi thời lượng chỉ áp dụng từ phiên tiếp theo.</p>
        <div className="ff-settings-grid">
          <div className="ff-settings-focus-duration">
            <Input
              label="Tập trung (phút)"
              type="number"
              inputMode="numeric"
              min={1}
              max={240}
              step={1}
              value={draft.focus}
              onChange={(event) => change('focus', event.target.value)}
              error={errors.focus}
            />
            <div
              className="ff-settings-duration-actions"
              role="group"
              aria-label="Chỉnh nhanh thời lượng tập trung"
            >
              <Button
                type="button"
                variant="secondary"
                aria-label="Giảm 5 phút"
                disabled={Boolean(draft.focus.trim()) && Number(draft.focus) <= 1}
                onClick={() => adjustFocus(-5)}
              >
                −5 phút
              </Button>
              <Button
                type="button"
                variant="secondary"
                aria-label="Tăng 5 phút"
                disabled={Boolean(draft.focus.trim()) && Number(draft.focus) >= 240}
                onClick={() => adjustFocus(5)}
              >
                +5 phút
              </Button>
            </div>
          </div>
          {durationFields.map(({ key, label }) => (
            <Input
              key={key}
              label={label}
              type="number"
              inputMode="numeric"
              min={1}
              max={key === 'interval' || key === 'goal' ? 999 : 240}
              step={1}
              value={draft[key]}
              onChange={(event) => change(key, event.target.value)}
              error={errors[key]}
            />
          ))}
        </div>
        <Toggle
          checked={draft.autoStartFocus}
          label="Tự bắt đầu phiên tập trung"
          hint="Sau khi kết thúc một phiên nghỉ."
          onChange={(event) => change('autoStartFocus', event.target.checked)}
        />
        <Toggle
          checked={draft.autoStartBreak}
          label="Tự bắt đầu nghỉ"
          hint="Sau khi hoàn thành phiên tập trung."
          onChange={(event) => change('autoStartBreak', event.target.checked)}
        />
      </section>
      <section className="ff-settings-card" aria-labelledby="ff-settings-device">
        <header className="ff-settings-section-title">
          <span className="ff-settings-icon">
            <Volume2 size={19} aria-hidden="true" />
          </span>
          <h2 id="ff-settings-device">Âm thanh &amp; màn hình</h2>
        </header>
        <Toggle
          checked={draft.soundEnabled}
          label="Âm thanh khi hết giờ"
          hint="Có thể không phát nếu iPhone khóa màn hình hoặc tạm ngưng ứng dụng."
          onChange={(event) => change('soundEnabled', event.target.checked)}
        />
        <Input
          label={`Âm lượng (${draft.volume}%)`}
          type="range"
          min={0}
          max={100}
          step={1}
          value={draft.volume}
          className="ff-settings-volume"
          disabled={!draft.soundEnabled}
          onChange={(event) => change('volume', Number(event.target.value))}
        />
        <Toggle
          checked={draft.wakeLockEnabled}
          label="Giữ màn hình sáng khi đang chạy"
          hint="Chỉ hoạt động khi trình duyệt hỗ trợ và ứng dụng đang mở."
          onChange={(event) => change('wakeLockEnabled', event.target.checked)}
        />
      </section>
      {error && (
        <p className="ff-field-error" role="alert">
          Chưa lưu được cài đặt. Thử lại nhé.
        </p>
      )}
      <div className="ff-settings-actions">
        <Button
          variant="secondary"
          disabled={saving || resetting}
          onClick={() => setResetOpen(true)}
        >
          <RotateCcw size={17} aria-hidden="true" /> Đặt lại mặc định
        </Button>
        <Button type="submit" busy={saving} disabled={resetting || !override}>
          Lưu cài đặt
        </Button>
      </div>
      {resetOpen && (
        <ConfirmDialog
          open
          title="Đặt lại cài đặt?"
          description="Khôi phục thời lượng, mục tiêu, tự bắt đầu, âm thanh và màn hình mặc định. Dự án, công việc và lịch sử được giữ nguyên."
          confirmLabel="Đặt lại cài đặt"
          busy={resetting}
          onClose={() => setResetOpen(false)}
          onConfirm={confirmReset}
        />
      )}
    </form>
  )
}

function PersistentStorage() {
  const [availability, setAvailability] = useState<
    'unknown' | 'allowed' | 'default' | 'unsupported' | 'denied'
  >('unknown')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const storage = navigator.storage
    let mounted = true
    if (!storage?.persist || !storage.persisted) {
      // Resolve asynchronously so this callback also has a single cleanup path.
      void Promise.resolve().then(() => {
        if (mounted) setAvailability('unsupported')
      })
    } else {
      void storage
        .persisted()
        .then((persistent) => {
          if (mounted) setAvailability(persistent ? 'allowed' : 'default')
        })
        .catch(() => {
          if (mounted) setAvailability('unsupported')
        })
    }
    return () => {
      mounted = false
    }
  }, [])

  function request() {
    const storage = navigator.storage
    if (!storage?.persist) return
    setBusy(true)
    void storage
      .persist()
      .then((persistent) => setAvailability(persistent ? 'allowed' : 'denied'))
      .catch(() => setAvailability('denied'))
      .finally(() => setBusy(false))
  }

  const description =
    availability === 'allowed'
      ? 'Trình duyệt đã cấp quyền lưu trữ bền vững. Việc xóa dữ liệu website vẫn có thể xóa dữ liệu của ứng dụng.'
      : availability === 'unsupported'
        ? 'Trình duyệt này không cho phép ứng dụng yêu cầu lưu trữ bền vững. Hãy giữ bản sao lưu JSON.'
        : availability === 'denied'
          ? 'Trình duyệt chưa cấp quyền. Hãy tiếp tục sao lưu JSON định kỳ.'
          : 'Bạn có thể yêu cầu trình duyệt hạn chế tự động thu hồi dữ liệu của ứng dụng.'

  return (
    <section className="ff-settings-card" aria-labelledby="ff-persistent-title">
      <header className="ff-settings-section-title">
        <span className="ff-settings-icon">
          <Database size={19} aria-hidden="true" />
        </span>
        <h2 id="ff-persistent-title">Bộ nhớ thiết bị</h2>
      </header>
      <p className="ff-settings-copy" role="status">
        {description}
      </p>
      {(availability === 'default' || availability === 'denied') && (
        <Button variant="secondary" busy={busy} onClick={request}>
          Yêu cầu lưu trữ bền vững
        </Button>
      )}
    </section>
  )
}

export function SettingsPage({
  db: selectedDb,
  onDataReset,
}: {
  db?: FocusFlowDatabase
  onDataReset?: () => void
} = {}) {
  const db = selectedDb ?? getDatabase()
  const [attempt, setAttempt] = useState(0)
  const [editRevision, setEditRevision] = useState(0)
  const state = useSettingsData(db, attempt)

  function afterReplacingData() {
    setEditRevision((value) => value + 1)
    onDataReset?.()
  }

  return (
    <div className="ff-page-stack ff-settings">
      <header className="ff-page-heading">
        <p className="ff-eyebrow">
          <Settings2 size={14} aria-hidden="true" /> TÙY CHỈNH
        </p>
        <h1>Cài đặt</h1>
        <p className="ff-page-description">Chọn nhịp tập trung và giữ bản sao dữ liệu của bạn.</p>
      </header>
      {state.status === 'loading' && <Skeleton label="Đang tải cài đặt" />}
      {state.status === 'error' && (
        <ErrorState
          description="Không đọc được cài đặt trên thiết bị."
          action={<Button onClick={() => setAttempt((value) => value + 1)}>Thử lại</Button>}
        />
      )}
      {state.status === 'ready' && (
        <>
          <PreferencesEditor key={editRevision} db={db} settings={state.data.value} />
          <BackupPanel
            db={db}
            settings={state.data.value}
            hasActive={state.data.active}
            onDataReset={afterReplacingData}
          />
          <PersistentStorage />
        </>
      )}
    </div>
  )
}
