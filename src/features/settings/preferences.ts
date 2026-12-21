import { createDefaultSettings } from '../../constants/defaults'
import { type FocusFlowDatabase, validateSettings } from '../../database'
import type { Settings } from '../../types/domain'

export type Preferences = Omit<
  Settings,
  'id' | 'lastBackupAt' | 'updatedAt' | 'completedFocusInCycle'
>

export function preferencesOf(settings: Settings): Preferences {
  return {
    focusDurationSeconds: settings.focusDurationSeconds,
    shortBreakDurationSeconds: settings.shortBreakDurationSeconds,
    longBreakDurationSeconds: settings.longBreakDurationSeconds,
    longBreakInterval: settings.longBreakInterval,
    autoStartFocus: settings.autoStartFocus,
    autoStartBreak: settings.autoStartBreak,
    dailyGoal: settings.dailyGoal,
    soundEnabled: settings.soundEnabled,
    soundVolume: settings.soundVolume,
    wakeLockEnabled: settings.wakeLockEnabled,
  }
}

export async function savePreferences(
  db: FocusFlowDatabase,
  preferences: Preferences,
  now = Date.now(),
) {
  await db.transaction('rw', db.settings, async () => {
    const current = (await db.settings.get('settings')) ?? createDefaultSettings(now)
    const next = { ...current, ...preferences, updatedAt: Math.max(now, current.updatedAt) }
    validateSettings(next)
    await db.settings.put(next)
  })
}

export async function resetPreferences(db: FocusFlowDatabase, now = Date.now()) {
  await savePreferences(db, preferencesOf(createDefaultSettings(now)), now)
}
