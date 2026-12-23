import { describe, expect, it } from 'vitest'
import { cancelScheduledSession, createScheduledSession, reconcileScheduledLifecycle } from './scheduling'
import { defaultSettings, defaultState, normalizeState } from './storage'
import type { ExtensionState, FocusSession } from './types'

const MINUTE = 60_000
const NOW = 1_700_000_000_000

function schedule(
  state: ExtensionState = structuredClone(defaultState),
  startsAt = NOW + 10 * MINUTE,
  endsAt = NOW + 70 * MINUTE,
  id = 'scheduled-1',
) {
  return createScheduledSession(
    state,
    { ...defaultSettings, sessionName: 'Scheduled deep work', blockedDomains: ['youtube.com'] },
    startsAt,
    endsAt,
    NOW,
    id,
  )
}

describe('scheduled focus', () => {
  it('creates and persists a scheduled session with absolute timestamps', () => {
    const created = schedule()
    const restored = normalizeState(JSON.parse(JSON.stringify(created)))

    expect(restored.scheduledSessions).toHaveLength(1)
    expect(restored.scheduledSessions[0]).toMatchObject({
      id: 'scheduled-1',
      startsAt: NOW + 10 * MINUTE,
      endsAt: NOW + 70 * MINUTE,
      durationMinutes: 60,
    })
  })

  it('activates when the stored start timestamp arrives', () => {
    const result = reconcileScheduledLifecycle(schedule(), NOW + 10 * MINUTE)

    expect(result.activatedSessionId).toBe('scheduled-1')
    expect(result.state.activeSession).toMatchObject({
      id: 'scheduled-1',
      startedAt: NOW + 10 * MINUTE,
      endsAt: NOW + 70 * MINUTE,
    })
    expect(result.state.scheduledSessions).toEqual([])
  })

  it('ends an activated schedule at its stored end timestamp', () => {
    const activated = reconcileScheduledLifecycle(schedule(), NOW + 10 * MINUTE).state
    const ended = reconcileScheduledLifecycle(activated, NOW + 70 * MINUTE)

    expect(ended.state.activeSession).toBeNull()
    expect(ended.state.completedSession).toMatchObject({
      id: 'scheduled-1',
      completedAt: NOW + 70 * MINUTE,
    })
  })

  it('recovers and activates during a scheduled session after restart', () => {
    const stored = normalizeState(schedule())
    const recovered = reconcileScheduledLifecycle(stored, NOW + 30 * MINUTE)

    expect(recovered.state.activeSession?.startedAt).toBe(NOW + 10 * MINUTE)
    expect(recovered.state.activeSession?.endsAt).toBe(NOW + 70 * MINUTE)
  })

  it('cancels a scheduled session', () => {
    const cancelled = cancelScheduledSession(schedule(), 'scheduled-1')
    expect(cancelled.scheduledSessions).toEqual([])
  })

  it('keeps multiple non-overlapping schedules ordered', () => {
    const later = schedule(structuredClone(defaultState), NOW + 100 * MINUTE, NOW + 160 * MINUTE, 'later')
    const both = schedule(later, NOW + 10 * MINUTE, NOW + 70 * MINUTE, 'earlier')

    expect(both.scheduledSessions.map((item) => item.id)).toEqual(['earlier', 'later'])
  })

  it('rejects passed, reversed, overlapping, and active-session times', () => {
    expect(() => schedule(structuredClone(defaultState), NOW - MINUTE, NOW + MINUTE)).toThrow(/future/)
    expect(() => schedule(structuredClone(defaultState), NOW + 20 * MINUTE, NOW + 10 * MINUTE)).toThrow(/after start/)

    const existing = schedule()
    expect(() => schedule(existing, NOW + 20 * MINUTE, NOW + 80 * MINUTE, 'overlap')).toThrow(/another upcoming/)

    const activeSession: FocusSession = {
      ...defaultSettings,
      id: 'active',
      startedAt: NOW,
      endsAt: NOW + 45 * MINUTE,
    }
    expect(() => schedule({ ...structuredClone(defaultState), activeSession }, NOW + 20 * MINUTE, NOW + 80 * MINUTE))
      .toThrow(/active focus/)
  })

  it('drops a schedule whose end timestamp already passed', () => {
    const expired = schedule()
    const recovered = reconcileScheduledLifecycle(expired, NOW + 80 * MINUTE)

    expect(recovered.state.activeSession).toBeNull()
    expect(recovered.state.scheduledSessions).toEqual([])
  })

  it('does not activate the same scheduled session twice', () => {
    const first = reconcileScheduledLifecycle(schedule(), NOW + 10 * MINUTE)
    const second = reconcileScheduledLifecycle(first.state, NOW + 11 * MINUTE)

    expect(first.activatedSessionId).toBe('scheduled-1')
    expect(second.activatedSessionId).toBeNull()
    expect(second.state.activeSession?.id).toBe('scheduled-1')
    expect(second.state.scheduledSessions).toEqual([])
  })
})
