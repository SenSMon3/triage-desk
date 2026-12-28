import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'

// Exercise exactly the static adapter served by Pages, using no DOM or sockets.
const moduleUrl = new URL('../../docs/returns/sandbox.js', import.meta.url)
const { createPracticeStore } = await import(moduleUrl.href)
const token = () => randomUUID().replaceAll('-', '')
const request = (fields: object) => ({ requestId: randomUUID(), ...fields })

function store() {
  const { staff, call } = createPracticeStore({
    newId: randomUUID, newToken: token,
    problem: (status: number, message: string) => Object.assign(new Error(message), { status }),
  })
  const buyer = token()
  return {
    buyer, call,
    staff: (path: string, body?: object) => call(path, staff, body),
    mine: (path = '', body?: object) => call('/mine' + path, buyer, body),
  }
}

test('order access is bound to a single imported payment and return label', async () => {
  const { buyer, call, staff, mine } = store()
  const [row] = await staff('/store/orders')
  const registration = request({ buyerToken: buyer, orderId: row.orderId })
  await assert.rejects(call('/store/orders', buyer), { status: 401 })
  const order = await staff('/store/import', registration)
  assert.deepEqual(await staff('/store/import', registration), order)
  assert.equal(order.paymentId, undefined)
  assert.equal(order.number, undefined)
  await assert.rejects(staff('/store/import', request({ buyerToken: token(), orderId: row.orderId })), { status: 409 })
  assert.equal((await mine()).store.number, row.number)
  const entry = await mine('/cases', request({ reason: 'CHANGE_MIND', detail: 'Too big.', lang: 'en' }))
  const url = '/cases/' + entry.id
  const takeover = await staff(url + '/actions', request({ action: 'TAKE_OVER', version: entry.version }))
  const approved = await staff(url + '/actions', request({ action: 'APPROVE', version: takeover.version, note: 'Use the label.' }))
  const ship = { id: entry.id, version: approved.version, action: 'SHIP', carrier: row.carrier, number: row.number }
  await assert.rejects(mine('/actions', request({ ...ship, number: 'OTHER' })), { status: 409 })
  const parcel = await mine('/actions', request(ship))
  const scan = request({ action: 'SCAN', version: parcel.version })
  await assert.rejects(call(url + '/store', buyer, scan), { status: 401 })
  const transit = await staff(url + '/store', scan)
  assert.equal(transit.store.trackingState, 'IN_TRANSIT')
  assert.deepEqual(await staff(url + '/store', scan), transit)
  await assert.rejects(staff(url + '/store', { ...scan, action: 'SYNC' }), { status: 409 })
  await assert.rejects(staff(url + '/actions', request({ action: 'RECEIVE', version: transit.version })), { status: 409 })
  const arrived = await staff(url + '/store', request({ action: 'SCAN', version: transit.version }))
  assert.equal(arrived.store.trackingState, 'DELIVERED')
  await assert.rejects(staff(url + '/store', request({ action: 'REFUND', version: arrived.version })), { status: 409 })
  const inspected = await staff(url + '/actions', request({ action: 'RECEIVE', version: arrived.version }))
  await assert.rejects(staff(url + '/actions', request({
    action: 'RECORD_REFUND', version: inspected.version, amountMinor: order.amountMinor, reference: 'manual',
  })), { status: 409 })

  const submit = request({ action: 'REFUND', scenario: 'LOST', version: inspected.version })
  const waiting = await staff(url + '/store', submit)
  assert.equal(waiting.version, inspected.version + 1)
  assert.equal(waiting.store.refundState, 'UNKNOWN')
  assert.equal((await mine()).case.refund, null)
  assert.deepEqual(await staff(url + '/store', submit), waiting)
  await assert.rejects(staff(url + '/store', request({ action: 'REFUND', version: waiting.version })), { status: 409 })
  const check = request({ action: 'CHECK_REFUND', version: waiting.version })
  const settled = await staff(url + '/store', check)
  assert.deepEqual(await staff(url + '/store', check), settled)
  assert.equal(settled.store.refundState, 'SETTLED')
  assert.equal(settled.refund.amountMinor, order.amountMinor)
  assert.equal(settled.refund.currency, order.currency)
  assert.equal(settled.events.filter((e: { status: string }) => e.status === 'REFUNDED').length, 1)
  assert.deepEqual((await mine()).case.refund, settled.refund)
})

test('delivery day wording does not imply a full day has passed', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 2, 17) })
  for (const lang of ['zh', 'en']) {
    const { buyer, mine, staff } = store()
    const [{ orderId }] = await staff('/store/orders')
    await staff('/store/import', request({ buyerToken: buyer, orderId }))
    const entry = await mine('/cases', request({ reason: 'CHANGE_MIND', detail: 'Too small', lang }))
    t.mock.timers.tick(2500)
    const result = await staff('/cases/' + entry.id)
    assert.match(result.assessment.summary, lang === 'en' ? /day of delivery/ : /签收当天/)
    assert.equal((await mine()).case.assessment, null)
  }
})

test('disputed delivery and missing refund take different paths without a return-window summary', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 2, 17) })
  for (const [lang, detail, expected] of [
    ['zh', '显示签收，但我没收到货', /签收凭证/],
    ['en', 'I never got my parcel.', /proof of delivery/],
    ['zh', '退款还没到账', /退款流水/],
    ['en', 'I never received my refund.', /original payment/],
  ] as const) {
    const { buyer, mine, staff } = store()
    const [{ orderId }] = await staff('/store/orders')
    await staff('/store/import', request({ buyerToken: buyer, orderId }))
    const entry = await mine('/cases', request({ reason: 'OTHER', detail, lang }))
    t.mock.timers.tick(2500)
    const { assessment } = await staff('/cases/' + entry.id)
    assert.equal(assessment.decision, 'MANUAL_REVIEW')
    assert.match(assessment.summary, expected)
    assert.doesNotMatch(assessment.summary, /签收当天|常规退货期|window|day of delivery/)
  }
})
