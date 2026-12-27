<script setup lang="ts">
import { displayTicket, message, sampleHandoff, t, toggleLanguage, zh } from './language.ts'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { Inbox, Plus, RotateCcw } from '@lucide/vue'
import { demoDesk } from './demo.ts'
import { samples } from './samples.ts'
import { http } from './http.ts'
import { useDesk } from './useDesk.ts'
import type { Draft, Intake, Review } from './types.ts'
import DemoLinks from './DemoLinks.vue'
import QueuePane from './QueuePane.vue'
import RouteStrip from './RouteStrip.vue'
import MessagePane from './MessagePane.vue'
import DecisionPane from './DecisionPane.vue'
import HistoryPane from './HistoryPane.vue'
import NewTicket from './NewTicket.vue'

const props = defineProps<{ demo: boolean }>()
const { current, engine, queue, busy, failure, stale, reviewed, search, visible, open, showQueue,
  reload, select, create, suggest, review } = useDesk(props.demo
    ? demoDesk(sampleHandoff ? [sampleHandoff, ...samples()] : samples())
    : http)
const display = computed(() => current.value && displayTicket(current.value))
const draft = ref<Draft>()
const creating = ref(false)
const reviewer = ref(props.demo ? 'Alex Morgan' : '')
const newButton = ref<HTMLButtonElement>()

onMounted(async () => {
  if (!await reload() || props.demo) return
  const id = Number(new URLSearchParams(location.search).get('ticket'))
  if (queue.value.some(ticket => ticket.id === id) && id !== current.value?.id) await select(id)
})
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
  if (await review(input)) {
    reviewer.value = input.reviewer
    if (props.demo) {
      await nextTick()
      window.scrollTo({ top: 0 })
    }
  }
}
function nextOpen() {
  const ticket = open.value[0]
  if (ticket) {
    search.value = ''
    select(ticket.id)
  }
}
function reset() {
  if (window.confirm(t('Reset the demo? All changes in this tab will be lost.', '重置演示并清空本页的所有改动？'))) window.location.reload()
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
      <DemoLinks v-if="demo" />
      <a v-else id="open-chat" :href="'./chat' + t('', '?lang=zh')">{{ t('Try chat', '客服对话') }}</a>
      <div class="tools">
        <span v-if="demo" class="mode" :title="t('Fictional tickets, local rules, resets on reload', '示例工单使用本地规则，刷新后重置。')">{{ t('Demo', '演示') }}<span>{{ t(' · Sample data', ' · 示例工单') }}</span></span>
        <span v-else-if="engine" class="mode">{{ engine === 'model' ? t('AI model', 'AI 模型') : t('Local rules', '本地规则') }}</span>
        <button id="language" :lang="zh ? 'en' : 'zh-CN'" @click="toggleLanguage">{{ t('中文', 'EN') }}</button>
        <button v-if="demo" class="icon reset" :aria-label="t('Reset demo', '重置演示')" :title="t('Reset demo', '重置演示')" :disabled="!!busy" @click="reset">
          <RotateCcw :size="16"/>
        </button>
        <button ref="newButton" class="primary create" :disabled="!!busy || !engine"
                @click="failure = ''; creating = true"><Plus :size="17"/> {{ t('New', '新建') }}<span>{{ t('ticket', '工单') }}</span></button>
      </div>
    </div>
  </header>
  <div v-if="failure && !creating" role="alert" class="notice">
    <span>{{ message(failure) }}</span>
    <button class="secondary" :disabled="!!busy" @click="reload">{{ t('Reload', '重新加载') }}</button>
  </div>
  <main :class="{ 'queue-only': showQueue || !current, sample: demo }" :aria-busy="!!busy">
    <QueuePane v-model:reviewed="reviewed" v-model:search="search"
      :entries="visible" :active="current?.id" :open="open.length" :total="queue.length" :busy="!!busy"
      @refresh="reload" @select="select"/>
    <div v-if="current && engine && display" class="work">
      <RouteStrip v-if="demo" :ticket="display" :draft="draft"/>
      <MessagePane :ticket="display" :engine="engine" :busy="busy" :stale="stale"
        @back="showQueue = true" @suggest="suggest"/>
      <div class="side">
        <DecisionPane :key="current.id" :ticket="current" :busy="busy"
          :reviewer="reviewer" :stale="stale" :has-next="open.length > 0" @preview="draft = $event" @review="save" @next="nextOpen"/>
        <HistoryPane v-if="!demo || current.review" :key="current.id" :events="display.events"/>
        <details v-else :key="'history-' + current.id" class="activity">
          <summary>{{ t('Activity', '操作记录') }} · {{ display.events.length }}</summary>
          <HistoryPane :events="display.events"/>
        </details>
      </div>
    </div>
    <div v-else-if="!busy && engine" class="panel no-ticket">
      <Inbox :size="32"/>
      <h2>{{ t('Your inbox is ready', '收件箱已就绪') }}</h2>
      <p>{{ t('Add a support message to start a review.', '新建一张工单，开始分流。') }}</p>
      <button class="primary" @click="creating = true"><Plus :size="16"/> {{ t('New ticket', '新建工单') }}</button>
    </div>
  </main>
  <NewTicket v-if="creating" :demo="demo" :busy="!!busy" :failure="failure" @close="closeIntake" @create="intake"/>
</template>
