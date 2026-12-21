import { type FormEvent, useState } from 'react'
import { Check } from 'lucide-react'
import { BottomSheet, Button, Input, Select, Textarea } from '../../components/ui'
import { isLocalDate } from '../../database'
import type { Priority, Project, Task } from '../../types/domain'
import {
  colorForProject,
  defaultProjectColor,
  defaultProjectIcon,
  projectColors,
  projectIcons,
} from '../projects/model'
import { priorityNames } from './queries'

interface FormBase {
  busy: boolean
  onClose: () => void
}

export function ProjectEditor({
  initial,
  busy,
  onClose,
  onSave,
}: FormBase & { initial: Project | null; onSave: (project: Project) => Promise<void> }) {
  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [color, setColor] = useState(initial?.color ?? defaultProjectColor)
  const [icon, setIcon] = useState(initial?.icon ?? defaultProjectIcon)
  const [nameError, setNameError] = useState<string>()
  const [submitFailed, setSubmitFailed] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    if (!name.trim()) {
      setNameError('Nhập tên dự án.')
      return
    }
    setSubmitFailed(false)
    const now = Math.max(Date.now(), initial?.updatedAt ?? 0)
    try {
      await onSave({
        id: initial?.id ?? crypto.randomUUID(),
        name: name.trim(),
        description: description.trim(),
        color: colorForProject(color),
        icon,
        archivedAt: initial?.archivedAt ?? null,
        createdAt: initial?.createdAt ?? now,
        updatedAt: now,
      })
    } catch {
      setSubmitFailed(true)
    }
  }

  return (
    <BottomSheet
      open
      title={initial ? 'Sửa dự án' : 'Tạo dự án'}
      onClose={onClose}
      dismissible={!busy}
    >
      <form className="ff-work-form" onSubmit={(event) => void submit(event)}>
        <Input
          label="Tên dự án"
          value={name}
          onChange={(event) => {
            setName(event.target.value)
            setNameError(undefined)
          }}
          maxLength={120}
          error={nameError}
          placeholder="Ví dụ: Đồ án"
        />
        <Textarea
          label="Mô tả dự án"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={2_000}
          rows={3}
        />
        <fieldset className="ff-work-picker">
          <legend>Màu dự án</legend>
          <div className="ff-work-picker-options">
            {projectColors.map((option) => (
              <label key={option.value} className="ff-work-picker-item" title={option.label}>
                <input
                  type="radio"
                  name="project-color"
                  aria-label={option.label}
                  checked={color === option.value}
                  onChange={() => setColor(option.value)}
                />
                <span className="ff-work-swatch" style={{ backgroundColor: option.value }}>
                  {color === option.value && <Check size={17} aria-hidden="true" />}
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className="ff-work-picker">
          <legend>Biểu tượng dự án</legend>
          <div className="ff-work-picker-options">
            {projectIcons.map((option) => {
              const Icon = option.icon
              return (
                <label key={option.value} className="ff-work-picker-item" title={option.label}>
                  <input
                    type="radio"
                    name="project-icon"
                    aria-label={option.label}
                    checked={icon === option.value}
                    onChange={() => setIcon(option.value)}
                  />
                  <span className="ff-work-picker-symbol">
                    <Icon size={20} aria-hidden="true" />
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>
        {submitFailed && (
          <p role="alert" className="ff-field-error">
            Chưa lưu được dự án. Thử lại nhé.
          </p>
        )}
        <div className="ff-work-form-actions">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button type="submit" busy={busy}>
            {initial ? 'Lưu dự án' : 'Tạo dự án'}
          </Button>
        </div>
      </form>
    </BottomSheet>
  )
}

export function TaskEditor({
  initial,
  selectedProject,
  projects,
  busy,
  onClose,
  onSave,
}: FormBase & {
  initial: Task | null
  selectedProject: string | null
  projects: Project[]
  onSave: (task: Task) => Promise<void>
}) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [projectId, setProjectId] = useState(
    initial ? (initial.projectId ?? '') : (selectedProject ?? ''),
  )
  const [description, setDescription] = useState(initial?.description ?? '')
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [priority, setPriority] = useState<Priority>(initial?.priority ?? 'P4')
  const [estimated, setEstimated] = useState(String(initial?.estimatedPomodoros ?? 0))
  const [scheduledDate, setScheduledDate] = useState(initial?.scheduledDate ?? '')
  const [errors, setErrors] = useState<{ title?: string; estimated?: string; date?: string }>({})
  const [submitFailed, setSubmitFailed] = useState(false)
  const selectedStillExists = !projectId || projects.some((project) => project.id === projectId)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const next: typeof errors = {}
    if (!title.trim()) next.title = 'Nhập tên công việc.'
    const pomodoros = estimated.trim() ? Number(estimated) : 0
    if (!Number.isSafeInteger(pomodoros) || pomodoros < 0 || pomodoros > 999) {
      next.estimated = 'Nhập số nguyên từ 0 đến 999.'
    }
    if (scheduledDate && !isLocalDate(scheduledDate)) next.date = 'Chọn ngày hợp lệ.'
    setErrors(next)
    if (Object.keys(next).length || !selectedStillExists) return
    setSubmitFailed(false)
    const now = Math.max(Date.now(), initial?.updatedAt ?? 0)
    try {
      await onSave({
        id: initial?.id ?? crypto.randomUUID(),
        title: title.trim(),
        projectId: projectId || null,
        description: description.trim(),
        notes: notes.trim(),
        priority,
        estimatedPomodoros: pomodoros,
        scheduledDate: scheduledDate || null,
        status: initial?.status ?? 'OPEN',
        completedAt: initial?.completedAt ?? null,
        createdAt: initial?.createdAt ?? now,
        updatedAt: now,
      })
    } catch {
      setSubmitFailed(true)
    }
  }

  return (
    <BottomSheet
      open
      title={initial ? 'Sửa công việc' : 'Tạo công việc'}
      onClose={onClose}
      dismissible={!busy}
    >
      <form className="ff-work-form" onSubmit={(event) => void submit(event)} noValidate>
        <Input
          label="Tên công việc"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          error={errors.title}
          maxLength={120}
          placeholder="Ví dụ: Viết báo cáo"
        />
        <Select
          label="Dự án"
          value={projectId}
          error={
            selectedStillExists ? undefined : 'Dự án này không còn tồn tại. Chọn một mục khác.'
          }
          onChange={(event) => setProjectId(event.target.value)}
        >
          <option value="">Không thuộc dự án</option>
          {!selectedStillExists && <option value={projectId}>Dự án đã xóa</option>}
          {projects.map((project) => (
            <option
              key={project.id}
              value={project.id}
              disabled={project.archivedAt !== null && project.id !== initial?.projectId}
            >
              {project.name}
              {project.archivedAt === null ? '' : ' (đã lưu trữ)'}
            </option>
          ))}
        </Select>
        <div className="ff-work-form-pair">
          <Select
            label="Mức ưu tiên"
            value={priority}
            onChange={(event) => setPriority(event.target.value as Priority)}
          >
            {Object.entries(priorityNames).map(([value, label]) => (
              <option key={value} value={value}>
                {value} · {label}
              </option>
            ))}
          </Select>
          <Input
            label="Pomodoro dự kiến"
            type="number"
            inputMode="numeric"
            value={estimated}
            onChange={(event) => setEstimated(event.target.value)}
            min={0}
            max={999}
            step={1}
            error={errors.estimated}
          />
        </div>
        <Input
          label="Ngày dự kiến"
          type="date"
          value={scheduledDate}
          onChange={(event) => setScheduledDate(event.target.value)}
          error={errors.date}
        />
        <Textarea
          label="Mô tả công việc"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={2_000}
          rows={2}
        />
        <Textarea
          label="Ghi chú"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          maxLength={4_000}
          rows={2}
        />
        {submitFailed && (
          <p role="alert" className="ff-field-error">
            Chưa lưu được công việc. Thử lại nhé.
          </p>
        )}
        <div className="ff-work-form-actions">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Hủy
          </Button>
          <Button type="submit" busy={busy} disabled={!selectedStillExists}>
            {initial ? 'Lưu công việc' : 'Tạo công việc'}
          </Button>
        </div>
      </form>
    </BottomSheet>
  )
}
