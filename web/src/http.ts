import { Conflict } from './types.ts'
import type { Desk, Engine, Summary, Ticket } from './types.ts'

async function request<T>(path: string, data?: object): Promise<T> {
  const response = await fetch('/api' + path, {
    cache: 'no-store',
    ...(data ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    } : {}),
  })
  if (response.status === 409) throw new Conflict()
  if (!response.ok) {
    const problem = await response.json().catch(() => null)
    throw new Error(problem?.detail ?? 'Request failed. Check the service and try again.')
  }
  return response.json()
}

export const http: Desk = {
  engine: async () => (await request<{engine: Engine}>('/health')).engine,
  list: () => request<Summary[]>('/tickets'),
  get: id => request<Ticket>('/tickets/' + id),
  create: input => request<Ticket>('/tickets', input),
  suggest: (id, version) => request<Ticket>(`/tickets/${id}/suggest`, { version }),
  review: (id, version, decision) => request<Ticket>(`/tickets/${id}/review`, { version, ...decision }),
}
