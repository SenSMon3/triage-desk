<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { CheckCheck, CircleAlert, Inbox, RotateCw, Search, Sparkles } from 'lucide-vue-next'
import type { Summary } from './types.ts'
import { label, since, status, subject, t } from './language.ts'

defineProps<{
  entries: Summary[]
  open: number
  total: number
  active?: number
  busy: boolean
}>()
defineEmits<{ select: [id: number], refresh: [] }>()
const reviewed = defineModel<boolean>('reviewed', { required: true })
const search = defineModel<string>('search', { required: true })
const now = ref(Date.now())
let timer: number
onMounted(() => { timer = window.setInterval(() => { now.value = Date.now() }, 60_000) })
onUnmounted(() => window.clearInterval(timer))
</script>

<template>
  <aside class="panel queue" :aria-label="t('Ticket queue', '工单队列')">
    <div class="queue-tools">
      <div class="row">
        <h2>{{ t('Inbox', '收件箱') }}</h2>
        <button class="icon" :aria-label="t('Refresh queue', '刷新队列')" :title="t('Refresh queue', '刷新队列')" :disabled="busy" @click="$emit('refresh')">
          <RotateCw :size="16"/>
        </button>
      </div>
      <div class="switch">
        <button :aria-pressed="!reviewed" @click="reviewed = false">{{ t('Open', '待处理') }} <b>{{ open }}</b></button>
        <button :aria-pressed="reviewed" @click="reviewed = true">{{ t('Reviewed', '已复核') }} <b>{{ total - open }}</b></button>
      </div>
      <label class="search">
        <Search :size="16"/>
        <input v-model="search" type="search" :placeholder="t('Search tickets', '搜索工单')" :aria-label="t('Search tickets', '搜索工单')"/>
      </label>
    </div>
    <div class="entries">
      <button v-for="ticket in entries" :key="ticket.id" class="entry" :disabled="busy"
              :aria-current="ticket.id === active" @click="$emit('select', ticket.id)">
        <span class="row meta"><span class="mono">#{{ ticket.id }}</span>
          <time :datetime="ticket.createdAt">{{ since(ticket.createdAt, now) }}</time>
        </span>
        <strong>{{ subject(ticket) }}</strong>
        <span class="entry-state" :class="ticket.status">
          <component :is="({ SUGGESTED: Sparkles, NEW: Inbox, FAILED: CircleAlert, REVIEWED: CheckCheck })[ticket.status]"
                     :size="13"/>
          {{ status(ticket.status) }}
          <span v-if="ticket.priority" class="priority" :class="ticket.priority">
            {{ label(ticket.priority) }}
          </span>
        </span>
      </button>
      <p v-if="!entries.length && !busy" class="empty-list">
        {{ search ? t('No matching tickets.', '没有找到匹配的工单。') : reviewed ? t('No reviews yet.', '还没有复核过的工单。') : t('The inbox is clear.', '没有待处理工单。') }}
      </p>
    </div>
  </aside>
</template>

<style scoped>
.queue { align-self: start; position: sticky; top: 16px; display: flex; flex-direction: column; max-height: calc(100dvh - 118px); overflow: hidden; }
.queue-tools { padding: 17px 18px 15px; }
h2 { font-size: 21px; }
.switch { display: flex; padding: 3px; margin: 14px 0; background: #f0f3f2; border-radius: 10px; }
.switch button { display: flex; align-items: center; justify-content: center; gap: 7px; flex: 1; padding: 7px; color: var(--muted); font-weight: 700; border-radius: 8px; font-size: 13px; }
.switch b { font-size: 11px; min-width: 20px; padding: 2px 5px; background: #e1e8e5; border-radius: 6px; }
.switch [aria-pressed=true] { background: white; color: var(--ink); box-shadow: 0 1px 4px #0b37311a; }
.switch [aria-pressed=true] b { color: var(--teal); background: #def4ec; }
.search { display: flex; position: relative; align-items: center; }
.search svg { position: absolute; left: 12px; color: var(--muted); }
.search input { padding-left: 37px; font-weight: 500; font-size: 13px; }
.entries { overflow-y: auto; scrollbar-width: thin; scrollbar-color: #c8d4d1 transparent; }
.entry { display: block; text-align: left; width: 100%; padding: 16px 20px 18px; border-top: 1px solid var(--line); }
.entry[aria-current=true] { background: #e8f6f1; box-shadow: inset 3px 0 var(--teal); }
.entry:hover { background: #f2f9f6; }
.entry strong { display: block; line-height: 1.45; font-size: 14px; letter-spacing: -.2px; font-weight: 750; margin: 6px 0 9px; overflow-wrap: anywhere; }
.meta { font-size: 12px; color: var(--muted); }
.entry-state { display: flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 650; color: var(--muted); }
.SUGGESTED { color: var(--teal); }
.FAILED { color: #ab451e; }
.priority { margin-left: auto; }
.empty-list { font-size: 14px; color: var(--muted); text-align: center; padding: 25px; }
@media(max-width: 820px) {
  .queue { position: static; max-height: none; }
}
</style>
