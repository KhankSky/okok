import type { SessionType } from '../../types/domain'

export const phaseLabels: Record<SessionType, string> = {
  FOCUS: 'Tập trung',
  SHORT_BREAK: 'Nghỉ ngắn',
  LONG_BREAK: 'Nghỉ dài',
}

export function secondsRemaining(ms: number) {
  return Number.isFinite(ms) ? Math.max(0, Math.ceil(ms / 1000)) : 0
}

export function formatCountdown(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds))
  return [Math.floor(whole / 60), whole % 60].map((part) => String(part).padStart(2, '0')).join(':')
}

export function formatDeadline(timestamp: number) {
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(timestamp)
}
