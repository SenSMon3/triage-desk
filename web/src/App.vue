<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import { Inbox, Plus, RotateCcw } from 'lucide-vue-next'
import { demoDesk } from './demo.ts'
import { samples } from './samples.ts'
import { http } from './http.ts'
import { useDesk } from './useDesk.ts'
import type { Intake, Review } from './types.ts'
import QueuePane from './QueuePane.vue'
import MessagePane from './MessagePane.vue'
import DecisionPane from './DecisionPane.vue'
import HistoryPane from './HistoryPane.vue'
import NewTicket from './NewTicket.vue'

const props = defineProps<{ demo: boolean }>()
const { current, engine, queue, busy, failure, stale, reviewed, search, visible, open, showQueue,
  reload, select, create, suggest, review } = useDesk(props.demo ? demoDesk(samples()) : http)
const creating = ref(false)
const reviewer = ref(props.demo ? 'Alex Morgan' : '')
const newButton = ref<HTMLButtonElement>()

onMounted(reload)
watch(() => [current.value?.id, showQueue.value], async () => {
  await nextTick()
  window.scrollTo({ top: 0 })
})

async function closeIntake() {
  creating.value = false
  failure.value = ''
  await nextTick()
  newButton.value?.focus({ preventScroll: true })
}
async function intake(input: Intake) {
  if (await create(input)) await closeIntake()
}
async function save(input: Review) {
  if (await review(input)) reviewer.value = input.reviewer
}
function nextOpen() {
  const ticket = open.value[0]
  if (ticket) {
    search.value = ''
    select(ticket.id)
  }
}
function reset() {
  if (window.confirm('Reset the demo? All changes in this tab will be lost.')) window.location.reload()
}
</script>

<template>
  <header>
    <div class="bar row">
      <div class="branding">
        <svg class="logo" width="36" height="36" viewBox="0 0 36 36" aria-hidden="true">
          <rect width="36" height="36" rx="10" fill="#087461"/>
          <path stroke="white" stroke-width="4" stroke-linecap="round" d="M9 11h18M11 18h14M15 25h6"/>
        </svg>
        Triage Desk
      </div>
      <div class="tools">
        <span v-if="demo" class="mode" title="Fictional tickets, local rules, resets on reload">Demo<span> · Sample data</span></span>
        <span v-else-if="engine" class="mode">{{ engine === 'model' ? 'AI model' : 'Local rules' }}</span>
        <button v-if="demo" class="icon reset" aria-label="Reset demo" title="Reset demo" :disabled="!!busy" @click="reset">
          <RotateCcw :size="16"/>
        </button>
        <button ref="newButton" class="primary create" :disabled="!!busy || !engine"
                @click="failure = ''; creating = true"><Plus :size="17"/> New<span>ticket</span></button>
      </div>
    </div>
  </header>
  <div v-if="failure && !creating" role="alert" class="notice">
    <span>{{ failure }}</span>
    <button class="secondary" :disabled="!!busy" @click="reload">Reload</button>
  </div>
  <main :class="{ 'queue-only': showQueue || !current }" :aria-busy="!!busy">
    <QueuePane v-model:reviewed="reviewed" v-model:search="search"
      :entries="visible" :active="current?.id" :open="open.length" :total="queue.length" :busy="!!busy"
      @refresh="reload" @select="select"/>
    <div v-if="current && engine" class="work">
      <MessagePane :ticket="current" :engine="engine" :busy="busy" :stale="stale"
        @back="showQueue = true" @suggest="suggest"/>
      <div class="side">
        <DecisionPane :key="current.id + '-' + current.version" :ticket="current" :busy="busy"
          :reviewer="reviewer" :stale="stale" :has-next="open.length > 0" @review="save" @next="nextOpen"/>
        <HistoryPane :key="current.id" :events="current.events"/>
      </div>
    </div>
    <div v-else-if="!busy && engine" class="panel no-ticket">
      <Inbox :size="32"/>
      <h2>Your inbox is ready</h2>
      <p>Add a support message to start a review.</p>
      <button class="primary" @click="creating = true"><Plus :size="16"/> New ticket</button>
    </div>
  </main>
  <NewTicket v-if="creating" :demo="demo" :busy="!!busy" :failure="failure" @close="closeIntake" @create="intake"/>
</template>
