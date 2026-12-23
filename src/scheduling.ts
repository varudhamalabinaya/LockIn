import { nextBreakTime, reconcileLifecycle, type LifecycleResult } from './lifecycle'
import type { ExtensionState, FocusSettings, ScheduledFocusSession } from './types'

const MINUTE_MS = 60_000
const MAX_DURATION_MINUTES = 480

function intervalsOverlap(firstStart: number, firstEnd: number, secondStart: number, secondEnd: number) {
  return firstStart < secondEnd && secondStart < firstEnd
}

export function createScheduledSession(
  state: ExtensionState,
  settings: FocusSettings,
  startsAt: number,
  endsAt: number,
  now: number,
  id: string = crypto.randomUUID(),
): ExtensionState {
  if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt)) {
    throw new Error('Choose a valid date and time.')
  }
  if (startsAt <= now) throw new Error('Scheduled focus must start in the future.')
  if (endsAt <= startsAt) throw new Error('End time must be after start time.')

  const durationMs = endsAt - startsAt
  if (durationMs % MINUTE_MS !== 0) throw new Error('Scheduled focus must use whole minutes.')
  const durationMinutes = durationMs / MINUTE_MS
  if (durationMinutes < 1 || durationMinutes > MAX_DURATION_MINUTES) {
    throw new Error('Duration must be between 1 and 480 minutes.')
  }

  const active = state.activeSession
  if (active && intervalsOverlap(startsAt, endsAt, active.startedAt, active.endsAt)) {
    throw new Error('This schedule overlaps the active focus session.')
  }
  if (state.scheduledSessions.some((session) => intervalsOverlap(startsAt, endsAt, session.startsAt, session.endsAt))) {
    throw new Error('This schedule overlaps another upcoming focus session.')
  }

  const scheduled: ScheduledFocusSession = {
    ...settings,
    durationMinutes,
    id,
    startsAt,
    endsAt,
    createdAt: now,
  }

  return {
    ...state,
    settings: { ...settings, durationMinutes },
    scheduledSessions: [...state.scheduledSessions, scheduled].sort((a, b) => a.startsAt - b.startsAt),
  }
}

export function cancelScheduledSession(state: ExtensionState, id: string): ExtensionState {
  const scheduledSessions = state.scheduledSessions.filter((session) => session.id !== id)
  if (scheduledSessions.length === state.scheduledSessions.length) {
    throw new Error('That scheduled focus session no longer exists.')
  }
  return { ...state, scheduledSessions }
}

export interface ScheduledLifecycleResult extends LifecycleResult {
  activatedSessionId: string | null
}

export function reconcileScheduledLifecycle(input: ExtensionState, now: number): ScheduledLifecycleResult {
  const priorActive = input.activeSession
  const eligibleSchedules = input.scheduledSessions.filter((scheduled) => {
    if (scheduled.endsAt <= now) return false
    if (!priorActive) return true
    return !intervalsOverlap(scheduled.startsAt, scheduled.endsAt, priorActive.startedAt, priorActive.endsAt)
  })

  const lifecycle = reconcileLifecycle({ ...input, scheduledSessions: eligibleSchedules }, now)
  let state = lifecycle.state

  if (state.activeSession) {
    return {
      ...lifecycle,
      state: {
        ...state,
        scheduledSessions: state.scheduledSessions.filter((scheduled) => scheduled.startsAt > now),
      },
      activatedSessionId: null,
    }
  }

  const due = state.scheduledSessions.find((scheduled) => scheduled.startsAt <= now && scheduled.endsAt > now)
  if (!due) {
    return {
      ...lifecycle,
      state: {
        ...state,
        scheduledSessions: state.scheduledSessions.filter((scheduled) => scheduled.startsAt > now),
      },
      activatedSessionId: null,
    }
  }

  const activeSession = {
    id: due.id,
    sessionName: due.sessionName,
    durationMinutes: due.durationMinutes,
    breakIntervalMinutes: due.breakIntervalMinutes,
    blockedDomains: due.blockedDomains,
    startedAt: due.startsAt,
    endsAt: due.endsAt,
  }
  state = {
    ...state,
    settings: {
      sessionName: due.sessionName,
      durationMinutes: due.durationMinutes,
      breakIntervalMinutes: due.breakIntervalMinutes,
      blockedDomains: due.blockedDomains,
    },
    activeSession,
    activeBreak: null,
    breakReminderDue: false,
    nextBreakAt: null,
    scheduledSessions: state.scheduledSessions.filter((scheduled) => scheduled.id !== due.id),
  }
  state = { ...state, nextBreakAt: nextBreakTime(state, Math.max(now, due.startsAt)) }

  return { ...lifecycle, state, activatedSessionId: due.id }
}
