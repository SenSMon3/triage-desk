// Isolated training data for the hosted walkthrough. Reloading starts a new session.
// There is no live order store, payment client or model endpoint in this adapter.
import { policy } from './policy.js'

const DAY = 86_400_000
const dateAt = ms => new Date(ms).toISOString().slice(0, 10)
const now = () => new Date().toISOString()
const age = order => (Date.parse(dateAt(Date.now())) - Date.parse(order.deliveredOn)) / DAY
const clone = value => JSON.parse(JSON.stringify(value))

const flags = policy.flags.map(([pattern, issue]) => [new RegExp(pattern, 'i'), issue])

function assessment(entry) {
  const { ageDays, order, reason, lang, detail } = entry
  const days = policy.windowDays
  const eligible = ageDays <= days
  let issue = reason
  const match = flags.find(([pattern]) => pattern.test(detail))
  if (match && (match[1] === 'SAFETY' || (reason !== 'DAMAGED' && reason !== 'WRONG_ITEM'))) {
    issue = match[1]
  }
  if (issue === 'CHANGE_MIND') {
    issue = !order.returnable ? 'EXCLUDED' : eligible ? 'STANDARD' : 'LATE'
  }
  const [message, draft] = policy[lang][issue]
  const when = lang === 'zh'
    ? (ageDays ? '申请时签收已满 ' + ageDays + ' 天' : '买家在签收当天提交了申请')
    : (ageDays ? 'Filed ' + ageDays + (ageDays === 1 ? ' day' : ' days') + ' after delivery' : 'Filed on the day of delivery')
  const prefix = lang === 'zh' ? when + '，常规退货期 ' + days + ' 天。'
    : when + '. The return window is ' + days + (days === 1 ? ' day.' : ' days.') + ' '
  return {
    decision: issue === 'STANDARD' ? 'RECOMMEND_APPROVAL' : 'MANUAL_REVIEW',
    summary: ['MISSING_PARCEL', 'REFUND_TRACE'].includes(issue) ? message : prefix + message,
    draft, eligible, windowDays: days, source: 'rules',
    policy: policy.citation,
  }
}

