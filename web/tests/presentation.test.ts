import test from 'node:test'
import assert from 'node:assert/strict'
import { matching, quote } from '../src/presentation.ts'
import { samples } from '../src/samples.ts'
import { summarize } from '../src/demo.ts'

test('search spans ticket ID, priority, category and status inside the active tab', () => {
  const tickets = samples().map(summarize)
  assert.equal(matching(tickets, false, '#1048').length, 1)
  assert.equal(matching(tickets, true, '#1048').length, 0)
  assert.equal(matching(tickets, false, ' Urgent ').length, 1)
  assert.equal(matching(tickets, false, 'billing').length, 2)
  assert.equal(matching(tickets, false, 'retry').length, 1)
})

test('quote splitting uses literal text and returns intact content when the quote is absent', () => {
  const ticket = samples()[0]!
  ticket.body = 'Text <b> first <b>'
  ticket.suggestion!.evidence = '<b>'
  assert.deepEqual(quote(ticket), { before: 'Text ', evidence: '<b>', after: ' first <b>' })
  ticket.suggestion!.evidence = 'missing'
  assert.deepEqual(quote(ticket), { before: ticket.body, evidence: '', after: '' })
})
