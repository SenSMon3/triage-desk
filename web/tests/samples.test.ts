import test from 'node:test'
import assert from 'node:assert/strict'
import { demoDesk } from '../src/demo.ts'
import { samples } from '../src/samples.ts'

test('sample history and evidence agree with the visible ticket', () => {
  const tickets = samples()
  assert.deepEqual(new Set(tickets.map(t => t.status)), new Set(['NEW', 'SUGGESTED', 'FAILED', 'REVIEWED']))
  for (const ticket of tickets) {
    assert.equal(ticket.events.length, ticket.version + 1)
    if (ticket.suggestion) assert.ok(ticket.body.includes(ticket.suggestion.evidence))
    ticket.events.forEach((event, index) => assert.equal(event.version, index))
  }
})

test('a failed sample can be retried and accepted without a network call', async () => {
  const desk = demoDesk(samples())
  const blocked = (await desk.list()).find(item => item.status === 'FAILED')!
  const ticket = await desk.suggest(blocked.id, blocked.version)
  assert.equal(ticket.failure, null)
  assert.equal(ticket.suggestion?.category, 'BUG')
  const done = await desk.review(ticket.id, ticket.version, {
    category: 'BUG', priority: 'NORMAL', reviewer: 'Alex', note: '',
  })
  assert.deepEqual(done.events.map(e => e.action), ['CREATED', 'FAILED', 'SUGGESTED', 'ACCEPTED'])
})
