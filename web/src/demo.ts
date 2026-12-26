import { Conflict } from './types.ts'
import type { Action, Desk, Intake, Review, Suggestion, Ticket } from './types.ts'

export function summarize(ticket: Ticket) {
  const { id, title, version, createdAt, status } = ticket
  const route = ticket.review ?? ticket.suggestion
  return { id, title, version, createdAt, status,
    category: route?.category ?? null, priority: route?.priority ?? null }
}

export function openTicket(id: number, input: Intake, at: string): Ticket {
  return {
    id, title: input.title.trim(), body: input.body.trim(), version: 0, status: 'NEW',
    createdAt: at, failure: null, suggestion: null, review: null,
    events: [{ version: 0, at, action: 'CREATED', actor: 'Intake', detail: 'Ticket opened',
      category: null, priority: null, evidence: null }],
  }
}

export function propose(ticket: Ticket, result: Suggestion | string, at: string) {
  if (typeof result !== 'string' && (!result.evidence.trim() || !ticket.body.includes(result.evidence))) {
    throw new Error('Unmatched evidence')
  }
  ticket.version++
  if (typeof result === 'string') {
    ticket.status = 'FAILED'
    ticket.failure = result
    ticket.suggestion = null
  } else {
    ticket.status = 'SUGGESTED'
    ticket.suggestion = result
    ticket.failure = null
  }
  ticket.events.push({
    version: ticket.version, at, actor: 'Demo', action: ticket.status,
    category: ticket.suggestion?.category ?? null, priority: ticket.suggestion?.priority ?? null,
    evidence: ticket.suggestion?.evidence ?? null, detail: ticket.suggestion?.reason ?? ticket.failure!,
  })
}

export function decide(ticket: Ticket, review: Review, at: string) {
  const prior = ticket.suggestion
  const action: Action = !prior ? 'MANUAL'
    : prior.category === review.category && prior.priority === review.priority ? 'ACCEPTED' : 'OVERRIDDEN'
  ticket.version++
  ticket.status = 'REVIEWED'
  ticket.review = { ...review }
  ticket.events.push({ version: ticket.version, at, actor: review.reviewer, action, detail: review.note,
    category: review.category, priority: review.priority, evidence: null })
}

function localRule(body: string): Suggestion {
  const rules = [
    ['BILLING', /invoice|refund|charged|payment|billing|debit|renewal|发票|扣款|扣费|退款|账单|支付|缴费|续订/i],
    ['ACCESS', /sign[ -]?in|log[ -]?in|password|locked out|two.factor|access|SSO|登录|密码|权限|锁定|验证码/i],
    ['BUG', /crash|error|broken|failed|outage|timeout|blank screen|500|故障|闪退|错误|崩溃|超时|报错|白屏/i],
  ] as const
  const rule = rules.find(([, pattern]) => pattern.test(body))
  const category = rule?.[0] ?? 'OTHER'
  const match = rule && body.match(rule[1])
  return {
    category,
    priority: /outage|data loss|everyone|all users|全员|所有人|全部用户|数据丢失/i.test(body) ? 'URGENT'
      : /blocked|urgent|twice|locked out|重复|两次|紧急|无法登录/i.test(body) ? 'HIGH' : 'NORMAL',
    evidence: match?.[0] ?? Array.from(body).slice(0, 100).join(''),
    reason: match ? `A local demo rule matched “${match[0]}” in this message.`
      : 'No category keyword matched. Check the message before routing.',
  }
}

// State lives only in this page. Return snapshots so form edits cannot mutate the queue.
export function demoDesk(initial: Ticket[] = []): Desk {
  const tickets = structuredClone(initial)
  const now = () => new Date().toISOString()
  const get = (id: number) => {
    const ticket = tickets.find(value => value.id === id)
    if (!ticket) throw new Error('Ticket not found.')
    return ticket
  }
  const editable = (id: number, version: number) => {
    const ticket = get(id)
    if (version !== ticket.version || ticket.status === 'REVIEWED') throw new Conflict()
    return ticket
  }
  return {
    engine: async () => 'demo',
    list: async () => tickets.map(summarize),
    get: async id => structuredClone(get(id)),
    create: async input => {
      const ticket = openTicket((tickets[0]?.id ?? 0) + 1, input, now())
      tickets.unshift(ticket)
      return structuredClone(ticket)
    },
    suggest: async (id, version) => {
      const ticket = editable(id, version)
      propose(ticket, localRule(ticket.body), now())
      return structuredClone(ticket)
    },
    review: async (id, version, review) => {
      const ticket = editable(id, version)
      decide(ticket, review, now())
      return structuredClone(ticket)
    },
  }
}
