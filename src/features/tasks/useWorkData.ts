import { useEffect, useState } from 'react'
import { liveQuery } from 'dexie'
import type { FocusFlowRepositories } from '../../database'
import type { Project, Task } from '../../types/domain'
import { completedFocusCounts } from './queries'

interface WorkData {
  projects: Project[]
  tasks: Task[]
  focusCounts: ReturnType<typeof completedFocusCounts>
}

export type WorkState =
  { status: 'loading' } | { status: 'ready'; data: WorkData } | { status: 'error' }

export function useWorkData(repositories: FocusFlowRepositories, attempt: number): WorkState {
  const [state, setState] = useState<WorkState>({ status: 'loading' })

  useEffect(() => {
    const source = liveQuery(async () => {
      const [projects, tasks, sessions] = await Promise.all([
        repositories.projects.list(),
        repositories.tasks.list(),
        repositories.sessions.list(),
      ])
      return { projects, tasks, focusCounts: completedFocusCounts(sessions) }
    })
    const subscription = source.subscribe({
      next: (data) => setState({ status: 'ready', data }),
      error: () => setState({ status: 'error' }),
    })
    return () => subscription.unsubscribe()
  }, [repositories, attempt])

  return state
}
