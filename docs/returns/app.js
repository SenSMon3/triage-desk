import * as api from './client.js'
import { locale, words } from './i18n.js'
import { workspace, sheet, sampleMessage } from './views.js'

const main = document.querySelector('#workspace')
const dialog = document.querySelector('#sheet')
const announce = document.querySelector('#announcements')
const params = new URLSearchParams(location.search)
const s = {
  sandbox: api.sandbox, samples: api.samples, lang: locale(params.get('lang')),
  role: params.get('role') === 'staff' ? 'staff' : 'buyer',
  service: 'starting', logged: false, buyer: null, staff: emptyStaff(), modal: '',
  again: false, buyerReason: 'CHANGE_MIND', error: '', accessOrder: null
}

// Secrets live in this module only. Never put them into URLs, storage, error
// messages, or markup. The one-time code is set on the textarea as a value.
let staffToken = ''
let buyerToken = ''
let issued = ''
let pending = null
let revision = 0
let busy = false
let polling = false
let lastListFetch = 0
let lastBuyerFetch = 0
let searchTimer
const drafts = new Map()

function emptyStaff() {
  return { kind: 'cases', q: '', exactOrderId: '', offset: 0, filter: 'all', focus: null, rows: [] }
}

function updateUrl() {
  const url = new URL(location.pathname, location.origin)
  url.searchParams.set('lang', s.lang)
  if (s.role === 'staff') url.searchParams.set('role', 'staff')
  history.replaceState(null, '', url)
}

function saveDraft(input) {
  const scope = input.form?.dataset.scope
  if (!scope || !input.name || input.type === 'password') return
  if (!drafts.has(scope)) drafts.set(scope, new Map())
  const value = input.type === 'checkbox' ? input.checked : input.value
  drafts.get(scope).set(input.name, value)
}

function restoreDrafts(root) {
  for (const form of root.querySelectorAll('form[data-scope]')) {
    const values = drafts.get(form.dataset.scope)
    if (!values) continue
    for (const [name, value] of values) {
      const field = form.elements.namedItem(name)
      if (field instanceof RadioNodeList) field.value = value
      else if (field?.type === 'checkbox') field.checked = value
      else if (field) field.value = value
    }
  }
}

function say(key) {
  announce.textContent = words(s.lang)(key)
}

