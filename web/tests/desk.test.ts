import test from 'node:test'
import assert from 'node:assert/strict'
import { useDesk } from '../src/useDesk.ts'
import { demoDesk } from '../src/demo.ts'
import { samples } from '../src/samples.ts'

const decision = { reviewer: 'Jia', note: 'Confirmed', category: 'BILLING', priority: 'HIGH' } as const

test('a competing review blocks writes until the operator reloads', async () => {
  const api = demoDesk(samples())
  const desk = useDesk(api)
  await desk.reload()
  const current = desk.current.value!
  await api.review(current.id, current.version, decision)
  assert.equal(await desk.review(decision), false)
  assert.equal(desk.stale.value, true)
  assert.equal(desk.current.value?.status, 'SUGGESTED')
  await desk.reload()
  assert.equal(desk.stale.value, false)
  assert.equal(desk.current.value?.status, 'REVIEWED')
  assert.equal(desk.reviewed.value, true)
})

test('a second simultaneous action cannot switch the target while a write is pending', async () => {
  const desk = useDesk(demoDesk(samples()))
  await desk.reload()
  const id = desk.current.value?.id
  const saving = desk.review(decision)
  assert.equal(await desk.select(1047), false)
  assert.equal(await saving, true)
  assert.equal(desk.current.value?.id, id)
  assert.equal(desk.current.value?.review?.reviewer, 'Jia')
})
