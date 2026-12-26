export const categories = ['BILLING', 'ACCESS', 'BUG', 'OTHER'] as const
export const priorities = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const
export type Category = typeof categories[number]
export type Priority = typeof priorities[number]
export type Status = 'NEW' | 'SUGGESTED' | 'FAILED' | 'REVIEWED'
export type Action = 'CREATED' | 'SUGGESTED' | 'FAILED' | 'MANUAL' | 'ACCEPTED' | 'OVERRIDDEN'
export type Engine = 'rules' | 'model' | 'demo'
export interface Draft {
  id: number
  category: Category | ''
  priority: Priority | ''
}
export interface Intake {
  title: string
  body: string
}
export interface Routing {
  category: Category
  priority: Priority
}
export interface Suggestion extends Routing {
  reason: string
  evidence: string
}
export interface Review extends Routing {
  reviewer: string
  note: string
}
export interface Audit {
  version: number
  at: string
  actor: string
  action: Action
  detail: string
  category: Category | null
  priority: Priority | null
  evidence: string | null
}
export interface Ticket extends Intake {
  id: number
  version: number
  status: Status
  createdAt: string
  suggestion: Suggestion | null
  review: Review | null
  failure: string | null
  events: Audit[]
}
export type Summary = Pick<Ticket, 'id' | 'version' | 'title' | 'createdAt' | 'status'>
  & Pick<Audit, 'category' | 'priority'>

export interface Desk {
  engine(): Promise<Engine>
  list(): Promise<Summary[]>
  get(id: number): Promise<Ticket>
  create(input: Intake): Promise<Ticket>
  suggest(id: number, version: number): Promise<Ticket>
  review(id: number, version: number, decision: Review): Promise<Ticket>
}

export class Conflict extends Error {
  constructor() {
    super('This ticket has changed. Reload the latest version to continue.')
  }
}