function paint({ keep = false, go = '' } = {}) {
  const active = document.activeElement
  const test = keep ? active?.dataset.testid : ''
  const selection = test && active.selectionStart != null ? [active.selectionStart, active.selectionEnd] : null
  const scroll = main.querySelector('.rows')?.scrollTop
  document.documentElement.lang = s.lang === 'zh' ? 'zh-CN' : 'en'
  document.title = words(s.lang)(s.role === 'buyer' ? 'buyerTitle' : 'staffTitle') + ' · Triage Desk'
  main.innerHTML = workspace(s)
  restoreDrafts(main)
  const rows = main.querySelector('.rows')
  if (rows && keep && scroll) rows.scrollTop = scroll
  if (test) {
    const next = main.querySelector(`[data-testid="${CSS.escape(test)}"]`)
    next?.focus({ preventScroll: true })
    if (next && selection && next.setSelectionRange) next.setSelectionRange(...selection)
  }
  if (go) {
    const target = main.querySelector(go)
    target?.focus({ preventScroll: true })
    const bounds = target?.getBoundingClientRect()
    if (bounds && (bounds.top < 0 || bounds.top > innerHeight * 0.58)) {
      target.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
  }
}

function clearMessage() {
  s.error = ''
  for (const el of document.querySelectorAll('.feedback')) el.hidden = true
}

function showError(key) {
  s.error = key
  const banner = (dialog.open ? dialog : main).querySelector('.feedback')
  if (!banner) return
  banner.querySelector('span').textContent = words(s.lang)(key)
  banner.hidden = false
  banner.scrollIntoView({ block: 'nearest' })
}

function openModal(name) {
  clearMessage()
  s.modal = name
  dialog.innerHTML = sheet(s)
  restoreDrafts(dialog)
  if (name === 'ask') {
    const draft = dialog.querySelector('[data-act="use-draft"]')
    if (draft) draft.hidden = !!dialog.querySelector('[name="question"]').value.trim()
  }
  if (name === 'access') {
    dialog.querySelector('textarea').value = issued
  }
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
  dialog.querySelector('input, textarea:not([readonly])')?.focus({ preventScroll: true })
}

function dismiss() {
  if (dialog.open) dialog.close()
  if (s.modal === 'access') {
    issued = ''
    s.accessOrder = null
  }
  s.modal = ''
  dialog.replaceChildren()
}

function signOut() {
  dismiss()
  buyerToken = staffToken = issued = ''
  s.logged = false
  s.buyer = null
  s.staff = emptyStaff()
  pending = null
  drafts.clear()
  s.again = false
  s.buyerReason = 'CHANGE_MIND'
  paint()
}

function rowId(record) {
  return record?.id ?? record?.orderId
}

async function list(token, current) {
  const { kind, q, offset, exactOrderId } = current
  const rows = kind === 'cases'
    ? await api.cases(token, exactOrderId ? '' : q, offset, exactOrderId, current.filter)
    : await api.orders(token, exactOrderId ? '' : q, offset, exactOrderId)
  // An update from a second operator can move the selected case out of
  // the filter. Never move an open form to the next customer on refresh.
  let focus = rows.find(row => rowId(row) === rowId(current.focus))
  if (!current.focus) focus = rows[0] ?? null
  else if (!focus) {
    focus = kind === 'cases'
      ? await api.getCase(token, current.focus.id)
      : (await api.orders(token, '', 0, current.focus.orderId))[0] ?? null
  }
  lastListFetch = Date.now()
  return { ...current, rows, focus }
}

async function switchStaff(token, id = null) {
  const staff = await list(token, emptyStaff())
  if (id) staff.focus = staff.rows.find(item => item.id === id) ?? await api.getCase(token, id)
  staffToken = token
  s.logged = true
  s.role = 'staff'
  s.staff = staff
  updateUrl()
  paint({ go: id ? '.staff-detail h2' : '' })
}

async function switchBuyer(token) {
  const info = await api.mine(token)
  buyerToken = token
  s.buyer = info
  s.logged = true
  s.role = 'buyer'
  s.again = false
  s.buyerReason = drafts.get('apply/' + info.order.orderId)?.get('reason') || 'CHANGE_MIND'
  lastBuyerFetch = Date.now()
  dismiss()
  updateUrl()
  paint({ go: info.case ? '.status' : '.title-line h1' })
}

async function start() {
  s.service = 'starting'
  updateUrl()
  paint()
  try {
    s.service = (await api.health()).enabled ? 'ready' : 'disabled'
    if (s.sandbox && s.service === 'ready') {
      if (s.role === 'staff') return await switchStaff(api.demoStaff)
      return await switchBuyer(s.samples[0].buyerToken)
    }
  } catch (error) {
    s.service = error.status === 404 ? 'disabled' : 'offline'
  }
  paint()
}

function actionError(error, intent) {
  if (error.status === 401 || error.status === 403) {
    if (s.logged && !s.sandbox) signOut()
    return s.role === 'buyer' ? 'expired' : 'invalidStaff'
  }
  if (error.status === 409) {
    if (intent === 'register') return 'duplicateOrder'
    if (intent === 'record') return 'duplicateReceipt'
    return 'conflict'
  }
  if (error.status === 404) return 'notFound'
  if (error.status === 400) return 'invalidForm'
  return error.status === 0 || error.status >= 500 ? 'offline' : 'actionFailed'
}

async function run(task, intent = '') {
  if (busy) return
  busy = true
  revision++
  clearMessage()
  clearTimeout(searchTimer)
  document.body.setAttribute('aria-busy', 'true')
  try {
    await task()
  } catch (error) {
    const key = actionError(error, intent)
    if (error.status === 409 && s.logged && intent !== 'register' && intent !== 'rotate') {
      dismiss()
      try { await refresh() } catch (refreshError) { showError(actionError(refreshError)); return }
    }
    showError(key)
  } finally {
    document.body.removeAttribute('aria-busy')
    busy = false
  }
}

function setStaffCase(entry) {
  const staff = s.staff
  staff.focus = entry
  const i = staff.rows.findIndex(row => row.id === entry.id)
  if (i >= 0) staff.rows[i] = entry
}

async function refresh() {
  if (s.role === 'staff') s.staff = await list(staffToken, s.staff)
  else {
    s.buyer = await api.mine(buyerToken)
    if (s.buyer.case?.status !== 'CANCELLED') s.again = false
  }
  paint({ keep: true })
  say('refreshDone')
}

// Discard a poll if the active role, order or form changed during the request.
// Only repaint when the selected record or queue actually changed.
async function poll() {
  if (polling || busy || document.hidden || !s.logged || dialog.open) return
  const current = revision
  const stale = () => current !== revision || busy || dialog.open || document.hidden
  const staff = s.role === 'staff'
  const old = staff ? s.staff.focus : s.buyer.case
  if (staff && main.querySelector('[name="q"]')?.value.trim() !== s.staff.q) return
  if (!staff && ['REJECTED', 'REFUNDED'].includes(old?.status)) return
  if (!staff && (!old || old.status === 'CANCELLED') && (s.sandbox || Date.now() - lastBuyerFetch < 10000)) return
  polling = true
  try {
    if (staff && (Date.now() - lastListFetch > 10000 || s.staff.filter !== 'all')) {
      const next = await list(staffToken, s.staff)
      if (stale() || JSON.stringify(next) === JSON.stringify(s.staff)) return
      s.staff = next
    } else if (staff) {
      if (!old?.id || s.staff.kind !== 'cases' || ['CANCELLED','REJECTED','REFUNDED'].includes(old.status)) return
      const next = await api.getCase(staffToken, old.id)
      if (stale() || next.version === old.version) return
      setStaffCase(next)
    } else {
      const next = await api.mine(buyerToken)
      if (stale()) return
      lastBuyerFetch = Date.now()
      if (next.case?.id === old?.id && next.case?.version === old?.version) return
      s.buyer = next
      s.again = false
    }
    clearMessage()
    paint({ keep: true })
    const updated = staff ? s.staff.focus : s.buyer.case
    if (updated?.status && updated.status !== old?.status) say(updated.status)
  } catch (error) {
    if (!stale() && !s.error) showError(actionError(error))
  } finally {
    polling = false
  }
}

async function showList(update) {
  s.staff = await list(staffToken, { ...emptyStaff(), kind: s.staff.kind, ...update })
  paint({ keep: true })
}

// A slow search must not replace a more recent query or an open form.
async function search(field) {
  if (!field.isConnected || dialog.open) return
  if (busy) {
    searchTimer = setTimeout(() => search(field), 250)
    return
  }
  const current = ++revision
  const q = field.value.trim()
  try {
    const next = await list(staffToken, { ...emptyStaff(), kind: s.staff.kind, q, filter: s.staff.filter })
    if (current !== revision || dialog.open) return
    s.staff = next
    clearMessage()
    paint({ keep: true })
  } catch (error) {
    if (current === revision) showError(actionError(error))
  }
}

function validate(field, error) {
  field.setCustomValidity(words(s.lang)(error))
  field.reportValidity()
}

function amount(field, expected) {
  const value = field.value.trim()
  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(value)) return validate(field, 'badAmount')
  const [major, minor = ''] = value.split('.')
  const cents = Number(major) * 100 + Number(minor.padEnd(2, '0'))
  if (cents <= 0 || cents > 1_000_000_000) return validate(field, 'badAmount')
  if (expected !== undefined && expected !== cents) return validate(field, 'refundAmountError')
  return cents
}

