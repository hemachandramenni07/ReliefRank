import {
  $,
  actions as A,
  state as S,
  esc,
  icon,
  button as btn,
  pos,
  clock,
  modal,
  body,
  show,
  notify,
  close,
  api,
  readJSON,
  bind,
} from './ui.js'
import { suggest } from './suggest.js'

let directory = {},
  country = localStorage.country || 'india',
  promptInstall
const contacts = readJSON('./contacts.json').then((d) => {
  directory = d
  updateCall()
})
const numbers = () => directory[country]?.[1] || []
function updateCall() {
  const label = numbers()[0]?.[0]?.toLowerCase() || ''
  $('#call span').textContent =
    (label.includes('ambulance') && label.includes('police')) || label === 'emergency'
      ? 'Call ' + numbers()[0][1]
      : 'Contacts'
}
A.call = async () => {
  await contacts
  if ($('#call span').textContent === 'Contacts') return A.contacts()
  const n = numbers()[0][1]
  show(
    'Emergency call',
    '<h1>' +
      esc(directory[country][0]) +
      ' · ' +
      n +
      '</h1><p>' +
      esc(numbers()[0][0]) +
      '</p><p>Confirm you are in this country. Calling requires phone service. On desktop, dial the number on your phone.</p><a class="btn primary" href="tel:' +
      n +
      '">' +
      icon('phone') +
      'Open dialer · ' +
      n +
      '</a>' +
      btn('contacts', 'Change country or service', 'globe'),
  )
}
A.contacts = async () => {
  await contacts
  const list = Object.keys(directory).sort((a, b) => directory[a][0].localeCompare(directory[b][0]))
  const src =
    country === 'united-kingdom'
      ? 'https://www.gov.uk/guidance/999-and-112-the-uks-national-emergency-numbers'
      : 'https://www.gov.uk/foreign-travel-advice/' + country + '/getting-help'
  show(
    'Emergency contacts',
    '<label>Country or territory<select id="country">' +
      list
        .map(
          (k) =>
            '<option value="' +
            k +
            '" ' +
            (k === country ? 'selected' : '') +
            '>' +
            esc(directory[k][0]) +
            '</option>',
        )
        .join('') +
      '</select></label><small>Confirm your current country. Tap a number to open the dialer. Phone coverage is required.</small>' +
      numbers()
        .map(
          ([label, num]) =>
            '<a class="btn row" href="tel:' +
            num +
            '">' +
            esc(label) +
            '<strong>' +
            num +
            '</strong>' +
            icon('phone') +
            '</a>',
        )
        .join('') +
      '<small>Saved directory · 28 Dec 2026 · Coverage varies. <a href="' +
      src +
      '" target="_blank" rel="noreferrer">FCDO source</a>' +
      (country === 'india'
        ? ' · <a href="https://sdma.kerala.gov.in/contact/" target="_blank" rel="noreferrer">Kerala SDMA</a>'
        : '') +
      '</small>' +
      '<form id="trusted"><label>Trusted person for SOS texts<input type="tel" name="phone" placeholder="+ country code and number" value="' +
      esc(localStorage.trusted || '') +
      '" pattern="[+]?[0-9 ]{5,22}"></label><button class="btn">Save on this device</button></form>',
  )
  $('#country').onchange = (e) => {
    localStorage.country = country = e.target.value
    updateCall()
    A.contacts()
  }
  bind('#trusted', (f) => {
    localStorage.trusted = f.get('phone').replaceAll(' ', '')
    close()
    notify('Trusted contact updated')
  })
}
const risks = {
  trapped: 'Trapped',
  medical: 'Medical help',
  child: 'Child',
  elderly: 'Older person',
  disabled: 'Disability',
  pregnant: 'Pregnant',
  fire: 'Fire',
  police: 'Police',
}
const key = (id) => 'rr.sos.' + id,
  read = (id) => JSON.parse(localStorage.getItem(key(id)) || 'null')
const records = () =>
  Object.keys(localStorage)
    .filter((k) => k.startsWith('rr.sos.'))
    .map((k) => JSON.parse(localStorage[k]))
    .sort((a, b) => b.signal.created.localeCompare(a.signal.created))
const pending = (r) => !r.received && !r.stopped
function count() {
  const n = records().filter(pending).length
  $('#pending').textContent = n || ''
}
function save(r) {
  localStorage.setItem(key(r.signal.id), JSON.stringify(r))
  count()
}
const uuid = () =>
  crypto.randomUUID
    ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) =>
        (+c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (+c / 4)))).toString(16),
      )
