import { expect, test } from 'vitest'
import { validateSession } from './validation'
import type { Session } from '../types/domain'
import { projectIconComponents } from '../features/projects/model'
import { Folder } from 'lucide-react'

test('retains a long wall-clock pause but keeps focused time within the valid session limit', () => {
  const hour = 3_600_000
  const session: Session = {
    id: 's',
    type: 'FOCUS',
    status: 'COMPLETED',
    startedAt: 0,
    endedAt: 100 * hour,
    taskId: null,
    projectId: null,
    taskTitle: null,
    projectName: null,
    plannedDurationSeconds: 3_600,
    actualDurationSeconds: 3_600,
    pausedDurationSeconds: 99 * 3_600,
    workingSegments: [{ startAt: 99 * hour, endAt: 100 * hour }],
    createdAt: 0,
    updatedAt: 100 * hour,
  }
  expect(() => validateSession(session)).not.toThrow()
  expect(() =>
    validateSession({
      ...session,
      actualDurationSeconds: 25 * 3_600,
      workingSegments: [{ startAt: 75 * hour, endAt: 100 * hour }],
    }),
  ).toThrow('actualDurationSeconds')
})

test('a retired icon label falls back to the regular folder icon', () => {
  expect(projectIconComponents['legacy-icon-name'] ?? Folder).toBe(Folder)
  expect(Object.getPrototypeOf(projectIconComponents)).toBeNull()
})
