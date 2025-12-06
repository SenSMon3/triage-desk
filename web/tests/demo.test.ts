import test from 'node:test'
import assert from 'node:assert/strict'
import { demoDesk } from '../src/demo.ts'
import { Conflict } from '../src/types.ts'

test('demo edits are isolated, version checked and never overwrite a final decision', async () => {
  const desk = demoDesk()
  const intake = await desk.create({ title: 'Billing issue', body: 'Invoice charged twice' })
  const ticket = await desk.suggest(intake.id, 0)
  assert.equal(ticket.suggestion?.evidence, 'Invoice')
  ticket.title = 'Unsaved'
  assert.equal((await desk.get(ticket.id)).title, intake.title)
  const review = { category: 'BUG', priority: 'NORMAL', reviewer: 'Lee', note: 'Verified' } as const
  await assert.rejects(desk.review(ticket.id, 0, review), Conflict)
  const saved = await desk.review(ticket.id, 1, review)
  assert.equal(saved.events.at(-1)?.action, 'OVERRIDDEN')
  assert.equal((await desk.list())[0]?.category, 'BUG')
  await assert.rejects(desk.suggest(ticket.id, 2), Conflict)
  assert.equal((await demoDesk().list()).length, 0)
})