const fresh = () => S.gps && Date.now() - Date.parse(S.gps.fix) < 120000
A.setGPS = () => {
  if (!$('#gpsFix')) return
  $('#gpsFix').innerHTML = fresh()
    ? '<label><input type="checkbox" name="attach" checked>Attach GPS · ±' +
      S.gps.accuracy +
      ' m</label><small>' +
      pos(S.gps) +
      ' · ' +
      clock(S.gps.fix) +
      '</small>'
    : '<small>No recent GPS. Enter a landmark or get a fix.</small>'
}
A.sos = () => {
  show(
    'Request help',
    '<p class="warn">In immediate danger? Call local emergency services first. This sends to a ReliefRank desk. It may be unstaffed.</p>' +
      '<form id="report"><div class="row"><div id="gpsFix"></div>' +
      btn('gps', 'GPS', 'locate-fixed') +
      '</div>' +
      '<label>Where are you?<input name="landmark" maxlength="160" placeholder="Address, landmark, floor or coordinates"></label>' +
      '<div class="row"><label>People<input name="people" type="number" required min="1" max="500" value="1"></label><label>Water level<select name="water">' +
      ['unknown', 'ankle', 'knee', 'waist', 'chest', 'roof']
        .map((k) => '<option>' + k + '</option>')
        .join('') +
      '</select></label></div>' +
      '<div class="choices">' +
      Object.entries(risks)
        .map(([k, v]) => '<label><input type="checkbox" name="risk" value="' + k + '">' + v + '</label>')
        .join('') +
      '</div>' +
      '<label>Callback number<input name="phone" type="tel" placeholder="Include country code" maxlength="23" autocomplete="tel"></label>' +
      '<label>What happened?<textarea maxlength="600" rows="2" name="note" placeholder="Any other details"></textarea></label><div id="suggestions" class="chips" hidden></div>' +
      '<small>Stored on this device. Retries while open for up to 30 minutes. The desk can share your report with configured response partners. Use My SOS to check delivery.</small>' +
      '<button class="sos">' +
      icon('radio-tower') +
      'Send to ReliefRank</button>' +
      btn('call', 'Emergency call', 'phone', 'link') +
      '</form>',
    'sos',
  )
  A.setGPS()
  const selected = S.selected
  if (selected)
    $('#gpsFix').innerHTML =
      '<label><input type="checkbox" name="attachPin" checked>Attach selected map pin</label><small>' +
      pos(selected) +
      ' · Check this point before sending</small>'
  const note = $('#report textarea')
  note.oninput = () => {
    const matches = suggest(note.value).filter((k) => !$('#report input[value="' + k + '"]').checked)
    $('#suggestions').hidden = !matches.length
    $('#suggestions').innerHTML =
      '<small>On-device suggestions · tap to add</small>' +
      matches.map((k) => btn('tag', '+ ' + risks[k], '', '', k)).join('')
  }
  bind('#report', async (f) => {
    if (f.has('attach') && !fresh()) throw Error('GPS is over 2 minutes old. Refresh GPS or uncheck it.')
    const gps = f.has('attach') ? S.gps : null,
      landmark = f.get('landmark').trim()
    const locationPoint = gps || (f.has('attachPin') && selected)
    if (!locationPoint && !landmark) throw Error('Add a location or use GPS.')
    const phone = f.get('phone').replace(/[() -]/g, '')
    if (phone && !/^\+?\d{5,20}$/.test(phone)) throw Error('Check the callback number.')
    const signal = {
      id: uuid(),
      created: new Date().toISOString(),
      landmark,
      people: Number(f.get('people')),
      water: f.get('water'),
      phone,
      risk: f.getAll('risk'),
      note: f.get('note').trim(),
      point: locationPoint ? { lat: locationPoint.lat, lon: locationPoint.lon } : null,
      accuracy: gps?.accuracy,
      fix: gps?.fix,
    }
    const r = { signal }
    try {
      save(r)
    } catch {
      throw Error('Device storage unavailable. Call or text for help.')
    }
    A.record(signal.id)
    await deliver(r)
  })
}
A.tag = (k) => {
  $('#report input[value="' + k + '"]').checked = true
  $('#report textarea').oninput()
}
const sending = new Set()
const expired = (r) => Date.now() - Date.parse(r.queued || r.signal.created) > 1800000
const heading = (r) =>
  r.received
    ? 'Desk received · ' + r.status
    : r.stopped
      ? 'Retries stopped'
      : r.error
        ? 'Check report · Unconfirmed'
        : sending.has(r.signal.id)
          ? 'Checking delivery…'
          : expired(r)
            ? 'Expired · Unconfirmed'
            : 'Saved here · Unconfirmed'
