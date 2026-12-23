export interface FocusSettings {
  sessionName: string
  durationMinutes: number
  breakIntervalMinutes: number | null
  blockedDomains: string[]
}

export interface FocusSession extends FocusSettings {
  id: string
  startedAt: number
  endsAt: number
}

export interface ScheduledFocusSession extends FocusSettings {
  id: string
  startsAt: number
  endsAt: number
  createdAt: number
}

export interface ScheduleSessionInput {
  settings: FocusSettings
  startsAt: number
  endsAt: number
}

export interface FocusBreak {
  startedAt: number
  endsAt: number
}

export interface CompletedSession {
  id: string
  sessionName: string
  durationMinutes: number
  startedAt: number
  completedAt: number
}

export interface ExtensionState {
  settings: FocusSettings
  activeSession: FocusSession | null
  scheduledSessions: ScheduledFocusSession[]
  activeBreak: FocusBreak | null
  completedSession: CompletedSession | null
  breakReminderDue: boolean
  nextBreakAt: number | null
}

export type BackgroundMessage =
  | { type: 'START_SESSION'; settings: FocusSettings }
  | { type: 'SCHEDULE_SESSION'; schedule: ScheduleSessionInput }
  | { type: 'CANCEL_SCHEDULED_SESSION'; id: string }
  | { type: 'START_BREAK' }
  | { type: 'END_BREAK' }
  | { type: 'RESET_COMPLETION' }
  | { type: 'HEALTH_CHECK' }
  | { type: 'RECOVER_STATE' }

export type BackgroundResponse =
  | { ok: true; state: ExtensionState }
  | { ok: false; error: string }