// An ambiguous response must not turn a retry into a second return or a
// second credential. Bind the request ID and issued token to this exact write.
async function write(scope, body, send, issueCode = false) {
  const signature = JSON.stringify([scope, body])
  if (pending?.signature !== signature) {
    pending = { signature, requestId: api.newId() }
    if (issueCode) pending.buyerToken = api.newToken()
  }
  const { requestId, buyerToken: token } = pending
  try {
    const result = await send({ ...body, requestId, ...(issueCode ? { buyerToken: token } : {}) })
    pending = null
    if (issueCode) issued = token
    return result
  } catch (error) {
    if (error.status > 0 && error.status < 500) pending = null
    throw error
  }
}

function caseSaved(entry) {
  if (s.role === 'buyer') {
    s.buyer.case = entry
    s.again = false
  } else {
    setStaffCase(entry)
    if (s.staff.filter !== 'all') {
      s.staff.filter = 'all'
      s.staff.offset = 0
      lastListFetch = 0
    }
  }
  dismiss()
  paint({ keep: true, go: '.status' })
  say(entry.status)
}

async function staffWrite(action, extra = {}) {
  const { id, version } = s.staff.focus
  const entry = await write(id, { version, action, ...extra }, body => api.staffAction(staffToken, id, body))
  caseSaved(entry)
}

