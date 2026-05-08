import { computed, ref } from 'vue'
import { summarize } from './demo.ts'
import { searchTerms } from './language.ts'
import { matching } from './presentation.ts'
import { Conflict } from './types.ts'
import type { Desk, Engine, Intake, Review, Summary, Ticket } from './types.ts'

export function useDesk(api: Desk) {
  const current = ref<Ticket>()
  const engine = ref<Engine>()
  const queue = ref<Summary[]>([])
  const busy = ref('')
  const failure = ref('')
  const stale = ref(false)
  const reviewed = ref(false)
  const search = ref('')
  const showQueue = ref(false)
  const visible = computed(() => matching(queue.value, reviewed.value, search.value, searchTerms))
  const open = computed(() => queue.value.filter(t => t.status !== 'REVIEWED'))

  async function run(action: string, task: () => Promise<void>): Promise<boolean> {
    if (busy.value) return false
    busy.value = action
    failure.value = ''
    try {
      await task()
      return true
    } catch (error) {
      if (error instanceof Conflict) stale.value = true
      failure.value = error instanceof Error && !(error instanceof TypeError)
        ? error.message : 'Could not reach Triage Desk. Check the service and reload.'
      return false
    } finally {
      busy.value = ''
    }
  }

  function focus(ticket: Ticket) {
    const index = queue.value.findIndex(item => item.id === ticket.id)
    if (index === -1) queue.value.unshift(summarize(ticket))
    else queue.value[index] = summarize(ticket)
    reviewed.value = ticket.status === 'REVIEWED'
    current.value = ticket
    stale.value = false
    showQueue.value = false
  }

  const reload = () => run('reload', async () => {
    const [mode, all] = await Promise.all([api.engine(), api.list()])
    engine.value = mode
    const next = all.find(t => t.id === current.value?.id)
      ?? all.find(t => t.status !== 'REVIEWED') ?? all[0]
    const ticket = next && await api.get(next.id)
    queue.value = all
    search.value = ''
    if (ticket) focus(ticket)
    else {
      current.value = undefined
      stale.value = false
      showQueue.value = true
      reviewed.value = false
    }
  })

  const select = (id: number) => run('load', async () => {
    focus(await api.get(id))
  })

  const create = (input: Intake) => run('create', async () => {
    const ticket = await api.create(input)
    search.value = ''
    focus(ticket)
  })

  const suggest = () => run('suggest', async () => {
    const ticket = current.value
    if (ticket && !stale.value) focus(await api.suggest(ticket.id, ticket.version))
  })

  const review = (decision: Review) => run('review', async () => {
    const ticket = current.value
    if (!ticket || stale.value) return
    focus(await api.review(ticket.id, ticket.version, decision))
    search.value = ''
  })

  return { current, engine, queue, busy, failure, stale, reviewed, search, visible, open, showQueue,
    reload, select, create, suggest, review }
}
