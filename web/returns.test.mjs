import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { createPracticeStore } from '../docs/returns/sandbox.js'

const make = () => createPracticeStore({
  newToken: () => randomUUID().replaceAll('-', ''),
  problem: (status, message) => Object.assign(new Error(message), { status }),
  newId: randomUUID,
})
const request = (fields = {}) => ({ requestId: randomUUID(), ...fields })
const application = () => request({ reason: 'CHANGE_MIND', detail: 'Bought two by mistake.', lang: 'en' })
const staffAction = (db, entry, action, fields={}) =>
  db.call('/cases/' + entry.id + '/actions', db.staff, request({version: entry.version, action, ...fields}))

test('the hosted walkthrough keeps the staff assessment private and detects stale actions', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 2, 17) })
  const db = make()
  const [first, second, third] = db.samples
  const token = first.buyerToken
  const body = application()
  const beginning = await db.call('/mine/cases', token, body)
  assert.equal(beginning.status, 'SCREENING')
  assert.deepEqual(await db.call('/mine/cases', token, body), beginning)
  await assert.rejects(db.call('/mine/cases', token, application()), {status: 409})
  for (const item of [second, third]) await db.call('/mine/cases', item.buyerToken, application())
  t.mock.timers.tick(2500)
  const entries = await db.call('/cases', db.staff)
  assert.deepEqual(entries.map(c => c.assessment.decision), ['MANUAL_REVIEW', 'MANUAL_REVIEW', 'RECOMMEND_APPROVAL'])
  const entry = entries[2]
  assert.equal((await db.call('/mine', token)).case.assessment, null)
  await assert.rejects(staffAction(db, beginning, 'APPROVE', {note: 'ok'}), {status: 409})
  const approved = await staffAction(db, entry, 'APPROVE', {note: 'Use the enclosed return label.'})
  const shipped = await db.call('/mine/actions', token, request({
    action: 'SHIP', id: entry.id, version: approved.version, carrier: 'Sample', number: 'AB-23',
  }))
  await assert.rejects(staffAction(db, shipped, 'RECORD_REFUND', {amountMinor: 8400, reference:'EX-1'}), {status: 409})
  const received = await staffAction(db, shipped, 'RECEIVE')
  await assert.rejects(staffAction(db, received, 'RECORD_REFUND', {amountMinor: 8401, reference:'EX-1'}))
  await staffAction(db, received, 'RECORD_REFUND', {amountMinor: 8400, reference:'EX-1'})
  const final = (await db.call('/mine', token)).case
  assert.deepEqual(final.events.map(e => e.status), ['SCREENING', 'REVIEW', 'APPROVED', 'SHIPPED', 'RECEIVED', 'REFUNDED'])
  assert.equal(final.refund.reference, 'EX-1')
  assert.equal(final.assessment, null)
})

test('withdrawal wins over a pending timer and an old code stops working', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 4, 3) })
  const db = make()
  const {buyerToken, order} = db.samples[0]
  const entry = await db.call('/mine/cases', buyerToken, application())
  await db.call('/mine/actions', buyerToken, request({action:'CANCEL', id:entry.id, version:entry.version}))
  t.mock.timers.tick(5000)
  assert.equal((await db.call('/mine', buyerToken)).case.status, 'CANCELLED')
  const next = randomUUID().replaceAll('-', '')
  await db.call('/orders/' + order.orderId + '/access', db.staff, request({buyerToken:next}))
  await assert.rejects(db.call('/mine', buyerToken), {status:401})
  assert.equal((await db.call('/mine', next)).case.status, 'CANCELLED')
  await assert.rejects(db.call('/cases', next), {status:401})
  db.reset()
  await assert.rejects(db.call('/mine', next), {status:401})
  assert.deepEqual(await db.call('/cases', db.staff), [])
})

test('the sandbox cannot issue HTTP requests, even with role and mode parameters', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'location')
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'location', original)
    else delete globalThis.location
  })
  const fetchStub = t.mock.method(globalThis, 'fetch', () => { throw Error('Unexpected network') })
  for (const address of ['https://sensmon3.github.io/triage-desk/returns/?mode=live', 'https://sensmon3.github.io/returns/']) {
    Object.defineProperty(globalThis, 'location', {value:new URL(address), configurable:true})
    const api = await import('../docs/returns/client.js?' + randomUUID())
    assert.equal(api.sandbox, true)
    assert.equal((await api.mine(api.samples[0].buyerToken)).case, null)
  }
  assert.equal(fetchStub.mock.callCount(), 0)
  Object.defineProperty(globalThis, 'location', {value:new URL('http://127.0.0.1:8313/returns/?demo=1'), configurable:true})
  const live = await import('../docs/returns/client.js?live')
  assert.equal(live.sandbox, false)
  assert.equal(live.demoStaff, '')
  assert.deepEqual(live.samples, [])
  await assert.rejects(live.mine(''), {status:401})
  assert.equal(fetchStub.mock.callCount(), 0)
})

test('related orders use exact matches, and an old access file cannot be replayed', async () => {
  const db = make()
  const data = id => request({
    order: { ...db.samples[0].order, orderId: id },
    buyerToken: randomUUID().replaceAll('-', ''),
  })
  const first = data('PO-1')
  for (const row of [first, data('PO-10'), data('po-1')]) {
    await db.call('/orders', db.staff, row)
    await db.call('/mine/cases', row.buyerToken, application())
  }
  assert.equal((await db.call('/orders?q=PO-1', db.staff)).length, 3)
  assert.deepEqual(await db.call('/orders?exactOrderId=PO-1', db.staff), [first.order])
  const matches = await db.call('/cases?exactOrderId=PO-1', db.staff)
  assert.deepEqual(matches.map(c => c.order), [first.order])
  const rotate = request({buyerToken: randomUUID().replaceAll('-', '')})
  await db.call('/orders/PO-1/access', db.staff, rotate)
  await assert.rejects(db.call('/orders', db.staff, first), {status:409})
})

test('a breakage described in a change-of-mind request still goes to a person', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 4, 3) })
  const db = make()
  await db.call('/mine/cases', db.samples[0].buyerToken, {
    ...application(), lang:'zh', detail:'这个杯子碎了，怎么处理？',
  })
  t.mock.timers.tick(2500)
  const [entry] = await db.call('/cases', db.staff)
  assert.equal(entry.assessment.decision, 'MANUAL_REVIEW')
  assert.equal(entry.assessment.policy.quote, 'Returns accepted within 14 days of delivery.')
})

test('a safety report overrides even a wrong item and an exchange request', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 4, 3) })
  const db = make()
  await db.call('/mine/cases', db.samples[0].buyerToken, {
    ...application(), lang: 'zh', reason: 'WRONG_ITEM', detail: '充电器冒烟了，可以换货吗？',
  })
  t.mock.timers.tick(2500)
  const [entry] = await db.call('/cases', db.staff)
  assert.equal(entry.assessment.decision, 'MANUAL_REVIEW')
  assert.match(entry.assessment.summary, /安全/)
  assert.match(entry.assessment.draft, /安全/)
})