async function buyerWrite(action, extra = {}) {
  const { id, version } = s.buyer.case
  const entry = await write(id, { id, version, action, ...extra }, body => api.buyerAction(buyerToken, body))
  caseSaved(entry)
}

function orderSaved(order) {
  dismiss()
  s.accessOrder = order
  s.staff = { ...emptyStaff(), kind: 'orders', q: order.orderId, exactOrderId: order.orderId, rows: [order], focus: order }
  paint()
  openModal('access')
}

async function send(form) {
  const fields = form.elements
  const get = name => fields.namedItem(name).value.trim()
  for (const input of form.querySelectorAll('input[required], textarea[required]')) {
    if (!input.value.trim()) return validate(input, 'blanks')
  }
  const intent = form.dataset.form
  switch (intent) {
    case 'login':
      if (s.role === 'staff') return switchStaff(get('staff-token'))
      return switchBuyer(get('buyer-token'))
    case 'register': {
      const amountMinor = amount(fields.namedItem('amount'))
      if (!amountMinor) return
      const payload = { order: {
        orderId: get('orderId'), item: get('item'), amountMinor, currency: get('currency'),
        deliveredOn: get('deliveredOn'), returnable: fields.namedItem('returnable').checked
      } }
      const order = await write('register', payload, body => api.register(staffToken, body), true)
      orderSaved(order)
      break
    }
    case 'rotate': {
      const { orderId } = s.staff.focus
      const order = await write('rotate/' + orderId, {}, body => api.rotate(staffToken, orderId, body), true)
      orderSaved(order)
      break
    }
    case 'apply': {
      const payload = { reason: get('reason'), detail: get('detail'), lang: s.lang }
      const entry = await write('apply/' + s.buyer.order.orderId, payload, body => api.apply(buyerToken, body))
      caseSaved(entry)
      break
    }
    case 'ask':
      await staffWrite('ASK', { note: get('question') })
      break
    case 'reply':
      await buyerWrite('REPLY', { note: get('reply') })
      break
    case 'cancel':
      await buyerWrite('CANCEL')
      break
    case 'ship':
      await buyerWrite('SHIP', { carrier: get('carrier'), number: get('tracking') })
      break
    case 'approve':
      if (get('note') === s.staff.focus.assessment?.draft?.trim()) {
        return validate(fields.namedItem('note'), 'needsInstructions')
      }
      await staffWrite('APPROVE', { note: get('note') })
      break
    case 'reject':
      await staffWrite('REJECT', { note: get('reject-note') })
      break
    case 'receive':
      await staffWrite('RECEIVE', { note: get('receive-note') })
      break
    case 'record': {
      const amountMinor = amount(fields.namedItem('paid-amount'), s.staff.focus.order.amountMinor)
      if (!amountMinor || !fields.namedItem('paid-check').checked) return
      await staffWrite('RECORD_REFUND', { amountMinor, reference: get('reference'), note: get('refund-note') })
      break
    }
    case 'reset':
      if (s.sandbox) {
        api.resetDemo()
        signOut()
        s.role = 'buyer'
        await start()
      }
      break
  }
  drafts.delete(form.dataset.scope)
}

async function copyCode() {
  const result = dialog.querySelector('.copy-result')
  result.hidden = false
  try {
    await navigator.clipboard.writeText(issued)
    result.textContent = words(s.lang)('copied')
  } catch {
    dialog.querySelector('textarea')?.select()
    result.textContent = words(s.lang)('copyError')
  }
}

async function chooseRole(role) {
  if (role === s.role) return
  if (s.sandbox) {
    if (role === 'staff') return switchStaff(api.demoStaff, s.buyer?.case?.id)
    return switchBuyer(api.demoCode(s.staff.focus?.order?.orderId || s.staff.focus?.orderId || s.buyer?.order?.orderId)
      || s.samples[0].buyerToken)
  }
  // A buyer using a shared workstation cannot switch back to an unlocked
  // staff view. Role changes on the live service always require a new key.
  s.role = role
  updateUrl()
  signOut()
}

