import catalog from '../chat/handoff.json' with { type: 'json' }
import { openTicket, propose } from './demo.ts'

// A shared link is a recipe for one demo scenario. Never treat URL text as
// customer input, evidence, timestamps, or instructions to write an API ticket.
export function unpackHandoff(query: URLSearchParams, now = Date.now()) {
  const reason = query.get('handoff') || ''
  const state = query.get('payment') || ''
  if (query.getAll('handoff').length !== 1 || query.getAll('payment').length !== 1 ||
    !Object.hasOwn(catalog.reasons, reason) || !Object.hasOwn(catalog.states, state)) return
  const work = catalog.reasons[reason as keyof typeof catalog.reasons]
  const ledger = catalog.states[state as keyof typeof catalog.states]
  if (!work.states.includes(state)) return
  const days = query.get('days') ?? ''
  if (reason === 'late'
    ? query.getAll('days').length !== 1 || !/^[1-9]\d{0,2}$/.test(days) || Number(days) <= 3
    : query.has('days')) return

  const build = (lang: 'en' | 'zh') => {
    const copy = work[lang]
    const evidence = copy.report.replace('{days}', days)
    const body = ['TD-1048 · PAY-832 · ' + ledger.rule, ledger[lang], evidence, copy.task].join('\n\n')
    const ticket = openTicket(1049, { title: copy.title, body }, new Date(now).toISOString())
    propose(ticket, {
      category: 'BILLING', priority: reason === 'human' ? 'NORMAL' : 'HIGH', evidence, reason: copy.task,
    }, new Date(now).toISOString())
    return ticket
  }
  return { en: build('en'), zh: build('zh') }
}
