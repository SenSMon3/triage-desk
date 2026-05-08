<script setup lang="ts">
import { computed } from 'vue'
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Clock3, Quote, RefreshCw, Sparkles } from 'lucide-vue-next'
import type { Engine, Ticket } from './types.ts'
import { label, priorityLabel, status, t, timestamp } from './language.ts'
import { quote } from './presentation.ts'

const props = defineProps<{ ticket: Ticket, engine: Engine, busy: string, stale: boolean }>()
defineEmits<{ suggest: [], back: [] }>()
const parts = computed(() => quote(props.ticket))
const origin = computed(() => props.ticket.events.findLast(e => e.action === 'SUGGESTED')?.actor)
</script>

<template>
  <section class="reading">
    <button class="back" @click="$emit('back')"><ArrowLeft :size="16"/> {{ t('All tickets', '全部工单') }}</button>
    <article class="panel message">
      <div class="eyebrow">
        <span class="mono">{{ t('TICKET', '工单') }} #{{ ticket.id }}</span>
        <span class="badge" :class="ticket.status">
          <Check v-if="ticket.review" :size="13"/>{{ status(ticket.status) }}
        </span>
      </div>
      <h1>{{ ticket.title }}</h1>
      <time :datetime="ticket.createdAt"><Clock3 :size="14"/> {{ t('Received', '收到于') }} {{ timestamp(ticket.createdAt) }}</time>
      <div class="body">{{ parts.before }}<mark v-if="parts.evidence">{{ parts.evidence }}</mark>{{ parts.after }}</div>
    </article>

    <section v-if="ticket.suggestion" class="proposal">
      <div class="row">
        <h2><Sparkles :size="19"/>{{ ticket.review ? t('Original suggestion', '原始建议') : t('Suggested route', '分流建议') }}</h2>
        <span class="source">{{ origin === 'rules' ? t('Local rule', '本地规则') : origin === 'model' ? t('AI model', 'AI 模型') : t('Sample', '示例') }}</span>
      </div>
      <div class="route">
        <strong>{{ label(ticket.suggestion.category) }}</strong><ArrowRight :size="16"/>
        <span class="priority" :class="ticket.suggestion.priority">{{ priorityLabel(ticket.suggestion.priority) }}</span>
      </div>
      <p>{{ ticket.suggestion.reason }}</p>
      <blockquote v-if="engine !== 'demo'"><Quote :size="16"/><span>{{ ticket.suggestion.evidence }}</span></blockquote>
    </section>
    <section v-else-if="!ticket.review" class="proposal" :class="{ failed: ticket.failure }">
      <h2><AlertTriangle v-if="ticket.failure" :size="19"/><Sparkles v-else :size="19"/>
        {{ ticket.failure ? t('Suggestion unavailable', '无法生成建议') : t('Get a suggestion', '生成建议') }}</h2>
      <p>{{ ticket.failure ?? (engine === 'model' ? t('Send the title and message to the configured model for a proposed route.', '把标题和正文发给已配置的模型，获取分流建议。')
        : t('Run a local keyword check or select a route yourself.', '用本地规则匹配关键词，或直接手动分流。')) }}</p>
      <button class="secondary" :disabled="!!busy || stale" @click="$emit('suggest')">
        <RefreshCw v-if="ticket.failure" :size="16"/><Sparkles v-else :size="16"/>
        {{ busy === 'suggest' ? t('Checking…', '检查中…') : ticket.failure ? t('Retry suggestion', '重新生成建议') : t('Suggest route', '生成分流建议') }}
      </button>
    </section>
  </section>
</template>

<style scoped>
.sample .message {padding:20px 23px}
.sample .body {margin-top:14px;padding-top:14px;font-size:14px;line-height:1.6}
.sample .proposal {padding:18px 22px}
.sample .proposal .route {margin-top:11px}
.sample .proposal p {margin-top:8px}
.sample h1 {font-size:clamp(22px,1.75vw,27px);margin:10px 0 8px}
.reading { display: grid; gap: 18px; min-width: 0; }
.message { padding: clamp(20px, 2.1vw, 34px); }
.eyebrow, .badge, time, .route, blockquote, .back { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.eyebrow { color: var(--muted); font-size: 12px; }
.badge { font-size: 12px; font-weight: 700; border-radius: 20px; background: #f0f3f2; padding: 5px 10px; gap: 4px; }
.SUGGESTED, .REVIEWED { color: #15634f; background: #def4eb; }
.FAILED { color: #903e1d; background: #fff1e4; }
h1 { font-size: clamp(24px, 1.94vw, 33px); line-height: 1.22; letter-spacing: -.045em; margin: 17px 0 12px; text-wrap: balance; }
time { color: var(--muted); font-size: 13px; gap: 7px; font-weight: 550; }
.body { padding-top: 23px; border-top: 1px solid var(--line); margin-top: 23px; white-space: pre-wrap; font-size: 15px; color: #334746; font-weight: 500; line-height: 1.76; }
mark { color: #412f0e; border-radius: 3px; background: #ffe5a5; box-shadow: 2px 0 #ffe5a5, -2px 0 #ffe5a5; }
.proposal { position: relative; overflow: hidden; padding: clamp(18px, 1.9vw, 28px); background: linear-gradient(116deg,#e6f6ee,#eef8f5); border: 1px solid #bbded1; border-radius: var(--radius); color: #165b4c; }
.proposal::after { position: absolute; content: ""; width: 145px; height: 145px; pointer-events: none; top: -80px; right: -60px; border-radius: 50%; background: repeating-radial-gradient(transparent 0 5px, #5ab39436 6px, transparent 7px); }
.proposal h2 { color: inherit; }
.source { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: .07em; }
.route { margin-top: 18px; font-size: 16px; }
.route strong { color: var(--ink); }
.route .priority { background: #ffffffb3; padding: 5px 10px; border-radius: 7px; }
p { margin: 12px 0 0; font-size: 14px; line-height: 1.65; color: #33564f; }
blockquote { margin: 17px 0 0; align-items: flex-start; flex-wrap: nowrap; background: #ffffffa3; border: 1px solid #cbe6dc; border-radius: 9px; padding: 12px; font-weight: 650; font-size: 14px; line-height: 1.5; }
blockquote svg { margin-top: 3px; color: var(--teal); }
.failed { background: #fff5ec; border-color: #f2d8be; color: #963c14; }
.failed::after { display: none; }
.secondary { margin-top: 16px; }
.back { display: none; font-size: 14px; font-weight: 700; justify-self: start; padding: 6px 0; }
@media(max-width: 820px) { .back { display: flex; } .reading { gap: 12px; } }
@media(max-width: 460px) { .source { font-size: 10px; } }
</style>