async function act(button) {
  const { act: name, id } = button.dataset
  if (name.startsWith('sample-')) return switchBuyer(s.samples[Number(name.slice(7))].buyerToken)
  if (name.startsWith('filter-')) {
    return showList({ q: s.staff.q, exactOrderId: s.staff.exactOrderId, filter: name.slice(7) })
  }
  switch (name) {
    case 'language':
      s.lang = s.lang === 'zh' ? 'en' : 'zh'
      updateUrl()
      paint({ keep: true })
      break
    case 'buyer-tab': case 'staff-tab':
      return chooseRole(name === 'buyer-tab' ? 'buyer' : 'staff')
    case 'to-staff': case 'to-buyer':
      return chooseRole(name === 'to-staff' ? 'staff' : 'buyer')
    case 'open-code': return openModal('buyerLogin')
    case 'reset-demo': return openModal('reset')
    case 'rotate-code': return openModal('rotate')
    case 'register-order': return openModal('register')
    case 'dismiss': case 'access-done': return dismiss()
    case 'ask': case 'receive': case 'reject': case 'cancel': return openModal(name)
    case 'use-draft': {
      const field = dialog.querySelector('[name="question"]')
      if (!field || field.value.trim()) return
      field.value = s.staff.focus.assessment.draft
      field.setCustomValidity('')
      saveDraft(field)
      button.hidden = true
      field.focus()
      break
    }
    case 'copy': return copyCode()
    case 'try-order':
      if (s.sandbox) return switchBuyer(issued)
      break
    case 'refresh': return refresh()
    case 'logout': return signOut()
    case 'retry': return start()
    case 'reapply':
      s.again = true
      s.buyerReason = 'CHANGE_MIND'
      paint({ go: '.buyer-action' })
      break
    case 'cases-tab': case 'orders-tab': return showList({ kind: name.split('-')[0] })
    case 'next-page': case 'previous-page':
      return showList({ q: s.staff.q, exactOrderId: s.staff.exactOrderId, filter: s.staff.filter,
        offset: s.staff.offset + (name === 'next-page' ? 200 : -200) })
    case 'order-returns': case 'order-details': {
      const orders = name === 'order-details'
      const orderId = orders ? s.staff.focus.order.orderId : s.staff.focus.orderId
      return showList({ kind: orders ? 'orders' : 'cases', q: orderId, exactOrderId: orderId })
    }
    case 'clear-query': return showList({})
    case 'case':
      setStaffCase(await api.getCase(staffToken, id))
      paint({ keep: true, go: '.staff-detail h2' })
      break
    case 'order':
      s.staff.focus = s.staff.rows.find(order => order.orderId === id)
      paint({ keep: true, go: '.staff-detail h2' })
      break
    case 'take-over': return staffWrite('TAKE_OVER')
  }
}

document.addEventListener('submit', event => {
  event.preventDefault()
  const form = event.target
  if (form.dataset.form === 'search') {
    clearTimeout(searchTimer)
    search(form.elements.namedItem('q'))
    return
  }
  run(() => send(form), form.dataset.form)
})

document.addEventListener('input', event => {
  const field = event.target
  field.setCustomValidity('')
  if (field.name === 'q') {
    revision++
    clearTimeout(searchTimer)
    if (!event.isComposing) searchTimer = setTimeout(() => search(field), 380)
    return
  }
  if (field.name === 'question') {
    const draft = dialog.querySelector('[data-act="use-draft"]')
    if (draft) draft.hidden = !!field.value.trim()
  }
  if (field.name === 'reason') {
    s.buyerReason = field.value
    if (s.sandbox && !drafts.get(field.form.dataset.scope)?.has('detail')) {
      field.form.elements.namedItem('detail').value = sampleMessage(s, field.value)
    }
  }
  saveDraft(field)
})

document.addEventListener('click', event => {
  const menu = main.querySelector('.projects')
  if (menu && !menu.contains(event.target)) menu.open = false
  const button = event.target.closest('button[data-act]')
  if (button) run(() => act(button), button.dataset.act)
})

dialog.addEventListener('cancel', event => {
  event.preventDefault()
  if (!busy) dismiss()
})

document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return
  const menu = main.querySelector('.projects[open]')
  if (menu) {
    menu.open = false
    menu.querySelector('summary').focus()
  }
})

document.addEventListener('visibilitychange', () => { if (!document.hidden) poll() })
window.addEventListener('pageshow', event => {
  if (event.persisted && !s.sandbox) signOut()
})
run(start)
setInterval(poll, api.sandbox ? 800 : 3000)
