const { app, BrowserWindow, ipcMain, screen } = require('electron')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')
const { WebSocketServer } = require('ws')

const BRIDGE_HOST = '127.0.0.1'
const BRIDGE_PORT = 47831
const BRIDGE_HEADER = 'focus-desktop-v1'
const MAX_BODY_BYTES = 4096

let overlayWindow = null
let currentSession = { sessionId: null, endsAt: null }
let extensionConnected = false
let extensionSocket = null

function sessionPath() {
  return path.join(app.getPath('userData'), 'focus-session.json')
}

function normalizeSession(value) {
  if (!value || typeof value !== 'object' || value.endsAt === null) {
    return { sessionId: null, endsAt: null }
  }
  const validId = typeof value.sessionId === 'string' && value.sessionId.length > 0 && value.sessionId.length <= 128
  const validEnd = Number.isFinite(value.endsAt) && value.endsAt > 0 && value.endsAt <= Date.now() + 24 * 60 * 60 * 1000
  return validId && validEnd
    ? { sessionId: value.sessionId, endsAt: value.endsAt }
    : null
}

function loadSession() {
  try {
    return normalizeSession(JSON.parse(fs.readFileSync(sessionPath(), 'utf8')))
      ?? { sessionId: null, endsAt: null }
  } catch {
    return { sessionId: null, endsAt: null }
  }
}

function persistSession() {
  fs.mkdirSync(path.dirname(sessionPath()), { recursive: true })
  fs.writeFileSync(sessionPath(), JSON.stringify(currentSession))
}

function isActive() {
  return Number.isFinite(currentSession.endsAt) && currentSession.endsAt > Date.now()
}

function positionOverlay() {
  if (!overlayWindow) return
  const { x, y, width } = screen.getPrimaryDisplay().workArea
  const [windowWidth] = overlayWindow.getSize()
  overlayWindow.setPosition(x + width - windowWidth - 16, y + 16, false)
}

function syncOverlay() {
  if (!overlayWindow) return
  if (!isActive() || !extensionConnected) {
    overlayWindow.hide()
    return
  }

  positionOverlay()
  overlayWindow.setAlwaysOnTop(true, 'screen-saver')
  overlayWindow.setIgnoreMouseEvents(true, { forward: false })
  overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  overlayWindow.webContents.send('focus-session-updated', currentSession)
  overlayWindow.showInactive()
}

function clearExpiredSession() {
  if (currentSession.endsAt !== null && currentSession.endsAt <= Date.now()) {
    currentSession = { sessionId: null, endsAt: null }
    persistSession()
    syncOverlay()
  }
}

function applySession(value) {
  const session = normalizeSession(value)
  if (!session) return false
  currentSession = session
  persistSession()
  syncOverlay()
  return true
}

function corsHeaders(request) {
  const origin = request.headers.origin
  return origin?.startsWith('chrome-extension://')
    ? { 'Access-Control-Allow-Origin': origin }
    : {}
}

function respond(response, request, status, body) {
  response.writeHead(status, {
    ...corsHeaders(request),
    'Access-Control-Allow-Headers': 'Content-Type, X-Focus-Bridge',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'text/plain; charset=utf-8',
  })
  response.end(body)
}

function startBridge() {
  const server = http.createServer((request, response) => {
    if (request.method === 'OPTIONS') {
      respond(response, request, 204, '')
      return
    }
    if (request.method !== 'POST' || request.url !== '/session') {
      respond(response, request, 404, 'not found')
      return
    }
    if (request.headers['x-focus-bridge'] !== BRIDGE_HEADER) {
      respond(response, request, 403, 'forbidden')
      return
    }

    let body = ''
    request.setEncoding('utf8')
    request.on('data', (chunk) => {
      body += chunk
      if (body.length > MAX_BODY_BYTES) request.destroy()
    })
    request.on('end', () => {
      try {
        if (!applySession(JSON.parse(body))) {
          respond(response, request, 400, 'invalid session')
          return
        }
        respond(response, request, 200, 'ok')
      } catch {
        respond(response, request, 400, 'invalid session')
      }
    })
  })

  const sockets = new WebSocketServer({ server, path: '/heartbeat' })
  sockets.on('connection', (socket, request) => {
    if (!request.headers.origin?.startsWith('chrome-extension://')) {
      socket.close(1008, 'extension origin required')
      return
    }

    extensionSocket?.close()
    extensionSocket = socket
    extensionConnected = true
    syncOverlay()

    socket.on('message', (data) => {
      try {
        const message = JSON.parse(data.toString())
        if (message.type === 'stop') {
          applySession({ sessionId: null, endsAt: null })
        } else if (message.type === 'heartbeat') {
          applySession(message)
        }
      } catch {
        socket.close(1008, 'invalid heartbeat')
      }
    })

    socket.on('close', () => {
      if (extensionSocket !== socket) return
      extensionSocket = null
      extensionConnected = false
      syncOverlay()
    })
  })

  server.listen(BRIDGE_PORT, BRIDGE_HOST)
}

function createOverlay() {
  overlayWindow = new BrowserWindow({
    width: 174,
    height: 52,
    show: false,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    focusable: false,
    skipTaskbar: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    closable: false,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  overlayWindow.setIgnoreMouseEvents(true, { forward: false })
  overlayWindow.loadFile(path.join(__dirname, 'src', 'index.html'))
  overlayWindow.webContents.once('did-finish-load', syncOverlay)
}

const hasSingleInstanceLock = app.requestSingleInstanceLock()
if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', syncOverlay)
  app.whenReady().then(() => {
    currentSession = loadSession()
    createOverlay()
    startBridge()
    setInterval(clearExpiredSession, 250)

    if (app.isPackaged) {
      app.setLoginItemSettings({ openAtLogin: true, path: process.execPath })
    }
  })
}

ipcMain.handle('focus:get-session', () => currentSession)
ipcMain.on('focus:hide-overlay', () => overlayWindow?.hide())

app.on('window-all-closed', (event) => event.preventDefault())
