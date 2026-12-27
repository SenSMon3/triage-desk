import test from 'node:test'
import assert from 'node:assert/strict'
import { unpackHandoff } from '../src/handoff.ts'
import { demoDesk } from '../src/demo.ts'

test('offline handoffs contain the same evidence in the queue and the highlighted suggestion', async () => {
  for (const q of [
    'handoff=late&payment=requested&days=5', 'handoff=withdraw&payment=review',
    'handoff=withdraw&payment=requested', 'handoff=missing&payment=returned',
    'handoff=posted&payment=hold', 'handoff=human&payment=review', 'handoff=reconfirm&payment=review',
  ]) {
    const pair = unpackHandoff(new URLSearchParams(q + '&body=private-info'))
    assert.ok(pair)
    for (const ticket of [pair.en, pair.zh]) {
      assert.equal(ticket.id, 1049)
      assert.equal(ticket.suggestion?.category, 'BILLING')
      assert.ok(ticket.body.includes(ticket.suggestion!.evidence))
      assert.ok(ticket.body.includes('TD-1048 · PAY-832'))
      assert.doesNotMatch(ticket.body, /private-info|\{days\}/)
      const inbox = demoDesk([ticket])
      const result = await inbox.review(ticket.id, ticket.version, {
        category: 'BILLING', priority: ticket.suggestion!.priority, reviewer: 'Mia', note: 'Trace it',
      })
      assert.deepEqual(result.events.map(e => e.action), ['CREATED', 'SUGGESTED', 'ACCEPTED'])
    }
  }
})

test('ignore inconsistent, repeated or out-of-range scenario parameters', () => {
  for (const q of [
    'handoff=late&payment=review&days=5', 'handoff=late&payment=requested',
    'handoff=late&payment=requested&days=3', 'handoff=late&payment=requested&days=1000',
    'handoff=late&payment=requested&days=5.5', 'handoff=late&payment=requested&days=5&days=6',
    'handoff=posted&payment=hold&days=1', 'handoff=human&payment=hold&handoff=missing',
    'handoff=__proto__&payment=requested', 'handoff=withdraw&payment=constructor',
    'handoff=reconfirm&payment=requested', 'handoff=reconfirm&payment=review&days=5',
    'handoff=reconfirm&payment=hold', 'handoff=reconfirm&payment=returned',
    'handoff=missing&payment=hold', 'handoff=human&payment=xyz', '',
  ]) assert.equal(unpackHandoff(new URLSearchParams(q)), undefined, q)
})
