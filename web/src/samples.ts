import { decide, openTicket, propose } from './demo.ts'
import type { Suggestion, Ticket } from './types.ts'

export function samples(now = Date.now()): Ticket[] {
  const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString()
  const queue: Ticket[] = []
  function add(minutes: number, title: string, body: string, suggestion?: Suggestion | string) {
    const ticket = openTicket(1048 - queue.length, { title, body }, ago(minutes))
    if (suggestion) propose(ticket, suggestion, ago(minutes - 1))
    queue.push(ticket)
    return ticket
  }

  add(8, 'Charged twice for one subscription',
    'Hi team,\n\nWe upgraded our workspace to the yearly plan yesterday. This morning I noticed two identical charges of $249 on our company card, but I only received one invoice.\n\nCould you check the payment and refund the extra charge?', {
      category: 'BILLING', priority: 'HIGH', evidence: 'two identical charges of $249',
      reason: 'The customer reports a duplicate payment on a single plan. Route to billing for a refund check.',
    })
  add(17, 'SSO sign-in loops after migration',
    'Our team switched identity providers today. Everyone gets sent back to the sign-in page after confirming the login. No one can reach the workspace.', {
      category: 'ACCESS', priority: 'URGENT', evidence: 'No one can reach the workspace',
      reason: 'A sign-in loop is blocking the entire team after an identity provider change.',
    })
  add(32, 'CSV export misses the last row',
    'I exported my sales report and the last row was missing in the CSV. I can reproduce the error in two different browsers.')
  add(47, 'Update our invoice address',
    'Please update the billing address on our next invoice. Is there a place to enter a new tax number in the workspace?', {
      category: 'BILLING', priority: 'LOW', evidence: 'billing address on our next invoice',
      reason: 'This is a future invoice adjustment. The customer can keep using the product.',
    })
  add(69, 'Mobile app closes on upload',
    'Every image upload causes a crash on my phone. Reinstalling did not fix it.',
    'The model quote did not match the ticket. Retry or review manually.')
  add(93, 'Move a project to another team',
    'Can I transfer a project to a different team without losing previous comments?')
  add(123, 'Reset link already expired',
    'I tried resetting my password. The emailed link says it expired even though I opened it immediately.', {
      category: 'ACCESS', priority: 'NORMAL', evidence: 'resetting my password',
      reason: 'The customer cannot use the password reset flow.',
    })
  const done = add(184, 'Request a copy of last month’s bill',
    'Could you send a copy of last month’s invoice for our expense report?', {
      category: 'BILLING', priority: 'NORMAL', evidence: 'copy of last month’s invoice',
      reason: 'The customer needs a previous invoice.',
    })
  decide(done, { category: 'BILLING', priority: 'LOW', reviewer: 'Morgan',
    note: 'No payment issue. Send a copy during the next billing run.' }, ago(179))
  return queue
}
