import type { ExtensionState } from './types'

const DESKTOP_SESSION_URL = 'http://127.0.0.1:47831/session'
const DESKTOP_HEARTBEAT_URL = 'ws://127.0.0.1:47831/heartbeat'
const HEARTBEAT_INTERVAL_MS = 10_000
const RECONNECT_DELAY_MS = 2_000
let lastPublishedPayload = ''
let heartbeatPayload = ''
let heartbeatSocket: WebSocket | null = null
let heartbeatInterval: ReturnType<typeof setInterval> | null = null
let reconnectTimeout: ReturnType<typeof setTimeout> | null = null

function clearHeartbeatTimers() {
  if (heartbeatInterval !== null) clearInterval(heartbeatInterval)
  if (reconnectTimeout !== null) clearTimeout(reconnectTimeout)
  heartbeatInterval = null
  reconnectTimeout = null
}

function sendHeartbeat() {
  if (heartbeatPayload && heartbeatSocket?.readyState === WebSocket.OPEN) {
    heartbeatSocket.send(heartbeatPayload)
  }
}

function scheduleReconnect() {
  if (!heartbeatPayload || reconnectTimeout !== null) return
  reconnectTimeout = setTimeout(() => {
    reconnectTimeout = null
    connectHeartbeat()
  }, RECONNECT_DELAY_MS)
}

function connectHeartbeat() {
  if (!heartbeatPayload || heartbeatSocket?.readyState === WebSocket.CONNECTING || heartbeatSocket?.readyState === WebSocket.OPEN) return

  try {
    const socket = new WebSocket(DESKTOP_HEARTBEAT_URL)
    heartbeatSocket = socket
    socket.addEventListener('open', () => {
      if (heartbeatSocket !== socket) return
      sendHeartbeat()
      if (heartbeatInterval !== null) clearInterval(heartbeatInterval)
      heartbeatInterval = setInterval(sendHeartbeat, HEARTBEAT_INTERVAL_MS)
    })
    socket.addEventListener('close', () => {
      if (heartbeatSocket !== socket) return
      heartbeatSocket = null
      if (heartbeatInterval !== null) clearInterval(heartbeatInterval)
      heartbeatInterval = null
      scheduleReconnect()
    })
    socket.addEventListener('error', () => socket.close())
  } catch {
    heartbeatSocket = null
    scheduleReconnect()
  }
}

function stopHeartbeat() {
  heartbeatPayload = ''
  clearHeartbeatTimers()
  if (heartbeatSocket?.readyState === WebSocket.OPEN) {
    heartbeatSocket.send(JSON.stringify({ type: 'stop' }))
  }
  heartbeatSocket?.close()
  heartbeatSocket = null
}

export function publishDesktopSession(state: ExtensionState) {
  const session = state.activeSession
  const payload = JSON.stringify({
    sessionId: session?.id ?? null,
    endsAt: session?.endsAt ?? null,
  })

  if (!session) {
    stopHeartbeat()
  } else {
    heartbeatPayload = JSON.stringify({
      type: 'heartbeat',
      sessionId: session.id,
      endsAt: session.endsAt,
    })
    sendHeartbeat()
  }

  if (payload === lastPublishedPayload) {
    if (session) connectHeartbeat()
    return
  }

  void fetch(DESKTOP_SESSION_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Focus-Bridge': 'focus-desktop-v1',
    },
    body: payload,
  }).then((response) => {
    if (response.ok) {
      lastPublishedPayload = payload
      if (session) connectHeartbeat()
    }
  }).catch(() => undefined)
}
