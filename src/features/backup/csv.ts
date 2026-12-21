import type { Session } from '../../types/domain'

const csvFormulaPrefix = /^[\s\p{Cc}\p{Cf}]*[=+\-@＝＋－＠]/u
const csvLeadingControl = /^[\t\r\n]/u

export function encodeCsvCell(value: string | number): string {
  const text = String(value)
  const safeText = csvFormulaPrefix.test(text) || csvLeadingControl.test(text) ? `'${text}` : text
  return `"${safeText.replace(/"/g, '""')}"`
}

const formatTime = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

export function exportFocusCsv(sessions: readonly Session[]): string {
  const headers = [
    'Mã phiên',
    'Công việc',
    'Dự án',
    'Bắt đầu (giờ thiết bị)',
    'Kết thúc (giờ thiết bị)',
    'Thời lượng dự kiến (giây)',
    'Thời gian tập trung (giây)',
    'Thời gian tạm dừng (giây)',
    'Trạng thái',
  ]
  const result = [headers.map(encodeCsvCell).join(',')]
  for (const session of sessions
    .filter((record) => record.type === 'FOCUS')
    .sort((a, b) => b.startedAt - a.startedAt)) {
    result.push(
      [
        session.id,
        session.taskTitle ?? '',
        session.projectName ?? '',
        formatTime.format(session.startedAt),
        formatTime.format(session.endedAt),
        session.plannedDurationSeconds,
        session.actualDurationSeconds,
        session.pausedDurationSeconds,
        session.status === 'COMPLETED' ? 'Hoàn thành' : 'Dừng sớm',
      ]
        .map(encodeCsvCell)
        .join(','),
    )
  }
  return `\uFEFF${result.join('\r\n')}\r\n`
}
