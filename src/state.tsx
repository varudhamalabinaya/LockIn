import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { cancelSchedule, recoverState, resetCompletion, scheduleSession, startBreak, startSession } from './extensionApi'
import { reconcileScheduledLifecycle } from './scheduling'
import { defaultState, extensionMode, loadExtensionState, saveExtensionState, subscribeToExtensionState } from './storage'
import type { ExtensionState, FocusSettings, ScheduleSessionInput } from './types'

interface FocusActions {
  state: ExtensionState
  loading: boolean
  error: string
  start: (settings: FocusSettings) => Promise<void>
  schedule: (input: ScheduleSessionInput) => Promise<void>
  cancelScheduled: (id: string) => Promise<void>
  takeBreak: () => Promise<void>
  beginAgain: () => Promise<void>
}

const FocusContext = createContext<FocusActions | null>(null)

export function FocusProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ExtensionState>(structuredClone(defaultState))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let mounted = true
    const restore = extensionMode()
      ? recoverState().catch(() => loadExtensionState())
      : loadExtensionState()
    void restore.then((loaded) => {
      if (!mounted) return
      setState(loaded)
      setLoading(false)
    })
    const unsubscribe = subscribeToExtensionState(setState)
    return () => { mounted = false; unsubscribe() }
  }, [])

  useEffect(() => {
    if (extensionMode() || (!state.activeSession && !state.scheduledSessions.length)) return
    const timer = window.setInterval(() => {
      const next = reconcileScheduledLifecycle(state, Date.now()).state
      if (next !== state) {
        setState(next)
        void saveExtensionState(next)
      }
    }, 1000)
    return () => window.clearInterval(timer)
  }, [state])

  const value = useMemo<FocusActions>(() => ({
    state,
    loading,
    error,
    start: async (settings) => {
      setError('')
      try { setState(await startSession(settings)) }
      catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not start the session.') }
    },
    schedule: async (input) => {
      setError('')
      try { setState(await scheduleSession(input)) }
      catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not schedule the session.') }
    },
    cancelScheduled: async (id) => {
      setError('')
      try { setState(await cancelSchedule(id)) }
      catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not cancel the scheduled session.') }
    },
    takeBreak: async () => {
      setError('')
      try { setState(await startBreak()) }
      catch { setError('Could not start the break. Try again.') }
    },
    beginAgain: async () => {
      setError('')
      try { setState(await resetCompletion()) }
      catch { setError('Could not reset the completed session.') }
    },
  }), [state, loading, error])

  return <FocusContext.Provider value={value}>{children}</FocusContext.Provider>
}

export function useFocus() {
  const context = useContext(FocusContext)
  if (!context) throw new Error('useFocus must be used inside FocusProvider')
  return context
}
