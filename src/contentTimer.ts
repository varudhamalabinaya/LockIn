(() => {
const injectionState = window as typeof window & { __focusFloatingTimerInjected?: boolean }
if (injectionState.__focusFloatingTimerInjected) return
injectionState.__focusFloatingTimerInjected = true

const STORAGE_KEY = 'focus-extension-state-v1'
const TIMER_HOST_ID = 'focus-floating-timer-root'
const HEALTH_CHECK_INTERVAL_MS = 1000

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
    sendMessage: (
      message: { type: 'RECOVER_STATE' | 'HEALTH_CHECK' },
      callback: (response?: { ok?: boolean }) => void,
    ) => void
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
let healthCheckInterval: number | null = null
let expirationReported = false
let disconnected = false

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
  if (updateTimeout !== null) window.clearTimeout(updateTimeout)
  if (healthCheckInterval !== null) window.clearInterval(healthCheckInterval)
  updateTimeout = null
  healthCheckInterval = null
  document.getElementById(TIMER_HOST_ID)?.remove()
}

function disconnectTimer() {
  disconnected = true
  sessionEndsAt = null
  removeTimer()
}

function checkConnectivity() {
  if (disconnected || !sessionEndsAt || sessionEndsAt <= Date.now()) {
    if (healthCheckInterval !== null) window.clearInterval(healthCheckInterval)
    healthCheckInterval = null
    return
  }

  try {
    if (!chrome.runtime?.id) {
      disconnectTimer()
      return
    }
    chrome.runtime.sendMessage({ type: 'HEALTH_CHECK' }, (response) => {
      try {
        if (chrome.runtime.lastError || !response?.ok) disconnectTimer()
      } catch {
        disconnectTimer()
      }
    })
  } catch {
    disconnectTimer()
  }
}

function ensureHealthChecks() {
  if (healthCheckInterval !== null || disconnected) return
  checkConnectivity()
  if (!disconnected) {
    healthCheckInterval = window.setInterval(checkConnectivity, HEALTH_CHECK_INTERVAL_MS)
  }
}

function reportExpiration() {
  if (expirationReported) return
  expirationReported = true
  try {
    if (!chrome.runtime?.id) {
      disconnectTimer()
      return
    }
    chrome.runtime.sendMessage({ type: 'RECOVER_STATE' }, () => {
      try {
        void chrome.runtime.lastError
      } catch {
        disconnectTimer()
      }
    })
  } catch {
    disconnectTimer()
  }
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
        gap: 7px;
        min-width: 124px;
        padding: 7px 9px;
        border: 1px solid rgba(218, 224, 217, 0.34);
        border-radius: 2px;
        background: rgba(25, 30, 27, 0.97);
        color: #f2f0e8;
        font: 600 12px/1.2 "Cascadia Mono", Consolas, monospace;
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
        color: #aeb6af;
        font: 700 8px/1.2 "Segoe UI", Aptos, sans-serif;
        letter-spacing: 1px;
        text-transform: uppercase;
      }
      #focus-time {
        min-width: 42px;
      }
    </style>
    <div class="timer" role="timer" aria-label="Focus session time remaining">
      <span id="focus-time"></span>
      <span class="dot"></span>
      <span class="label">Focus</span>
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
  ensureHealthChecks()
  updateTimeout = window.setTimeout(render, 1000 - (Date.now() % 1000) + 20)
}

function setSession(value: unknown) {
  if (disconnected) return
  sessionEndsAt = readSessionEnd(value)
  expirationReported = false
  render()
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes[STORAGE_KEY]) setSession(changes[STORAGE_KEY].newValue)
})

void chrome.storage.local.get(STORAGE_KEY)
  .then((stored) => setSession(stored[STORAGE_KEY]))
  .catch(() => disconnectTimer())
})()
