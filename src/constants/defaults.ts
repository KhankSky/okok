import type { EpochMs, Settings } from '../types/domain'

export const createDefaultSettings = (now: EpochMs): Settings => ({
  id: 'settings',
  focusDurationSeconds: 25 * 60,
  shortBreakDurationSeconds: 5 * 60,
  longBreakDurationSeconds: 15 * 60,
  longBreakInterval: 4,
  autoStartFocus: false,
  autoStartBreak: false,
  dailyGoal: 8,
  soundEnabled: true,
  soundVolume: 0.65,
  wakeLockEnabled: false,
  completedFocusInCycle: 0,
  lastBackupAt: null,
  updatedAt: now,
})
