const remainingElement = document.getElementById('remaining')
let endsAt = null
let renderTimeout = null

function formatRemaining(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function render() {
  if (renderTimeout !== null) window.clearTimeout(renderTimeout)
  renderTimeout = null

  if (!endsAt || endsAt <= Date.now()) {
    remainingElement.textContent = '00:00'
    window.focusOverlay.hide()
    return
  }

  remainingElement.textContent = formatRemaining(endsAt - Date.now())
  renderTimeout = window.setTimeout(render, 1000 - (Date.now() % 1000) + 20)
}

function applySession(session) {
  endsAt = Number.isFinite(session?.endsAt) ? session.endsAt : null
  render()
}

async function initialize() {
  applySession(await window.focusOverlay.getSession())
  window.focusOverlay.onSessionUpdated(applySession)
}

void initialize()