export function createPracticeStore({ newId, newToken, problem }) {
  const staff = newToken()
  const samples = []
  const orders = new Map()
  const codes = new Map()
  const tickets = new Map()
  const history = new Map()
  const references = new Set()
  const pending = new Map()
  const catalog = new Map()
  const charges = new Map()

  function reset() {
    for (const t of [orders, codes, tickets, history, references, pending, catalog, charges]) t.clear()
    samples.length = 0
    const data = [
      ['SO-1048', 'Field tote', 8400, 6, true],
      ['SO-1052', 'Studio mug', 3600, 21, true],
      ['SO-1061', 'Monogrammed notebook', 2800, 3, false],
    ]
    for (const [orderId, item, amountMinor, ageDays, returnable] of data) {
      const order = { orderId, item, amountMinor, currency: 'USD', deliveredOn: dateAt(Date.now() - ageDays * DAY), returnable }
      const buyerToken = newToken()
      orders.set(orderId, order)
      codes.set(orderId, buyerToken)
      samples.push({ buyerToken, order, ageDays })
    }
    for (const [orderId, item, amountMinor] of [
      ['V81022', 'Canvas bag', 8400], ['V81037', 'Ceramic cup', 3600], ['V81048', 'Daypack', 5800]
    ]) {
      catalog.set(orderId, { orderId, item, amountMinor, currency: 'USD', deliveredOn: dateAt(Date.now()),
        returnable: true, carrier: 'Parcel Lane', number: 'RT-' + orderId, outboundNumber: 'OUT-' + orderId })
    }
  }
  reset()

  function ensure(valid, status = 400) {
    if (valid) return
    const message = ({
      401: 'Check your access code.', 404: 'Not found.',
      409: 'The order or return has changed. Refresh and check the current details.',
    })[status] || 'Check the required fields.'
    throw problem(status, message, 'PRACTICE_' + status)
  }
  function field(value, max) {
    ensure(typeof value === 'string' && value.trim().length && value.length <= max)
    return value.trim()
  }
  function publicCase(entry) {
    return entry ? { ...entry, assessment: null } : null
  }
  function label(order) {
    const row = catalog.get(order.orderId)
    if (!row) return {}
    const { carrier, number, outboundNumber } = row
    return { store: { carrier, number, outboundNumber, trackingState: 'LABEL_CREATED', refundState: 'NONE' } }
  }
  // The payment ledger is separate from the desk. A lost response leaves an
  // existing receipt which can only be recovered by looking up that operation.
  function platform(entry, data) {
    const { store, order } = entry
    ensure(store && data.version === entry.version, 409)
    const note = (en, zh) => entry.lang === 'zh' ? zh : en
    if (data.action === 'SCAN' || data.action === 'SYNC') {
      ensure(entry.status === 'SHIPPED', 409)
      if (data.action === 'SYNC' || store.trackingState === 'DELIVERED') return entry
      store.trackingState = store.trackingState === 'LABEL_CREATED' ? 'IN_TRANSIT' : 'DELIVERED'
      transition(entry, 'SHIPPED', store.trackingState === 'DELIVERED'
        ? note('The return reached the warehouse. Inspection is next.', '退件已送达仓库，等待验货。')
        : note('The carrier collected the return.', '快递已揽收退件。'))
      return entry
    }
    ensure(entry.status === 'RECEIVED', 409)
    if (data.action === 'REFUND') {
      ensure(['NONE', 'DECLINED'].includes(store.refundState) && !charges.has(order.orderId), 409)
      const scenario = data.scenario ?? 'NORMAL'
      ensure(['NORMAL', 'DECLINE', 'LOST', 'UNSENT'].includes(scenario))
      transition(entry, 'RECEIVED', note('Full refund requested. Waiting for confirmation.', '已申请全额退款，等待平台确认。'))
      if (scenario === 'UNSENT') {
        store.refundState = 'UNKNOWN'
        return entry
      }
      if (scenario === 'DECLINE') {
        store.refundState = 'DECLINED'
        transition(entry, 'RECEIVED', note('The store declined the refund. Staff will follow up.', '平台未受理这笔退款，客服会继续处理。'))
        return entry
      }
      const reference = 'RF-' + newId().replaceAll('-', '')
      references.add(reference)
      charges.set(order.orderId, { reference, amountMinor: order.amountMinor, currency: order.currency })
      if (scenario === 'LOST') {
        store.refundState = 'UNKNOWN'
        return entry
      }
    } else if (data.action === 'CLOSE_MISSING') {
      ensure(store.refundState === 'UNKNOWN', 409)
      if (!charges.has(order.orderId)) {
        store.refundState = 'DECLINED'
        transition(entry, 'RECEIVED', note('The store declined the refund. Staff will follow up.', '平台未受理这笔退款，客服会继续处理。'))
        return entry
      }
    } else {
      ensure(data.action === 'CHECK_REFUND' && ['UNKNOWN', 'PENDING'].includes(store.refundState), 409)
      if (!charges.has(order.orderId)) return entry
    }
    const receipt = charges.get(order.orderId)
    ensure(receipt && receipt.amountMinor === order.amountMinor && receipt.currency === order.currency, 409)
    entry.refund = receipt
    store.refundState = 'SETTLED'
    transition(entry, 'REFUNDED', note('The store confirmed the refund.', '平台已确认退款。'))
    return entry
  }
  function transition(entry, status, note = '') {
    const at = now()
    entry.status = status
    entry.version++
    entry.updatedAt = at
    entry.events.push({ status, at, note })
    if (status !== 'SCREENING') pending.delete(entry.id)
  }
  function updateScreenings() {
    for (const [id, dueAt] of pending) {
      if (Date.now() < dueAt) continue
      const entry = tickets.get(id)
      if (entry?.status === 'SCREENING') {
        entry.assessment = assessment(entry)
        transition(entry, 'REVIEW')
      }
      pending.delete(id)
    }
  }
  function change(entry, data, isBuyer) {
    ensure(entry, 404)
    ensure(data.version === entry.version, 409)
    if (isBuyer) {
      ensure(entry.id === data.id, 409)
      if (data.action === 'CANCEL') {
        ensure(['SCREENING', 'REVIEW', 'NEEDS_INFO', 'APPROVED'].includes(entry.status), 409)
        transition(entry, 'CANCELLED', data.note ? field(data.note, 1000) : '')
      } else if (data.action === 'REPLY') {
        ensure(entry.status === 'NEEDS_INFO', 409)
        transition(entry, 'REVIEW', field(data.note, 1000))
      } else {
        ensure(data.action === 'SHIP' && entry.status === 'APPROVED', 409)
        if (entry.store) ensure(data.carrier === entry.store.carrier && data.number === entry.store.number, 409)
        entry.tracking = { carrier: field(data.carrier, 80), number: field(data.number, 120) }
        transition(entry, 'SHIPPED')
      }
      return publicCase(entry)
    }
    const step = {
      TAKE_OVER: ['SCREENING', 'REVIEW'],
      ASK: ['REVIEW', 'NEEDS_INFO'],
      APPROVE: ['REVIEW', 'APPROVED'],
      REJECT: ['REVIEW', 'REJECTED'],
      RECEIVE: ['SHIPPED', 'RECEIVED'],
      RECORD_REFUND: ['RECEIVED', 'REFUNDED'],
    }[data.action]
    ensure(step && entry.status === step[0], 409)
    if (entry.store && data.action === 'RECEIVE') ensure(entry.store.trackingState === 'DELIVERED', 409)
    if (entry.store) ensure(data.action !== 'RECORD_REFUND', 409)
    if (data.action === 'ASK' && entry.events.filter(e => e.status === 'NEEDS_INFO').length >= 5) {
      throw problem(409, 'Question limit reached.', 'QUESTION_LIMIT')
    }
    const needsNote = ['ASK', 'APPROVE', 'REJECT'].includes(data.action)
    const note = needsNote || data.note ? field(data.note, 1000) : ''
    if (data.action === 'RECORD_REFUND') {
      const reference = field(data.reference, 120)
      ensure(data.amountMinor === entry.order.amountMinor)
      ensure(!references.has(reference), 409)
      references.add(reference)
      entry.refund = { reference, amountMinor: data.amountMinor, currency: entry.order.currency }
    }
    transition(entry, step[1], note)
    return entry
  }

  function insert(order, buyerToken) {
    ensure(order && /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(order.orderId))
    field(order.item, 160)
    ensure(['USD', 'CNY', 'EUR'].includes(order.currency))
    ensure(Number.isSafeInteger(order.amountMinor) && order.amountMinor > 0 && order.amountMinor <= 1_000_000_000)
    ensure(Number.isInteger(age(order)) && age(order) >= 0 && age(order) <= 100000)
    ensure(dateAt(Date.parse(order.deliveredOn)) === order.deliveredOn && typeof order.returnable === 'boolean')
    ensure(!orders.has(order.orderId), 409)
    setCode(order.orderId, buyerToken)
    orders.set(order.orderId, clone(order))
    return order
  }
  function setCode(orderId, token) {
    ensure(typeof token === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(token))
    ensure(staff !== token && ![...codes.values()].includes(token), 409)
    codes.set(orderId, token)
    const item = samples.find(s => s.order.orderId === orderId)
    if (item) item.buyerToken = token
  }
  function process(path, url, order, body) {
    if (order) {
      const latest = [...tickets.values()].reverse().find(x => x.order.orderId === order.orderId)
      if (path === '/mine' && !body) return { order, case: publicCase(latest),
        ...(latest?.store ? { store: latest.store } : label(order)) }
      if (path === '/mine/actions' && body) return change(latest, body, true)
      ensure(path === '/mine/cases' && body)
      ensure(!latest || latest.status === 'CANCELLED', 409)
      ensure(['CHANGE_MIND', 'DAMAGED', 'WRONG_ITEM', 'OTHER'].includes(body.reason))
      ensure(['en', 'zh'].includes(body.lang))
      const entry = {
        id: newId(), order, version: -1, status: '', reason: body.reason, detail: field(body.detail, 1200),
        lang: body.lang, ageDays: age(order), createdAt: now(), updatedAt: now(), assessment: null,
        tracking: null, refund: null, events: [], ...label(order),
      }
      transition(entry, 'SCREENING')
      tickets.set(entry.id, entry)
      pending.set(entry.id, Date.now() + 2250)
      return publicCase(entry)
    }
    if (path === '/store/orders' && !body) {
      return [...catalog.values()].map(row => ({ ...row, imported: orders.has(row.orderId) }))
    }
    if (path === '/store/import' && body) {
      ensure(catalog.has(body.orderId), 404)
      const { carrier, number, outboundNumber, ...order } = catalog.get(body.orderId)
      return insert(order, body.buyerToken)
    }
    if (path === '/orders' && body) {
      ensure(!catalog.has(body.order?.orderId), 409)
      return insert(body.order, body.buyerToken)
    }
    if (!body && ['/cases', '/orders'].includes(path)) {
      const q = (url.searchParams.get('q') || '').toLowerCase()
      const start = Number(url.searchParams.get('offset') || 0)
      const queue = url.searchParams.get('queue')
      const all = [...(path === '/cases' ? tickets : orders).values()].reverse()
      if (path === '/cases') all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      const exact = url.searchParams.get('exactOrderId')
      return all.filter(row => !exact || (row.order || row).orderId === exact)
        .filter(row => !queue || queue === 'all' || (queue === 'closed'
          ? ['CANCELLED', 'REFUNDED', 'REJECTED']
          : ['SCREENING', 'REVIEW', 'SHIPPED', 'RECEIVED']).includes(row.status))
        .filter(row => [(row.order || row).orderId, row.id || ''].some(value => value.toLowerCase().includes(q)))
        .slice(start, start + 200)
    }
    const [, type, id, action] = path.split('/')
    if (type === 'orders' && action === 'access' && body) {
      ensure(orders.has(id), 404)
      setCode(id, body.buyerToken)
      return orders.get(id)
    }
    ensure(type === 'cases' && tickets.has(id), 404)
    if (!body) return tickets.get(id)
    if (action === 'store') return platform(tickets.get(id), body)
    ensure(action === 'actions')
    return change(tickets.get(id), body, false)
  }
  async function call(route, token, body) {
    const url = new URL(route, 'https://example.invalid')
    const path = url.pathname
    if (path === '/health') return { enabled: true, store: true }
    const buyer = path === '/mine' || path.startsWith('/mine/')
    const order = buyer && orders.get([...codes.keys()].find(id => codes.get(id) === token))
    ensure(buyer ? order : token === staff, 401)
    updateScreenings()
    let key, signature
    if (body) {
      ensure(typeof body.requestId === 'string' && body.requestId.length === 36)
      key = token + '/' + body.requestId
      signature = path + JSON.stringify(body)
      if (history.has(key)) {
        const result = history.get(key)
        ensure(result.signature === signature, 409)
        if (body.buyerToken) ensure(codes.get(result.value.orderId) === body.buyerToken, 409)
        const current = tickets.get(result.value.id)
        if (current) return clone(buyer ? publicCase(current) : current)
        return clone(result.value)
      }
    }
    const value = clone(process(path, url, order, body))
    if (body) history.set(key, { signature, value: clone(value) })
    return value
  }
  return { samples, staff, call, reset, code: id => codes.get(id) || '' }
}
