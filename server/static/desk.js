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
  show,
  notify,
  close,
  api,
  bind,
} from './ui.js'
const desk = (url, verb = 'GET', data) =>
  api(url, verb, data, { Authorization: 'Bearer ' + S.key }, url === 'messages' ? 300000 : 12000)
let group = 'Active',
  cases = [],
  refreshing = false
A.desk = async () => {
  if (!S.key) {
    show(
      'Responder desk',
      '<p>For operators of this ReliefRank server. Enter the private key printed when the server starts or set by its administrator.</p><form id="unlock"><label>Responder key<input type="password" required name="key" autocomplete="off"></label><button class="btn primary">Unlock desk</button></form>',
    )
    bind('#unlock', async (f) => {
      S.key = f.get('key').trim()
      try {
        await desk('cases')
        A.desk()
      } catch (e) {
        S.key = ''
        throw e
      }
    })
    return
  }
  show(
    'Responder desk',
    '<div class="row">' +
      btn('paste', 'Add messages', 'plus') +
      btn('road', 'Road report', 'car') +
      '</div>' +
      '<p>Review every original. Scores are provisional. Verify direct SOS reports, including fire and police needs, even at low scores.</p><div class="chips">' +
      ['Active', 'Needs call', 'Assigned', 'Resolved']
        .map((k) => btn('group', k, '', group === k ? 'selected' : '', k))
        .join('') +
      '</div><small id="last">Checking inbox…</small><div id="queue" class="stack"></div>' +
      btn('lock', 'Lock desk', 'lock', 'link'),
    'desk',
  )
  await reload()
}
A.group = (k) => {
  group = k
  A.desk()
}
A.lock = () => {
  S.key = ''
  cases = []
  A.home()
}
async function reload() {
  if (refreshing || !modal.open || modal.dataset.view !== 'desk') return
  refreshing = true
  try {
    const list = await desk('cases')
    if (!S.key || !$('#queue')) return
    cases = list.filter((c) =>
      group === 'Active' ? c.status !== 'resolved' : c.status === group.toLowerCase(),
    )
    $('#queue').innerHTML =
      cases
        .map(
          (c) =>
            '<button class="box row" data-do="detail" data-arg="' +
            c.case_id +
            '"><div><h3>' +
            esc(c.location_text || 'Location needed') +
            '</h3><small>' +
            esc(c.status) +
            ' · ' +
            (c.people_count || '?') +
            ' people · ' +
            esc(c.received_at.replace('T', ' ')) +
            '</small><small>' +
            esc(c.raw_texts.at(-1).slice(0, 160)) +
            '</small></div><h2 class="warn">' +
            c.score +
            '</h2></button>',
        )
        .join('') || '<div class="box">No cases in this queue</div>'
    $('#last').textContent = cases.length + ' cases · Checked ' + clock(Date.now())
  } catch {
    if ($('#last')) {
      $('#last').textContent = 'Disconnected · No current data'
      $('#queue').innerHTML = ''
    }
  } finally {
    refreshing = false
  }
}
setInterval(reload, 6000)
A.paste = () => {
  show(
    'Triage messages',
    '<p>One SOS per line. Gemma runs on the server computer via Ollama when available. Otherwise an English keyword parser assists review.</p><form id="ingest"><textarea rows="7" required maxlength="20000" name="text" placeholder="Paste up to 40 reports"></textarea><button class="btn primary">Rank messages</button></form>' +
      btn('desk', 'Back to desk', '', 'link'),
  )
  bind('#ingest', async (f) => {
    await desk('messages', 'POST', { text: f.get('text') })
    group = 'Active'
    A.desk()
  })
}
A.detail = async (id) => {
  const c = await desk('cases/' + id)
  show(
    'Review request',
    '<div class="box"><div class="row"><h3>' +
      esc(c.location_text || 'Location unknown') +
      '</h3><h2 class="warn">' +
      c.score +
      '/100</h2></div><p>' +
      esc(c.reasons.join(' · ') || 'No scoring factors reported') +
      '</p><small>' +
      esc(c.gemma_note) +
      '</small></div>' +
      (c.acknowledged || [])
        .map((a) => '<p>Receipt from ' + esc(a.partner) + ' · ' + clock(a.accepted) + '</p>')
        .join('') +
      '<h3>Original messages</h3>' +
      c.raw_texts.map((m) => '<p class="box text">' + esc(m) + '</p>').join('') +
      (c.phone
        ? '<a class="btn" href="tel:' +
          esc(c.phone.replace(/[^+0-9]/g, '')) +
          '">Call ' +
          esc(c.phone) +
          '</a>'
        : '') +
      (c.lat != null
        ? btn('locateCase', (c.area ? 'Approximate area · ' : 'User point · ') + pos(c), 'map-pin', 'btn', id)
        : '') +
      (c.call_script
        ? '<details><summary>Follow-up questions</summary><p class="text">' +
          esc(c.call_script) +
          '</p></details>'
        : '') +
      '<form id="change"><label>Desk status<select name="status">' +
      ['new', 'needs call', 'assigned', 'resolved']
        .map((k) => '<option ' + (k === c.status ? 'selected' : '') + '>' + k + '</option>')
        .join('') +
      '</select></label><button class="btn primary">Save status</button></form>' +
      (c.partners.length && c.status !== 'resolved'
        ? '<h3>Forward full report</h3><small>Verify jurisdiction and contact first.</small>' +
          c.partners
            .map((p) =>
              btn('forward', esc(p.name) + ' · ' + p.km + ' km', 'send', 'btn', JSON.stringify([id, p.name])),
            )
            .join('')
        : '<small>No eligible agency connection. Contact the appropriate service directly.</small>') +
      btn('desk', 'Back to desk', '', 'link'),
  )
  bind('#change', async (f) => {
    await desk('cases/' + id, 'PATCH', { status: f.get('status') })
    A.desk()
  })
}
A.locateCase = async (id) => A.caseMap(await desk('cases/' + id))
A.forward = (value) => {
  const [id, name] = JSON.parse(value)
  show(
    'Confirm forwarding',
    '<p>Send this full SOS, including personal details and coordinates, to ' +
      esc(name) +
      '? Confirm the organization is authorized to receive it.</p>' +
      btn('sendPartner', 'Confirm and send', 'send', 'btn primary', value) +
      btn('detail', 'Cancel', '', 'link', id),
  )
}
A.sendPartner = async (value, b) => {
  const [id, name] = JSON.parse(value)
  b.disabled = true
  const r = await desk('cases/' + id + '/forward?partner=' + encodeURIComponent(name), 'POST')
  show(
    'Partner receipt',
    '<p>' +
      esc(r.partner) +
      ' acknowledged the report at ' +
      clock(r.accepted) +
      '. Dispatch remains unconfirmed.</p>' +
      btn('desk', 'Back to desk'),
  )
}
A.road = (place) => {
  show(
    'Publish road report',
    '<p>Share an observed condition with everyone on this server for 15 minutes. Enter public road coordinates only.</p><form id="road"><label>Public location<input required name="name" maxlength="80"></label><label>Observed condition<select name="kind"><option>Closed</option><option>Heavy traffic</option><option>Slow traffic</option><option>Flooding</option></select></label><div class="row"><label>Latitude<input type="number" min="-90" max="90" step="any" required name="lat"></label><label>Longitude<input type="number" min="-180" max="180" step="any" required name="lon"></label></div><button class="btn primary">Publish to local map</button></form>' +
      S.roads.map((r) => btn('revoke', 'Remove ' + esc(r.name), 'x', 'btn', r.id)).join('') +
      btn('desk', 'Back to desk', '', 'link'),
  )
  if (place?.name) {
    $('#title').textContent = 'Publish facility status'
    $('#body p').textContent =
      'Only publish a recent, confirmed facility update. It will be visible for 15 minutes.'
    $('#road [name=name]').value = place.name.slice(0, 80)
    $('#road [name=lat]').value = place.lat
    $('#road [name=lon]').value = place.lon
    $('#road select').innerHTML =
      '<option>Service interrupted</option><option>Service available</option>' +
      (place.kind === 'hospital' ? '<option>Receiving patients</option>' : '')
  }
  bind('#road', async (f) => {
    await desk('roads', 'POST', Object.fromEntries(f))
    A.desk()
  })
}
A.revoke = async (id) => {
  await desk('roads/' + id, 'DELETE')
  A.desk()
}
