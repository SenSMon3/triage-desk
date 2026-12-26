import type { Action, Summary, Status, Ticket } from './types.ts'

export const statusLabels: Record<Status, string> = {
  NEW: 'New', FAILED: 'Needs retry', SUGGESTED: 'Ready to review', REVIEWED: 'Reviewed',
}
export const actionLabels: Record<Action, string> = {
  CREATED: 'Ticket opened', SUGGESTED: 'Route suggested', FAILED: 'Suggestion failed',
  MANUAL: 'Routed manually', ACCEPTED: 'Suggestion accepted', OVERRIDDEN: 'Route changed',
}
export const label = (value: string) => value[0] + value.slice(1).toLowerCase()

export const clock = (time: string) => new Date(time).toLocaleString('en-US', {
  month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
})

export function age(time: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(time)) / 60_000))
  return minutes < 1 ? 'now' : minutes < 60 ? minutes + 'm'
    : minutes < 1440 ? Math.floor(minutes / 60) + 'h' : Math.floor(minutes / 1440) + 'd'
}

export function quote(ticket: Pick<Ticket, 'body' | 'suggestion'>) {
  const body = ticket.body
  const evidence = ticket.suggestion?.evidence ?? ''
  const offset = evidence ? body.indexOf(evidence) : -1
  return offset < 0 ? { before: body, evidence: '', after: '' }
    : { before: body.slice(0, offset), evidence, after: body.slice(offset + evidence.length) }
}

export function matching(queue: Summary[], reviewed: boolean, search: string,
  extra: (item: Summary) => (string | undefined)[] = () => []) {
  const term = search.trim().toLowerCase()
  return queue.filter(t => (t.status === 'REVIEWED') === reviewed &&
    [t.title, '#' + t.id, t.priority, t.category, statusLabels[t.status], ...extra(t)]
      .some(value => value?.toLowerCase().includes(term)))
}