async function deliver(r) {
  const id = r.signal.id
  if (sending.has(id)) return
  sending.add(id)
  const refresh = () => {
    if (modal.open && modal.dataset.view === id) A.record(id)
    if (modal.open && modal.dataset.view === 'requests') A.requests()
  }
  if (!r.received) refresh()
  try {
    const result = r.received
      ? await api('receipt', 'GET', null, { 'X-Receipt': id })
      : await api('sos', 'POST', r.signal)
    if (result.received !== true) throw Error('No receipt')
    if (read(id)) save({ ...read(id), ...result, checked: Date.now(), error: null })
  } catch (e) {
    if ([409, 422].includes(e.status) && read(id)) save({ ...read(id), error: e.message })
  } finally {
    sending.delete(id)
    refresh()
  }
}
A.sync = () => {
  for (const r of records()) {
    if (
      S.online &&
      ((pending(r) && !expired(r) && !r.error) ||
        (r.received && r.status !== 'resolved' && Date.now() - Date.parse(r.signal.created) < 86400000))
    )
      deliver(r)
  }
}
A.requests = () =>
  show(
    'My SOS',
    '<p>Only reports saved on this device. A server receipt confirms storage, not dispatch.</p>' +
      (records()
        .map(
          (r) =>
            '<button class="box row" data-do="record" data-arg="' +
            r.signal.id +
            '"><span>' +
            esc(heading(r)) +
            '<small>' +
            new Date(r.signal.created).toLocaleString() +
            '</small></span>' +
            icon('chevron-right') +
            '</button>',
        )
        .join('') || '<div class="box">No saved reports</div>') +
      btn('sos', 'Send SOS', 'radio-tower', 'sos') +
      btn('scan', 'Read a shared SOS QR', 'scan-line'),
    'requests',
  )
