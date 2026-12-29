export const $ = (s) => document.querySelector(s),
  actions = {},
  state = { gps: null, online: false, roads: [], key: '' }
export const esc = (v) =>
  String(v ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
export const icon = (k) => '<i data-lucide="' + k + '"></i>'
export const icons = () => window.lucide?.createIcons()
export const button = (action, text, k = '', cls = 'btn', arg = '') =>
  '<button type="button" data-do="' +
  action +
  '" data-arg="' +
  esc(arg) +
  '" class="' +
  cls +
  '">' +
  (k ? icon(k) : '') +
  text +
  '</button>'
export const pos = (p) => p.lat.toFixed(5) + ', ' + p.lon.toFixed(5)
export const clock = (t) =>
  new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
export const modal = $('#modal'),
  body = $('#body')
export function show(title, html, view = '') {
  $('#title').textContent = title
  body.innerHTML = html + '<p role="alert" id="error" class="err"></p>'
  modal.dataset.view = view
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
  icons()
}
let timer
export function notify(message) {
  if (modal.open) {
    $('#error').textContent = message
    return
  }
  clearTimeout(timer)
  $('#toast').textContent = message
  $('#toast').hidden = false
  timer = setTimeout(() => ($('#toast').hidden = true), 5000)
}
export function close() {
  modal.close()
}
actions.close = close
modal.addEventListener('close', () => {
  if (!modal.open) {
    body.replaceChildren()
    modal.dataset.view = ''
  }
})
export async function api(path, method = 'GET', data, headers = {}, timeout = 10000) {
  const r = await fetch('./api/' + path, {
    method,
    body: data ? JSON.stringify(data) : undefined,
    headers: { 'Content-Type': 'application/json', ...headers },
    signal: AbortSignal.timeout(timeout),
    cache: 'no-store',
  })
  if (!r.ok) {
    const d = await r.json().catch(() => ({}))
    const e = Error(
      typeof d.detail === 'string' ? d.detail : 'Check the entered information (' + r.status + ').',
    )
    e.status = r.status
    throw e
  }
  return r.json()
}
export function bind(form, fn) {
  $(form).onsubmit = async (e) => {
    e.preventDefault()
    const b = e.target.querySelector('button:not([type=button])')
    if (b) b.disabled = true
    try {
      await fn(new FormData(e.target))
    } catch (err) {
      notify(err.message)
    } finally {
      if (b) b.disabled = false
    }
  }
}
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-do]')
  if (!b) return
  const fn = actions[b.dataset.do]
  if (fn)
    try {
      await fn(b.dataset.arg, b)
    } catch (err) {
      notify(err.message)
    }
})
export async function readJSON(url) {
  const r = await fetch(url)
  if (!r.ok) throw Error('Data unavailable')
  return r.json()
}
