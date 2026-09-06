(() => {
const injectionState = window as typeof window & { __focusFloatingTimerInjected?: boolean }
if (injectionState.__focusFloatingTimerInjected) return
injectionState.__focusFloatingTimerInjected = true

const STORAGE_KEY = 'focus-extension-state-v1'
const TIMER_HOST_ID = 'focus-floating-timer-root'

interface StoredSession {
  endsAt: number
}

interface StoredState {
  activeSession?: StoredSession | null
}

const chrome = (globalThis as typeof globalThis & { chrome: {
  runtime: {
    id?: string
    lastError?: { message?: string }
    sendMessage: (message: { type: 'RECOVER_STATE' }, callback: () => void) => void
  }
  storage: {
    local: { get: (key: string) => Promise<Record<string, unknown>> }
    onChanged: {
      addListener: (listener: (changes: Record<string, { newValue?: unknown }>, area: string) => void) => void
    }
  }
} }).chrome

let sessionEndsAt: number | null = null
let updateTimeout: number | null = null
let expirationReported = false

function readSessionEnd(value: unknown) {
  if (!value || typeof value !== 'object') return null
  const session = (value as StoredState).activeSession
  return session && Number.isFinite(session.endsAt) ? session.endsAt : null
}

function formatRemaining(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function removeTimer() {
  document.getElementById(TIMER_HOST_ID)?.remove()
}

function reportExpiration() {
  if (expirationReported || !chrome.runtime?.id) return
  expirationReported = true
  chrome.runtime.sendMessage({ type: 'RECOVER_STATE' }, () => {
    void chrome.runtime.lastError
  })
}

function createTimer() {
  const existing = document.getElementById(TIMER_HOST_ID)
  if (existing) return existing

  const host = document.createElement('div')
  host.id = TIMER_HOST_ID
  const shadow = host.attachShadow({ mode: 'open' })
  shadow.innerHTML = `
    <style>
      :host {
        all: initial;
        position: fixed;
        top: 16px;
        right: 16px;
        z-index: 2147483647;
        pointer-events: none;
      }
      .timer {
        box-sizing: border-box;
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 108px;
        padding: 8px 10px;
        border: 1px solid rgba(255, 255, 255, 0.16);
        border-radius: 8px;
        background: rgba(20, 24, 22, 0.94);
        color: #f4f5f2;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.22);
        font: 600 13px/1.2 system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        font-variant-numeric: tabular-nums;
      }
      .dot {
        width: 7px;
        height: 7px;
        flex: 0 0 auto;
        border-radius: 50%;
        background: #9fc59f;
      }
      .label {
        color: #cbd0ca;
        font-weight: 500;
      }
    </style>
    <div class="timer" role="timer" aria-label="Focus session time remaining">
      <span class="dot"></span>
      <span class="label">Focus</span>
      <span id="focus-time"></span>
    </div>
  `
  document.documentElement.append(host)
  return host
}

function render() {
  if (updateTimeout !== null) window.clearTimeout(updateTimeout)
  updateTimeout = null

  if (!sessionEndsAt || sessionEndsAt <= Date.now()) {
    removeTimer()
    if (sessionEndsAt) reportExpiration()
    return
  }

  const host = createTimer()
  const time = host.shadowRoot?.getElementById('focus-time')
  if (time) time.textContent = formatRemaining(sessionEndsAt - Date.now())
  updateTimeout = window.setTimeout(render, 1000 - (Date.now() % 1000) + 20)
}

function setSession(value: unknown) {
  sessionEndsAt = readSessionEnd(value)
  expirationReported = false
  render()
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[STORAGE_KEY]) setSession(changes[STORAGE_KEY].newValue)
})

void chrome.storage.local.get(STORAGE_KEY).then((stored) => setSession(stored[STORAGE_KEY]))
})()
