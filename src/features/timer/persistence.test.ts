import { describe, expect, it } from 'vitest'
import { createDefaultSettings } from '../../constants/defaults'
import { createRepositories, FocusFlowDatabase } from '../../database'
import { createTimerEngine } from './engine'

describe('timer persistence with Dexie', () => {
  it('restores an active pause across DB connections and closes once under concurrent restore', async () => {
    const dbName = `timer-engine-${globalThis.crypto.randomUUID()}`
    const dbA = new FocusFlowDatabase(dbName)
    const dbB = new FocusFlowDatabase(dbName)
    let now = Date.UTC(2026, 11, 21, 23, 59, 55)
    const initial = now
    const repositoriesA = createRepositories(dbA, { now: () => now })
    const repositoriesB = createRepositories(dbB, { now: () => now })
    let sequence = 0
    const makeTimer = (repositories: ReturnType<typeof createRepositories>) =>
      createTimerEngine({
        repository: repositories.timer,
        clock: { now: () => now },
        createId: () => `test-${++sequence}`,
        readCycle: async () => (await repositories.settings.get())?.completedFocusInCycle ?? 0,
      })
    const a = makeTimer(repositoriesA)
    const b = makeTimer(repositoriesB)
    try {
      await a.start({
        type: 'FOCUS',
        context: { taskId: null, taskTitle: null, projectId: null, projectName: null },
        configuration: { ...createDefaultSettings(now), focusDurationSeconds: 10 },
      })
      now += 3_000
      await a.pause()
      now += 6_000
      await b.restore()
      expect(b.getSnapshot()).toMatchObject({ state: 'PAUSED', remainingMs: 7_000 })
      await b.resume()
      now += 18_000
      await Promise.all([a.restore(), b.restore()])
      expect(await repositoriesA.timer.getActive()).toBeUndefined()
      expect(await repositoriesB.settings.get()).toMatchObject({ completedFocusInCycle: 1 })
      expect(await repositoriesA.sessions.list()).toMatchObject([
        {
          id: 'test-1',
          status: 'COMPLETED',
          endedAt: initial + 16_000,
          actualDurationSeconds: 10,
          pausedDurationSeconds: 6,
          workingSegments: [
            { startAt: initial, endAt: initial + 3_000 },
            { startAt: initial + 9_000, endAt: initial + 16_000 },
          ],
        },
      ])
    } finally {
      dbA.close()
      dbB.close()
      await dbA.delete()
    }
  })
})