function text(s) {
  return [
    'SOS · ' + s.created,
    s.point ? pos(s.point) + (s.fix ? ' ±' + s.accuracy + 'm at ' + s.fix : ' · Selected map pin') : '',
    s.landmark,
    s.people + ' people',
    s.risk.map((k) => risks[k]).join(', '),
    s.water === 'unknown' ? '' : 'Water: ' + s.water,
    s.note,
    s.phone ? 'Callback ' + s.phone : '',
  ]
    .filter(Boolean)
    .join('\n')
}
A.record = (id) => {
  const r = read(id)
  if (!r) return A.requests()
  const msg = text(r.signal)
  show(
    'My SOS',
    '<div class="box"><h2 class="' +
      (r.received ? 'ok' : 'warn') +
      '">' +
      heading(r) +
      '</h2><p>' +
      (r.received
        ? 'Receipt from this ReliefRank server. No proof of emergency dispatch. Last checked ' +
          clock(r.checked)
        : r.error
          ? esc(r.error)
          : r.stopped || expired(r)
            ? 'No automatic retries. An earlier attempt could still have arrived.'
            : 'Keep the app open. Retrying for up to 30 minutes. No confirmed receipt. Call or text if possible.') +
      '</p><small class="text">' +
      esc(msg) +
      '</small></div>' +
      (r.partners || [])
        .map((a) => '<p>Receipt from ' + esc(a.partner) + ' · ' + clock(a.accepted) + '</p>')
        .join('') +
      btn('call', 'Emergency call', 'phone', 'btn primary') +
      '<div class="row"><a class="btn" href="sms:' +
      esc(localStorage.trusted || '') +
      (/iPhone|iPad/.test(navigator.userAgent) ? '&' : '?') +
      'body=' +
      encodeURIComponent(msg) +
      '">Text SOS</a>' +
      btn('qr', 'Show QR', 'qr-code', 'btn', id) +
      '</div>' +
      '<small>SMS opens a draft. Choose a trusted recipient and press send. Requires mobile service. Show a QR to share nearby without a network.</small>' +
      '<div class="row">' +
      btn('copy', 'Copy', 'copy', 'btn', msg) +
      btn('retry', r.received ? 'Refresh' : 'Retry', 'refresh-cw', 'btn', id) +
      '</div>' +
      (pending(r)
        ? btn('stop', 'Stop retries', '', 'link', id)
        : btn('forget', 'Remove from this device', '', 'link', id)) +
      btn('requests', 'All requests', '', 'link'),
    id,
  )
}
A.retry = async (id) => {
  const r = read(id)
  r.stopped = false
  r.queued = new Date().toISOString()
  save(r)
  await deliver(r)
}
A.stop = (id) => {
  const r = read(id)
  r.stopped = true
  save(r)
  A.record(id)
}
A.forget = (id) => {
  localStorage.removeItem(key(id))
  count()
  A.requests()
}
A.copy = async (value) => {
  try {
    await navigator.clipboard.writeText(value)
    if (modal.open) $('#error').textContent = 'Copied'
    else notify('Copied')
  } catch {
    show('Copy manually', '<textarea rows="7" readonly>' + esc(value) + '</textarea>')
    $('dialog textarea').select()
  }
}
A.qr = (id) => {
  const msg = text(read(id).signal),
    qr = qrcode(0, 'L')
  qr.addData(Array.from(new TextEncoder().encode(msg), (n) => String.fromCharCode(n)).join(''), 'Byte')
  qr.make()
  show(
    'Share nearby',
    '<p>Show this to a trusted person. It includes the details below. They can scan and relay them by phone.</p><img class="qr" alt="SOS details" src="' +
      qr.createDataURL(5, 18) +
      '"><small class="text">' +
      esc(msg) +
      '</small>' +
      btn('record', 'Back', '', 'btn', id),
  )
}
A.scan = () => {
  show(
    'Read a shared SOS',
    '<label>Choose a photo of the QR<input id="photo" type="file" accept="image/*" capture="environment"></label><small>Processed on this device. Confirm details before relaying.</small><div id="result" class="stack"></div>',
  )
  $('#photo').onchange = async (e) => {
    try {
      await import('./vendor/scan.js')
      const im = await createImageBitmap(e.target.files[0]),
        c = document.createElement('canvas'),
        ratio = Math.min(1, 1600 / Math.max(im.width, im.height))
      c.width = im.width * ratio
      c.height = im.height * ratio
      const ctx = c.getContext('2d')
      ctx.drawImage(im, 0, 0, c.width, c.height)
      im.close()
      const result = window.jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height)
      if (!result?.data) throw Error()
      $('#result').innerHTML =
        '<div class="box text">' +
        esc(result.data) +
        '</div>' +
        btn('copy', 'Copy to relay', '', 'btn', result.data)
    } catch {
      notify('Could not read that image. Try a clear, closer photo.')
    }
  }
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  promptInstall = e
})
window.addEventListener('appinstalled', () => {
  localStorage.tutorial = 'start'
  A.guide()
})
A.install = async () => {
  if (promptInstall) {
    await promptInstall.prompt()
    promptInstall = null
  }
}
const steps = [
  [
    'Prepare your phone',
    'Open over HTTPS or on localhost. In Chrome or Edge, choose Install app. In Safari, choose Share → Add to Home Screen. Check Connected → storage before going offline.',
  ],
  [
    'Confirm your location',
    'Select your country in Contacts. Use my location gets a GPS fix and saves nearby maps while connected. Manage automatic saving in Maps & location. You can always type a landmark. A preview dot is never sent.',
  ],
  [
    'Read the map',
    'Drag to pan, pinch to zoom and tap the compass to face north. Open a place for coordinates. Links show direct distances. Use Search or long-press to pin a location. Check traffic and call to confirm access. Choose Globe to fly to a place, change layers or follow your GPS. Drag to explore and use Map to return.',
  ],
  [
    'Request assistance',
    'Call emergency services first in immediate danger. Send SOS records a request for the local desk. Include people, risks and a callback number.',
  ],
  [
    'Check delivery',
    'My SOS shows the last receipt. Without a network, use a QR to relay details in person or SMS if mobile service remains. Keep this app open for retries.',
  ],
]
A.guide = (n = 0) => {
  n = Number(n) || 0
  const step = steps[n]
  show(
    'Quick guide · ' + (n + 1) + ' / 5',
    '<div class="box"><h2>' +
      step[0] +
      '</h2><p>' +
      step[1] +
      '</p></div>' +
      (n === 0 && promptInstall ? btn('install', 'Install ReliefRank', 'download') : '') +
      '<div class="row">' +
      (n ? btn('guide', 'Back', '', 'btn', n - 1) : '') +
      (n === 4
        ? btn('done', 'Finish', '', 'btn primary')
        : btn('guide', 'Next', 'arrow-right', 'btn primary', n + 1)) +
      '</div>' +
      btn('done', 'Skip to map', '', 'link'),
  )
}
A.done = () => {
  localStorage.tutorial = 'done'
  close()
}
if (
  (matchMedia('(display-mode: standalone)').matches || navigator.standalone) &&
  localStorage.tutorial !== 'done'
)
  A.guide()
count()
